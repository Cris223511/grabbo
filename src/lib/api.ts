// conversación con el servidor. cualquier fallo se convierte en un código que la interfaz sabe explicar,
// y "offline" significa que el servidor no respondió.

import { FRAME_DATA, FRAME_EVENT, type DownloadEvent, type ErrorCode, type OutputFormat, type Pick, type PlaylistInfo, type VideoInfo } from '../../shared/types'

export type FailCode = ErrorCode | 'offline'

export class ApiFailure extends Error {
  constructor(
    public code: FailCode,
    public detail = '',
  ) {
    super(code)
  }
}

export type InfoResult = { kind: 'video'; video: VideoInfo; listId: string | null } | { kind: 'playlist'; playlist: PlaylistInfo }

/**
 * las rutas principales corren en são paulo y hay una copia en washington, que sale a internet por otro país
 * y con otras ip. el servidor ya repite por su cuenta con otras ip de su región, y cuando aun así no lo logra,
 * la página lo intenta en la otra región. se recuerda qué región le sirvió a cada video para empezar por ella
 */
const ROUTES = ['/api', '/api/us']
const preferred = new Map<string, string>()

const routesFor = (videoId: string | null) => {
  const first = videoId ? preferred.get(videoId) : undefined
  return first ? [first, ...ROUTES.filter((r) => r !== first)] : ROUTES
}

// lo que puede salir distinto desde otro país o con otra ip. un video privado o eliminado lo es en todas partes
const PASSING: FailCode[] = ['region', 'bot', 'network', 'noFormat', 'unknown', 'offline']

/** prueba cada región por turno mientras el fallo sea de los que pueden cambiar en otra */
async function acrossRoutes<T>(routes: string[], run: (base: string) => Promise<T>, again: (e: ApiFailure) => boolean): Promise<{ value: T; base: string }> {
  let failure: unknown = new ApiFailure('unknown')
  for (const base of routes) {
    try {
      return { value: await run(base), base }
    } catch (e) {
      failure = e
      if (!(e instanceof ApiFailure) || !again(e)) break
    }
  }
  throw failure
}

async function infoFrom(base: string, url: string): Promise<InfoResult> {
  let res: Response
  try {
    res = await fetch(`${base}/info?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(70_000) })
  } catch {
    throw new ApiFailure('offline')
  }
  const data = (await res.json().catch(() => null)) as (InfoResult & { error?: ErrorCode; detail?: string }) | null
  if (!res.ok || !data) throw new ApiFailure(data?.error ?? (res.status === 504 ? 'limit' : 'unknown'), data?.detail)
  return data
}

/** una consulta que tardó demasiado también se repite en la otra región, porque solo cuesta esperar */
async function info(url: string): Promise<InfoResult> {
  const { value, base } = await acrossRoutes(ROUTES, (b) => infoFrom(b, url), (e) => e.code === 'limit' || PASSING.includes(e.code))
  if (value.kind === 'video') preferred.set(value.video.id, base)
  return value
}

export interface DownloadRequest {
  videoId: string
  format: OutputFormat
  pick: Pick
}

// los trozos recibidos se van pasando a un blob cada tanto, porque el navegador guarda los blobs grandes
// en disco y así un archivo de cientos de megas no vive entero en la memoria de la página
const FLUSH = 16 * 1024 * 1024

/**
 * pide un archivo a una de las rutas y lo recibe por una sola respuesta que mezcla avisos y bytes. cada trozo
 * empieza con un byte de tipo y cuatro de longitud. los avisos se entregan a onEvent y los bytes se juntan en el blob
 */
async function downloadFrom(base: string, req: DownloadRequest, signal: AbortSignal, onEvent: (e: DownloadEvent) => void, onBytes: (received: number) => void): Promise<Blob> {
  let res: Response
  try {
    res = await fetch(`${base}/download?v=${req.videoId}&format=${req.format}&pick=${req.pick}`, { signal })
  } catch {
    throw new ApiFailure(signal.aborted ? 'canceled' : 'offline')
  }
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => null)) as { error?: ErrorCode; detail?: string } | null
    throw new ApiFailure(data?.error ?? (res.status === 504 ? 'limit' : 'unknown'), data?.detail)
  }

  const reader = res.body.getReader()
  let file = new Blob([])
  let parts: Uint8Array[] = []
  let partsSize = 0
  let received = 0
  let ended = false
  // lo que llegó y todavía no completa un trozo
  let pending = new Uint8Array(0)

  const take = (bytes: Uint8Array) => {
    parts.push(bytes)
    partsSize += bytes.length
    received += bytes.length
    if (partsSize >= FLUSH) {
      file = new Blob([file, ...(parts as BlobPart[])])
      parts = []
      partsSize = 0
    }
    onBytes(received)
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      let buf: Uint8Array = value
      if (pending.length > 0) {
        buf = new Uint8Array(pending.length + value.length)
        buf.set(pending)
        buf.set(value, pending.length)
      }
      let at = 0
      while (buf.length - at >= 5) {
        const type = buf[at]
        const size = ((buf[at + 1] << 24) | (buf[at + 2] << 16) | (buf[at + 3] << 8) | buf[at + 4]) >>> 0
        if (buf.length - at - 5 < size) break
        const body = buf.subarray(at + 5, at + 5 + size)
        at += 5 + size
        if (type === FRAME_DATA) take(body.slice())
        else if (type === FRAME_EVENT) {
          const event = JSON.parse(new TextDecoder().decode(body)) as DownloadEvent
          if (event.type === 'error') throw new ApiFailure(event.error, event.detail)
          if (event.type === 'end') ended = true
          onEvent(event)
        }
      }
      pending = buf.slice(at)
    }
  } catch (e) {
    if (e instanceof ApiFailure) throw e
    throw new ApiFailure(signal.aborted ? 'canceled' : 'limit')
  } finally {
    void reader.cancel().catch(() => undefined)
  }
  // si la respuesta se cortó sin el aviso final, el servidor agotó su tiempo y el archivo está incompleto
  if (!ended) throw new ApiFailure('limit')
  return new Blob([file, ...(parts as BlobPart[])])
}

/**
 * la descarga empieza por la región que respondió la consulta del video. una que se cortó por tiempo no se
 * repite, porque en la otra región tardaría lo mismo, y una cancelada tampoco, porque así lo pidió la persona
 */
async function download(req: DownloadRequest, signal: AbortSignal, onEvent: (e: DownloadEvent) => void, onBytes: (received: number) => void): Promise<Blob> {
  const { value, base } = await acrossRoutes(routesFor(req.videoId), (b) => downloadFrom(b, req, signal, onEvent, onBytes), (e) => !signal.aborted && PASSING.includes(e.code))
  preferred.set(req.videoId, base)
  return value
}

export const api = { info, download }

/** entrega al navegador un archivo que ya está en la página, para que lo guarde con su nombre */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // el navegador necesita un momento para empezar a leer antes de que la dirección deje de existir
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
