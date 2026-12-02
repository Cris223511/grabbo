// todo lo que toca a los programas externos: conseguir yt-dlp, ubicar ffmpeg, preparar las cookies
// y traducir los errores de la herramienta a códigos que la página sabe explicar.

import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import ffmpegStatic from 'ffmpeg-static'
import { BIN_DIR, COOKIES_B64, COOKIES_FILE, ON_VERCEL, USE_WARP } from './config.js'
import { dropTunnel, ensureTunnel, proxyArgs, tunnelPort } from './warp.js'
import type { ErrorCode } from '../shared/types.js'

const WINDOWS = process.platform === 'win32'

// yt-dlp publica un ejecutable suelto por sistema, sin instalador
const ASSET = WINDOWS
  ? 'yt-dlp.exe'
  : process.platform === 'darwin'
    ? 'yt-dlp_macos'
    : process.arch === 'arm64'
      ? 'yt-dlp_linux_aarch64'
      : 'yt-dlp_linux'

export const YTDLP = path.join(BIN_DIR, WINDOWS ? 'yt-dlp.exe' : 'yt-dlp')
const STAMP = path.join(BIN_DIR, '.actualizado')
const DAY = 24 * 60 * 60 * 1000

/** ffmpeg viaja con el proyecto como dependencia, así que no hay nada que instalar aparte */
export const FFMPEG = process.env.GRABBO_FFMPEG?.trim() || (ffmpegStatic as unknown as string | null) || 'ffmpeg'

/** en vercel la carpeta personal no se puede escribir, y yt-dlp guarda ahí su caché */
export const CHILD_ENV = ON_VERCEL ? { ...process.env, HOME: os.tmpdir(), XDG_CACHE_HOME: os.tmpdir() } : process.env

export class ServerError extends Error {
  constructor(
    public code: ErrorCode,
    public detail = '',
  ) {
    super(detail || code)
  }
}

const exists = (p: string) =>
  fs.access(p).then(
    () => true,
    () => false,
  )

