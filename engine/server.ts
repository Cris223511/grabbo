// el motor de grabbo: un servidor pequeño que solo escucha en este equipo. recibe los pedidos de la página,
// consulta a youtube con yt-dlp, une y convierte con ffmpeg y entrega los archivos terminados.

import archiver from 'archiver'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import path from 'node:path'
import { DIST_DIR, HOST, isAllowedOrigin, PORT, ROOT, WORK_DIR } from './config'
import { getPlaylist, getVideo, sweepInfo } from './info'
import { cancelJob, createJob, getJob, publicStatus, safeName, stopAll, sweepJobs } from './jobs'
import { EngineError, ensureYtdlp, findFfmpeg, updateYtdlpIfStale, ytdlpVersion } from './ytdlp'
import { isOutputFormat, isPick, type ApiError, type Health, type JobStatus } from '../shared/types'
import { parseYouTubeLink } from '../shared/youtube'

const log = (msg: string) => console.log(`  ${msg}`)
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }

const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
const JOB_ID = /^[a-f0-9]{32}$/

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  txt: 'text/plain; charset=utf-8',
  mp4: 'video/mp4',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  flac: 'audio/flac',
  opus: 'audio/ogg',
}

function send(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': MIME.json, 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' })
  res.end(text)
}

function sendError(res: ServerResponse, e: unknown) {
  const err = e instanceof EngineError ? e : new EngineError('unknown', String(e))
  const status = err.code === 'invalid' ? 400 : err.code === 'expired' ? 404 : 502
  send(res, status, { error: err.code, detail: err.detail || undefined } satisfies ApiError)
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > 64 * 1024) throw new EngineError('invalid', 'pedido demasiado grande')
    chunks.push(chunk)
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>
  } catch {
    /* cae al error de abajo */
  }
  throw new EngineError('invalid', 'el pedido no es un json válido')
}

/** nombre de descarga que respeta acentos y símbolos, con una versión simple para navegadores antiguos */
function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const route = `${req.method} ${url.pathname}`

  if (route === 'GET /api/health') {
    const health: Health = { ok: true, name: 'grabbo', version: pkg.version, ytdlp: await ytdlpVersion(), ffmpeg: (await findFfmpeg()) !== null }
    return send(res, 200, health)
  }

  if (route === 'POST /api/info') {
    const body = await readJson(req)
    const link = typeof body.url === 'string' ? parseYouTubeLink(body.url) : null
    if (!link) throw new EngineError('invalid')
    if (link.kind === 'playlist') return send(res, 200, { kind: 'playlist', playlist: await getPlaylist(link.listId) })
    const { info } = await getVideo(link.videoId)
    return send(res, 200, { kind: 'video', video: info, listId: link.listId })
  }

  if (route === 'POST /api/jobs') {
    const body = await readJson(req)
    const link = typeof body.videoId === 'string' ? parseYouTubeLink(body.videoId) : null
    if (!link || link.kind !== 'video' || !isOutputFormat(body.format) || !isPick(body.pick)) throw new EngineError('invalid')
    return send(res, 200, publicStatus(createJob({ videoId: link.videoId, format: body.format, pick: body.pick })))
  }

  if (route === 'GET /api/jobs') {
    const ids = (url.searchParams.get('ids') ?? '').split(',').filter((id) => JOB_ID.test(id))
    const list: JobStatus[] = []
    for (const id of ids.slice(0, 2000)) {
      const job = getJob(id)
      if (job) list.push(publicStatus(job))
    }
    return send(res, 200, { jobs: list })
  }

  const one = /^\/api\/jobs\/([a-f0-9]{32})(\/file)?$/.exec(url.pathname)
  if (one && req.method === 'DELETE' && !one[2]) {
    await cancelJob(one[1])
    return send(res, 200, { ok: true })
  }

  if (one && req.method === 'GET' && one[2]) {
    const job = getJob(one[1])
    if (!job?.file) throw new EngineError('expired')
    const ext = path.extname(job.file.name).slice(1)
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Content-Length': job.file.size,
      'Content-Disposition': disposition(job.file.name),
      'Cache-Control': 'no-store',
    })
    createReadStream(job.file.path).on('error', () => res.destroy()).pipe(res)
    return
  }

  if (route === 'GET /api/zip') {
    const ids = (url.searchParams.get('ids') ?? '').split(',').filter((id) => JOB_ID.test(id))
    const files = ids.map((id) => getJob(id)?.file).filter((f): f is NonNullable<typeof f> => !!f)
    if (files.length === 0) throw new EngineError('expired')
    const numbered = url.searchParams.get('numbered') === '1'
    const name = `${safeName(url.searchParams.get('name') || 'grabbo')}.zip`

    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': disposition(name), 'Cache-Control': 'no-store' })
    // el video y el audio ya vienen comprimidos, así que el zip solo los empaqueta sin intentar reducirlos
    const zip = archiver('zip', { store: true })
    zip.on('error', () => res.destroy())
    res.on('close', () => zip.destroy())
    zip.pipe(res)
    const used = new Set<string>()
    const pad = String(files.length).length
    files.forEach((file, i) => {
      // en una lista el número mantiene el orden original al abrir la carpeta
      let entry = numbered ? `${String(i + 1).padStart(Math.max(2, pad), '0')} - ${file.name}` : file.name
      const ext = path.extname(entry)
      for (let n = 2; used.has(entry.toLowerCase()); n++) entry = `${entry.slice(0, entry.length - ext.length).replace(/ \(\d+\)$/, '')} (${n})${ext}`
      used.add(entry.toLowerCase())
      zip.file(file.path, { name: entry })
    })
    void zip.finalize()
    return
  }

  send(res, 404, { error: 'invalid' } satisfies ApiError)
}

