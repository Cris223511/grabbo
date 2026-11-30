import { create } from 'zustand'
import { useConsent } from './consent'
import { isOutputFormat, isPick, isVideoFormat, type OutputFormat, type Pick } from '../../shared/types'

interface SettingsState {
  /** formato de salida que se aplica a toda la lista */
  format: OutputFormat
  /** calidad general. cada fila puede fijar la suya por encima de esta */
  pick: Pick
  setFormat: (f: OutputFormat) => void
  setPick: (p: Pick) => void
}

const KEY = 'grabbo-settings'

function read(): { format: OutputFormat; pick: Pick } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { format?: unknown; pick?: unknown } | null
    if (v && isOutputFormat(v.format) && isPick(v.pick)) return { format: v.format, pick: v.pick }
  } catch {
    /* sin almacenamiento se parte de lo habitual */
  }
  return { format: 'mp4', pick: 'max' }
}

function remember(s: { format: OutputFormat; pick: Pick }) {
  if (!useConsent.getState().settings) return
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* no pasa nada si no se puede recordar */
  }
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...read(),
  setFormat: (format) => {
    // una resolución no significa nada en audio ni unos kbps en video, así que al cruzar de un tipo al otro se vuelve a "la mejor"
    const crossed = isVideoFormat(format) !== isVideoFormat(get().format)
    const pick = typeof get().pick === 'number' && (crossed || !isVideoFormat(format)) ? 'max' : get().pick
    set({ format, pick })
    remember({ format, pick })
  },
  setPick: (pick) => {
    set({ pick })
    remember({ format: get().format, pick })
  },
}))

// si el permiso llega después de haber elegido, lo elegido se guarda en ese momento
useConsent.subscribe((now, before) => {
  if (now.settings && !before.settings) remember({ format: useSettings.getState().format, pick: useSettings.getState().pick })
})
