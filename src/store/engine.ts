import { create } from 'zustand'
import { api } from '../lib/api'
import type { Health } from '../../shared/types'

interface EngineState {
  /** checking solo dura el primer intento, para no anunciar "apagado" antes de saberlo */
  status: 'checking' | 'online' | 'offline'
  health: Health | null
  /** la ventana que explica cómo encender el motor */
  helpOpen: boolean
  check: () => Promise<boolean>
  openHelp: () => void
  closeHelp: () => void
}

export const useEngine = create<EngineState>((set) => ({
  status: 'checking',
  health: null,
  helpOpen: false,
  check: async () => {
    try {
      const health = await api.health()
      set({ status: 'online', health })
      return true
    } catch {
      set({ status: 'offline', health: null })
      return false
    }
  },
  openHelp: () => set({ helpOpen: true }),
  closeHelp: () => set({ helpOpen: false }),
}))

let started = false

/** pregunta por el motor cada pocos segundos: seguido mientras está apagado, para notar enseguida que lo encendieron */
export function startEngineWatch() {
  if (started) return
  started = true
  const loop = async () => {
    const hidden = document.visibilityState === 'hidden'
    const online = hidden ? useEngine.getState().status === 'online' : await useEngine.getState().check()
    window.setTimeout(loop, online ? 15_000 : 3_000)
  }
  void loop()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void useEngine.getState().check()
  })
}
