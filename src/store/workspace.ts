// la lista de trabajo: los videos añadidos, lo que se sabe de cada uno, y el estado de sus descargas.

import { create } from 'zustand'
import { downloadZip } from 'client-zip'
import { api, ApiFailure, saveBlob, type FailCode } from '../lib/api'
import { useSettings } from './settings'
import { isMix, parseYouTubeLink, playlistUrl, splitLinks, watchUrl, type ParsedLink } from '../../shared/youtube'
import { resolveQuality, type JobStatus, type OutputFormat, type Pick, type Quality, type VideoInfo } from '../../shared/types'

export interface Item {
  id: string
  title: string
  channel: string
  duration: number
  /** las calidades reales del video, que llegan al consultarlo */
  info: VideoInfo | null
  infoState: 'idle' | 'loading' | 'ready' | 'error'
  infoError: FailCode | null
  selected: boolean
  /** calidad fijada en esta fila, o null si sigue a la general */
  pick: Pick | null
  job: JobStatus | null
  /** lo que se pidió al empezar la descarga, para saber si sigue correspondiendo a lo elegido */
  jobPick: Pick | null
  /** el navegador ya guardó el archivo */
  saved: boolean
}

export interface Source {
  listId: string
  title: string
  channel: string
  unavailable: number
}

interface WorkspaceState {
  items: Record<string, Item>
  order: string[]
  /** la lista de reproducción de la que salió el contenido, si vino de una */
  source: Source | null
  /** lista a la que pertenece el video recién añadido, para ofrecer traerla entera. un mix necesita además el video */
  offer: { listId: string; videoId: string } | null
  adding: boolean
  /** los videos de la tanda en curso, con los que se calcula el avance general */
  batch: string[]
  add: (text: string) => Promise<FailCode | null>
  acceptOffer: () => Promise<FailCode | null>
  dismissOffer: () => void
  ensureInfo: (id: string) => void
  remove: (ids: string[]) => void
  clear: () => void
  setSelected: (ids: string[], value: boolean) => void
  setPick: (id: string, pick: Pick | null) => void
  /** lleva un video a otra posición de la lista. el orden es el que después respeta el zip */
  move: (id: string, to: number) => void
  start: () => Promise<void>
  retry: (id: string) => Promise<void>
  cancel: () => void
  save: (id: string) => void
  saveSeparately: (ids: string[]) => Promise<void>
  saveZip: (ids: string[]) => Promise<void>
}

export const ACTIVE = new Set<JobStatus['state']>(['queued', 'downloading', 'processing'])
export const isActive = (it: Item) => !!it.job && ACTIVE.has(it.job.state)

/** la calidad concreta que le toca a una fila con lo elegido ahora, o null si aún no se conoce o el formato no existe para ella */
export function targetQuality(it: Item, format: OutputFormat, globalPick: Pick): Quality | null {
  if (!it.info) return null
  return resolveQuality(it.info.options[format], it.pick ?? globalPick)
}

/** true cuando el video ya se consultó y no ofrece el formato elegido */
export const lacksFormat = (it: Item, format: OutputFormat) => !!it.info && it.info.options[format].length === 0

/** true si el trabajo de la fila ya corresponde al formato y la calidad elegidos, y por tanto no hay que repetirlo */
export function jobMatches(it: Item, format: OutputFormat, globalPick: Pick): boolean {
  const job = it.job
  if (!job || job.state === 'error' || job.state === 'canceled' || job.format !== format) return false
  const pick = it.pick ?? globalPick
  const target = targetQuality(it, format, globalPick)
  if (target && job.quality) return target.value === job.quality.value
  return it.jobPick === pick
}

const blank = (id: string, patch: Partial<Item> = {}): Item => ({
  id,
  title: id,
  channel: '',
  duration: 0,
  info: null,
  infoState: 'idle',
  infoError: null,
  selected: true,
  pick: null,
  job: null,
  jobPick: null,
  saved: false,
  ...patch,
})

const fromInfo = (info: VideoInfo): Partial<Item> => ({ title: info.title, channel: info.channel, duration: info.duration, info, infoState: 'ready', infoError: null })
const failCode = (e: unknown): FailCode => (e instanceof ApiFailure ? e.code : 'unknown')

