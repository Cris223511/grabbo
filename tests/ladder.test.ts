import { describe, expect, it } from 'vitest'
import { buildLadder, planKey, type RawFormat } from '../server/ladder'
import { resolveQuality } from '../shared/types'

// un video típico: pistas separadas hasta 4K, una pista completa a 360p y el mosaico de miniaturas
const DURATION = 600
const video = (id: string, ext: string, vcodec: string, h: number, tbr: number, extra: Partial<RawFormat> = {}): RawFormat => ({
  format_id: id,
  ext,
  vcodec,
  acodec: 'none',
  height: h,
  fps: 30,
  tbr,
  filesize: Math.round(tbr * 125 * DURATION),
  format_note: `${h}p`,
  protocol: 'https',
  dynamic_range: 'SDR',
  ...extra,
})
const audio = (id: string, ext: string, acodec: string, abr: number, extra: Partial<RawFormat> = {}): RawFormat => ({
  format_id: id,
  ext,
  vcodec: 'none',
  acodec,
  abr,
  tbr: abr,
  filesize: Math.round(abr * 125 * DURATION),
  protocol: 'https',
  ...extra,
})

const TYPICAL: RawFormat[] = [
  { format_id: 'sb0', ext: 'mhtml', vcodec: 'none', acodec: 'none', format_note: 'storyboard' },
  audio('139', 'm4a', 'mp4a.40.5', 49),
  audio('140', 'm4a', 'mp4a.40.2', 129),
  audio('249', 'webm', 'opus', 50),
  audio('251', 'webm', 'opus', 128),
  { ...video('18', 'mp4', 'avc1.42001E', 360, 500), acodec: 'mp4a.40.2' },
  video('134', 'mp4', 'avc1.4D401E', 360, 470),
  video('243', 'webm', 'vp9', 360, 310),
  video('137', 'mp4', 'avc1.640028', 1080, 3200),
  video('248', 'webm', 'vp9', 1080, 1500),
  video('399', 'mp4', 'av01.0.08M.08', 1080, 1600),
  video('313', 'webm', 'vp9', 2160, 9700),
  video('401', 'mp4', 'av01.0.12M.08', 2160, 6900),
  // la misma resolución en troceado hls, que solo sirve de último recurso
  video('625', 'mp4', 'vp09.00.50.08', 2160, 39000, { protocol: 'm3u8_native', format_note: null, filesize: null }),
]

