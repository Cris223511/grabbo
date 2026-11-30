import { create } from 'zustand'

interface ModalsState {
  cookies: boolean
  add: boolean
  /** el video que se está mirando en la vista previa */
  preview: string | null
  set: (patch: Partial<Pick<ModalsState, 'cookies' | 'add' | 'preview'>>) => void
}

export const useModals = create<ModalsState>((set) => ({
  cookies: false,
  add: false,
  preview: null,
  set: (patch) => set(patch),
}))
