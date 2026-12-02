// las dos rutas del servidor, escritas contra el http de node para que sirvan igual
// como funciones de vercel que dentro del servidor local de desarrollo.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { isAllowedOrigin } from './config.js'
import { streamDownload } from './download.js'
import { getPlaylist, getVideo } from './info.js'
import { ServerError } from './ytdlp.js'
import { isOutputFormat, isPick, type ApiError, type Pick } from '../shared/types.js'
import { parseYouTubeLink } from '../shared/youtube.js'

function send(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' })
  res.end(text)
}

function sendError(res: ServerResponse, e: unknown) {
  const err = e instanceof ServerError ? e : new ServerError('unknown', String(e))
  send(res, err.code === 'invalid' ? 400 : 502, { error: err.code, detail: err.detail || undefined } satisfies ApiError)
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

/**
 * el servidor descarga con una sesión de youtube que es de quien lo publicó, así que solo atiende a su
 * propia página. el navegador dice de dónde sale cada pedido, y lo que viene de otro sitio se rechaza
 */
function fromOwnPage(req: IncomingMessage): boolean {
  const host = first(req.headers['x-forwarded-host']) || first(req.headers.host)
  if (first(req.headers['sec-fetch-site']) === 'same-origin') return true
  const origin = first(req.headers.origin) || first(req.headers.referer)
  if (!origin) return false
  try {
    return isAllowedOrigin(new URL(origin).origin, host)
  } catch {
    return false
  }
}

function query(req: IncomingMessage): URLSearchParams | null {
  if (req.method !== 'GET') return null
  return new URL(req.url ?? '/', 'http://local').searchParams
}

/** GET /api/info?url=... responde qué es el enlace: un video con sus calidades o una lista con sus videos */
export async function handleInfo(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const q = query(req)
    if (!q || !fromOwnPage(req)) throw new ServerError('invalid')
    const link = parseYouTubeLink(q.get('url') ?? '')
    if (!link) throw new ServerError('invalid')
    if (link.kind === 'playlist') return send(res, 200, { kind: 'playlist', playlist: await getPlaylist(link.listId, link.seed) })
    const { info } = await getVideo(link.videoId)
    send(res, 200, { kind: 'video', video: info, listId: link.listId })
  } catch (e) {
    sendError(res, e)
  }
}

/** GET /api/download?v=...&format=...&pick=... envía el avance y después el archivo, todo en la misma respuesta */
export async function handleDownload(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const q = query(req)
  const link = q && fromOwnPage(req) ? parseYouTubeLink(q.get('v') ?? '') : null
  const format = q?.get('format')
  const raw = q?.get('pick') ?? ''
  const pick: unknown = raw === 'max' || raw === 'min' ? raw : raw === '' ? null : Number(raw)
  if (!link || link.kind !== 'video' || !isOutputFormat(format) || !isPick(pick)) return sendError(res, new ServerError('invalid'))

  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'no-store, no-transform',
    // el avance tiene que llegar en el momento, sin que ningún intermediario lo junte para enviarlo después
    'X-Accel-Buffering': 'no',
  })
  await streamDownload(res, { videoId: link.videoId, format, pick: pick as Pick })
}