/** sirve la página ya compilada, para poder usar grabbo entero desde este equipo sin pasar por internet */
async function handleStatic(res: ServerResponse, url: URL) {
  const wanted = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')
  let file = path.join(DIST_DIR, wanted)
  // nada fuera de la carpeta compilada, y cualquier ruta desconocida cae en la página principal
  const inside = file.startsWith(DIST_DIR + path.sep)
  const stat = inside ? await fs.stat(file).catch(() => null) : null
  if (!stat?.isFile()) file = path.join(DIST_DIR, 'index.html')
  const data = await fs.readFile(file).catch(() => null)
  if (!data) {
    res.writeHead(200, { 'Content-Type': MIME.txt })
    res.end('El motor de Grabbo está encendido. Para ver la página desde aquí, ejecuta primero "npm run build".')
    return
  }
  const ext = path.extname(file).slice(1)
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' })
  res.end(data)
}

const server = http.createServer(async (req, res) => {
  try {
    // solo se atiende si la petición va dirigida a este equipo, lo que corta los ataques que apuntan un dominio ajeno hacia aquí
    if (!HOSTS.has(req.headers.host ?? '')) {
      res.writeHead(403).end()
      return
    }
    const origin = req.headers.origin
    if (origin) {
      // una página que no es grabbo no puede usar el motor
      if (!isAllowedOrigin(origin)) {
        res.writeHead(403).end()
        return
      }
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        // chrome pregunta esto antes de dejar que un sitio público hable con un programa local
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
      })
      res.end()
      return
    }
    // cualquier acción que cambie algo debe venir de una página identificada
    if (req.method !== 'GET' && !origin) {
      res.writeHead(403).end()
      return
    }
    const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`)
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url)
    else if (req.method === 'GET') await handleStatic(res, url)
    else res.writeHead(405).end()
  } catch (e) {
    if (res.headersSent) res.destroy()
    else sendError(res, e)
  }
})

// lo que haya quedado de una sesión anterior ya no sirve a nadie
await fs.rm(WORK_DIR, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => undefined)
await fs.mkdir(WORK_DIR, { recursive: true })

console.log('\n  Grabbo · motor de descargas\n')
try {
  await ensureYtdlp(log)
} catch (e) {
  log(`no se pudo preparar yt-dlp: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
if ((await findFfmpeg()) === null) {
  log('aviso: no se encontró ffmpeg. sin él no se pueden unir ni convertir los archivos.')
  log('en windows se instala con: winget install Gyan.FFmpeg')
}

server.on('error', (e: NodeJS.ErrnoException) => {
  log(e.code === 'EADDRINUSE' ? `el puerto ${PORT} ya está en uso. ¿el motor ya estaba encendido?` : `no se pudo iniciar: ${e.message}`)
  process.exit(1)
})
server.listen(PORT, HOST, async () => {
  log(`encendido en http://localhost:${PORT}`)
  log(`yt-dlp ${(await ytdlpVersion()) ?? 'desconocido'}`)
  log('deja esta ventana abierta mientras descargas. para apagarlo, ctrl + c.\n')
  void updateYtdlpIfStale(log).catch(() => undefined)
})

const sweep = setInterval(() => {
  void sweepJobs()
  void sweepInfo()
}, 5 * 60_000)
sweep.unref()

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  stopAll()
  server.close()
  // se espera un instante a que los procesos suelten los archivos antes de borrar la carpeta temporal
  await new Promise((r) => setTimeout(r, 400))
  await fs.rm(WORK_DIR, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => undefined)
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
