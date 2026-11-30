import { create } from 'zustand'

export type Theme = 'light' | 'dark'
export type Lang = 'es' | 'en'

function readTheme(): Theme {
  try {
    const t = localStorage.getItem('grabbo-theme')
    if (t === 'light' || t === 'dark') return t
  } catch {
    /* sin almacenamiento se usa el tema claro */
  }
  return 'light'
}

function readLang(): Lang {
  try {
    const l = localStorage.getItem('grabbo-lang')
    if (l === 'es' || l === 'en') return l
  } catch {
    /* igual que arriba */
  }
  // la página arranca en español, y el inglés se elige con el selector de la cabecera
  return 'es'
}

interface UiState {
  theme: Theme
  lang: Lang
  setTheme: (t: Theme) => void
  setLang: (l: Lang) => void
}

export const useUi = create<UiState>((set) => ({
  theme: readTheme(),
  lang: readLang(),
  setTheme: (theme) => {
    const root = document.documentElement
    root.classList.add('theme-fade')
    window.setTimeout(() => root.classList.remove('theme-fade'), 500)
    root.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('grabbo-theme', theme)
    } catch {
      /* no pasa nada si no se puede recordar */
    }
    set({ theme })
  },
  setLang: (lang) => {
    document.documentElement.lang = lang
    try {
      localStorage.setItem('grabbo-lang', lang)
    } catch {
      /* igual que arriba */
    }
    set({ lang })
  },
}))
