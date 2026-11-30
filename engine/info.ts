// consulta a youtube qué es un enlace: los datos de un video con su escalera de calidades, o el contenido
// de una lista. las respuestas se guardan un rato para no repetir la consulta al descargar.

import fs from 'node:fs/promises'
import path from 'node:path'
import { INFO_DIR, INFO_TTL, MAX_PROBES, PLAYLIST_LIMIT } from './config'
import { buildLadder, type Ladder, type RawFormat } from './ladder'
import { EngineError, runJson } from './ytdlp'
import { playlistUrl, thumbUrl, watchUrl } from '../shared/youtube'
import type { PlaylistInfo, VideoInfo } from '../shared/types'

interface RawVideo {
  id: string
  title?: string
  channel?: string
  uploader?: string
  duration?: number
  live_status?: string
  is_live?: boolean
  formats?: RawFormat[]
}

interface RawEntry {
  id?: string
  title?: string
  channel?: string
  uploader?: string
  duration?: number | null
}

interface RawPlaylist {
  id: string
  title?: string
  channel?: string
  uploader?: string
  entries?: (RawEntry | null)[]
}

export interface Probed {
  info: VideoInfo
  ladder: Ladder
  /** el json completo de yt-dlp guardado en disco, que permite descargar sin volver a consultar */
  rawFile: string
  at: number
}

/** deja pasar un número fijo de tareas a la vez y pone en fila a las demás */
export function limiter(max: number) {
  let active = 0
  const waiting: (() => void)[] = []
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((go) => waiting.push(go))
    active++
    try {
      return await task()
    } finally {
      active--
      waiting.shift()?.()
    }
  }
}

const probeSlot = limiter(MAX_PROBES)
const cache = new Map<string, Probed>()
// si llegan dos pedidos del mismo video a la vez, comparten una sola consulta
const pending = new Map<string, Promise<Probed>>()

export function forget(videoId: string) {
  cache.delete(videoId)
}

export async function getVideo(videoId: string): Promise<Probed> {
  const hit = cache.get(videoId)
  if (hit && Date.now() - hit.at < INFO_TTL) return hit
  const running = pending.get(videoId)
  if (running) return running

  const task = probeSlot(async () => {
    const raw = await runJson<RawVideo>(['-J', watchUrl(videoId)])
    if (raw.is_live || raw.live_status === 'is_live' || raw.live_status === 'is_upcoming') throw new EngineError('live')
    const duration = Math.round(raw.duration ?? 0)
    const ladder = buildLadder(raw.formats ?? [], duration)
    if (ladder.plans.size === 0) throw new EngineError('noFormat')

    await fs.mkdir(INFO_DIR, { recursive: true })
    const rawFile = path.join(INFO_DIR, `${videoId}.json`)
    await fs.writeFile(rawFile, JSON.stringify(raw))

    const probed: Probed = {
      info: {
        id: videoId,
        title: raw.title?.trim() || videoId,
        channel: raw.channel ?? raw.uploader ?? '',
        duration,
        thumbnail: thumbUrl(videoId, 'hqdefault'),
        options: ladder.options,
      },
      ladder,
      rawFile,
      at: Date.now(),
    }
    cache.set(videoId, probed)
    return probed
  }).finally(() => pending.delete(videoId))

  pending.set(videoId, task)
  return task
}

const GONE = /^\[(private|deleted) video\]$/i

export async function getPlaylist(listId: string): Promise<PlaylistInfo> {
  // la lista se pide "plana": solo títulos y duraciones, sin consultar cada video, y así llega en un par de segundos
  const raw = await probeSlot(() =>
    runJson<RawPlaylist>(['-J', '--flat-playlist', '--yes-playlist', '--playlist-end', String(PLAYLIST_LIMIT), playlistUrl(listId)]),
  )
  const seen = new Set<string>()
  const entries: PlaylistInfo['entries'] = []
  let unavailable = 0
  for (const e of raw.entries ?? []) {
    if (!e?.id || seen.has(e.id)) continue
    // los privados y los eliminados siguen figurando en la lista, pero sin duración y con un título de relleno
    if (GONE.test(e.title ?? '') || (e.duration == null && !e.channel && !e.uploader)) {
      unavailable++
      continue
    }
    seen.add(e.id)
    entries.push({ id: e.id, title: e.title?.trim() || e.id, channel: e.channel ?? e.uploader ?? '', duration: Math.round(e.duration ?? 0) })
  }
  if (entries.length === 0) throw new EngineError('unavailable')
  return { id: listId, title: raw.title?.trim() || 'Lista', channel: raw.channel ?? raw.uploader ?? '', entries, unavailable }
}

/** borra de disco y de memoria las consultas que ya caducaron */
export async function sweepInfo(): Promise<void> {
  const now = Date.now()
  for (const [id, p] of cache) {
    if (now - p.at < INFO_TTL) continue
    cache.delete(id)
    await fs.rm(p.rawFile, { force: true }).catch(() => undefined)
  }
}
