// la cola de descargas. cada trabajo baja un video en un formato y una calidad, informa su avance
// y deja el archivo terminado en una carpeta temporal hasta que el navegador lo guarda.

import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { JOBS_DIR, JOB_TTL, MAX_DOWNLOADS } from './config'
import { forget, getVideo, type Probed } from './info'
import { planKey, type Plan } from './ladder'
import { baseArgs, classify, EngineError, findFfmpeg, killTree, YTDLP } from './ytdlp'
import { isVideoFormat, resolveQuality, type ErrorCode, type JobRequest, type JobStatus, type OutputFormat, type Pick, type Quality } from '../shared/types'
import { watchUrl } from '../shared/youtube'

interface Job {
  id: string
  videoId: string
  format: OutputFormat
  pick: Pick
  state: JobStatus['state']
  quality: Quality | null
  title: string
  percent: number
  speed: number | null
  eta: number | null
  file: { path: string; name: string; size: number } | null
  error: ErrorCode | null
  detail: string | null
  dir: string
  proc: ChildProcess | null
  finishedAt: number | null
}

const jobs = new Map<string, Job>()
const queue: Job[] = []
let running = 0

const TAG = 'GRABBO'
// lo mínimo que hace falta para calcular el avance: bytes bajados, total (exacto o estimado), velocidad y qué pista es
const PROGRESS = `download:${TAG}|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(info.format_id)s`
// cuando yt-dlp anuncia uno de estos pasos, la descarga ya terminó y ffmpeg está trabajando
const POST_STEP = /^\[(Merger|ExtractAudio|VideoRemuxer|VideoConvertor|EmbedThumbnail|ThumbnailsConvertor|Metadata|Fixup\w*)\]/

export function publicStatus(job: Job): JobStatus {
  return {
    id: job.id,
    videoId: job.videoId,
    state: job.state,
    format: job.format,
    quality: job.quality,
    percent: Math.round(job.percent * 10) / 10,
    speed: job.speed,
    eta: job.eta,
    size: job.file?.size ?? null,
    filename: job.file?.name ?? null,
    error: job.error,
    detail: job.detail,
  }
}

export const getJob = (id: string) => jobs.get(id)

const ACTIVE = new Set<JobStatus['state']>(['queued', 'downloading', 'processing'])

export function createJob(req: JobRequest): Job {
  // pedir dos veces lo mismo no baja el video dos veces: se reutiliza el trabajo que ya está en curso o terminado
  for (const j of jobs.values()) {
    if (j.videoId !== req.videoId || j.format !== req.format) continue
    const same = j.pick === req.pick || (j.quality !== null && typeof req.pick === 'number' && j.quality.value === req.pick)
    if (same && (ACTIVE.has(j.state) || j.state === 'done')) return j
  }
  const id = randomBytes(16).toString('hex')
  const job: Job = {
    id,
    videoId: req.videoId,
    format: req.format,
    pick: req.pick,
    state: 'queued',
    quality: null,
    title: req.videoId,
    percent: 0,
    speed: null,
    eta: null,
    file: null,
    error: null,
    detail: null,
    dir: path.join(JOBS_DIR, id),
    proc: null,
    finishedAt: null,
  }
  jobs.set(id, job)
  queue.push(job)
  pump()
  return job
}

function pump() {
  while (running < MAX_DOWNLOADS && queue.length > 0) {
    const job = queue.shift()!
    if (job.state !== 'queued') continue
    running++
    void run(job).finally(() => {
      running--
      pump()
    })
  }
}

/** el estado lo cambia también cancelJob desde fuera, mientras run espera, y por eso se consulta sin dar nada por sabido */
const wasCanceled = (job: Job) => (job.state as JobStatus['state']) === 'canceled'

function fail(job: Job, e: unknown) {
  if (job.state === 'canceled') return
  const err = e instanceof EngineError ? e : new EngineError('unknown', String(e))
  job.state = 'error'
  job.error = err.code
  job.detail = err.detail || null
  job.finishedAt = Date.now()
  void fs.rm(job.dir, { recursive: true, force: true }).catch(() => undefined)
}

async function run(job: Job) {
  try {
    const needsFfmpeg = (await findFfmpeg()) === null
    if (needsFfmpeg) throw new EngineError('ffmpeg', 'no se encontró ffmpeg en el equipo')

    let probed = await getVideo(job.videoId)
    if (job.state !== 'queued') return
    const plan = planFor(probed, job)
    job.title = probed.info.title
    job.quality = plan.quality
    job.state = 'downloading'

    await fs.mkdir(job.dir, { recursive: true })
    // primero se intenta con la consulta guardada, que ahorra unos segundos. si sus enlaces ya caducaron,
    // se limpia lo que haya quedado a medias y se repite consultando a youtube de nuevo.
    let result = await download(job, plan, ['--load-info-json', probed.rawFile])
    if (result.code !== 0 && !wasCanceled(job)) {
      forget(job.videoId)
      await fs.rm(job.dir, { recursive: true, force: true })
      await fs.mkdir(job.dir, { recursive: true })
      job.percent = 0
      job.state = 'downloading'
      probed = await getVideo(job.videoId)
      result = await download(job, planFor(probed, job), [watchUrl(job.videoId)])
    }
    if (wasCanceled(job)) return
    if (result.code !== 0) throw classify(result.stderr)

    const file = await findOutput(job.dir)
    if (!file) throw new EngineError('unknown', 'la descarga terminó sin dejar un archivo')
    const ext = path.extname(file.path).slice(1).toLowerCase()
    job.file = { ...file, name: `${safeName(job.title)}.${ext}` }
    job.percent = 100
    job.speed = null
    job.eta = null
    job.state = 'done'
    job.finishedAt = Date.now()
  } catch (e) {
    fail(job, e)
  }
}

