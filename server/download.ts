// la descarga de un video. todo ocurre dentro de una sola respuesta: mientras el servidor trae las pistas
// de youtube va contando el avance, y en cuanto hay archivo lo envía por el mismo canal.
// así no hace falta recordar nada entre un pedido y el siguiente, que es como trabajan las funciones de vercel.

import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { DISK_BUDGET, JOBS_DIR, STALL_LIMIT, TIME_LIMIT } from './config.js'
import { diskNeed, forget, getVideo, type Probed } from './info.js'
import { planKey, type Plan } from './ladder.js'
import { baseArgs, CHILD_ENV, classify, ServerError, ensureReady, FFMPEG, killTree, RETRIES, retryThroughTunnel, YTDLP } from './ytdlp.js'
import { tunnelPort } from './warp.js'
import { FRAME_DATA, FRAME_EVENT, isVideoFormat, resolveQuality, type DownloadEvent, type OutputFormat, type Pick } from '../shared/types.js'
import { watchUrl } from '../shared/youtube.js'

export interface DownloadRequest {
  videoId: string
  format: OutputFormat
  pick: Pick
}

interface Outcome {
  code: number | null
  stderr: string
}

const WINDOWS = process.platform === 'win32'
const TAG = 'GRABBO'
// lo mínimo que hace falta para calcular el avance: bytes bajados, total (exacto o estimado), velocidad y qué pista es
const PROGRESS = `download:${TAG}|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(info.format_id)s`
// cuando yt-dlp anuncia uno de estos pasos, la descarga ya terminó y ffmpeg está trabajando
const POST_STEP = /^\[(Merger|ExtractAudio|VideoRemuxer|VideoConvertor|EmbedThumbnail|ThumbnailsConvertor|Metadata|Fixup\w*)\]/

// ---- reparto del disco entre las descargas que coinciden en una misma instancia ----
let used = 0
const waiting: (() => void)[] = []

/** aparta espacio para una descarga y espera su turno si ahora no cabe. devuelve la función que lo libera */
async function reserve(bytes: number, stopped: () => boolean): Promise<() => void> {
  while (used > 0 && used + bytes > DISK_BUDGET && !stopped()) await new Promise<void>((go) => waiting.push(go))
  used += bytes
  let freed = false
  return () => {
    if (freed) return
    freed = true
    used -= bytes
    for (const go of waiting.splice(0)) go()
  }
}

/**
 * una descarga que se cortó de golpe (la función llegó a su límite, o hubo que matar a yt-dlp) deja su carpeta
 * y lo que yt-dlp desempaqueta al arrancar. todo lo que lleva más tiempo del que puede durar una descarga sobra
 */
async function sweepStale(): Promise<void> {
  const old = Date.now() - TIME_LIMIT - 60_000
  const clear = async (dir: string, match: (name: string) => boolean) => {
    for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
      if (!match(name)) continue
      const full = path.join(dir, name)
      const stat = await fs.stat(full).catch(() => null)
      if (stat && stat.mtimeMs < old) await fs.rm(full, { recursive: true, force: true }).catch(() => undefined)
    }
  }
  await clear(JOBS_DIR, () => true)
  if (!WINDOWS) await clear(os.tmpdir(), (name) => name.startsWith('_MEI'))
}

/** un nombre de archivo que windows, mac y linux aceptan, sin perder los acentos ni los símbolos inofensivos */
export function safeName(title: string): string {
  const clean = title
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  // el límite es en caracteres completos, para no partir un emoji o una letra compuesta
  const short = [...clean].slice(0, 120).join('').trim()
  return short || 'video'
}

/** la receta para lo pedido. si el formato no existe para este video, no hay nada que bajar */
function planFor(probed: Probed, req: DownloadRequest): Plan {
  const quality = resolveQuality(probed.info.options[req.format], req.pick)
  const plan = quality && probed.ladder.plans.get(planKey(req.format, quality.value))
  if (!plan) throw new ServerError('noFormat')
  return plan
}

