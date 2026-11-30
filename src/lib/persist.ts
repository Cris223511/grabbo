// la lista de trabajo se conserva en el navegador para no perderla al recargar. se guarda lo justo
// para reconstruirla: qué videos hay, qué se eligió en cada uno y qué trabajo tenían en el motor.

import { api } from './api'
import { useSettings } from '../store/settings'
import { isActive, resumePolling, useWorkspace, type Item, type Source } from '../store/workspace'
import { isOutputFormat, isPick, type JobStatus, type OutputFormat, type Pick as QualityPick } from '../../shared/types'
import { parseYouTubeLink } from '../../shared/youtube'

const KEY = 'grabbo-session'

interface Saved {
  source: Source | null
  /** el formato y la calidad con los que se estaba trabajando, que forman parte de la lista y vuelven con ella */
  format?: OutputFormat
  pick?: QualityPick
  items: Pick<Item, 'id' | 'title' | 'channel' | 'duration' | 'selected' | 'pick' | 'job' | 'jobPick' | 'saved'>[]
}

export function restoreSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    if (!saved || !Array.isArray(saved.items)) return
    const items: Record<string, Item> = {}
    const order: string[] = []
    for (const s of saved.items) {
      // lo guardado pudo quedar a medias o ser de otra versión, así que solo entra lo que tiene sentido
      if (typeof s?.id !== 'string' || parseYouTubeLink(s.id)?.kind !== 'video' || items[s.id]) continue
      const keepJob = !!s.job && typeof s.job.id === 'string' && s.job.id !== '' && s.job.state !== 'error'
      items[s.id] = {
        id: s.id,
        title: typeof s.title === 'string' ? s.title : s.id,
        channel: typeof s.channel === 'string' ? s.channel : '',
        duration: Number(s.duration) || 0,
        // las calidades se vuelven a consultar, porque los enlaces de youtube caducan
        info: null,
        infoState: 'idle',
        infoError: null,
        selected: s.selected !== false,
        pick: isPick(s.pick) ? s.pick : null,
        // un trabajo que quedó con error no se arrastra a la nueva visita
        job: keepJob ? s.job : null,
        jobPick: keepJob && isPick(s.jobPick) ? s.jobPick : null,
        saved: keepJob && s.saved === true,
      }
      order.push(s.id)
    }
    if (order.length === 0) return
    useWorkspace.setState({ items, order, source: saved.source ?? null })
    if (isOutputFormat(saved.format) && isPick(saved.pick)) useSettings.setState({ format: saved.format, pick: saved.pick })
    void confirmJobs()
  } catch {
    /* si lo guardado no se entiende, se empieza de cero */
  }
}

/** los trabajos recordados se confirman con el motor, y los que ya no conoce (porque se reinició) se descartan */
async function confirmJobs() {
  const { items, order } = useWorkspace.getState()
  const ids = order.map((id) => items[id].job?.id).filter((id): id is string => !!id)
  if (ids.length === 0) return
  const known = new Map<string, JobStatus>()
  try {
    for (let i = 0; i < ids.length; i += 100) {
      for (const j of (await api.jobs(ids.slice(i, i + 100))).jobs) known.set(j.id, j)
    }
  } catch {
    /* con el motor apagado no queda ningún trabajo que recuperar */
  }
  useWorkspace.setState((s) => {
    const next = { ...s.items }
    for (const id of s.order) {
      const job = next[id].job
      if (!job) continue
      const fresh = known.get(job.id)
      next[id] = fresh && fresh.state !== 'error' ? { ...next[id], job: fresh } : { ...next[id], job: null, jobPick: null, saved: false }
    }
    return { items: next }
  })
  const now = useWorkspace.getState()
  const running = now.order.filter((id) => isActive(now.items[id]))
  if (running.length > 0) {
    useWorkspace.setState({ batch: running })
    resumePolling()
  }
}

let timer = 0

export function startPersisting() {
  // el avance cambia varias veces por segundo, y no hace falta escribir en disco a ese ritmo
  const later = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      try {
        const now = useWorkspace.getState()
        if (now.order.length === 0) {
          localStorage.removeItem(KEY)
          return
        }
        const { format, pick } = useSettings.getState()
        const saved: Saved = {
          source: now.source,
          format,
          pick,
          items: now.order.map((id) => {
            const { title, channel, duration, selected, pick, job, jobPick, saved } = now.items[id]
            return { id, title, channel, duration, selected, pick, job, jobPick, saved }
          }),
        }
        localStorage.setItem(KEY, JSON.stringify(saved))
      } catch {
        /* sin espacio o sin permiso, la lista simplemente no se recuerda */
      }
    }, 600)
  }
  useWorkspace.subscribe((s, before) => {
    if (s.items !== before.items || s.order !== before.order || s.source !== before.source) later()
  })
  useSettings.subscribe((s, before) => {
    if (s.format !== before.format || s.pick !== before.pick) later()
  })
}
