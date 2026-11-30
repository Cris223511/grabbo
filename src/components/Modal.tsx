import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { lockScroll } from '../lib/lenis'

/**
 * ventana emergente centrada. queda montada aunque esté cerrada para que tanto la entrada como
 * la salida se animen, y mientras está abierta la página de fondo no se desplaza.
 */
export function Modal({
  open,
  onClose,
  label,
  closeLabel,
  wide = false,
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  closeLabel: string
  wide?: boolean
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    lockScroll(true)
    return () => {
      window.removeEventListener('keydown', onKey)
      lockScroll(false)
    }
  }, [open, onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6"
      aria-hidden={!open}
      // inert saca del recorrido con el teclado lo que está cerrado
      {...(open ? {} : ({ inert: '' } as object))}
      // al cerrar se espera a que termine la animación antes de ocultarlo del todo
      style={{ visibility: open ? 'visible' : 'hidden', transition: open ? 'none' : 'visibility 0s linear 0.45s' }}
    >
      <div className={`veil absolute inset-0 ${open ? 'on' : ''}`} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-lenis-prevent=""
        className={`soft-scroll relative max-h-[calc(100dvh-1.5rem)] w-full overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface shadow-lift transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] sm:max-h-[calc(100dvh-3rem)] ${
          wide ? 'max-w-3xl' : 'max-w-lg'
        } ${open ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-5 scale-[0.97] opacity-0'}`}
      >
        <button
          className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl bg-surface/80 text-muted backdrop-blur hover:bg-sunken hover:text-ink"
          onClick={onClose}
          aria-label={closeLabel}
        >
          <X size={20} />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}
