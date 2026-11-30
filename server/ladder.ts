// de la lista cruda de pistas que entrega youtube sale aquí la "escalera" de calidades: qué resoluciones
// y qué bitrates existen de verdad para cada formato de salida, y qué pistas exactas hay que bajar para
// cada una. es lógica pura, sin red ni disco, para poder probarla con datos fijos.

import { AUDIO_FORMATS, OUTPUT_FORMATS, VIDEO_FORMATS, type AudioFormat, type Codec, type OutputFormat, type Quality, type VideoFormat } from '../shared/types.js'

/** los campos de una pista de yt-dlp que interesan. casi todos pueden faltar según el video */
export interface RawFormat {
  format_id: string
  ext?: string
  vcodec?: string | null
  acodec?: string | null
  width?: number | null
  height?: number | null
  fps?: number | null
  tbr?: number | null
  abr?: number | null
  filesize?: number | null
  filesize_approx?: number | null
  format_note?: string | null
  protocol?: string | null
  dynamic_range?: string | null
  language_preference?: number | null
  has_drm?: boolean | null
}

/** receta para conseguir una calidad concreta: qué pedirle a yt-dlp y si hay que convertir el audio */
export interface Plan {
  format: OutputFormat
  quality: Quality
  /** selector de pistas, con alternativas por si youtube cambia los identificadores entre la consulta y la descarga */
  selector: string
  /** bitrate al que se codifica el audio, o null cuando la pista se copia tal cual o el formato no pierde nada */
  recodeKbps: number | null
  /** cuando la imagen y el sonido vienen en pistas separadas, sus identificadores, para poder bajarlas sin unirlas */
  tracks: [string, string] | null
  /** bytes que hay que traer de youtube, cuando se pueden calcular */
  download: number | null
}

export interface Ladder {
  options: Record<OutputFormat, Quality[]>
  plans: Map<string, Plan>
}

export const planKey = (format: OutputFormat, value: number) => `${format}:${value}`

const has = (codec: string | null | undefined) => !!codec && codec !== 'none'

function codecOf(vcodec: string | null | undefined): Codec {
  const c = (vcodec ?? '').toLowerCase()
  if (c.startsWith('avc') || c.startsWith('h264')) return 'h264'
  if (c.startsWith('vp09') || c.startsWith('vp9')) return 'vp9'
  if (c.startsWith('av01')) return 'av1'
  return 'otro'
}

/**
 * la resolución con la que youtube etiqueta la pista. se lee de la etiqueta porque en videos verticales
 * o panorámicos el alto real no coincide con el nombre de la calidad (un short de 1080 × 1920 es "1080p")
 */
function labelHeight(f: RawFormat): number {
  const m = /(\d{3,4})p/.exec(f.format_note ?? '')
  if (m) return Number(m[1])
  return f.height ?? 0
}

function sizeOf(f: RawFormat, duration: number): number | null {
  if (f.filesize) return f.filesize
  if (f.filesize_approx) return f.filesize_approx
  // sin peso declarado, se estima con el bitrate total (kbps) y la duración
  if (f.tbr && duration) return Math.round((f.tbr * 1000 * duration) / 8)
  return null
}

const sum = (a: number | null, b: number | null) => (a == null || b == null ? null : a + b)
const rate = (f: RawFormat) => f.abr ?? f.tbr ?? 0
const isHdr = (f: RawFormat) => !!f.dynamic_range && f.dynamic_range.toUpperCase() !== 'SDR'

// en mp4 manda la compatibilidad, así que h264 va primero. en mkv manda la eficiencia del códec.
const CODEC_ORDER: Record<VideoFormat, Codec[]> = {
  mp4: ['h264', 'av1', 'vp9', 'otro'],
  mkv: ['av1', 'vp9', 'h264', 'otro'],
  webm: ['vp9', 'av1'],
}

const MP3_KBPS = [320, 256, 192, 128]
const M4A_KBPS = [256, 192, 128]
const OPUS_KBPS = [160, 128, 96]
// un wav de 48 khz, 16 bits y dos canales siempre pesa lo mismo por segundo, y un flac ronda el 60 % de eso
const WAV_KBPS = 1536
const FLAC_RATIO = 0.6