// ---- consultas en segundo plano, de a pocas para no saturar al servidor ----
const PROBES = 3
const probeQueue: string[] = []
let probing = 0

function pumpProbes() {
  const { items } = useWorkspace.getState()
  while (probing < PROBES && probeQueue.length > 0) {
    const id = probeQueue.shift()!
    if (!items[id] || items[id].infoState === 'ready') continue
    probing++
    api
      .info(watchUrl(id))
      .then((r) => r.kind === 'video' && patchItem(id, fromInfo(r.video)))
      .catch((e) => {
        patchItem(id, { infoState: 'error', infoError: failCode(e) })
      })
      .finally(() => {
        probing--
        pumpProbes()
      })
  }
}

function patchItem(id: string, patch: Partial<Item>) {
  useWorkspace.setState((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], ...patch } } } : s))
}

// ---- descargas ----
// los archivos terminados viven en la página hasta que se guardan o se quita su fila
const files = new Map<string, { blob: Blob; name: string }>()
const running = new Map<string, AbortController>()
const wanted = new Map<string, Pick>()
const jobQueue: string[] = []
/** descargas a la vez. cada una ocupa disco en el servidor, y con más de dos se estorban */
const PARALLEL = 2
// el avance de una fila junta dos tramos: lo que el servidor trae de youtube y lo que llega al navegador
const SERVER_SHARE = 30

function patchJob(id: string, patch: Partial<JobStatus>) {
  useWorkspace.setState((s) => {
    const it = s.items[id]
    return it?.job ? { items: { ...s.items, [id]: { ...it, job: { ...it.job, ...patch } } } } : s
  })
}

function stopJob(id: string) {
  running.get(id)?.abort()
  running.delete(id)
  wanted.delete(id)
  const at = jobQueue.indexOf(id)
  if (at >= 0) jobQueue.splice(at, 1)
}

function pumpJobs() {
  while (running.size < PARALLEL && jobQueue.length > 0) {
    const id = jobQueue.shift()!
    if (useWorkspace.getState().items[id]?.job?.state === 'queued') void runJob(id)
  }
}

/** una descarga de un solo video se guarda sola al terminar, sin pedir otro clic */
let autoSave: string | null = null

async function runJob(id: string) {
  const job = useWorkspace.getState().items[id]?.job
  if (!job) return
  const ctrl = new AbortController()
  running.set(id, ctrl)
  let name = `${id}.${job.format}`
  let total: number | null = null
  let estimate = 0
  let base = SERVER_SHARE
  // la velocidad de llegada se mide por tramos, para no repintar la fila con cada trozo recibido
  let markAt = 0
  let markBytes = 0
  try {
    const blob = await api.download(
      { videoId: id, format: job.format, pick: wanted.get(id) ?? 'max' },
      ctrl.signal,
      (e) => {
        if (e.type === 'start') {
          name = e.filename
          estimate = e.quality.size ?? 0
          patchJob(id, { state: 'downloading', quality: e.quality, filename: name })
        } else if (e.type === 'progress') patchJob(id, { state: 'downloading', percent: (e.percent * SERVER_SHARE) / 100, speed: e.speed, eta: e.eta })
        else if (e.type === 'processing') patchJob(id, { state: 'processing', percent: SERVER_SHARE, speed: null, eta: null })
        else if (e.type === 'file') {
          total = e.size
          // un archivo que se arma mientras se envía no tuvo tramo previo en el servidor, y su avance es solo lo que llega
          if (e.size === null) base = 0
          markAt = performance.now()
        }
      },
      (received) => {
        const now = performance.now()
        if (now - markAt < 300) return
        const speed = ((received - markBytes) / (now - markAt)) * 1000
        markAt = now
        markBytes = received
        // cuando el archivo se arma mientras se envía no se conoce su peso exacto, y sirve el estimado
        const whole = total ?? Math.max(estimate, received)
        const share = whole > 0 ? Math.min(1, received / whole) : 0
        patchJob(id, {
          state: 'downloading',
          percent: Math.min(99.5, base + share * (100 - base)),
          speed,
          eta: speed > 0 && whole > received ? Math.round((whole - received) / speed) : null,
        })
      },
    )
    if (running.get(id) !== ctrl) return
    files.set(id, { blob, name })
    patchJob(id, { state: 'done', percent: 100, speed: null, eta: null, size: blob.size, filename: name })
    if (autoSave === id) {
      autoSave = null
      useWorkspace.getState().save(id)
    }
  } catch (e) {
    // si la descarga se cortó a propósito, quien la cortó ya dejó la fila como corresponde
    if (running.get(id) !== ctrl) return
    if (autoSave === id) autoSave = null
    patchJob(id, { state: 'error', error: failCode(e) === 'offline' ? 'network' : (failCode(e) as JobStatus['error']), detail: e instanceof ApiFailure ? e.detail || null : null, speed: null, eta: null })
  } finally {
    if (running.get(id) === ctrl) running.delete(id)
    pumpJobs()
  }
}

