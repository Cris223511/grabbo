import { create } from 'zustand'

/** lo que la persona permite además de lo estrictamente necesario */
export interface Consent {
  /** recordar el formato y la calidad elegidos entre visitas */
  settings: boolean
  /** cargar el reproductor de youtube dentro de la vista previa, que conecta el navegador con youtube */
  player: boolean
}

interface ConsentState extends Consent {
  /** false mientras la persona no haya elegido nada, que es cuando se muestra el aviso */
  decided: boolean
  save: (c: Consent) => void
  acceptAll: () => void
  rejectAll: () => void
}

const KEY = 'grabbo-consent'
const NONE: Consent = { settings: false, player: false }

function read(): { decided: boolean; consent: Consent } {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const v = JSON.parse(raw) as Partial<Consent>
      return { decided: true, consent: { settings: v.settings === true, player: v.player === true } }
    }
  } catch {
    /* sin almacenamiento se vuelve a preguntar en cada visita */
  }
  return { decided: false, consent: NONE }
}

const initial = read()

export const useConsent = create<ConsentState>((set) => ({
  ...initial.consent,
  decided: initial.decided,
  save: (c) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(c))
      // al retirar el permiso se borra lo que ya estaba guardado
      if (!c.settings) localStorage.removeItem('grabbo-settings')
    } catch {
      /* la decisión rige durante la visita aunque no se pueda recordar */
    }
    set({ ...c, decided: true })
  },
  acceptAll: () => useConsent.getState().save({ settings: true, player: true }),
  rejectAll: () => useConsent.getState().save(NONE),
}))