/** la receta para lo que pide el trabajo. si el formato no existe para este video, no hay nada que bajar */
function planFor(probed: Probed, job: Job): Plan {
  const quality = resolveQuality(probed.info.options[job.format], job.pick)
  const plan = quality && probed.ladder.plans.get(planKey(job.format, quality.value))
  if (!plan) throw new EngineError('noFormat')
  return plan
}

async function download(job: Job, plan: Plan, source: string[]): Promise<{ code: number | null; stderr: string }> {
  const args = [
    ...(await baseArgs()),
    '-f',
    plan.selector,
    '--newline',
    '--progress',
    '--progress-template',
    PROGRESS,
    '--concurrent-fragments',
    '4',
    '--no-mtime',
    '--embed-metadata',
    '-o',
    path.join(job.dir, 'media.%(ext)s'),
  ]
  if (isVideoFormat(job.format)) {
    // unir las dos pistas en el contenedor pedido no vuelve a codificar nada, así que no se pierde calidad ni tiempo
    args.push('--merge-output-format', job.format, '--remux-video', job.format)
  } else {
    args.push('-x', '--audio-format', job.format)
    if (plan.recodeKbps) args.push('--audio-quality', `${plan.recodeKbps}K`)
    // la carátula solo se incrusta donde los reproductores la muestran
    if (job.format === 'mp3' || job.format === 'm4a') args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg')
  }
  args.push(...source)

  const proc = spawn(YTDLP, args, { windowsHide: true })
  job.proc = proc

  // cada pista (imagen y sonido) informa su propio avance, y el total del trabajo es la suma de las dos
  const tracks = new Map<string, { done: number; total: number }>()
  const expected = plan.selector.split('/')[0].includes('+') ? 2 : 1
  const planned = isVideoFormat(job.format) ? (plan.quality.size ?? 0) : 0

  const onLine = (line: string) => {
    if (job.state === 'canceled') return
    if (POST_STEP.test(line)) {
      job.state = 'processing'
      job.percent = 100
      job.speed = null
      job.eta = null
      return
    }
    if (!line.startsWith(`${TAG}|`)) return
    const [, done, total, estimate, speed, formatId] = line.split('|')
    const num = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0)
    tracks.set(formatId, { done: num(done), total: num(total) || num(estimate) })

    let sumDone = 0
    let sumTotal = 0
    for (const t of tracks.values()) {
      sumDone += t.done
      sumTotal += Math.max(t.total, t.done)
    }
    // mientras no haya empezado la segunda pista, el total sale del peso previsto para que la barra no retroceda
    const whole = tracks.size < expected ? Math.max(planned, sumTotal) : sumTotal
    // se guarda un margen porque después de bajar todavía falta unir o convertir
    const percent = whole > 0 ? Math.min(99, (sumDone / whole) * 100) : 0
    job.state = 'downloading'
    job.percent = Math.max(job.percent, percent)
    job.speed = num(speed) || null
    job.eta = job.speed && whole > sumDone ? Math.round((whole - sumDone) / job.speed) : null
  }

  let pendingText = ''
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk: string) => {
    const lines = (pendingText + chunk).split(/\r?\n|\r/)
    pendingText = lines.pop() ?? ''
    for (const l of lines) onLine(l.trim())
  })
  let stderr = ''
  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-8000)
  })

  return new Promise((resolve) => {
    proc.on('error', (e) => resolve({ code: -1, stderr: String(e) }))
    proc.on('close', (code) => {
      job.proc = null
      resolve({ code, stderr })
    })
  })
}

const LEFTOVER = /\.(part|ytdl|json|jpg|jpeg|png|webp|temp)$/i

/** el archivo final es lo único que yt-dlp deja en la carpeta al terminar, y ante la duda se toma el más pesado */
async function findOutput(dir: string): Promise<{ path: string; size: number } | null> {
  let best: { path: string; size: number } | null = null
  for (const name of await fs.readdir(dir)) {
    if (LEFTOVER.test(name)) continue
    const full = path.join(dir, name)
    const stat = await fs.stat(full)
    if (stat.isFile() && (!best || stat.size > best.size)) best = { path: full, size: stat.size }
  }
  return best
}

/** un nombre de archivo que windows, mac y linux aceptan, sin perder los acentos ni los símbolos inofensivos */
export function safeName(title: string): string {
  const clean = title
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  // el límite es en caracteres completos, para no partir un emoji o una letra compuesta
  const short = [...clean].slice(0, 120).join('').trim()
  return short || 'video'
}

export async function cancelJob(id: string): Promise<boolean> {
  const job = jobs.get(id)
  if (!job) return false
  if (ACTIVE.has(job.state)) {
    job.state = 'canceled'
    job.error = 'canceled'
    job.finishedAt = Date.now()
    if (job.proc) killTree(job.proc)
  }
  jobs.delete(id)
  // en windows el archivo sigue tomado un instante después de matar el proceso, por eso se reintenta
  await fs.rm(job.dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => undefined)
  return true
}

/** quita los trabajos terminados hace rato junto con sus archivos */
export async function sweepJobs(): Promise<void> {
  const now = Date.now()
  for (const job of [...jobs.values()]) {
    if (job.finishedAt && now - job.finishedAt > JOB_TTL) await cancelJob(job.id)
  }
}

/** al cerrar el motor no debe quedar ningún proceso descargando por su cuenta */
export function stopAll(): void {
  for (const job of jobs.values()) {
    if (job.proc) killTree(job.proc)
  }
}