/** nombres dentro del zip: numerados cuando vienen de una lista, y sin repetidos */
function zipNames(names: string[], numbered: boolean): string[] {
  const digits = String(names.length).length
  const seen = new Map<string, number>()
  return names.map((name, i) => {
    const full = numbered ? `${String(i + 1).padStart(digits, '0')} - ${name}` : name
    const times = (seen.get(full) ?? 0) + 1
    seen.set(full, times)
    if (times === 1) return full
    const dot = full.lastIndexOf('.')
    return `${full.slice(0, dot)} (${times})${full.slice(dot)}`
  })
}

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  items: {},
  order: [],
  source: null,
  offer: null,
  adding: false,
  batch: [],

  add: async (text) => {
    const links = splitLinks(text)
      .map(parseYouTubeLink)
      .filter((l): l is ParsedLink => l !== null)
    if (links.length === 0) return 'invalid'
    set({ adding: true })
    try {
      // varios enlaces de video entran de inmediato a la lista y se consultan después, cada uno en su fila
      if (links.length > 1 && links.every((l) => l.kind === 'video')) {
        addEntries(links.map((l) => blank((l as { videoId: string }).videoId)))
        return null
      }
      let lastError: FailCode | null = null
      for (const link of links) {
        try {
          const result = await api.info(link.kind === 'video' ? watchUrl(link.videoId) : playlistUrl(link.listId, link.seed))
          if (result.kind === 'video') {
            addEntries([blank(result.video.id, fromInfo(result.video))])
            // la lista sale del enlace que se pegó, porque al servidor solo se le pregunta por el video
            const listId = link.kind === 'video' ? link.listId : null
            set({ offer: links.length === 1 && listId ? { listId, videoId: result.video.id } : null })
          } else {
            const p = result.playlist
            addEntries(p.entries.map((e) => blank(e.id, { title: e.title, channel: e.channel, duration: e.duration })))
            if (get().source === null) set({ source: { listId: p.id, title: p.title, channel: p.channel, unavailable: p.unavailable }, offer: null })
          }
        } catch (e) {
          lastError = failCode(e)
        }
      }
      return lastError
    } finally {
      set({ adding: false })
    }
  },

  acceptOffer: async () => {
    const offer = get().offer
    if (!offer) return null
    set({ offer: null })
    return get().add(playlistUrl(offer.listId, isMix(offer.listId) ? offer.videoId : undefined))
  },
  dismissOffer: () => set({ offer: null }),

  ensureInfo: (id) => {
    const it = get().items[id]
    if (!it || it.infoState !== 'idle') return
    patchItem(id, { infoState: 'loading' })
    probeQueue.push(id)
    pumpProbes()
  },

  remove: (ids) => {
    const { items, order, batch } = get()
    const gone = new Set(ids)
    const next = { ...items }
    for (const id of ids) {
      stopJob(id)
      files.delete(id)
      delete next[id]
    }
    const left = order.filter((id) => !gone.has(id))
    set({ items: next, order: left, batch: batch.filter((id) => !gone.has(id)), ...(left.length === 0 ? { source: null, offer: null } : {}) })
  },

  clear: () => get().remove(get().order),

  setSelected: (ids, value) =>
    set((s) => {
      const next = { ...s.items }
      for (const id of ids) if (next[id]) next[id] = { ...next[id], selected: value }
      return { items: next }
    }),

  setPick: (id, pick) => patchItem(id, { pick }),

  move: (id, to) => {
    const order = [...get().order]
    const from = order.indexOf(id)
    const target = Math.max(0, Math.min(order.length - 1, to))
    if (from < 0 || from === target) return
    order.splice(from, 1)
    order.splice(target, 0, id)
    set({ order })
  },

  start: async () => {
    const { format, pick } = useSettings.getState()
    const { items, order } = get()
    const todo = order.filter((id) => {
      const it = items[id]
      return it.selected && it.infoState !== 'error' && !lacksFormat(it, format) && !isActive(it) && !jobMatches(it, format, pick)
    })
    if (todo.length === 0) return
    set({ batch: todo })
    autoSave = todo.length === 1 ? todo[0] : null
    await submit(todo, format, pick)
  },

  retry: async (id) => {
    const { format, pick } = useSettings.getState()
    const it = get().items[id]
    if (!it) return
    // una fila que falló al consultarse se vuelve a consultar antes de descargar
    if (it.infoState === 'error') patchItem(id, { infoState: 'idle', infoError: null })
    set((s) => ({ batch: s.batch.includes(id) ? s.batch : [...s.batch, id] }))
    await submit([id], format, pick)
  },

  cancel: () => {
    const { items, order } = get()
    autoSave = null
    const next = { ...items }
    for (const id of order) {
      const it = next[id]
      if (!isActive(it)) continue
      stopJob(id)
      next[id] = { ...it, job: null, jobPick: null }
    }
    set({ items: next, batch: [] })
  },

  save: (id) => {
    const file = files.get(id)
    if (!file || get().items[id]?.job?.state !== 'done') return
    saveBlob(file.blob, file.name)
    patchItem(id, { saved: true })
  },

  saveSeparately: async (ids) => {
    for (const id of ids) {
      get().save(id)
      // una pausa entre archivos, porque el navegador descarta las descargas que llegan todas en el mismo instante
      await new Promise((r) => setTimeout(r, 900))
    }
  },

  saveZip: async (ids) => {
    const { source } = get()
    const ready = ids.filter((id) => files.has(id) && get().items[id]?.job?.state === 'done')
    if (ready.length === 0) return
    const names = zipNames(ready.map((id) => files.get(id)!.name), source !== null)
    // los archivos ya vienen comprimidos, así que el zip solo los agrupa y se arma en un momento
    const zip = await downloadZip(ready.map((id, i) => ({ name: names[i], input: files.get(id)!.blob, lastModified: new Date() }))).blob()
    saveBlob(zip, `${(source?.title ?? 'Grabbo').replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Grabbo'}.zip`)
    set((s) => {
      const next = { ...s.items }
      for (const id of ready) if (next[id]) next[id] = { ...next[id], saved: true }
      return { items: next }
    })
  },
}))

