// el contrato entre la página y el servidor. todo lo que viaja por la api tiene su forma descrita aquí.

export const VIDEO_FORMATS = ['mp4', 'mkv', 'webm'] as const
export const AUDIO_FORMATS = ['mp3', 'm4a', 'wav', 'flac', 'opus'] as const
export const OUTPUT_FORMATS = [...VIDEO_FORMATS, ...AUDIO_FORMATS] as const

export type VideoFormat = (typeof VIDEO_FORMATS)[number]
export type AudioFormat = (typeof AUDIO_FORMATS)[number]
export type OutputFormat = (typeof OUTPUT_FORMATS)[number]

export const isVideoFormat = (f: OutputFormat): f is VideoFormat => (VIDEO_FORMATS as readonly string[]).includes(f)
export const isOutputFormat = (f: unknown): f is OutputFormat => typeof f === 'string' && (OUTPUT_FORMATS as readonly string[]).includes(f)

export type Codec = 'h264' | 'vp9' | 'av1' | 'otro'

/**
 * una calidad que el video de verdad ofrece para un formato concreto.
 * en video, value es la resolución (1080, 2160...). en audio son los kbps, y 0 cuando el formato no pierde nada.
 */
export interface Quality {
  value: number
  /** peso aproximado del archivo final en bytes, cuando se puede calcular */
  size: number | null
  fps?: number
  codec?: Codec
  hdr?: boolean
  /** en audio, true si la pista se entrega tal como la tiene youtube, sin volver a codificarla */
  native?: boolean
}

/** lo que la persona pide: la mejor, la más liviana o un valor concreto */
export type Pick = 'max' | 'min' | number

export const isPick = (p: unknown): p is Pick => p === 'max' || p === 'min' || (typeof p === 'number' && Number.isFinite(p) && p >= 0)

/**
 * traduce lo que se pide a una calidad que existe. un valor concreto que el video no tiene baja a la
 * más cercana por debajo y, si no hay ninguna, a la mínima, de modo que nunca se promete algo que no hay.
 * la lista viene ordenada de mayor a menor.
 */
export function resolveQuality(list: Quality[], pick: Pick): Quality | null {
  if (list.length === 0) return null
  if (pick === 'max') return list[0]
  if (pick === 'min') return list[list.length - 1]
  return list.find((q) => q.value <= pick) ?? list[list.length - 1]
}

export interface VideoInfo {
  id: string
  title: string
  channel: string
  /** en segundos */
  duration: number
  thumbnail: string
  /** las calidades reales por formato, de mayor a menor. una lista vacía significa que ese formato no se puede entregar */
  options: Record<OutputFormat, Quality[]>
  /** true si el video tiene calidades más pesadas de lo que el servidor puede preparar, y por eso no figuran */
  trimmed?: boolean
}

export interface PlaylistEntry {
  id: string
  title: string
  channel: string
  duration: number
}

export interface PlaylistInfo {
  id: string
  title: string
  channel: string
  entries: PlaylistEntry[]
  /** videos privados o eliminados que la lista todavía nombra */
  unavailable: number
}

export type ErrorCode =
  | 'invalid'
  | 'unavailable'
  | 'private'
  | 'age'
  | 'members'
  | 'live'
  | 'region'
  | 'bot'
  | 'network'
  | 'noFormat'
  | 'ffmpeg'
  | 'limit'
  | 'canceled'
  | 'unknown'

export interface ApiError {
  error: ErrorCode
  /** el mensaje original de la herramienta, para quien quiera el detalle */
  detail?: string
}

export type JobState = 'queued' | 'downloading' | 'processing' | 'done' | 'error' | 'canceled'

/** el estado de una descarga tal como lo muestra la página */
export interface JobStatus {
  videoId: string
  state: JobState
  format: OutputFormat
  /** la calidad que finalmente se usó, ya resuelta contra lo que el video ofrece */
  quality: Quality | null
  /** avance de 0 a 100 */
  percent: number
  /** bytes por segundo */
  speed: number | null
  /** segundos que faltan */
  eta: number | null
  /** peso del archivo terminado */
  size: number | null
  filename: string | null
  error: ErrorCode | null
  detail: string | null
}

/**
 * lo que el servidor va contando mientras prepara un archivo. viaja intercalado con los bytes del propio
 * archivo en una sola respuesta: cada trozo lleva un byte de tipo, cuatro de longitud y el contenido
 */
export type DownloadEvent =
  | { type: 'start'; quality: Quality; filename: string }
  | { type: 'progress'; percent: number; speed: number | null; eta: number | null }
  | { type: 'processing' }
  /** a partir de aquí llegan los bytes. size es el peso exacto, o null cuando el archivo se arma mientras se envía */
  | { type: 'file'; size: number | null }
  | { type: 'end' }
  | { type: 'error'; error: ErrorCode; detail?: string }

export const FRAME_EVENT = 1
export const FRAME_DATA = 2
