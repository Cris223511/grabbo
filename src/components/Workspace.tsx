import { useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { CheckCircle2, Download, FileArchive, Files, Info, ListPlus, ListVideo, Loader2, Square, Trash2, TriangleAlert } from 'lucide-react'
import { Collapse } from './Collapse'
import { Select, type SelectOption } from './Select'
import { VideoRow } from './VideoRow'
import { useLocale, useT } from '../i18n'
import { formatBytes, resolutionTag } from '../lib/format'
import { qualityOption } from '../lib/quality'
import { useModals } from '../store/modals'
import { useSettings } from '../store/settings'
import { isActive, jobMatches, lacksFormat, targetQuality, useWorkspace } from '../store/workspace'
import { AUDIO_FORMATS, isVideoFormat, VIDEO_FORMATS, type OutputFormat, type Pick } from '../../shared/types'
import { isMix } from '../../shared/youtube'

const barBtn = 'rounded-lg px-2.5 py-1.5 hover:bg-surface hover:text-ink'

export function Workspace() {
  const t = useT()
  const locale = useLocale()
  const order = useWorkspace((s) => s.order)
  const source = useWorkspace((s) => s.source)
  const offer = useWorkspace((s) => s.offer)
  const adding = useWorkspace((s) => s.adding)
  const { start, cancel, clear, setSelected, acceptOffer, dismissOffer } = useWorkspace.getState()
  // el aviso se sigue viendo mientras se cierra, así que conserva el texto de la última lista ofrecida
  const lastOffer = useRef(offer)
  if (offer) lastOffer.current = offer
  const offerKey = lastOffer.current && isMix(lastOffer.current.listId) ? 'offerMix' : 'offer'
  const format = useSettings((s) => s.format)
  const pick = useSettings((s) => s.pick)

  // los contadores se calculan en el selector, así que el componente solo se vuelve a pintar cuando cambian
  const stats = useWorkspace(
    useShallow((s) => {
      let selected = 0
      let bytes = 0
      let unknown = 0
      let todo = 0
      let active = 0
      let ready = 0
      let readyBytes = 0
      let failed = 0
      let saved = 0
      for (const id of s.order) {
        const it = s.items[id]
        if (!it.selected) continue
        selected++
        if (isActive(it)) active++
        if (it.job?.state === 'error') failed++
        if (it.infoState === 'error' || lacksFormat(it, format)) continue
        const size = targetQuality(it, format, pick)?.size
        if (size) bytes += size
        else unknown++
        if (jobMatches(it, format, pick)) {
          if (it.job!.state === 'done') {
            ready++
            readyBytes += it.job!.size ?? 0
            if (it.saved) saved++
          }
        } else if (!isActive(it)) todo++
      }
      // el avance general promedia los videos de la tanda en curso
      let sum = 0
      let finished = 0
      let speed = 0
      for (const id of s.batch) {
        const job = s.items[id]?.job
        if (!job) continue
        if (job.state === 'done' || job.state === 'error') {
          finished++
          sum += 100
        } else {
          sum += job.percent
          speed += job.speed ?? 0
        }
      }
      const total = s.batch.length
      return { selected, bytes, unknown, todo, active, ready, readyBytes, failed, saved, finished, total, speed, percent: total ? Math.floor(sum / total) : 0 }
    }),
  )

  const running = stats.active > 0
  const showResult = stats.ready > 0 && !running

  return (
    <section className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      {/* el resumen se abre y se cierra deslizando, y conserva sus cifras mientras se cierra */}
      <Collapse open={showResult}>
        <ResultBanner open={showResult} ready={stats.ready} bytes={stats.readyBytes} failed={stats.failed} saved={stats.saved} />
      </Collapse>

      <Collapse open={offer !== null}>
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-brand-soft px-4 py-3 text-sm">
          <ListVideo size={18} className="shrink-0 text-brand" />
          <p className="min-w-0 flex-1 font-medium">{t(`work.${offerKey}Text`)}</p>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => void acceptOffer()} disabled={adding}>
              {adding ? <Loader2 size={15} className="spin" /> : <ListPlus size={15} />} {t(`work.${offerKey}Yes`)}
            </button>
            <button className="btn-ghost" onClick={dismissOffer}>
              {t('work.offerNo')}
            </button>
          </div>
        </div>
      </Collapse>

      {/* cabecera con el resumen y las acciones generales */}
      <div className="rise flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl font-bold">{source?.title ?? t('work.title')}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {source?.channel && (
              <>
                <span>{source.channel}</span>
                <span aria-hidden>·</span>
              </>
            )}
            <span>{t('work.videos', { count: order.length })}</span>
            <span aria-hidden>·</span>
            <span>{t('work.selected', { count: stats.selected })}</span>
            {stats.bytes > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>
                  {t('work.estimated')}:{' '}
                  <b className="text-ink">
                    {formatBytes(stats.bytes, locale)}
                    {stats.unknown > 0 && ' +'}
                  </b>
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => useModals.getState().set({ add: true })}>
            <ListPlus size={16} /> {t('work.addMore')}
          </button>
          <button className="btn-ghost" onClick={clear}>
            <Trash2 size={16} /> {t('work.clear')}
          </button>
        </div>
      </div>

      <Options disabled={running} many={order.length > 1} />

      <div className="rise mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-card" style={{ animationDelay: '120ms' }}>
        <div className="flex flex-wrap items-center gap-1 border-b border-line bg-sunken/60 px-3 py-2 text-[0.8rem] font-semibold text-muted">
          <button className={barBtn} onClick={() => setSelected(order, true)} disabled={running}>
            {t('work.selectAll')}
          </button>
          <button className={barBtn} onClick={() => setSelected(order, false)} disabled={running}>
            {t('work.selectNone')}
          </button>
        </div>
        <div role="list" data-lenis-prevent="" className="soft-scroll max-h-[62vh] overflow-y-auto overscroll-contain">
          {order.map((id) => (
            <VideoRow key={id} id={id} />
          ))}
        </div>
      </div>

      {source !== null && source.unavailable > 0 && (
        <p className="fade-in mt-3 flex items-start gap-2 px-1 text-sm text-warn">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          {t('work.unavailable', { count: source.unavailable })}
        </p>
      )}

      {/* justo debajo de la lista van el botón de descargar y el avance, uno sobre el otro en el mismo sitio */}
      <Collapse open={running || stats.todo > 0 || stats.ready === 0}>
        <div className="-mx-4 mt-5 grid px-4 pb-8" aria-live="polite">
          <div
            className={`col-start-1 row-start-1 flex items-center transition-opacity duration-500 ${running ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
            {...(running ? ({ inert: '' } as object) : {})}
          >
            <button className="btn-primary h-14 w-full text-lg" disabled={stats.todo === 0} onClick={() => void start()}>
              <Download size={20} />
              {stats.todo === 0 ? t('work.nothingToDo') : t('work.download', { count: stats.todo })}
            </button>
          </div>
          <div
            className={`col-start-1 row-start-1 transition-opacity duration-500 ${running ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
            {...(running ? {} : ({ inert: '' } as object))}
          >
            <div className="rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
              <div className="flex items-center gap-3 sm:gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
                  <Loader2 size={22} className="spin" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold leading-tight">{t('work.downloading')}</p>
                  <p className="truncate text-sm text-muted">
                    {t('work.progress', { done: stats.finished, total: stats.total })}
                    {stats.speed > 0 && ` · ${formatBytes(stats.speed, locale)}/s`}
                  </p>
                </div>
                <p className="font-display text-3xl font-extrabold tabular-nums text-brand">{stats.percent}%</p>
                <button className="btn-ghost shrink-0" onClick={cancel}>
                  <Square size={14} /> <span className="hidden sm:inline">{t('work.cancel')}</span>
                </button>
              </div>
              <div className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-sunken">
                <div className="brand-bar h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max(2, stats.percent)}%` }}>
                  <div className="sheen h-full w-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Collapse>

      <p className="fade-in mt-4 text-center text-xs text-muted">{t('work.kept')}</p>
    </section>
  )
}

/** formato de salida y calidad general. lo que se elige aquí vale para toda la lista */
function Options({ disabled, many }: { disabled: boolean; many: boolean }) {
  const t = useT()
  const locale = useLocale()
  const { format, pick, setFormat, setPick } = useSettings()

  // las calidades que se ofrecen salen de lo que los videos ya consultados tienen de verdad
  const known = useWorkspace(
    useShallow((s) => {
      const first = s.order.length === 1 ? s.items[s.order[0]]?.info : null
      if (first) return first.options[format].map((q) => JSON.stringify(q))
      const values = new Set<number>()
      for (const id of s.order) for (const q of s.items[id].info?.options[format] ?? []) values.add(q.value)
      return [...values].sort((a, b) => b - a).map((value) => JSON.stringify({ value, size: null }))
    }),
  )

  const options = useMemo(() => {
    const list: SelectOption<Pick>[] = []
    const qualities = known.map((k) => JSON.parse(k) as { value: number; size: number | null })
    // wav y flac no pierden nada, así que su única calidad es la del propio formato
    if (format === 'wav' || format === 'flac') return [{ value: 'max' as Pick, label: t('quality.lossless') }]
    list.push({ value: 'max', label: t('work.best') }, { value: 'min', label: t('work.lowest') })
    for (const q of qualities) list.push(many ? { ...qualityOption(q, format, t, locale), detail: undefined } : qualityOption(q, format, t, locale))
    // una calidad recordada de otra visita puede no estar entre las de estos videos, y aun así se muestra tal como se aplica
    if (typeof pick === 'number' && !qualities.some((q) => q.value === pick)) {
      const label = isVideoFormat(format) ? `${pick}p` : t('quality.kbps', { value: pick })
      list.push({ value: pick, label: t('work.upTo', { label }), tag: isVideoFormat(format) ? resolutionTag(pick) : undefined })
    }
    return list
  }, [known, format, pick, many, t, locale])

  const choosePick = (p: Pick) => {
    setPick(p)
    // la calidad general se impone a lo que se hubiera fijado fila por fila
    useWorkspace.setState((s) => ({ items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, it.pick === null ? it : { ...it, pick: null }])) }))
  }
  const chooseFormat = (f: OutputFormat) => {
    if (f === format) return
    setFormat(f)
    useWorkspace.setState((s) => ({ items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, it.pick === null ? it : { ...it, pick: null }])) }))
  }

  return (
    <div className="rise mt-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5" style={{ animationDelay: '60ms' }}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <FormatGroup title={t('work.video')} formats={VIDEO_FORMATS} current={format} onPick={chooseFormat} disabled={disabled} />
          <FormatGroup title={t('work.audio')} formats={AUDIO_FORMATS} current={format} onPick={chooseFormat} disabled={disabled} />
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.1em] text-muted">{t('work.quality')}</p>
          <Select label={t('work.quality')} value={format === 'wav' || format === 'flac' ? 'max' : pick} options={options} onChange={choosePick} disabled={disabled || options.length < 2} />
        </div>
      </div>
      <Collapse open={many && typeof pick === 'number'}>
        <p className="flex items-start gap-2 pt-3 text-sm text-muted">
          <Info size={15} className="mt-0.5 shrink-0 text-brand" />
          {t('work.qualityHint')}
        </p>
      </Collapse>
    </div>
  )
}