describe('buildLadder', () => {
  const ladder = buildLadder(TYPICAL, DURATION)
  const values = (f: keyof typeof ladder.options) => ladder.options[f].map((q) => q.value)
  const selector = (f: keyof typeof ladder.options, v: number) => ladder.plans.get(planKey(f, v))!.selector.split('/')[0]

  it('ofrece solo las resoluciones que el video tiene, de mayor a menor', () => {
    expect(values('mp4')).toEqual([2160, 1080, 360])
    expect(values('mkv')).toEqual([2160, 1080, 360])
    expect(values('webm')).toEqual([2160, 1080, 360])
  })

  it('en mp4 prefiere h264 con audio aac, y por encima de 1080p usa av1', () => {
    expect(selector('mp4', 1080)).toBe('137+140')
    expect(selector('mp4', 2160)).toBe('401+140')
    expect(ladder.options.mp4[1].codec).toBe('h264')
  })

  it('en mkv prefiere el códec más eficiente con el mejor audio', () => {
    expect(selector('mkv', 1080)).toBe('399+251')
  })

  it('en webm solo usa pistas webm con audio opus', () => {
    expect(selector('webm', 2160)).toBe('313+251')
    expect(selector('webm', 360)).toBe('243+251')
  })

  it('descarta las pistas troceadas cuando hay directas', () => {
    for (const plan of ladder.plans.values()) expect(plan.selector).not.toContain('625')
  })

  it('suma el peso de la imagen y del sonido', () => {
    expect(ladder.options.mp4[1].size).toBe(Math.round(3200 * 125 * DURATION) + Math.round(129 * 125 * DURATION))
  })

  it('entrega m4a y opus tal como vienen, con su bitrate real', () => {
    expect(values('m4a')).toEqual([129, 49])
    expect(values('opus')).toEqual([128, 50])
    expect(ladder.options.m4a.every((q) => q.native)).toBe(true)
    expect(ladder.plans.get(planKey('m4a', 129))!.recodeKbps).toBeNull()
  })

  it('el mp3 se codifica al bitrate elegido y los formatos sin pérdida tienen una sola calidad', () => {
    expect(values('mp3')).toEqual([320, 256, 192, 128])
    expect(ladder.plans.get(planKey('mp3', 192))!.recodeKbps).toBe(192)
    expect(values('wav')).toEqual([0])
    expect(values('flac')).toEqual([0])
  })

  it('sin pistas webm, ese formato queda vacío en lugar de prometer algo que no hay', () => {
    const only264 = TYPICAL.filter((f) => f.ext !== 'webm')
    const l = buildLadder(only264, DURATION)
    expect(l.options.webm).toEqual([])
    expect(l.options.mp4.map((q) => q.value)).toEqual([2160, 1080, 360])
    // sin pista opus original, el opus se codifica
    expect(l.options.opus.every((q) => !q.native)).toBe(true)
  })

  it('usa la pista completa cuando una resolución no tiene pistas separadas', () => {
    const l = buildLadder([audio('140', 'm4a', 'mp4a.40.2', 129), { ...video('18', 'mp4', 'avc1.42001E', 360, 500), acodec: 'mp4a.40.2' }], DURATION)
    expect(l.plans.get(planKey('mp4', 360))!.selector.split('/')[0]).toBe('18')
  })

  it('en videos doblados se queda con el idioma original y evita el audio con volumen comprimido', () => {
    const l = buildLadder(
      [
        video('137', 'mp4', 'avc1.640028', 1080, 3200),
        audio('140-0', 'm4a', 'mp4a.40.2', 129, { language_preference: -1 }),
        audio('140-1', 'm4a', 'mp4a.40.2', 129, { language_preference: 10 }),
        audio('140-drc', 'm4a', 'mp4a.40.2', 130, { language_preference: 10, format_note: 'medium, DRC' }),
      ],
      DURATION,
    )
    expect(l.plans.get(planKey('mp4', 1080))!.selector.split('/')[0]).toBe('137+140-1')
  })

  it('la etiqueta de youtube manda sobre el alto real, como en los videos verticales', () => {
    const l = buildLadder([audio('140', 'm4a', 'mp4a.40.2', 129), video('137', 'mp4', 'avc1.640028', 1920, 3200, { width: 1080, format_note: '1080p' })], DURATION)
    expect(l.options.mp4.map((q) => q.value)).toEqual([1080])
  })

  it('prefiere la versión sin hdr y deja fuera las pistas protegidas o de pago', () => {
    const l = buildLadder(
      [
        audio('251', 'webm', 'opus', 128),
        video('337', 'webm', 'vp9.2', 2160, 12000, { dynamic_range: 'HDR10', format_note: '2160p HDR' }),
        video('313', 'webm', 'vp9', 2160, 9700),
        video('616', 'mp4', 'vp09.00.40.08', 1080, 6000, { format_note: '1080p Premium' }),
        video('999', 'mp4', 'avc1.640028', 1440, 5000, { has_drm: true }),
      ],
      DURATION,
    )
    expect(l.options.mkv.map((q) => q.value)).toEqual([2160])
    expect(l.plans.get(planKey('mkv', 2160))!.selector.split('/')[0]).toBe('313+251')
    expect(l.options.mkv[0].hdr).toBeUndefined()
  })

  it('un video sin ninguna pista utilizable no ofrece nada', () => {
    expect(buildLadder([], DURATION).plans.size).toBe(0)
  })
})

describe('resolveQuality', () => {
  const list = [{ value: 1080, size: 1 }, { value: 720, size: 1 }, { value: 360, size: 1 }]

  it('la máxima y la mínima son los extremos de lo que hay', () => {
    expect(resolveQuality(list, 'max')!.value).toBe(1080)
    expect(resolveQuality(list, 'min')!.value).toBe(360)
  })

  it('una calidad que existe se respeta', () => {
    expect(resolveQuality(list, 720)!.value).toBe(720)
  })

  it('una calidad que el video no tiene baja a la más cercana por debajo', () => {
    expect(resolveQuality(list, 2160)!.value).toBe(1080)
    expect(resolveQuality(list, 480)!.value).toBe(360)
  })

  it('si no hay nada por debajo se usa la mínima, y sin calidades no hay respuesta', () => {
    expect(resolveQuality(list, 144)!.value).toBe(360)
    expect(resolveQuality([], 'max')).toBeNull()
  })
})
