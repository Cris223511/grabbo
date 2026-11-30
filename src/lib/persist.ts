// la lista de trabajo se conserva en el navegador para no perderla al recargar. se guarda lo justo
// para reconstruirla: qué videos hay y qué se eligió en cada uno. los archivos ya descargados no se
// guardan, porque viven en la memoria de la página y se van con ella.

import { useSettings } from '../store/settings'
import { useWorkspace, type Item, type Source } from '../store/workspace'
import { isOutputFormat, isPick, type OutputFormat, type Pick as QualityPick } from '../../shared/types'
import { parseYouTubeLink } from '../../shared/youtube'

const KEY = 'grabbo-session'

interface Saved {
  source: Source | null
  /** el formato y la calidad con los que se estaba trabajando, que forman parte de la lista y vuelven con ella */
  format?: OutputFormat
  pick?: QualityPick
  items: Pick<Item, 'id' | 'title' | 'channel' | 'duration' | 'selected' | 'pick'>[]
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
        job: null,
        jobPick: null,
        saved: false,
      }
      order.push(s.id)
    }
    if (order.length === 0) return
    useWorkspace.setState({ items, order, source: saved.source ?? null })
    if (isOutputFormat(saved.format) && isPick(saved.pick)) useSettings.setState({ format: saved.format, pick: saved.pick })
  } catch {
    /* si lo guardado no se entiende, se empieza de cero */
  }
}

let timer = 0

export function startPersisting() {
  // varios cambios seguidos se juntan en una sola escritura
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
            const { title, channel, duration, selected, pick } = now.items[id]
            return { id, title, channel, duration, selected, pick }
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
