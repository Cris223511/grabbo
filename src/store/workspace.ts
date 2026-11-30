// la lista de trabajo: los videos añadidos, lo que se sabe de cada uno, y el estado de sus descargas en el motor.

import { create } from 'zustand'
import { api, ApiFailure, saveUrl, type FailCode } from '../lib/api'
import { useEngine } from './engine'
import { useSettings } from './settings'
import { parseYouTubeLink, playlistUrl, splitLinks, watchUrl, type ParsedLink } from '../../shared/youtube'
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
  /** lo que se pidió al crear el trabajo, para saber si sigue correspondiendo a lo elegido */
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
  /** lista a la que pertenece el video recién añadido, para ofrecer traerla entera */
  offer: string | null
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
  start: () => Promise<void>
  retry: (id: string) => Promise<void>
  cancel: () => void
  save: (id: string) => void
  saveSeparately: (ids: string[]) => Promise<void>
  saveZip: (ids: string[]) => void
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

// ---- consultas en segundo plano, de a pocas para no saturar al motor ----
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
        const code = failCode(e)
        // con el motor apagado la fila queda pendiente y se vuelve a intentar cuando regrese
        patchItem(id, code === 'offline' ? { infoState: 'idle' } : { infoState: 'error', infoError: code })
        if (code === 'offline') void useEngine.getState().check()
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

// ---- seguimiento de los trabajos ----
let pollTimer = 0

function schedulePoll(delay = 700) {
  if (pollTimer) return
  pollTimer = window.setTimeout(async () => {
    pollTimer = 0
    const { items, order } = useWorkspace.getState()
    const watching = order.filter((id) => isActive(items[id]))
    if (watching.length === 0) return
    try {
      const found = new Map<string, JobStatus>()
      // de a cien para que la dirección no crezca sin límite con listas largas
      for (let i = 0; i < watching.length; i += 100) {
        const ids = watching.slice(i, i + 100).map((id) => items[id].job!.id)
        for (const j of (await api.jobs(ids)).jobs) found.set(j.id, j)
      }
      useWorkspace.setState((s) => {
        const next = { ...s.items }
        for (const id of watching) {
          const it = next[id]
          if (!it?.job) continue
          // si el motor ya no conoce el trabajo es que se reinició, y la descarga se da por perdida
          const fresh = found.get(it.job.id) ?? { ...it.job, state: 'error' as const, error: 'expired' as const }
          next[id] = { ...it, job: fresh }
        }
        return { items: next }
      })
      afterPoll()
    } catch {
      void useEngine.getState().check()
    }
    schedulePoll()
  }, delay)
}

/** una descarga de un solo video se guarda sola al terminar, sin pedir otro clic */
let autoSave: string | null = null
function afterPoll() {
  const s = useWorkspace.getState()
  if (!autoSave) return
  const it = s.items[autoSave]
  if (!it?.job || isActive(it)) return
  const id = autoSave
  autoSave = null
  if (it.job.state === 'done') s.save(id)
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
          const result = await api.info(link.kind === 'video' ? watchUrl(link.videoId) : playlistUrl(link.listId))
          if (result.kind === 'video') {
            addEntries([blank(result.video.id, fromInfo(result.video))])
            set({ offer: links.length === 1 && result.listId ? result.listId : null })
          } else {
            const p = result.playlist
            addEntries(p.entries.map((e) => blank(e.id, { title: e.title, channel: e.channel, duration: e.duration })))
            if (get().source === null) set({ source: { listId: p.id, title: p.title, channel: p.channel, unavailable: p.unavailable }, offer: null })
          }
        } catch (e) {
          lastError = failCode(e)
          if (lastError === 'offline') break
        }
      }
      return lastError
    } finally {
      set({ adding: false })
    }
  },

  acceptOffer: async () => {
    const listId = get().offer
    if (!listId) return null
    set({ offer: null })
    return get().add(playlistUrl(listId))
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
      if (next[id]?.job?.id) void api.cancel(next[id].job!.id)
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
      void api.cancel(it.job!.id)
      next[id] = { ...it, job: null, jobPick: null }
    }
    set({ items: next, batch: [] })
  },

  save: (id) => {
    const it = get().items[id]
    if (it?.job?.state !== 'done') return
    saveUrl(api.fileUrl(it.job.id))
    patchItem(id, { saved: true })
  },

  saveSeparately: async (ids) => {
    for (const id of ids) {
      get().save(id)
      // una pausa entre archivos, porque el navegador descarta las descargas que llegan todas en el mismo instante
      await new Promise((r) => setTimeout(r, 900))
    }
  },

  saveZip: (ids) => {
    const { items, source } = get()
    const jobs = ids.filter((id) => items[id]?.job?.state === 'done').map((id) => items[id].job!.id)
    if (jobs.length === 0) return
    saveUrl(api.zipUrl(jobs, source?.title ?? 'Grabbo', source !== null))
    set((s) => {
      const next = { ...s.items }
      for (const id of ids) if (next[id]?.job?.state === 'done') next[id] = { ...next[id], saved: true }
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
    // el trabajo anterior de la fila, en otro formato o calidad, ya no hace falta
    if (it.job?.id) void api.cancel(it.job.id)
    try {
      // se envía la calidad ya resuelta cuando se conoce, y si no el motor la resuelve con la misma regla
      const target = targetQuality(it, format, globalPick)
      const job = await api.createJob({ videoId: id, format, pick: target ? target.value : pick })
      patchItem(id, { job, jobPick: pick, saved: false })
    } catch (e) {
      const code = failCode(e)
      if (code === 'offline') {
        void useEngine.getState().check()
        useEngine.getState().openHelp()
        break
      }
      // el motor rechazó el pedido, y la fila lo muestra igual que cualquier otra descarga fallida
      patchItem(id, {
        job: { id: '', videoId: id, state: 'error', format, quality: null, percent: 0, speed: null, eta: null, size: null, filename: null, error: code, detail: null },
        jobPick: pick,
      })
    }
    schedulePoll(300)
  }
}

/** vuelve a mirar los trabajos pendientes, por ejemplo al recuperar la sesión guardada */
export const resumePolling = () => schedulePoll(100)
