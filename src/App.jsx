import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, todayStr } from './lib.js'
import { makeT, LANGUAGES } from './i18n.js'
import { BrandMark, Icon, ToastProvider, useToast } from './components/ui.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Orders from './pages/Orders.jsx'
import Products from './pages/Products.jsx'
import Materials from './pages/Materials.jsx'
import Machines from './pages/Machines.jsx'
import People from './pages/People.jsx'
import Reports from './pages/Reports.jsx'
import Settings from './pages/Settings.jsx'

const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

const NAV = [
  { group: 'group.production', items: [
    { key: 'dashboard', icon: 'dashboard' },
    { key: 'orders', icon: 'orders' },
  ] },
  { group: 'group.inventory', items: [
    { key: 'products', icon: 'products' },
    { key: 'materials', icon: 'materials' },
  ] },
  { group: 'group.assets', items: [
    { key: 'machines', icon: 'machines' },
    { key: 'people', icon: 'people' },
  ] },
  { group: 'group.insights', items: [{ key: 'reports', icon: 'reports' }] },
  { group: 'group.system', items: [{ key: 'settings', icon: 'settings' }] },
]

const PAGES = {
  dashboard: Dashboard,
  orders: Orders,
  products: Products,
  materials: Materials,
  machines: Machines,
  people: People,
  reports: Reports,
  settings: Settings,
}

const routeFromHash = () => {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0]
  return PAGES[raw] ? raw : 'dashboard'
}

function Shell() {
  const [route, setRoute] = useState(routeFromHash)
  const [lang, setLang] = useState(() => window.localStorage.getItem('sayr.lang') || 'ar')
  const [info, setInfo] = useState(null)
  const toast = useToast()
  const bridge = useRef({})
  const t = useMemo(() => makeT(lang), [lang])

  const reloadInfo = useCallback(async () => {
    try {
      setInfo(await api.info())
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    reloadInfo()
  }, [reloadInfo])

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    window.localStorage.setItem('sayr.lang', lang)
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  const goto = useCallback((hash) => {
    window.location.hash = hash
    setRoute(routeFromHash())
  }, [])

  const registerHandlers = useCallback((handlers) => {
    bridge.current = { ...bridge.current, ...handlers }
  }, [])

  // Automation bridge used by the screenshot and smoke runs.
  useEffect(() => {
    window.__sayr = {
      goto,
      setLang,
      openRunningOrder: () => bridge.current.openRunningOrder && bridge.current.openRunningOrder(),
      completeRunningOrder: () => bridge.current.completeRunningOrder && bridge.current.completeRunningOrder(),
      openProductBom: () => bridge.current.openProductBom && bridge.current.openProductBom(),
      openReceiveDialog: () => bridge.current.openReceiveDialog && bridge.current.openReceiveDialog(),
      openMaintenanceDialog: () => bridge.current.openMaintenanceDialog && bridge.current.openMaintenanceDialog(),
      openNewOrder: () => bridge.current.openNewOrder && bridge.current.openNewOrder(),
      route: () => route,
    }
  }, [goto, route])

  const ctx = useMemo(
    () => ({
      t,
      lang,
      setLang,
      info,
      reloadInfo,
      goto,
      registerHandlers,
      currency: (info && info.settings && info.settings.currency) || 'EGP',
      factoryName: (info && info.settings && (lang === 'en' ? info.settings.factory_name_en || info.settings.factory_name : info.settings.factory_name)) || t('app.name'),
      settings: (info && info.settings) || {},
      toast,
    }),
    [t, lang, info, reloadInfo, goto, registerHandlers, toast]
  )

  const Page = PAGES[route]

  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">
              <BrandMark size={24} />
            </div>
            <div className="brand-text">
              <div className="brand-name">{t('app.name')}</div>
              <div className="brand-sub">{t('app.tagline')}</div>
            </div>
          </div>
          <div className="brand-factory">{ctx.factoryName}</div>
          <nav className="nav">
            {NAV.map((g) => (
              <div key={g.group}>
                <div className="nav-group">{t(g.group)}</div>
                {g.items.map((it) => (
                  <button
                    key={it.key}
                    type="button"
                    className={`nav-item${route === it.key ? ' active' : ''}`}
                    onClick={() => goto(`#/${it.key}`)}
                  >
                    <Icon name={it.icon} size={16} />
                    <span>{t(`nav.${it.key}`)}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-foot">
            <div className="lang-switch">
              {LANGUAGES.map((l) => (
                <button key={l.code} type="button" className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>
                  {l.code === 'ar' ? 'ع' : 'EN'}
                </button>
              ))}
            </div>
            <span className="mono">v{(info && info.version) || '1.0.0'}</span>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div style={{ minWidth: 0 }}>
              <div className="topbar-title">{t(`${route}.title`)}</div>
              <div className="topbar-sub">{t(`${route}.subtitle`)}</div>
            </div>
            <div className="topbar-spacer" />
            <div className="date-chip">
              <Icon name="calendar" size={13} />
              <span>{todayStr()}</span>
            </div>
          </header>
          <main className="page" id="page-root">
            <Page />
          </main>
        </div>
      </div>
    </AppCtx.Provider>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  )
}
