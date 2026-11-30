import { ExternalLink } from 'lucide-react'
import { goToSection, SECTIONS } from './Header'
import { Logo } from './Logo'
import { REPO_URL } from '../config/site'
import { useDict } from '../i18n'
import { useModals } from '../store/modals'

// destinos de cada enlace, en el mismo orden que las columnas del diccionario. los que empiezan con # se resuelven dentro de la página.
const DEST: string[][] = [
  SECTIONS.map((id) => `#${id}`),
  [REPO_URL, `${REPO_URL}/issues`, `${REPO_URL}/blob/main/CHANGELOG.md`, `${REPO_URL}/releases`],
  ['#cookies', `${REPO_URL}/blob/main/LICENSE`],
  ['https://react.dev', 'https://vite.dev', 'https://tailwindcss.com', 'https://github.com/yt-dlp/yt-dlp', 'https://ffmpeg.org', 'https://nodejs.org'],
]

const linkClass = 'group inline-flex items-center gap-1.5 whitespace-nowrap text-left text-[0.92rem] text-muted transition-all duration-300 hover:translate-x-1 hover:text-brand'

export function Footer() {
  const { footer } = useDict()

  const inside = (to: string) => {
    if (to === '#cookies') useModals.getState().set({ cookies: true })
    else goToSection(to.slice(1))
  }

  return (
    <footer className="relative mt-16 overflow-hidden border-t border-line bg-surface">
      <div className="relative mx-auto max-w-6xl px-4 pt-16 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[0.7fr_2.3fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-xs leading-relaxed text-muted">{footer.blurb}</p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
            {footer.cols.map((col, ci) => (
              <div key={col.title}>
                <h2 className="mb-4 text-xs font-bold uppercase tracking-[0.1em] text-ink">{col.title}</h2>
                <ul className="space-y-3">
                  {col.links.map((label, li) => {
                    const to = DEST[ci][li]
                    return (
                      <li key={label}>
                        {to.startsWith('#') ? (
                          <button onClick={() => inside(to)} className={linkClass}>
                            {label}
                          </button>
                        ) : (
                          <a href={to} target="_blank" rel="noopener noreferrer" className={linkClass}>
                            {label}
                            <ExternalLink size={12} className="opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                          </a>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-line py-6 text-sm text-muted sm:flex-row">
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:justify-start">
            <span>{footer.rights}</span>
            <a
              href={`${REPO_URL}/releases/tag/v${__APP_VERSION__}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tip={footer.version}
              className="chip bg-brand-soft text-brand transition-all duration-300 hover:-translate-y-0.5 hover:shadow-card"
            >
              v{__APP_VERSION__}
            </a>
          </p>
          <p className="text-center sm:text-right">{footer.fair}</p>
        </div>
      </div>
    </footer>
  )
}
