// las ventanas emergentes de la página: vista previa de un video, añadir enlaces y preferencias de cookies.

import { useEffect, useRef, useState } from 'react'
import { Check, Cookie, ExternalLink, Info, Loader2, Play, TriangleAlert } from 'lucide-react'
import { FadeImg } from './FadeImg'
import { LinkBar } from './Hero'
import { Modal } from './Modal'
import { Switch } from './Switch'
import { useDict, useLocale, useT } from '../i18n'
import { formatDuration, resolutionTag } from '../lib/format'
import { qualityDetail, qualityLabel } from '../lib/quality'
import { useConsent, type Consent } from '../store/consent'
import { useModals } from '../store/modals'
import { useSettings } from '../store/settings'
import { isActive, targetQuality, useWorkspace } from '../store/workspace'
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
            {item.info?.trimmed && (
              <p className="fade-in mt-2 flex items-start gap-2 text-xs leading-relaxed text-muted">
                <Info size={14} className="mt-0.5 shrink-0" /> {t('preview.trimmed')}
              </p>
            )}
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