async function fetchYtdlp(): Promise<void> {
  await fs.mkdir(BIN_DIR, { recursive: true })
  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${ASSET}`, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new ServerError('network', `no se pudo descargar yt-dlp (${res.status})`)
  // se escribe con otro nombre y se renombra al final, para no dejar un ejecutable a medias si se corta
  const partial = `${YTDLP}.${process.pid}.parcial`
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(partial))
  if (!WINDOWS) await fs.chmod(partial, 0o755)
  await fs.rename(partial, YTDLP)
  await fs.writeFile(STAMP, String(Date.now()))
}

/**
 * youtube cambia sus protecciones cada pocas semanas y yt-dlp responde con versiones nuevas. en vercel cada
 * instancia nueva baja la última al arrancar, y en un equipo propio el ejecutable se renueva una vez al día
 */
async function prepare(): Promise<void> {
  if (!(await exists(YTDLP))) await fetchYtdlp()
  else if (!ON_VERCEL) {
    const last = Number(await fs.readFile(STAMP, 'utf8').catch(() => '0'))
    if (Date.now() - last > DAY) {
      await fs.writeFile(STAMP, String(Date.now())).catch(() => undefined)
      void collect(spawn(YTDLP, ['-U'], { windowsHide: true }))
    }
  }
  if (COOKIES_B64) await fs.writeFile(COOKIES_FILE, Buffer.from(COOKIES_B64, 'base64'))
}

let ready: Promise<void> | null = null

/**
 * deja listo lo que hace falta antes de cada llamada. lo que se prepara una sola vez lo comparten los pedidos
 * que llegan a la vez, y el túnel se revisa siempre porque puede haberse caído mientras la función dormía
 */
export async function ensureReady(): Promise<void> {
  ready ??= prepare().catch((e) => {
    ready = null
    throw e
  })
  await ready
  await ensureTunnel()
}

/** argumentos que acompañan a cualquier llamada */
export function baseArgs(): string[] {
  const args = [
    // la configuración personal de yt-dlp que pueda haber en el equipo no debe alterar el resultado
    '--ignore-config',
    '--no-playlist',
    '--no-warnings',
    '--encoding',
    'utf-8',
    // youtube obliga a resolver un desafío en javascript, y para eso se presta el mismo node que corre el servidor
    '--js-runtimes',
    `node:${process.execPath}`,
    '--socket-timeout',
    '20',
    '--retries',
    '5',
    '--ffmpeg-location',
    FFMPEG,
  ]
  // por el túnel de warp youtube responde sin sesión, y mezclar una cuenta con esa ip solo arriesgaría la cuenta
  const proxy = proxyArgs()
  if (proxy.length) args.push(...proxy)
  else if (COOKIES_B64) args.push('--cookies', COOKIES_FILE)
  return args
}

/** junta la salida de un proceso hasta que termina */
export function collect(proc: ChildProcess): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const out: Buffer[] = []
    const err: Buffer[] = []
    proc.stdout?.on('data', (d: Buffer) => out.push(d))
    proc.stderr?.on('data', (d: Buffer) => err.push(d))
    proc.on('error', (e) => resolve({ code: -1, stdout: '', stderr: String(e) }))
    proc.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }))
  })
}

/** ejecuta yt-dlp esperando un json por la salida, que es como entrega los datos de un video o una lista */
export async function runJson<T>(args: string[]): Promise<T> {
  let failure = new ServerError('unknown')
  for (let attempt = 1; attempt <= RETRIES + 1; attempt++) {
    await ensureReady()
    const port = tunnelPort()
    const { code, stdout, stderr } = await collect(spawn(YTDLP, [...baseArgs(), ...args], { windowsHide: true, env: CHILD_ENV }))
    if (code === 0) {
      try {
        return JSON.parse(stdout) as T
      } catch {
        throw new ServerError('unknown', 'respuesta ilegible de yt-dlp')
      }
    }
    failure = classify(stderr)
    if (!retryThroughTunnel(failure, port, attempt)) break
  }
  throw failure
}

/** veces que se repite una consulta por otro túnel cuando falla por algo que depende de la salida */
export const RETRIES = 2

/**
 * fallos que dependen de la ip de salida y no del video. además del rechazo directo, youtube a veces le da a
 * una sesión solo formatos cifrados, y yt-dlp lo cuenta como que el video no tiene formatos. lo que yt-dlp no
 * sabe nombrar suele ser un 403 o una respuesta a medias, y también vale la pena repetirlo
 */
const DEPENDS_ON_IP: ErrorCode[] = ['bot', 'noFormat', 'unknown']

/**
 * decide si vale la pena repetir lo que falló saliendo por otro túnel. un corte de red se arregla con un túnel
 * nuevo, y lo demás con una identidad nueva de warp, que suele salir por otra ip. si el túnel no había llegado
 * a abrirse, el siguiente intento lo vuelve a levantar. queda anotado en el registro de la función para saber
 * cada cuánto pasa
 */
export function retryThroughTunnel(failure: ServerError, port: number | null, attempt: number): boolean {
  if (!USE_WARP) return false
  const renew = DEPENDS_ON_IP.includes(failure.code)
  if (!renew && failure.code !== 'network') return false
  console.warn(`warp: ${failure.code} en el intento ${attempt}, se cambia ${renew ? 'de identidad' : 'de túnel'}`)
  dropTunnel(port, renew)
  return attempt <= RETRIES
}

/**
 * termina un proceso junto con los que haya lanzado, porque matar solo al padre deja a ffmpeg trabajando.
 * fuera de windows el proceso debe haberse lanzado con detached para que encabece su propio grupo
 */
export function killTree(proc: ChildProcess): void {
  if (proc.exitCode !== null || proc.pid === undefined) return
  if (WINDOWS) {
    spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined)
    return
  }
  try {
    process.kill(-proc.pid, 'SIGKILL')
  } catch {
    proc.kill('SIGKILL')
  }
}

const PATTERNS: [RegExp, ErrorCode][] = [
  [/sign in to confirm you.?re not a bot|confirm you are not a bot|http error 429|too many requests/i, 'bot'],
  [/sign in to confirm your age|age.restricted|inappropriate for some users/i, 'age'],
  [/private video|video is private/i, 'private'],
  [/members.only|join this channel|available to this channel.s members/i, 'members'],
  // youtube lo dice de varias maneras, entre ellas "the uploader has not made this video available in your country"
  [/available in your country|blocked it in your country|geo.?restricted/i, 'region'],
  [/live event will begin|premieres in|is live|live stream recording is not available|this live event/i, 'live'],
  [/video (is )?unavailable|video is not available|has been removed|no longer available|does not exist|account associated with this video has been terminated|playlist does not exist|unable to recognize playlist/i, 'unavailable'],
  [/requested format is not available|no video formats found/i, 'noFormat'],
  [/no space left on device/i, 'limit'],
  [/ffmpeg|ffprobe|postprocessing/i, 'ffmpeg'],
  [/getaddrinfo|timed out|connection (reset|refused|aborted)|network is unreachable|host unreachable|socks|proxyerror|unable to download (webpage|api page)|temporary failure in name resolution|ssl/i, 'network'],
]

/** convierte el mensaje de error de yt-dlp en un código que la página sabe explicar */
export function classify(stderr: string): ServerError {
  const lines = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('ERROR'))
  const detail = (lines.pop() ?? stderr.trim().split(/\r?\n/).pop() ?? '').replace(/^ERROR:\s*/, '').slice(0, 400)
  for (const [re, code] of PATTERNS) if (re.test(detail)) return new ServerError(code, detail)
  return new ServerError('unknown', detail)
}
