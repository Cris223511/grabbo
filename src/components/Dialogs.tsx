// las ventanas emergentes de la página: vista previa de un video, añadir enlaces, encender el motor y preferencias de cookies.

import { useEffect, useRef, useState } from 'react'
import { Check, CheckCircle2, Cookie, Copy, ExternalLink, Loader2, Play, Power, TriangleAlert } from 'lucide-react'
import { FadeImg } from './FadeImg'
import { LinkBar } from './Hero'
import { Modal } from './Modal'
import { Switch } from './Switch'
import { useDict, useLocale, useT } from '../i18n'
import { formatDuration, resolutionTag } from '../lib/format'
import { qualityDetail, qualityLabel } from '../lib/quality'
import { useConsent, type Consent } from '../store/consent'
import { useEngine } from '../store/engine'
import { useModals } from '../store/modals'
import { useSettings } from '../store/settings'
import { isActive, targetQuality, useWorkspace } from '../store/workspace'
import { ENGINE_PORT, REPO_URL } from '../config/site'
import { isVideoFormat } from '../../shared/types'
import { thumbUrl, watchUrl } from '../../shared/youtube'

/** guarda el último valor que no fue nulo, para que el contenido siga visible mientras la ventana se cierra */
function useLast<T>(value: T | null): T | null {
  const last = useRef(value)
  if (value !== null) last.current = value
  return last.current
}