/** atiende una descarga de principio a fin sobre una respuesta que ya tiene las cabeceras enviadas */
export async function streamDownload(res: ServerResponse, req: DownloadRequest): Promise<void> {
  const startedAt = Date.now()
  const dir = path.join(JOBS_DIR, randomBytes(8).toString('hex'))
  const procs = new Set<ChildProcess>()
  let stopped = false
  let timedOut = false
  let stalled = false
  let release = () => {}

  const stop = () => {
    stopped = true
    for (const p of procs) killTree(p)
    for (const go of waiting.splice(0)) go()
  }
  // si la persona cancela o cierra la pestaña, no tiene sentido seguir bajando
  res.on('close', () => {
    if (!res.writableEnded) stop()
  })
  const clock = setTimeout(() => {
    timedOut = true
    stop()
  }, TIME_LIMIT)

  /**
   * escribe un trozo con su cabecera y espera si el navegador recibe más despacio de lo que se le envía.
   * si deja de recibir del todo, la descarga se abandona para no retener el disco indefinidamente
   */
  const frame = async (type: number, body: Buffer) => {
    if (res.destroyed || stalled) return
    const head = Buffer.allocUnsafe(5)
    head.writeUInt8(type, 0)
    head.writeUInt32BE(body.length, 1)
    res.write(head)
    if (res.write(body) || stopped) return
    await new Promise<void>((go) => {
      const done = () => {
        clearTimeout(timer)
        res.off('drain', done).off('close', done)
        go()
      }
      const timer = setTimeout(() => {
        stalled = true
        stop()
        done()
      }, STALL_LIMIT)
      res.once('drain', done).once('close', done)
    })
  }
  const say = (event: DownloadEvent) => frame(FRAME_EVENT, Buffer.from(JSON.stringify(event)))

  // el avance cambia muchas veces por segundo, y con contarlo unas pocas alcanza
  let lastSaid = 0
  let top = 0
  const progress = (percent: number, speed: number | null, eta: number | null) => {
    top = Math.max(top, percent)
    if (Date.now() - lastSaid < 250) return
    lastSaid = Date.now()
    void say({ type: 'progress', percent: Math.round(top * 10) / 10, speed, eta })
  }

  /** lanza un programa y lo deja anotado, para poder cortarlo si la descarga se abandona */
  const launch = (cmd: string, args: string[]) => {
    const child = spawn(cmd, args, { windowsHide: true, env: CHILD_ENV, detached: !WINDOWS })
    procs.add(child)
    let stderr = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-8000)
    })
    const done = new Promise<Outcome>((resolve) => {
      child.on('error', (e) => resolve({ code: -1, stderr: String(e) }))
      child.on('close', (code) => {
        procs.delete(child)
        resolve({ code, stderr })
      })
    })
    return { child, done }
  }

  /** ejecuta yt-dlp hasta el final leyendo su salida línea por línea */
  const ytdlp = (args: string[], onLine?: (line: string) => void): Promise<Outcome> => {
    if (stopped) return Promise.resolve({ code: -1, stderr: '' })
    const { child, done } = launch(YTDLP, [...baseArgs(), '--no-mtime', ...args])
    let rest = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      const lines = (rest + chunk).split(/\r?\n|\r/)
      rest = lines.pop() ?? ''
      for (const l of lines) onLine?.(l.trim())
    })
    return done
  }

  /** el camino normal: yt-dlp baja, une o convierte, y deja el archivo terminado en la carpeta */
  const buildFile = (plan: Plan, source: string[]) => {
    const args = ['-f', plan.selector, '--newline', '--progress', '--progress-template', PROGRESS, '--concurrent-fragments', '4', '--embed-metadata', '-o', path.join(dir, 'media.%(ext)s')]
    if (isVideoFormat(req.format)) {
      // unir las dos pistas en el contenedor pedido no vuelve a codificar nada, así que no se pierde calidad ni tiempo
      args.push('--merge-output-format', req.format, '--remux-video', req.format)
    } else {
      args.push('-x', '--audio-format', req.format)
      if (plan.recodeKbps) args.push('--audio-quality', `${plan.recodeKbps}K`)
      // la carátula solo se incrusta donde los reproductores la muestran
      if (req.format === 'mp3' || req.format === 'm4a') args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg')
    }

    // cada pista (imagen y sonido) informa su propio avance, y el total es la suma de las dos
    const tracks = new Map<string, { done: number; total: number }>()
    const expected = plan.tracks ? 2 : 1
    const planned = plan.download ?? 0
    return ytdlp([...args, ...source], (line) => {
      if (POST_STEP.test(line)) {
        void say({ type: 'processing' })
        return
      }
      if (!line.startsWith(`${TAG}|`)) return
      const [, done, total, estimate, speed, formatId] = line.split('|')
      const num = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0)
      tracks.set(formatId, { done: num(done), total: num(total) || num(estimate) })
      let sumDone = 0
      let sumTotal = 0
      for (const t of tracks.values()) {
        sumDone += t.done
        sumTotal += Math.max(t.total, t.done)
      }
      // mientras no haya empezado la segunda pista, el total sale del peso previsto para que la barra no retroceda
      const whole = tracks.size < expected ? Math.max(planned, sumTotal) : sumTotal
      const rate = num(speed) || null
      progress(whole > 0 ? Math.min(100, (sumDone / whole) * 100) : 0, rate, rate && whole > sumDone ? Math.round((whole - sumDone) / rate) : null)
    })
  }

  /**
   * el camino para lo que no cabe en disco: el sonido, que pesa poco, se baja primero, y la imagen pasa
   * directo de youtube a ffmpeg y de ffmpeg al navegador. como ffmpeg no puede volver atrás para escribir
   * el índice, el mp4 sale en fragmentos, que es el mismo formato que usa la web para reproducir
   */
  const passThrough = async (plan: Plan, source: string[]): Promise<Outcome & { sent: boolean }> => {
    const [videoId, audioId] = plan.tracks!
    const got = await ytdlp(['-f', audioId, '-o', path.join(dir, 'sonido.%(ext)s'), ...source])
    if (got.code !== 0 || stopped) return { ...got, sent: false }
    const audio = await findOutput(dir)
    if (!audio) return { code: -1, stderr: 'ERROR: no se pudo bajar la pista de sonido', sent: false }

    await say({ type: 'file', size: null })
    const video = launch(YTDLP, [...baseArgs(), '-f', videoId, '--no-progress', '-o', '-', ...source])
    const container = req.format === 'mp4' ? ['-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof'] : ['-f', req.format === 'mkv' ? 'matroska' : 'webm']
    const mux = launch(FFMPEG, ['-v', 'error', '-i', 'pipe:0', '-i', audio.path, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', ...container, 'pipe:1'])
    // si ffmpeg se cierra antes de tiempo, el motivo llega por su código de salida y no por este canal
    mux.child.stdin.on('error', () => undefined)
    video.child.stdout.pipe(mux.child.stdin)
    try {
      for await (const chunk of mux.child.stdout as AsyncIterable<Buffer>) await frame(FRAME_DATA, chunk)
    } catch {
      /* el proceso se cortó, y lo que pasó lo cuentan los códigos de salida */
    }
    const [v, m] = await Promise.all([video.done, mux.done])
    if (v.code !== 0) return { ...v, sent: true }
    if (m.code !== 0) return { code: m.code, stderr: `ERROR: ffmpeg: ${m.stderr.trim().split('\n').pop() ?? ''}`, sent: true }
    return { code: 0, stderr: '', sent: true }
  }

  try {
    await say({ type: 'progress', percent: 0, speed: null, eta: null })
    await sweepStale()
    await ensureReady()
    let probed = await getVideo(req.videoId)
    let plan = planFor(probed, req)

    const { whole, piped } = diskNeed(plan)
    const direct = whole > DISK_BUDGET && piped !== null
    release = await reserve(direct ? piped : whole, () => stopped)
    if (stopped) return

    await say({ type: 'start', quality: plan.quality, filename: `${safeName(probed.info.title)}.${req.format}` })
    await fs.mkdir(dir, { recursive: true })

    // primero se intenta con la consulta guardada, que ahorra unos segundos. si sus enlaces ya caducaron,
    // se limpia lo que haya quedado a medias y se repite consultando a youtube de nuevo
    const attempt = (source: string[]) => (direct && plan.tracks ? passThrough(plan, source) : buildFile(plan, source).then((r) => ({ ...r, sent: false })))
    let port = tunnelPort()
    let result = await attempt(['--load-info-json', probed.rawFile])
    let again = true
    for (let retry = 1; result.code !== 0 && !result.sent && !stopped && again && retry <= RETRIES; retry++) {
      // si la red se cortó o youtube rechazó la salida, el túnel o la identidad se cambian antes de repetir.
      // cualquier otro fallo se repite una sola vez, por si solo habían caducado los enlaces guardados
      again = retryThroughTunnel(classify(result.stderr), port, retry)
      if (again) await ensureReady()
      port = tunnelPort()
      forget(req.videoId)
      await fs.rm(dir, { recursive: true, force: true })
      await fs.mkdir(dir, { recursive: true })
      top = 0
      probed = await getVideo(req.videoId)
      plan = planFor(probed, req)
      result = await attempt([watchUrl(req.videoId)])
    }
    if (stopped) return
    if (result.code !== 0) throw classify(result.stderr)

    if (!result.sent) {
      const file = await findOutput(dir)
      if (!file) throw new ServerError('unknown', 'la descarga terminó sin dejar un archivo')
      await say({ type: 'file', size: file.size })
      for await (const chunk of createReadStream(file.path, { highWaterMark: 256 * 1024 }) as AsyncIterable<Buffer>) {
        if (stopped) return
        await frame(FRAME_DATA, chunk)
      }
    }
    await say({ type: 'end' })
  } catch (e) {
    const err = e instanceof ServerError ? e : new ServerError('unknown', String(e))
    if (!stopped) await say({ type: 'error', error: err.code, detail: err.detail || undefined })
  } finally {
    clearTimeout(clock)
    // si se acabó el tiempo, la página lo sabe por este aviso y no por un corte seco
    if (timedOut && !stalled && !res.destroyed) void say({ type: 'error', error: 'limit', detail: `tardó más de ${Math.round((Date.now() - startedAt) / 1000)} s` })
    if (stalled) res.destroy()
    else res.end()
    // en windows el archivo sigue tomado un instante después de matar el proceso, por eso se reintenta
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => undefined)
    release()
  }
}

const LEFTOVER = /\.(part|ytdl|json|jpg|jpeg|png|webp|temp)$/i

/** el archivo final es lo único que yt-dlp deja en la carpeta al terminar, y ante la duda se toma el más pesado */
async function findOutput(dir: string): Promise<{ path: string; size: number } | null> {
  let best: { path: string; size: number } | null = null
  for (const name of await fs.readdir(dir)) {
    if (LEFTOVER.test(name)) continue
    const full = path.join(dir, name)
    const stat = await fs.stat(full)
    if (stat.isFile() && (!best || stat.size > best.size)) best = { path: full, size: stat.size }
  }
  return best
}