function addEntries(entries: Item[]) {
  useWorkspace.setState((s) => {
    const items = { ...s.items }
    const order = [...s.order]
    for (const e of entries) {
      if (items[e.id]) {
        // si ya estaba en la lista solo se completa lo que faltaba saber
        if (e.info && !items[e.id].info) items[e.id] = { ...items[e.id], ...fromInfo(e.info) }
        continue
      }
      items[e.id] = e
      order.push(e.id)
    }
    return { items, order }
  })
}

async function submit(ids: string[], format: OutputFormat, globalPick: Pick) {
  for (const id of ids) {
    const it = useWorkspace.getState().items[id]
    if (!it) continue
    const pick = it.pick ?? globalPick
    // la descarga anterior de la fila, en otro formato o calidad, ya no hace falta
    stopJob(id)
    files.delete(id)
    // se pide la calidad ya resuelta cuando se conoce, y si no el servidor la resuelve con la misma regla
    const target = targetQuality(it, format, globalPick)
    wanted.set(id, target ? target.value : pick)
    patchItem(id, {
      job: { videoId: id, state: 'queued', format, quality: target, percent: 0, speed: null, eta: null, size: null, filename: null, error: null, detail: null },
      jobPick: pick,
      saved: false,
    })
    jobQueue.push(id)
  }
  pumpJobs()
}
