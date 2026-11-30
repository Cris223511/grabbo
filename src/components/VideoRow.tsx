import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AlertCircle, Check, Download, GripVertical, Loader2, Play, RotateCcw, Trash2 } from 'lucide-react'
import { Checkbox } from './Checkbox'
import { FadeImg } from './FadeImg'
import { Select } from './Select'
import { useLocale, useT } from '../i18n'
import { formatBytes, formatDuration, formatEta } from '../lib/format'
import { qualityLabel, qualityOption } from '../lib/quality'
import { useModals } from '../store/modals'
import { useSettings } from '../store/settings'
import { isActive, jobMatches, lacksFormat, targetQuality, useWorkspace, type Item } from '../store/workspace'
import { isVideoFormat } from '../../shared/types'
import { thumbUrl } from '../../shared/youtube'

const iconBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface hover:text-brand disabled:pointer-events-none disabled:opacity-40'

export const VideoRow = memo(function VideoRow({ id }: { id: string }) {
  const t = useT()
  const item = useWorkspace((s) => s.items[id])
  const setSelected = useWorkspace((s) => s.setSelected)
  const remove = useWorkspace((s) => s.remove)
  const ensureInfo = useWorkspace((s) => s.ensureInfo)
  const row = useRef<HTMLDivElement>(null)

  // las calidades de cada video se consultan cuando su fila entra en pantalla, y así una lista larga no dispara cientos de consultas
  const pending = item?.infoState === 'idle'
  useEffect(() => {
    const el = row.current
    if (!el || !pending) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && ensureInfo(id), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [id, pending, ensureInfo])

  // mientras se arrastra, la fila cambia de sitio en cuanto el puntero entra en otra, y las demás se acomodan solas
  const [held, setHeld] = useState(false)
  // la entrada suave es solo para cuando la fila aparece. si se dejara puesta, se repetiría cada vez que la fila cambia de sitio
  const [entered, setEntered] = useState(false)
  const release = useRef<(() => void) | null>(null)
  useEffect(() => () => release.current?.(), [])
  const grab = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !row.current) return
    e.preventDefault()
    const list = row.current.parentElement
    if (!list) return
    setHeld(true)
    const onMove = (ev: PointerEvent) => {
      const box = list.getBoundingClientRect()
      // cerca de los bordes la lista se desplaza para poder llegar a filas que no están a la vista
      if (ev.clientY < box.top + 36) list.scrollTop -= 14
      else if (ev.clientY > box.bottom - 36) list.scrollTop += 14
      const rows = [...list.children]
      const over = rows.findIndex((el) => {
        const r = el.getBoundingClientRect()
        return ev.clientY >= r.top && ev.clientY < r.bottom
      })
      if (over >= 0 && rows[over] !== row.current) useWorkspace.getState().move(id, over)
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      release.current = null
      setHeld(false)
    }
    release.current = stop
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const nudge = (step: number) => {
    const s = useWorkspace.getState()
    s.move(id, s.order.indexOf(id) + step)
  }

  if (!item) return null
  const busy = isActive(item)
  const toggle = () => !busy && setSelected([id], !item.selected)

  return (
    <div
      ref={row}
      role="listitem"
      onClick={toggle}
      onAnimationEnd={() => setEntered(true)}
      className={`row-lazy ${entered ? '' : 'fade-in'} group flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/70 px-3 py-2.5 transition-[background-color,opacity] duration-300 last:border-b-0 hover:bg-sunken/70 sm:flex-nowrap ${
        held ? 'relative z-10 select-none bg-surface shadow-card' : item.selected ? '' : 'opacity-55'
      }`}
    >
      <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-0">
        <button
          type="button"
          data-tip={held ? undefined : t('work.reorder')}
          aria-label={t('work.reorder')}
          onPointerDown={grab}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            nudge(e.key === 'ArrowUp' ? -1 : 1)
          }}
          onClick={(e) => e.stopPropagation()}
          style={{ touchAction: 'none' }}
          className="-mr-1.5 grid h-8 w-5 shrink-0 cursor-grab place-items-center rounded-md text-muted/70 transition-colors hover:bg-surface hover:text-ink active:cursor-grabbing"
        >
          <GripVertical size={16} />
        </button>
        <Checkbox state={item.selected ? 'all' : 'none'} label={item.title} disabled={busy} onChange={toggle} />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            useModals.getState().set({ preview: id })
          }}
          data-tip={t('work.preview')}
          aria-label={t('work.preview')}
          className="group/thumb relative h-[46px] w-[82px] shrink-0 overflow-hidden rounded-lg bg-sunken"
        >
          <FadeImg src={thumbUrl(id)} alt="" loading="lazy" className="h-full w-full object-cover group-hover/thumb:scale-105" />
          <span className="absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 group-hover/thumb:opacity-100">
            <Play size={18} fill="currentColor" />
          </span>
          {item.duration > 0 && (
            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[0.62rem] font-semibold leading-4 text-white">{formatDuration(item.duration)}</span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.95rem] font-medium" data-tip={item.title}>
            {item.title}
          </p>
          <p className="truncate text-xs text-muted">{item.channel || (item.infoState === 'loading' ? t('work.checking') : ' ')}</p>
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-8 sm:pl-0" onClick={(e) => e.stopPropagation()}>
        <RowQuality item={item} />
        <RowStatus item={item} />
        <button className={`${iconBtn} hover:!bg-bad-soft hover:!text-bad`} data-tip={t('work.remove')} aria-label={t('work.remove')} onClick={() => remove([id])}>
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  )
})

