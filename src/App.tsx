import { useEffect, useState } from 'react'
import { CookieBanner } from './components/CookieBanner'
import { AddModal, CookieModal, PreviewModal } from './components/Dialogs'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { Formats, HowItWorks } from './components/Sections'
import { TooltipLayer } from './components/TooltipLayer'
import { Workspace } from './components/Workspace'
import { useT } from './i18n'
import { scrollTopNow, startLenis } from './lib/lenis'
import { restoreSession, startPersisting } from './lib/persist'
import { useUi } from './store/ui'
import { useWorkspace } from './store/workspace'

export default function App() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const empty = useWorkspace((s) => s.order.length === 0)

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t('meta.title')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'))
  }, [lang, t])

  useEffect(() => {
    startLenis()
    restoreSession()
    startPersisting()
  }, [])

  // al pasar de la portada al espacio de trabajo (y al revés) la vista anterior se desvanece antes de que entre la nueva
  const view = empty ? 'hero' : 'work'
  const [shown, setShown] = useState(view)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (view === shown) return
    setLeaving(true)
    const id = window.setTimeout(() => {
      setShown(view)
      setLeaving(false)
      scrollTopNow()
    }, 350)
    return () => window.clearTimeout(id)
  }, [view, shown])

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        <div id="inicio" key={shown} className={`transition-opacity duration-300 ease-out ${leaving ? 'opacity-0' : 'opacity-100'}`}>
          {shown === 'hero' ? <Hero /> : <Workspace />}
        </div>
        <HowItWorks />
        <Formats />
      </main>
      <Footer />
      <PreviewModal />
      <AddModal />
      <CookieModal />
      <CookieBanner />
      <TooltipLayer />
    </div>
  )
}
