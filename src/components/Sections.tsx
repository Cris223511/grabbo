// las secciones informativas que van debajo de la zona de descarga: cómo funciona y los formatos.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ClipboardPaste, FolderDown, Music, SlidersHorizontal, Video } from 'lucide-react'
import { useDict } from '../i18n'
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

  // cada tarjeta deja elegido su formato, sin mover la página de donde está
  const choose = (f: OutputFormat) => setFormat(f)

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
