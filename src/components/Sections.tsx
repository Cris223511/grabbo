// las secciones informativas que van debajo de la zona de descarga: cómo funciona, los formatos y el motor.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ClipboardPaste, FolderDown, Globe, HardDrive, MonitorSmartphone, Music, Power, SlidersHorizontal, Video } from 'lucide-react'
import { EnginePill } from './Header'
import { useDict, useT } from '../i18n'
import { scrollToTarget } from '../lib/lenis'
import { useEngine } from '../store/engine'
import { useSettings } from '../store/settings'
import { AUDIO_FORMATS, isVideoFormat, VIDEO_FORMATS, type OutputFormat } from '../../shared/types'

/** muestra su contenido con una entrada suave la primera vez que aparece en pantalla */
function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        setSeen(true)
        io.disconnect()
      },
      { threshold: 0.18 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={`${className} transition-[opacity,transform] duration-700 ease-out ${seen ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'}`}
      style={{ transitionDelay: seen ? `${delay}ms` : '0ms' }}
    >
      {children}
    </div>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <Reveal>
      <h2 className="text-center font-display text-3xl font-extrabold sm:text-4xl">{children}</h2>
    </Reveal>
  )
}

const STEP_ICONS = [ClipboardPaste, SlidersHorizontal, FolderDown]

export function HowItWorks() {
  const { how } = useDict()
  return (
    <section id="como-funciona" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-16 sm:px-6">
      <Heading>{how.title}</Heading>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {how.steps.map((s, i) => {
          const Icon = STEP_ICONS[i]
          return (
            <li key={s.title}>
              <Reveal delay={i * 120} className="h-full">
                <div className="group relative h-full overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-card hover:-translate-y-1">
                  {/* el número grande de fondo da el orden sin ocupar espacio */}
                  <span aria-hidden className="pointer-events-none absolute -right-2 -top-6 font-display text-[7rem] font-extrabold leading-none text-brand/[0.07] group-hover:text-brand/[0.14]">
                    {i + 1}
                  </span>
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-soft text-brand">
                    <Icon size={22} />
                  </span>
                  <h3 className="mt-5 font-display text-xl font-bold">{s.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
                </div>
              </Reveal>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function Formats() {
  const { formats } = useDict()
  const current = useSettings((s) => s.format)
  const setFormat = useSettings((s) => s.setFormat)

  // cada tarjeta deja elegido su formato y sube hasta la zona de descarga
  const choose = (f: OutputFormat) => {
    setFormat(f)
    scrollToTarget(0)
  }

  return (
    <section id="formatos" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-16 sm:px-6">
      <Heading>{formats.title}</Heading>
      <Reveal delay={80}>
        <p className="mx-auto mt-3 max-w-xl text-center leading-relaxed text-muted">{formats.intro}</p>
      </Reveal>
      <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[...VIDEO_FORMATS, ...AUDIO_FORMATS].map((f, i) => {
          const video = isVideoFormat(f)
          const on = current === f
          return (
            <Reveal key={f} delay={(i % 4) * 80} className="h-full">
              <button
                onClick={() => choose(f)}
                aria-pressed={on}
                className={`group h-full w-full rounded-3xl border p-4 text-left shadow-card hover:-translate-y-1 sm:p-5 ${on ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}
              >
                <span className="flex items-center justify-between">
                  <span className={`font-display text-2xl font-extrabold uppercase ${on ? 'text-brand' : 'group-hover:text-brand'}`}>{f}</span>
                  <span className={`chip ${on ? 'bg-surface text-brand' : 'bg-sunken text-muted'}`}>
                    {video ? <Video size={12} /> : <Music size={12} />}
                    {video ? formats.video : formats.audio}
                  </span>
                </span>
                <span className="mt-2 block text-sm leading-relaxed text-muted">{formats.cards[f]}</span>
              </button>
            </Reveal>
          )
        })}
      </div>
    </section>
  )
}

export function Motor() {
  const t = useT()
  const { motor } = useDict()
  const status = useEngine((s) => s.status)
  const openHelp = useEngine((s) => s.openHelp)
  const online = status === 'online'

  return (
    <section id="motor" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-16 sm:px-6">
      <Reveal>
        <div className="relative overflow-hidden rounded-[2rem] border border-line bg-surface p-6 shadow-card sm:p-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(45% 90% at 100% 0%, rgb(var(--brand) / 0.12), transparent 70%)' }}
          />
          <div className="relative grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-center">
            <div>
              <h2 className="font-display text-3xl font-extrabold sm:text-4xl">{motor.title}</h2>
              <p className="mt-3 leading-relaxed text-muted">{motor.text}</p>
              <ul className="mt-6 space-y-3">
                {motor.points.map((p) => (
                  <li key={p} className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white">
                      <Check size={12} strokeWidth={3.5} />
                    </span>
                    <span className="leading-relaxed">{p}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button className="btn-primary h-12 px-6" onClick={openHelp}>
                  <Power size={18} /> {motor.button}
                </button>
                <EnginePill always />
              </div>
            </div>

            {/* el recorrido de un pedido: la página lo envía al motor, y el motor habla con youtube y entrega el archivo */}
            <div className="live flex items-center justify-between gap-2 rounded-3xl border border-line bg-sunken p-5 sm:p-6" aria-hidden>
              <Node icon={<MonitorSmartphone size={22} />} label="Grabbo" />
              <Wire active={online} />
              <Node icon={<HardDrive size={22} />} label={t('footer.cols.0.links.3')} strong pulse={!online} />
              <Wire active={online} delay="1.2s" />
              <Node icon={<Globe size={22} />} label="YouTube" />
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  )
}

function Node({ icon, label, strong = false, pulse = false }: { icon: ReactNode; label: string; strong?: boolean; pulse?: boolean }) {
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-2 text-center">
      <span className={`relative grid h-14 w-14 place-items-center rounded-2xl shadow-card ${strong ? 'bg-brand text-white' : 'bg-surface text-brand'}`}>
        {pulse && <span className="pulse-ring absolute inset-0 rounded-2xl bg-brand" />}
        <span className="relative">{icon}</span>
      </span>
      <span className="text-xs font-semibold text-muted">{label}</span>
    </div>
  )
}

/** el cable entre dos nodos, con un punto que viaja cuando el motor está encendido */
function Wire({ active, delay = '0s' }: { active: boolean; delay?: string }) {
  return (
    <div className="relative -mt-6 h-0.5 min-w-4 flex-1 rounded-full bg-line">
      <span
        className={`absolute -top-1 h-2.5 w-2.5 rounded-full bg-brand transition-opacity duration-500 ${active ? 'opacity-100' : 'opacity-0'}`}
        style={{ animation: `wire 2.4s ease-in-out ${delay} infinite` }}
      />
    </div>
  )
}
