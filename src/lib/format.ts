// formato de pesos, duraciones y calidades para mostrarlos con el idioma activo

export function formatBytes(n: number, locale: string): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2
  return `${v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${units[i]}`
}

/** duración como la muestra youtube: 3:05 o 1:41:39 */
export function formatDuration(seconds: number): string {
  if (!seconds) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** tiempo restante en pocas palabras: 45 s, 3 min, 1 h 20 min */
export function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`
  return `${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min`
}

const TAGS: Record<number, string> = { 4320: '8K', 2160: '4K', 1440: '2K', 1080: 'Full HD', 720: 'HD' }
const CODECS: Record<string, string> = { h264: 'H.264', vp9: 'VP9', av1: 'AV1' }

/** el nombre comercial de una resolución, cuando lo tiene */
export const resolutionTag = (value: number): string | undefined => TAGS[value]
export const codecName = (codec: string | undefined): string | undefined => (codec ? CODECS[codec] : undefined)
