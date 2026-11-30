import { useEffect, useState } from 'react'
import { CookieBanner } from './components/CookieBanner'
import { AddModal, CookieModal, EngineModal, PreviewModal } from './components/Dialogs'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { Formats, HowItWorks, Motor } from './components/Sections'
import { TooltipLayer } from './components/TooltipLayer'
import { Workspace } from './components/Workspace'
import { useT } from './i18n'
import { scrollTopNow, startLenis } from './lib/lenis'
import { restoreSession, startPersisting } from './lib/persist'
import { startEngineWatch, useEngine } from './store/engine'
import { useUi } from './store/ui'
import { useWorkspace } from './store/workspace'

export default function App() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const empty = useWorkspace((s) => s.order.length === 0)
  const online = useEngine((s) => s.status === 'online')
  const helpOpen = useEngine((s) => s.helpOpen)

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t('meta.title')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'))
  }, [lang, t])

  useEffect(() => {
    startLenis()
    restoreSession()
    startPersisting()
    startEngineWatch()
  }, [])

  // en cuanto el motor responde, la ventana de ayuda se despide sola
  useEffect(() => {
    if (!online || !helpOpen) return
    const id = window.setTimeout(() => useEngine.getState().closeHelp(), 1400)
    return () => window.clearTimeout(id)
  }, [online, helpOpen])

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
        <Motor />
      </main>
      <Footer />
      <PreviewModal />
      <AddModal />
      <EngineModal />
      <CookieModal />
      <CookieBanner />
      <TooltipLayer />
    </div>
  )
}
