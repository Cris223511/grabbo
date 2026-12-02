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
 * youtube decide qué videos deja ver según el país, y el país es el de la región donde corre la función. las
 * rutas principales están en são paulo y hay una copia en washington. si un video está bloqueado en brasil se
 * pide a la copia, y se recuerda qué ruta le sirvió para que la descarga vaya directo por ella
 */
const MAIN = '/api'
const SPARE = '/api/us'
const spareFor = new Set<string>()

const blockedByCountry = (e: unknown) => e instanceof ApiFailure && e.code === 'region'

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

async function info(url: string): Promise<InfoResult> {
  try {
    return await infoFrom(MAIN, url)
  } catch (e) {
    if (!blockedByCountry(e)) throw e
    const result = await infoFrom(SPARE, url)
    if (result.kind === 'video') spareFor.add(result.video.id)
    return result
  }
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
 * el bloqueo por país llega antes de cualquier byte, porque el servidor consulta el video al empezar. un video
 * de una lista, o uno que quedó de una sesión anterior, puede descubrirlo recién aquí y pasar a la copia
 */
async function download(req: DownloadRequest, signal: AbortSignal, onEvent: (e: DownloadEvent) => void, onBytes: (received: number) => void): Promise<Blob> {
  if (spareFor.has(req.videoId)) return downloadFrom(SPARE, req, signal, onEvent, onBytes)
  try {
    return await downloadFrom(MAIN, req, signal, onEvent, onBytes)
  } catch (e) {
    if (!blockedByCountry(e)) throw e
    spareFor.add(req.videoId)
    return downloadFrom(SPARE, req, signal, onEvent, onBytes)
  }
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