export function buildLadder(formats: RawFormat[], duration: number): Ladder {
  const options = Object.fromEntries(OUTPUT_FORMATS.map((f) => [f, [] as Quality[]])) as Record<OutputFormat, Quality[]>
  const plans = new Map<string, Plan>()
  const add = (plan: Plan) => {
    options[plan.format].push(plan.quality)
    plans.set(planKey(plan.format, plan.quality.value), plan)
  }

  // fuera lo que no se puede descargar: pistas protegidas, las miniaturas en mosaico y las de la suscripción de pago
  let usable = formats.filter(
    (f) =>
      !f.has_drm &&
      f.ext !== 'mhtml' &&
      (has(f.vcodec) || has(f.acodec)) &&
      !/storyboard|premium/i.test(f.format_note ?? ''),
  )
  // las pistas directas son más rápidas y fiables que las troceadas (hls), que solo se usan si no hay otra cosa
  const direct = usable.filter((f) => (f.protocol ?? 'https').startsWith('http'))
  if (direct.some((f) => has(f.vcodec))) usable = direct

  const videoOnly = usable.filter((f) => has(f.vcodec) && !has(f.acodec))
  const combined = usable.filter((f) => has(f.vcodec) && has(f.acodec))
  let audioOnly = usable.filter((f) => !has(f.vcodec) && has(f.acodec))

  // en videos doblados solo cuenta el idioma original, y se evita la variante con el volumen comprimido
  const topLang = Math.max(...audioOnly.map((f) => f.language_preference ?? -1), -1)
  audioOnly = audioOnly.filter((f) => (f.language_preference ?? -1) === topLang)
  const plain = audioOnly.filter((f) => !/drc/i.test(`${f.format_id} ${f.format_note ?? ''}`))
  if (plain.length) audioOnly = plain
  audioOnly.sort((a, b) => rate(b) - rate(a))

  const aac = audioOnly.filter((f) => (f.acodec ?? '').startsWith('mp4a'))
  const opus = audioOnly.filter((f) => (f.acodec ?? '').startsWith('opus'))
  const bestAudio = opus[0] ?? audioOnly[0] ?? null
  const audioFor: Record<VideoFormat, RawFormat | null> = {
    mp4: aac[0] ?? bestAudio,
    mkv: bestAudio,
    webm: opus[0] ?? null,
  }

  // ---- video ----
  const byHeight = new Map<number, { split: RawFormat[]; joined: RawFormat[] }>()
  for (const f of [...videoOnly, ...combined]) {
    const h = labelHeight(f)
    if (h <= 0) continue
    const slot = byHeight.get(h) ?? { split: [], joined: [] }
    ;(has(f.acodec) ? slot.joined : slot.split).push(f)
    byHeight.set(h, slot)
  }
  const heights = [...byHeight.keys()].sort((a, b) => b - a)

  for (const format of VIDEO_FORMATS) {
    const order = CODEC_ORDER[format]
    const rank = (f: RawFormat) => {
      const i = order.indexOf(codecOf(f.vcodec))
      return i < 0 ? order.length : i
    }
    // primero lo que cualquier pantalla reproduce bien (sin hdr), luego el códec preferido, más cuadros y más bitrate
    const best = (list: RawFormat[]) =>
      list
        .filter((f) => (format === 'webm' ? f.ext === 'webm' && rank(f) < order.length : true))
        .sort((a, b) => Number(isHdr(a)) - Number(isHdr(b)) || rank(a) - rank(b) || (b.fps ?? 0) - (a.fps ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0))[0]

    for (const h of heights) {
      const slot = byHeight.get(h)!
      const audio = audioFor[format]
      const video = best(slot.split)
      // la alternativa general, por si las pistas exactas ya no existen al momento de descargar
      const fallback = `bv*[height<=${h}]+ba/b[height<=${h}]/b`
      if (video && (audio || audioOnly.length === 0) && !(format === 'webm' && !audio)) {
        add({
          format,
          quality: {
            value: h,
            size: audio ? sum(sizeOf(video, duration), sizeOf(audio, duration)) : sizeOf(video, duration),
            fps: Math.round(video.fps ?? 0) || undefined,
            codec: codecOf(video.vcodec),
            hdr: isHdr(video) || undefined,
          },
          selector: `${audio ? `${video.format_id}+${audio.format_id}` : video.format_id}/${fallback}`,
          recodeKbps: null,
          tracks: audio ? [video.format_id, audio.format_id] : null,
          download: audio ? sum(sizeOf(video, duration), sizeOf(audio, duration)) : sizeOf(video, duration),
        })
        continue
      }
      // sin pistas separadas a esta altura queda la que ya trae imagen y sonido juntos
      const whole = best(slot.joined)
      if (whole) {
        add({
          format,
          quality: { value: h, size: sizeOf(whole, duration), fps: Math.round(whole.fps ?? 0) || undefined, codec: codecOf(whole.vcodec), hdr: isHdr(whole) || undefined },
          selector: `${whole.format_id}/${fallback}`,
          recodeKbps: null,
          tracks: null,
          download: sizeOf(whole, duration),
        })
      }
    }
  }

  // ---- audio ----
  // el sonido sale de la mejor pista de solo audio o, si el video no las tiene, de la mejor pista completa
  const wholeBest = [...combined].sort((a, b) => (b.tbr ?? 0) - (a.tbr ?? 0))[0]
  const source = bestAudio ?? wholeBest ?? null
  if (source) {
    const pick = `${source.format_id}/ba/b`
    const fromSource = sizeOf(source, duration)
    const estimate = (kbps: number) => (duration ? Math.round((kbps * 1000 * duration) / 8) : null)
    const recoded = (format: AudioFormat, list: number[]) => {
      for (const kbps of list) add({ format, quality: { value: kbps, size: estimate(kbps), native: false }, selector: pick, recodeKbps: kbps, tracks: null, download: fromSource })
    }
    // las pistas que ya vienen en el códec pedido se entregan tal cual, con su bitrate real
    const native = (format: AudioFormat, tracks: RawFormat[]) => {
      const seen = new Set<number>()
      for (const t of tracks) {
        const kbps = Math.round(rate(t))
        if (kbps <= 0 || seen.has(kbps)) continue
        seen.add(kbps)
        add({ format, quality: { value: kbps, size: sizeOf(t, duration), native: true }, selector: `${t.format_id}/ba/b`, recodeKbps: null, tracks: null, download: sizeOf(t, duration) })
      }
      return seen.size > 0
    }

    recoded('mp3', MP3_KBPS)
    if (!native('m4a', aac)) recoded('m4a', M4A_KBPS)
    if (!native('opus', opus)) recoded('opus', OPUS_KBPS)
    const wav = estimate(WAV_KBPS)
    add({ format: 'wav', quality: { value: 0, size: wav, native: false }, selector: pick, recodeKbps: null, tracks: null, download: fromSource })
    add({ format: 'flac', quality: { value: 0, size: wav == null ? null : Math.round(wav * FLAC_RATIO), native: false }, selector: pick, recodeKbps: null, tracks: null, download: fromSource })
  }

  for (const f of AUDIO_FORMATS) options[f].sort((a, b) => b.value - a.value)
  return { options, plans }
}