function FormatGroup({
  title,
  formats,
  current,
  onPick,
  disabled,
}: {
  title: string
  formats: readonly OutputFormat[]
  current: OutputFormat
  onPick: (f: OutputFormat) => void
  disabled: boolean
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.1em] text-muted">{title}</p>
      <div className="flex rounded-2xl border border-line bg-sunken p-1" role="group" aria-label={title}>
        {formats.map((f) => (
          <button
            key={f}
            disabled={disabled}
            aria-pressed={current === f}
            onClick={() => onPick(f)}
            className={`h-9 rounded-xl px-3 text-sm font-bold uppercase disabled:cursor-not-allowed sm:px-3.5 ${
              current === f ? 'bg-surface text-brand shadow-card' : 'text-muted hover:text-ink'
            }`}
          >
            {f}
          </button>
        ))}
      </div>
    </div>
  )
}

function ResultBanner({ open, ready, bytes, failed, saved }: { open: boolean; ready: number; bytes: number; failed: number; saved: number }) {
  const t = useT()
  const locale = useLocale()
  // al cerrarse (por ejemplo al vaciar la lista) se muestran las últimas cifras, no un resumen vacío
  const frozen = useRef({ ready, bytes, failed, saved })
  if (open) frozen.current = { ready, bytes, failed, saved }
  const s = frozen.current
  const single = s.ready === 1

  const readyIds = () => {
    const { format, pick } = useSettings.getState()
    const { items, order } = useWorkspace.getState()
    return order.filter((id) => items[id].selected && items[id].job?.state === 'done' && jobMatches(items[id], format, pick))
  }

  return (
    <div className="mb-6 overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
      <div className="relative p-6 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(50% 120% at 0% 0%, rgb(var(--good) / 0.12), transparent 70%)' }} />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-good">
              <CheckCircle2 size={18} /> {t('result.title')}
            </p>
            <p className="mt-1 font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">{t('result.files', { count: s.ready })}</p>
            <p className="mt-3 text-muted">{t('result.detail', { size: formatBytes(s.bytes, locale) })}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {s.saved === s.ready && <span className="fade-in chip bg-good-soft text-good">{t('result.savedAll')}</span>}
              {s.failed > 0 && <span className="chip bg-bad-soft text-bad">{t('result.failed', { count: s.failed })}</span>}
            </div>
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[17rem]">
            {single ? (
              <button className="btn-primary h-14 text-base" onClick={() => useWorkspace.getState().save(readyIds()[0])}>
                <Download size={20} /> {t('result.saveSingle')}
              </button>
            ) : (
              <>
                <button className="btn-primary h-14 text-base" onClick={() => useWorkspace.getState().saveZip(readyIds())}>
                  <FileArchive size={20} /> {t('result.saveZip')}
                </button>
                <button className="btn-ghost h-11" onClick={() => void useWorkspace.getState().saveSeparately(readyIds())}>
                  <Files size={16} /> {t('result.saveSeparately')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
