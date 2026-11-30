// todo lo que toca a los programas externos: conseguir yt-dlp, mantenerlo al día, encontrar ffmpeg
// y traducir los errores de la herramienta a códigos que la página sabe explicar.

import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { BIN_DIR, COOKIES_FROM_BROWSER, FFMPEG_OVERRIDE } from './config'
import type { ErrorCode } from '../shared/types'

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

export class EngineError extends Error {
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

/** baja el ejecutable de yt-dlp la primera vez. se guarda junto al motor y no toca nada del sistema */
export async function ensureYtdlp(log: (msg: string) => void): Promise<void> {
  if (await exists(YTDLP)) return
  log('descargando yt-dlp por primera vez...')
  await fs.mkdir(BIN_DIR, { recursive: true })
  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${ASSET}`, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new EngineError('network', `no se pudo descargar yt-dlp (${res.status})`)
  // se escribe con otro nombre y se renombra al final, para no dejar un ejecutable a medias si se corta
  const partial = `${YTDLP}.parcial`
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(partial))
  if (!WINDOWS) await fs.chmod(partial, 0o755)
  await fs.rename(partial, YTDLP)
  await fs.writeFile(STAMP, String(Date.now()))
  log('yt-dlp listo')
}

/**
 * youtube cambia sus protecciones cada pocas semanas y yt-dlp responde con versiones nuevas,
 * así que una vez al día el ejecutable se actualiza solo, en segundo plano y sin frenar el arranque
 */
export async function updateYtdlpIfStale(log: (msg: string) => void): Promise<void> {
  const last = Number(await fs.readFile(STAMP, 'utf8').catch(() => '0'))
  if (Date.now() - last < DAY) return
  await fs.writeFile(STAMP, String(Date.now())).catch(() => undefined)
  const { code, stdout } = await collect(spawn(YTDLP, ['-U'], { windowsHide: true }))
  const line = stdout.trim().split('\n').pop() ?? ''
  log(code === 0 ? `yt-dlp revisado: ${line}` : 'no se pudo comprobar si hay una versión nueva de yt-dlp')
}

let ffmpegDir: string | null | undefined

/** carpeta donde está ffmpeg, cadena vacía si ya está en el PATH, o null cuando no se encuentra */
export async function findFfmpeg(): Promise<string | null> {
  if (ffmpegDir !== undefined) return ffmpegDir
  const name = WINDOWS ? 'ffmpeg.exe' : 'ffmpeg'
  const candidates = [FFMPEG_OVERRIDE, BIN_DIR, '', WINDOWS ? 'C:\\ffmpeg\\bin' : '/usr/local/bin'].filter((c): c is string => c !== null)
  for (const dir of candidates) {
    // puede venir la carpeta o la ruta completa del ejecutable
    const exe = dir === '' ? name : dir.toLowerCase().endsWith(name) ? dir : path.join(dir, name)
    const ok = await new Promise<boolean>((resolve) => {
      const p = spawn(exe, ['-version'], { windowsHide: true, stdio: 'ignore' })
      p.on('error', () => resolve(false))
      p.on('exit', (c) => resolve(c === 0))
    })
    if (ok) return (ffmpegDir = dir === '' ? '' : path.dirname(exe))
  }
  return (ffmpegDir = null)
}

let version: string | null = null
export async function ytdlpVersion(): Promise<string | null> {
  if (version) return version
  if (!(await exists(YTDLP))) return null
  const { code, stdout } = await collect(spawn(YTDLP, ['--version'], { windowsHide: true }))
  return (version = code === 0 ? stdout.trim() : null)
}

/** argumentos que acompañan a cualquier llamada */
export async function baseArgs(): Promise<string[]> {
  const args = [
    // la configuración personal de yt-dlp que pueda haber en el equipo no debe alterar el resultado
    '--ignore-config',
    '--no-playlist',
    '--no-warnings',
    '--encoding',
    'utf-8',
    // youtube obliga a resolver un desafío en javascript, y para eso se presta el mismo node que corre el motor
    '--js-runtimes',
    `node:${process.execPath}`,
    '--socket-timeout',
    '20',
    '--retries',
    '5',
  ]
  const ff = await findFfmpeg()
  if (ff) args.push('--ffmpeg-location', ff)
  if (COOKIES_FROM_BROWSER) args.push('--cookies-from-browser', COOKIES_FROM_BROWSER)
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
  const proc = spawn(YTDLP, [...(await baseArgs()), ...args], { windowsHide: true })
  const { code, stdout, stderr } = await collect(proc)
  if (code !== 0) throw classify(stderr)
  try {
    return JSON.parse(stdout) as T
  } catch {
    throw new EngineError('unknown', 'respuesta ilegible de yt-dlp')
  }
}

/** termina un proceso junto con los que haya lanzado. en windows matar solo al padre deja a ffmpeg trabajando */
export function killTree(proc: ChildProcess): void {
  if (proc.exitCode !== null || proc.pid === undefined) return
  if (WINDOWS) spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined)
  else proc.kill('SIGKILL')
}

const PATTERNS: [RegExp, ErrorCode][] = [
  [/sign in to confirm you.?re not a bot|confirm you are not a bot|http error 429|too many requests/i, 'bot'],
  [/sign in to confirm your age|age.restricted|inappropriate for some users/i, 'age'],
  [/private video|video is private/i, 'private'],
  [/members.only|join this channel|available to this channel.s members/i, 'members'],
  [/not available in your country|blocked it in your country|geo.?restricted/i, 'region'],
  [/live event will begin|premieres in|is live|live stream recording is not available|this live event/i, 'live'],
  [/video (is )?unavailable|video is not available|has been removed|no longer available|does not exist|account associated with this video has been terminated|playlist does not exist|unable to recognize playlist/i, 'unavailable'],
  [/requested format is not available|no video formats found/i, 'noFormat'],
  [/ffmpeg|ffprobe|postprocessing/i, 'ffmpeg'],
  [/getaddrinfo|timed out|connection (reset|refused|aborted)|network is unreachable|unable to download webpage|temporary failure in name resolution|ssl/i, 'network'],
]

/** convierte el mensaje de error de yt-dlp en un código que la página sabe explicar */
export function classify(stderr: string): EngineError {
  const lines = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('ERROR'))
  const detail = (lines.pop() ?? stderr.trim().split(/\r?\n/).pop() ?? '').replace(/^ERROR:\s*/, '').slice(0, 400)
  for (const [re, code] of PATTERNS) if (re.test(detail)) return new EngineError(code, detail)
  return new EngineError('unknown', detail)
}