export function PreviewModal() {
  const t = useT()
  const locale = useLocale()
  const openId = useModals((s) => s.preview)
  const id = useLast(openId)
  const item = useWorkspace((s) => (id ? s.items[id] : undefined))
  const format = useSettings((s) => s.format)
  const pick = useSettings((s) => s.pick)
  const playerAllowed = useConsent((s) => s.player)
  const [playing, setPlaying] = useState(false)
  const [asked, setAsked] = useState(false)
  // la miniatura grande no existe en todos los videos, y si falla se usa la pequeña
  const [smallThumb, setSmallThumb] = useState(false)

  useEffect(() => {
    setPlaying(false)
    setAsked(false)
    setSmallThumb(false)
    if (openId) useWorkspace.getState().ensureInfo(openId)
  }, [openId])

  const close = () => useModals.getState().set({ preview: null })
  const play = () => (playerAllowed ? setPlaying(true) : setAsked(true))
  const allowAndPlay = () => {
    const c = useConsent.getState()
    c.save({ settings: c.settings, player: true })
    setPlaying(true)
  }

  const options = item?.info?.options[format] ?? []
  const target = item ? targetQuality(item, format, pick) : null
  const locked = !!item && isActive(item)

  return (
    <Modal open={openId !== null} onClose={close} label={item?.title ?? t('work.preview')} closeLabel={t('preview.close')} wide>
      {id && item && (
        <>
          <div className="relative aspect-video w-full overflow-hidden bg-black">
            {playing && openId ? (
              <iframe
                className="fade-in absolute inset-0 h-full w-full"
                src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
                title={item.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : (
              <>
                <FadeImg
                  key={`${id}-${smallThumb}`}
                  src={thumbUrl(id, smallThumb ? 'mqdefault' : 'hq720')}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={() => setSmallThumb(true)}
                />
                <div className="absolute inset-0 grid place-items-center bg-black/25">
                  {asked ? (
                    <div className="fade-in mx-4 max-w-sm rounded-2xl bg-surface/95 p-4 text-center shadow-lift backdrop-blur">
                      <p className="text-sm text-muted">{t('preview.playerOff')}</p>
                      <button className="btn-primary mt-3 h-11 px-5 text-sm" onClick={allowAndPlay}>
                        <Play size={16} fill="currentColor" /> {t('preview.enablePlayer')}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={play}
                      aria-label={t('preview.play')}
                      data-tip={t('preview.play')}
                      className="grid h-16 w-16 place-items-center rounded-full bg-white/95 text-brand shadow-lift hover:scale-110"
                    >
                      <Play size={28} fill="currentColor" className="translate-x-0.5" />
                    </button>
                  )}
                </div>
                {item.duration > 0 && <span className="absolute bottom-3 right-3 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-semibold text-white">{formatDuration(item.duration)}</span>}
              </>
            )}
          </div>

          <div className="p-5 sm:p-7">
            <h2 className="font-display text-xl font-bold leading-snug sm:text-2xl">{item.title}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              {item.channel && <span>{item.channel}</span>}
              <a
                href={watchUrl(id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand"
              >
                {t('preview.openYoutube')} <ExternalLink size={13} />
              </a>
            </div>

            <h3 className="mt-6 text-xs font-bold uppercase tracking-[0.1em] text-muted">{t('preview.qualities', { format: format.toUpperCase() })}</h3>
            {!item.info ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                {item.infoState === 'error' ? (
                  <>
                    <TriangleAlert size={15} className="text-bad" /> {t(`errors.${item.infoError ?? 'unknown'}`)}
                  </>
                ) : (
                  <>
                    <Loader2 size={15} className="spin" /> {t('preview.loading')}
                  </>
                )}
              </p>
            ) : options.length === 0 ? (
              <p className="mt-3 text-sm text-warn">{t('preview.none', { format: format.toUpperCase() })}</p>
            ) : (
              // cada calidad real del video es un botón, y al pulsarla queda elegida para esta fila
              <div className="fade-in mt-3 grid gap-2 sm:grid-cols-2">
                {options.map((q) => {
                  const on = target?.value === q.value
                  const tag = isVideoFormat(format) ? resolutionTag(q.value) : undefined
                  return (
                    <button
                      key={q.value}
                      disabled={locked}
                      aria-pressed={on}
                      onClick={() => useWorkspace.getState().setPick(id, q.value)}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left disabled:cursor-not-allowed ${
                        on ? 'border-brand bg-brand-soft' : 'border-line hover:bg-sunken'
                      }`}
                    >
                      <span className={`flex items-center gap-2 font-semibold ${on ? 'text-brand' : ''}`}>
                        {qualityLabel(q, format, t)}
                        {tag && <span className="chip bg-brand-soft px-1.5 text-[0.65rem] text-brand">{tag}</span>}
                      </span>
                      <span className="text-right text-xs text-muted">{qualityDetail(q, format, t, locale)}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  )
}

export function AddModal() {
  const t = useT()
  const open = useModals((s) => s.add)
  const close = () => useModals.getState().set({ add: false })
  return (
    <Modal open={open} onClose={close} label={t('add.title')} closeLabel={t('add.close')}>
      <div className="p-5 sm:p-7">
        <h2 className="font-display text-2xl font-bold">{t('add.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('hero.hint')}</p>
        {/* se vuelve a montar al abrir para empezar con el campo vacío */}
        <LinkBar key={String(open)} className="mt-5" onDone={close} />
      </div>
    </Modal>
  )
}

function Command({ lines }: { lines: string[] }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* sin permiso para el portapapeles, el texto se puede seleccionar a mano */
    }
  }
  return (
    <div className="mt-2 flex items-start gap-2 rounded-2xl bg-sunken p-3 pl-4">
      <pre className="soft-scroll min-w-0 flex-1 overflow-x-auto font-mono text-[0.82rem] leading-relaxed text-ink">{lines.join('\n')}</pre>
      <button
        onClick={copy}
        aria-label={t('engine.copy')}
        data-tip={copied ? t('engine.copied') : t('engine.copy')}
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-surface ${copied ? 'text-good' : 'text-muted hover:text-brand'}`}
      >
        {copied ? <Check size={15} strokeWidth={3} /> : <Copy size={15} />}
      </button>
    </div>
  )
}

const COMMANDS = [['winget install OpenJS.NodeJS.LTS Gyan.FFmpeg'], [`git clone ${REPO_URL}.git`, 'cd grabbo'], ['npm install', 'npm run motor']]

export function EngineModal() {
  const t = useT()
  const { engine } = useDict()
  const open = useEngine((s) => s.helpOpen)
  const status = useEngine((s) => s.status)
  const health = useEngine((s) => s.health)
  const close = useEngine((s) => s.closeHelp)
  const online = status === 'online'
  const local = `http://localhost:${ENGINE_PORT}`
  const [before, after] = engine.alt.split('{url}')

  return (
    <Modal open={open} onClose={close} label={engine.title} closeLabel={engine.close}>
      <div className="p-5 sm:p-7">
        <div className="flex items-start gap-4 pr-8">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Power size={22} />
          </span>
          <div>
            <h2 className="font-display text-2xl font-bold">{engine.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{engine.text}</p>
          </div>
        </div>

        <ol className="mt-6 space-y-4">
          {engine.steps.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.95rem] font-medium">{step}</p>
                <Command lines={COMMANDS[i]} />
              </div>
            </li>
          ))}
        </ol>

        <div
          key={status}
          className={`fade-in mt-6 flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold ${
            online ? 'border-good/30 bg-good-soft text-good' : 'border-line bg-sunken text-muted'
          }`}
        >
          {online ? <CheckCircle2 size={18} /> : <Loader2 size={18} className="spin" />}
          {online ? engine.connected : engine.waiting}
        </div>
        {online && health && !health.ffmpeg && (
          <p className="fade-in mt-3 flex items-start gap-2 text-sm text-warn">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" /> {engine.ffmpegMissing}
          </p>
        )}

        <p className="mt-4 text-xs leading-relaxed text-muted">{engine.permission}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          {before}
          <a href={local} className="font-semibold text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand">
            {local}
          </a>
          {after}
        </p>
        <p className="sr-only" aria-live="polite">
          {online ? t('nav.engineOn') : ''}
        </p>
      </div>
    </Modal>
  )
}

/** preferencias de cookies, donde cada permiso se aplica en cuanto se cambia */
export function CookieModal() {
  const { cookies } = useDict()
  const open = useModals((s) => s.cookies)
  const state = useConsent()
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (open) setSaved(false)
  }, [open])

  const change = (patch: Partial<Consent>) => {
    state.save({ settings: state.settings, player: state.player, ...patch })
    setSaved(true)
  }
  const rows: { key: keyof Consent; title: string; text: string }[] = [
    { key: 'settings', title: cookies.settings.title, text: cookies.settings.text },
    { key: 'player', title: cookies.player.title, text: cookies.player.text },
  ]

  return (
    <Modal open={open} onClose={() => useModals.getState().set({ cookies: false })} label={cookies.panelTitle} closeLabel={cookies.close}>
      <div className="p-5 sm:p-7">
        <div className="flex items-start gap-4 pr-8">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Cookie size={22} />
          </span>
          <div>
            <h2 className="font-display text-xl font-bold">{cookies.panelTitle}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{cookies.panelText}</p>
          </div>
        </div>

        <ul className="mt-6 divide-y divide-line rounded-2xl border border-line">
          <li className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="font-semibold">{cookies.necessary.title}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">{cookies.necessary.text}</p>
            </div>
            <Switch checked disabled label={cookies.necessary.title} onChange={() => undefined} />
          </li>
          {rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-4 p-4">
              <div>
                <p className="font-semibold">{r.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-muted">{r.text}</p>
              </div>
              <Switch checked={state[r.key]} label={r.title} onChange={(v) => change({ [r.key]: v })} />
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary h-11 px-5" onClick={() => (state.acceptAll(), setSaved(true))}>
            {cookies.acceptAll}
          </button>
          <button className="inline-flex h-11 items-center rounded-2xl border border-line px-5 font-semibold transition-colors hover:bg-sunken" onClick={() => (state.rejectAll(), setSaved(true))}>
            {cookies.rejectAll}
          </button>
          <span className={`inline-flex items-center gap-1.5 text-sm text-good transition-opacity duration-300 ${saved ? 'opacity-100' : 'opacity-0'}`}>
            <Check size={15} /> {cookies.savedNote}
          </span>
        </div>
      </div>
    </Modal>
  )
}