/** la calidad que le toca a esta fila. el desplegable solo ofrece lo que el video tiene de verdad */
function RowQuality({ item }: { item: Item }) {
  const t = useT()
  const locale = useLocale()
  const format = useSettings((s) => s.format)
  const pick = useSettings((s) => s.pick)
  const setPick = useWorkspace((s) => s.setPick)

  if (item.infoState === 'error') return null
  if (!item.info) {
    return (
      <span className="fade-in flex h-9 items-center gap-1.5 px-2 text-xs text-muted" data-tip={t('work.checking')}>
        <Loader2 size={14} className="spin" />
      </span>
    )
  }
  if (lacksFormat(item, format)) {
    return <span className="fade-in chip bg-warn-soft text-warn">{t('work.notInFormat', { format: format.toUpperCase() })}</span>
  }
  const options = item.info.options[format]
  const target = targetQuality(item, format, pick)!
  // los formatos sin pérdida tienen una sola calidad, así que no hay nada que elegir
  if (options.length === 1 && !isVideoFormat(format)) {
    return <span className="fade-in chip h-9 bg-sunken px-3 text-muted">{qualityLabel(target, format, t)}</span>
  }
  return (
    <Select
      compact
      label={t('work.rowQuality')}
      value={target.value}
      options={options.map((q) => qualityOption(q, format, t, locale))}
      onChange={(v) => setPick(item.id, v)}
      disabled={isActive(item)}
    />
  )
}

function RowStatus({ item }: { item: Item }) {
  const t = useT()
  const locale = useLocale()
  const format = useSettings((s) => s.format)
  const pick = useSettings((s) => s.pick)
  const retry = useWorkspace((s) => s.retry)
  const save = useWorkspace((s) => s.save)
  const job = item.job

  const failure = job?.state === 'error' ? (job.error ?? 'unknown') : item.infoState === 'error' ? (item.infoError ?? 'unknown') : null
  if (failure) {
    const text = t(`errors.${failure}`)
    return (
      <div className="fade-in flex min-w-0 items-center gap-1">
        <span className="chip max-w-[11rem] bg-bad-soft text-bad sm:max-w-[15rem]" data-tip={job?.detail ? `${text} ${job.detail}` : text}>
          <AlertCircle size={13} className="shrink-0" />
          <span className="truncate">{text}</span>
        </span>
        <button className={iconBtn} data-tip={t('work.retry')} aria-label={t('work.retry')} onClick={() => void retry(item.id)}>
          <RotateCcw size={15} />
        </button>
      </div>
    )
  }

  if (job?.state === 'queued') return <span className="fade-in chip bg-sunken text-muted">{t('status.queued')}</span>

  if (job?.state === 'downloading') {
    const tip = [job.speed ? `${formatBytes(job.speed, locale)}/s` : '', job.eta ? t('status.left', { time: formatEta(job.eta) }) : ''].filter(Boolean).join(' · ')
    return (
      <div className="fade-in flex items-center gap-2" data-tip={tip || t('status.downloading')}>
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-sunken sm:w-24">
          <div className="brand-bar h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${job.percent}%` }} />
        </div>
        <span className="w-9 text-right text-xs font-semibold tabular-nums text-brand">{Math.floor(job.percent)}%</span>
      </div>
    )
  }

  if (job?.state === 'processing') {
    return (
      <span className="fade-in flex items-center gap-2 text-sm font-medium text-brand">
        <Loader2 size={16} className="spin" />
        <span className="hidden sm:inline">{t(isVideoFormat(job.format) ? 'status.merging' : 'status.converting')}</span>
      </span>
    )
  }

  if (job?.state === 'done') {
    // si después se eligió otro formato u otra calidad, el archivo listo se sigue mostrando con el nombre de lo que es
    const stale = !jobMatches(item, format, pick)
    const what = `${job.format.toUpperCase()}${job.quality ? ` · ${qualityLabel(job.quality, job.format, t)}` : ''}`
    return (
      <div className="fade-in flex items-center gap-1.5">
        {job.size != null && <span className="hidden text-xs text-muted md:inline">{formatBytes(job.size, locale)}</span>}
        <span className={`chip ${stale ? 'bg-sunken text-muted' : 'bg-good-soft text-good'}`} data-tip={what}>
          {item.saved && <Check size={12} strokeWidth={3} />}
          {stale ? what : t(item.saved ? 'status.saved' : 'status.done')}
        </span>
        <button className={iconBtn} data-tip={t(item.saved ? 'work.saveAgain' : 'work.saveOne')} aria-label={t('work.saveOne')} onClick={() => save(item.id)}>
          <Download size={16} />
        </button>
      </div>
    )
  }
  return null
}
