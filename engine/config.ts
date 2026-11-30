// ajustes del motor. casi todo tiene un valor razonable y lo poco que cambia se lee de variables de entorno.

import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const HOST = '127.0.0.1'
export const PORT = Number(process.env.GRABBO_PORT) || 8787

/** raíz del proyecto, un nivel por encima de esta carpeta */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const BIN_DIR = path.join(ROOT, 'engine', 'bin')
export const DIST_DIR = path.join(ROOT, 'dist')

/** carpeta temporal donde viven las descargas hasta que el navegador las guarda */
export const WORK_DIR = path.join(os.tmpdir(), 'grabbo')
export const INFO_DIR = path.join(WORK_DIR, 'info')
export const JOBS_DIR = path.join(WORK_DIR, 'jobs')

/** descargas y consultas que corren a la vez. más de esto y youtube empieza a frenar las conexiones */
export const MAX_DOWNLOADS = 3
export const MAX_PROBES = 4

const MINUTE = 60_000
/** los enlaces directos que entrega youtube caducan, así que una consulta guardada se reutiliza solo un rato */
export const INFO_TTL = 20 * MINUTE
/** un archivo terminado espera este tiempo a que lo guarden y después se borra */
export const JOB_TTL = 120 * MINUTE
export const PLAYLIST_LIMIT = 1000

/** navegador del que yt-dlp puede tomar la sesión de youtube cuando un video la exige (chrome, edge, firefox...) */
export const COOKIES_FROM_BROWSER = process.env.GRABBO_COOKIES_FROM_BROWSER?.trim() || null
export const FFMPEG_OVERRIDE = process.env.GRABBO_FFMPEG?.trim() || null

// páginas que pueden hablar con el motor: la propia, la de desarrollo y el sitio publicado en vercel.
// con GRABBO_ORIGINS se añaden otras, separadas por comas.
const EXTRA_ORIGINS = (process.env.GRABBO_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean)

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const VERCEL_ORIGIN = /^https:\/\/grabbo[a-z0-9-]*\.vercel\.app$/

export function isAllowedOrigin(origin: string): boolean {
  return LOCAL_ORIGIN.test(origin) || VERCEL_ORIGIN.test(origin) || EXTRA_ORIGINS.includes(origin)
}
