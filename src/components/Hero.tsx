import { useRef, useState } from 'react'
import { ArrowRight, ClipboardPaste, Gauge, Link2, ListVideo, Loader2, Unlock } from 'lucide-react'
import { Collapse } from './Collapse'
import { useDict, useT } from '../i18n'
import { useEngine } from '../store/engine'
import { useWorkspace } from '../store/workspace'
import { parseYouTubeLink, splitLinks } from '../../shared/youtube'
import type { FailCode } from '../lib/api'

const POINT_ICONS = [Gauge, ListVideo, Unlock]

export function Hero() {
  const t = useT()
  const dict = useDict()

  return (
    <section className="relative overflow-hidden">
      {/* un resplandor muy suave detrás del título, nada que compita con el campo del enlace */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        style={{
          background:
            'radial-gradient(60% 70% at 50% 0%, rgb(var(--brand) / 0.13) 0%, transparent 70%), radial-gradient(30% 40% at 85% 10%, rgb(255 122 60 / 0.10) 0%, transparent 70%)',
        }}
      />
      <div className="relative mx-auto max-w-3xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pt-20">
        {/* en pantallas anchas el título ocupa dos líneas y sobresale un poco del bloque de texto. en las estrechas
            la primera frase se reparte en dos renglones parejos, para que no quede una palabra suelta */}
        <h1 className="font-display text-[2.3rem] font-extrabold leading-[1.05] sm:text-[3.3rem] lg:-mx-24 lg:text-[3.8rem]">
          <span className="block [text-wrap:balance] lg:whitespace-nowrap">{t('hero.titleA')}</span>
          <span className="block">
            <span className="land text-brand">{t('hero.titleLand')}</span> {t('hero.titleB')}
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted">{t('hero.subtitle')}</p>

        <LinkBar className="mt-10" />
        <p className="mt-4 text-sm text-muted">{t('hero.hint')}</p>

        <ul className="mt-16 grid gap-4 text-left sm:grid-cols-3">
          {dict.hero.points.map((p, i) => {
            const Icon = POINT_ICONS[i]
            return (
              <li key={p.title} className="rounded-2xl border border-line bg-surface p-5 shadow-card transition-transform duration-300 hover:-translate-y-1">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Icon size={20} />
                </span>
                <p className="mt-4 font-display text-[1.05rem] font-bold leading-snug">{p.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{p.text}</p>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

/** el campo donde se pega el enlace. al pegar uno válido se busca solo, sin tener que pulsar nada más */
export function LinkBar({ className = '', onDone }: { className?: string; onDone?: () => void }) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<FailCode | null>(null)
  // la sacudida se apaga sola al terminar, y así se puede repetir con el siguiente error
  const [shaking, setShaking] = useState(false)
  const adding = useWorkspace((s) => s.adding)
  const add = useWorkspace((s) => s.add)

  const submit = async (value: string) => {
    if (adding) return
    if (!splitLinks(value).some((l) => parseYouTubeLink(l))) {
      setError('invalid')
      setShaking(true)
      input.current?.focus()
      return
    }
    setError(null)
    const fail = await add(value)
    if (fail === 'offline') {
      void useEngine.getState().check()
      useEngine.getState().openHelp()
      return
    }
    if (fail) {
      setError(fail)
      setShaking(true)
      return
    }
    setText('')
    onDone?.()
  }

  const paste = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim()
      if (!clip) return
      setText(clip)
      void submit(clip)
    } catch {
      // si el navegador no deja leer el portapapeles, queda el campo listo para pegar a mano
      input.current?.focus()
    }
  }

  return (
    <div className={className}>
      <form
        onAnimationEnd={() => setShaking(false)}
        onSubmit={(e) => {
          e.preventDefault()
          void submit(text)
        }}
        className={`flex items-center gap-1.5 rounded-[26px] border bg-surface p-2 shadow-card transition-[border-color,box-shadow] duration-300 focus-within:border-brand focus-within:shadow-lift ${
          error ? 'border-bad/60' : 'border-line'
        } ${shaking ? 'shake' : ''}`}
      >
        <span className="ml-3 hidden shrink-0 text-muted sm:block">
          <Link2 size={22} />
        </span>
        <input
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (error) setError(null)
          }}
          onPaste={(e) => {
            const clip = e.clipboardData.getData('text').trim()
            if (!splitLinks(clip).some((l) => parseYouTubeLink(l))) return
            e.preventDefault()
            setText(clip)
            void submit(clip)
          }}
          placeholder={t('hero.placeholder')}
          aria-label={t('hero.label')}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          disabled={adding}
          className="h-12 min-w-0 flex-1 bg-transparent px-2 text-base outline-none sm:h-14 sm:text-lg"
        />
        <button
          type="button"
          onClick={paste}
          disabled={adding}
          data-tip={t('hero.paste')}
          aria-label={t('hero.paste')}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-muted hover:bg-sunken hover:text-brand disabled:opacity-50"
        >
          <ClipboardPaste size={20} />
        </button>
        <button type="submit" disabled={adding} className="btn-primary h-12 shrink-0 px-5 text-base sm:h-14 sm:px-7 sm:text-lg">
          {adding ? <Loader2 size={20} className="spin" /> : <ArrowRight size={20} />}
          <span className="hidden sm:inline">{adding ? t('hero.searching') : t('hero.go')}</span>
        </button>
      </form>
      <Collapse open={error !== null}>
        <p className="pt-3 text-sm font-medium text-bad">{error ? t(`errors.${error}`) : ''}</p>
      </Collapse>
    </div>
  )
}
