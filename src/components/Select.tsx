import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption<T> {
  value: T
  label: string
  /** etiqueta corta junto al nombre, como "4K" */
  tag?: string
  /** dato secundario a la derecha, como el peso o los cuadros por segundo */
  detail?: string
}

const LEAVE_MS = 220

/**
 * desplegable propio. la lista se dibuja fuera del flujo de la página, pegada al botón, para que
 * ningún contenedor con bordes redondeados la recorte, y se abre hacia arriba si abajo no cabe.
 */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
  compact = false,
  disabled = false,
}: {
  value: T
  options: SelectOption<T>[]
  onChange: (v: T) => void
  label: string
  compact?: boolean
  disabled?: boolean
}) {
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  // mounted mantiene la lista en pantalla mientras se desvanece, y shown dispara la animación
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)
  const [active, setActive] = useState(0)
  const [at, setAt] = useState<{ left: number; top: number; width: number; up: boolean; maxHeight: number } | null>(null)
  const current = options.find((o) => o.value === value) ?? options[0]

  const close = useCallback(() => {
    setShown(false)
    window.setTimeout(() => setMounted(false), LEAVE_MS)
  }, [])

  const open = () => {
    if (disabled || options.length === 0) return
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setMounted(true)
  }

  useLayoutEffect(() => {
    if (!mounted || !button.current) return
    const r = button.current.getBoundingClientRect()
    const width = Math.min(window.innerWidth - 16, Math.max(r.width, compact ? 272 : 320))
    const below = window.innerHeight - r.bottom - 16
    const above = r.top - 16
    const up = below < 220 && above > below
    setAt({
      // la lista se alinea con el borde derecho del botón, que es donde está la flecha
      left: Math.min(window.innerWidth - width - 8, Math.max(8, r.right - width)),
      top: up ? r.top - 6 : r.bottom + 6,
      width,
      up,
      maxHeight: Math.min(340, up ? above : below),
    })
    const f = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(f)
  }, [mounted, compact])

  useEffect(() => {
    if (!mounted) return
    const outside = (e: Event) => {
      const t = e.target as Node
      if (!menu.current?.contains(t) && !button.current?.contains(t)) close()
    }
    // si la página se mueve, la lista quedaría flotando lejos de su botón
    const moved = (e: Event) => !menu.current?.contains(e.target as Node) && close()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', moved, true)
    document.addEventListener('wheel', moved, { capture: true, passive: true })
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', moved, true)
      document.removeEventListener('wheel', moved, true)
      window.removeEventListener('resize', close)
    }
  }, [mounted, close])

  const choose = (v: T) => {
    if (v !== value) onChange(v)
    close()
    button.current?.focus()
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (!mounted) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        open()
      }
      return
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      choose(options[active].value)
    } else if (e.key === 'Tab') close()
  }

  // la opción recorrida con el teclado siempre queda a la vista
  useEffect(() => {
    if (shown) menu.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, shown])

  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled || options.length === 0}
        aria-haspopup="listbox"
        aria-expanded={mounted}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation()
          if (mounted) close()
          else open()
        }}
        onKeyDown={onKey}
        className={`inline-flex shrink-0 items-center justify-between gap-2 border font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
          compact ? 'h-9 rounded-xl px-3 text-sm' : 'h-11 w-full rounded-2xl px-4 text-[0.95rem] sm:w-auto sm:min-w-[15rem]'
        } ${mounted ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-surface text-ink hover:bg-sunken'}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{current?.label ?? ''}</span>
          {current?.tag && <span className="chip bg-brand-soft px-1.5 text-[0.65rem] text-brand">{current.tag}</span>}
        </span>
        <ChevronDown size={16} className={`shrink-0 transition-transform duration-300 ${mounted && shown ? 'rotate-180' : ''}`} />
      </button>

      {mounted &&
        at &&
        createPortal(
          <div
            ref={menu}
            role="listbox"
            aria-label={label}
            data-lenis-prevent=""
            className="soft-scroll fixed z-[200] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1.5 shadow-lift"
            style={{
              left: at.left,
              top: at.top,
              width: at.width,
              maxHeight: at.maxHeight,
              opacity: shown ? 1 : 0,
              transform: `translateY(${at.up ? '-100%' : '0'}) translateY(${shown ? 0 : at.up ? 6 : -6}px) scale(${shown ? 1 : 0.98})`,
              transformOrigin: at.up ? 'bottom' : 'top',
              transition: `opacity ${LEAVE_MS}ms ease, transform ${LEAVE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
          >
            {options.map((o, i) => {
              const selected = o.value === value
              return (
                <div
                  key={String(o.value)}
                  role="option"
                  data-i={i}
                  aria-selected={selected}
                  onPointerEnter={() => setActive(i)}
                  onClick={(e) => {
                    e.stopPropagation()
                    choose(o.value)
                  }}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm ${
                    selected ? 'bg-brand-soft font-semibold text-brand' : i === active ? 'bg-sunken text-ink' : 'text-ink'
                  }`}
                >
                  {/* el nombre de la calidad nunca se recorta, y si falta sitio se acorta el dato secundario */}
                  <span className="flex shrink-0 items-center gap-2">
                    <span>{o.label}</span>
                    {o.tag && <span className={`chip px-1.5 text-[0.65rem] ${selected ? 'bg-surface text-brand' : 'bg-brand-soft text-brand'}`}>{o.tag}</span>}
                  </span>
                  <span className={`min-w-0 flex-1 truncate text-right text-xs font-normal ${selected ? 'text-brand/80' : 'text-muted'}`}>{o.detail ?? ''}</span>
                  <Check size={15} strokeWidth={3} className={`shrink-0 transition-opacity ${selected ? 'opacity-100' : 'opacity-0'}`} />
                </div>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
