// ajustes del servidor. el mismo código corre en vercel y en el equipo de quien desarrolla,
// y lo poco que cambia entre los dos sitios se decide aquí.

import os from 'node:os'
import path from 'node:path'

/** vercel avisa de que el código corre en sus funciones con esta variable */
export const ON_VERCEL = !!process.env.VERCEL

const MB = 1024 * 1024

/** en vercel solo se puede escribir en la carpeta temporal, y fuera de ahí los programas viven junto al proyecto */
export const BIN_DIR = ON_VERCEL ? path.join(os.tmpdir(), 'grabbo-bin') : path.join(process.cwd(), 'server', 'bin')

/** carpeta temporal donde se arma cada archivo antes de enviarlo al navegador */
export const WORK_DIR = path.join(os.tmpdir(), 'grabbo')
export const INFO_DIR = path.join(WORK_DIR, 'info')
export const JOBS_DIR = path.join(WORK_DIR, 'jobs')

/**
 * espacio de disco que las descargas en curso pueden ocupar entre todas. una función de vercel dispone
 * de 525 MB medidos, y de ahí hay que descontar los 40 del ejecutable de yt-dlp y un margen
 */
export const DISK_BUDGET = (Number(process.env.GRABBO_DISK_MB) || (ON_VERCEL ? 460 : 20_000)) * MB

/** el ejecutable de yt-dlp para linux se desempaqueta en la carpeta temporal cada vez que arranca, y ocupa esto mientras corre */
export const YTDLP_UNPACK = ON_VERCEL ? 90 * MB : 0

/** lugar que se aparta para la pista de sonido cuando la imagen se envía sin pasar por el disco */
export const SOUND_ROOM = 60 * MB

/** vercel corta la función a los 300 segundos, así que la descarga se abandona un poco antes para poder avisar */
export const TIME_LIMIT = ON_VERCEL ? 285_000 : 6 * 60 * 60_000

/** si el navegador pasa este tiempo sin recibir nada, la descarga se da por abandonada */
export const STALL_LIMIT = 40_000

/** consultas a youtube que corren a la vez dentro de una misma instancia */
export const MAX_PROBES = 4

/** los enlaces directos que entrega youtube caducan, así que una consulta guardada se reutiliza solo un rato */
export const INFO_TTL = 20 * 60_000
export const PLAYLIST_LIMIT = 1000
/** un mix no se acaba nunca, youtube le sigue sumando videos parecidos mientras se le pidan */
export const MIX_LIMIT = 50

/**
 * en vercel las consultas salen por warp, porque youtube rechaza las ip de los centros de datos. en un equipo
 * propio no hace falta, ya que la conexión de casa pasa sin problemas. GRABBO_WARP=0 lo apaga y GRABBO_WARP=1
 * lo fuerza, aunque el túnel solo funciona en linux de 64 bits
 */
export const USE_WARP = process.env.GRABBO_WARP ? process.env.GRABBO_WARP === '1' : ON_VERCEL

/**
 * cookies de una sesión de youtube en formato netscape y codificadas en base64. son el plan b para quien apague
 * warp, y no se envían cuando el túnel está abierto
 */
export const COOKIES_B64 = process.env.YT_COOKIES?.trim() || null
export const COOKIES_FILE = path.join(os.tmpdir(), 'grabbo-cookies.txt')

/** el servidor solo atiende a su propia página, a la de desarrollo y a las que se añadan con GRABBO_ORIGINS */
const EXTRA_ORIGINS = (process.env.GRABBO_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean)

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

export function isAllowedOrigin(origin: string, host: string): boolean {
  return origin === `https://${host}` || origin === `http://${host}` || LOCAL_ORIGIN.test(origin) || EXTRA_ORIGINS.includes(origin)
}
