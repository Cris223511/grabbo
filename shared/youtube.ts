// lectura de enlaces de youtube. la usan tanto la página como el servidor, así los dos entienden
// exactamente lo mismo cuando alguien pega un enlace de compartir, uno del navegador o solo el identificador.

export type ParsedLink =
  | { kind: 'video'; videoId: string; listId: string | null }
  | { kind: 'playlist'; listId: string }

const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'gaming.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
])

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/
// rutas donde el identificador del video va justo después del primer tramo
const ID_PATHS = new Set(['shorts', 'live', 'embed', 'v', 'e'])

/**
 * las listas que youtube arma solas (mixes, radios, la cola de reproducción) no tienen un contenido fijo,
 * así que no se tratan como listas descargables y solo se toma el video del enlace
 */
function usableList(id: string | null): string | null {
  if (!id || !LIST_ID.test(id)) return null
  if (/^(RD|UL|TL)/.test(id) || id === 'WL' || id === 'LL') return null
  return id
}

/** devuelve qué video o lista señala el texto, o null si no es un enlace de youtube reconocible */
export function parseYouTubeLink(input: string): ParsedLink | null {
  const text = input.trim()
  if (!text || text.length > 2048) return null
  if (VIDEO_ID.test(text)) return { kind: 'video', videoId: text, listId: null }

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase()
  if (!HOSTS.has(host)) return null

  const parts = url.pathname.split('/').filter(Boolean)
  const listId = usableList(url.searchParams.get('list'))
  let videoId: string | null = null

  if (host.endsWith('youtu.be')) videoId = parts[0] ?? null
  else if (parts[0] === 'watch') videoId = url.searchParams.get('v')
  else if (ID_PATHS.has(parts[0] ?? '')) videoId = parts[1] ?? null
  // los enlaces de reenvío llevan la dirección real dentro de un parámetro
  else if (parts[0] === 'attribution_link' || parts[0] === 'redirect') {
    const inner = url.searchParams.get('u') ?? url.searchParams.get('q')
    if (inner) return parseYouTubeLink(inner.startsWith('/') ? `https://www.youtube.com${inner}` : inner)
  }

  if (videoId && VIDEO_ID.test(videoId)) return { kind: 'video', videoId, listId }
  if (listId) return { kind: 'playlist', listId }
  return null
}

/** separa un texto pegado en los enlaces que contiene, uno por línea o separados por espacios */
export function splitLinks(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`
export const playlistUrl = (listId: string) => `https://www.youtube.com/playlist?list=${listId}`
/** mqdefault es la miniatura pequeña sin franjas negras, y hq720 la grande, que no todos los videos tienen */
export const thumbUrl = (videoId: string, name: 'mqdefault' | 'hqdefault' | 'hq720' = 'mqdefault') => `https://i.ytimg.com/vi/${videoId}/${name}.jpg`
