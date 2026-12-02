// consulta a youtube qué es un enlace: los datos de un video con su escalera de calidades, o el contenido
// de una lista. las respuestas se guardan un rato para no repetir la consulta al descargar.

import fs from 'node:fs/promises'
import path from 'node:path'
import { DISK_BUDGET, INFO_DIR, INFO_TTL, MAX_PROBES, MIX_LIMIT, PLAYLIST_LIMIT, SOUND_ROOM, YTDLP_UNPACK } from './config.js'
import { buildLadder, planKey, type Ladder, type Plan, type RawFormat } from './ladder.js'
import { ServerError, runJson } from './ytdlp.js'
import { mixUrl, playlistUrl, thumbUrl, watchUrl } from '../shared/youtube.js'
import { isVideoFormat, OUTPUT_FORMATS, type PlaylistInfo, type VideoInfo } from '../shared/types.js'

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

/**
 * disco que hace falta para preparar una calidad. whole es dejar el archivo terminado antes de enviarlo, que
 * obliga a que convivan lo bajado y el resultado. piped es la alternativa de los videos con pistas separadas:
 * la imagen pasa de largo sin guardarse y solo ocupa lugar el sonido
 */
export function diskNeed(plan: Plan): { whole: number; piped: number | null } {
  const down = plan.download ?? 0
  if (isVideoFormat(plan.format)) return { whole: down * 2 + YTDLP_UNPACK, piped: plan.tracks ? YTDLP_UNPACK + SOUND_ROOM : null }
  const out = plan.recodeKbps || !plan.quality.native ? (plan.quality.size ?? down) : down
  return { whole: down + out + YTDLP_UNPACK, piped: null }
}

/** quita de la escalera lo que no cabe en el disco del servidor, y cuenta si hubo que quitar algo */
function trim(ladder: Ladder): boolean {
  let trimmed = false
  for (const format of OUTPUT_FORMATS) {
    ladder.options[format] = ladder.options[format].filter((q) => {
      const key = planKey(format, q.value)
      const plan = ladder.plans.get(key)
      const need = plan && diskNeed(plan)
      if (need && Math.min(need.whole, need.piped ?? Infinity) <= DISK_BUDGET) return true
      ladder.plans.delete(key)
      trimmed = true
      return false
    })
  }
  return trimmed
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
const KEEP = 24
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
    if (raw.is_live || raw.live_status === 'is_live' || raw.live_status === 'is_upcoming') throw new ServerError('live')
    const duration = Math.round(raw.duration ?? 0)
    const ladder = buildLadder(raw.formats ?? [], duration)
    const trimmed = trim(ladder)
    if (ladder.plans.size === 0) throw new ServerError(trimmed ? 'limit' : 'noFormat')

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
        trimmed,
      },
      ladder,
      rawFile,
      at: Date.now(),
    }
    cache.set(videoId, probed)
    // el disco del servidor es poco, así que solo se conservan las consultas más recientes
    for (const [id, old] of cache) {
      if (cache.size <= KEEP && Date.now() - old.at < INFO_TTL) break
      cache.delete(id)
      void fs.rm(old.rawFile, { force: true }).catch(() => undefined)
    }
    return probed
  }).finally(() => pending.delete(videoId))

  pending.set(videoId, task)
  return task
}

const GONE = /^\[(private|deleted) video\]$/i

/** seed llega solo con los mix, que youtube abre junto a un video y no desde la dirección de lista */
export async function getPlaylist(listId: string, seed?: string): Promise<PlaylistInfo> {
  const source = seed ? mixUrl(listId, seed) : playlistUrl(listId)
  const limit = seed ? MIX_LIMIT : PLAYLIST_LIMIT
  // la lista se pide "plana": solo títulos y duraciones, sin consultar cada video, y así llega en un par de segundos
  const raw = await probeSlot(() => runJson<RawPlaylist>(['-J', '--flat-playlist', '--yes-playlist', '--playlist-end', String(limit), source]))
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
  if (entries.length === 0) throw new ServerError('unavailable')
  return { id: listId, title: raw.title?.trim() || 'Lista', channel: raw.channel ?? raw.uploader ?? '', entries, unavailable }
}
