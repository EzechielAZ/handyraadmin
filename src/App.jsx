import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { trackView } from './lib/track'
import { useEdgeScrollbar } from './hooks/useEdgeScrollbar'
import { TitleTooltips } from './components/docs/TitleTooltips'
import { Suspense, lazy, useEffect } from 'react'
import Sidebar from './components/layout/Sidebar'
import TopBar from './components/layout/TopBar'
import { Spinner, Unavailable } from './components/ui'
import { useAuthStore } from './store/authStore'
import { mainNavigation } from './constants/nav'
import { supabase } from './lib/supabase'
import ErrorBoundary from './components/ErrorBoundary'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import './App.css'

// ─── Pages métier ───
const Artisans         = lazy(() => import('./pages/Artisans'))
const ArtisanDetail    = lazy(() => import('./pages/Artisans/ArtisanDetail'))
const UserActivityJournal = lazy(() => import('./pages/Activity'))
const Desintermediation = lazy(() => import('./pages/Desintermediation'))
const Missions         = lazy(() => import('./pages/Missions'))
const MissionDetail    = lazy(() => import('./pages/Missions/MissionDetail'))
const Onboarding       = lazy(() => import('./pages/Onboarding'))
const Onboard          = lazy(() => import('./pages/Onboard'))
const SetPassword      = lazy(() => import('./pages/Onboard/SetPassword'))
const Users            = lazy(() => import('./pages/Users'))
const UserDetail       = lazy(() => import('./pages/Users/UserDetail'))
const Payments         = lazy(() => import('./pages/Payments'))
const HPO              = lazy(() => import('./pages/HPO'))
const HPOIndex         = lazy(() => import('./pages/HPO/index'))
const SupervisorsList  = lazy(() => import('./pages/HPO/SupervisorsList'))
const AgentsList       = lazy(() => import('./pages/HPO/AgentsList'))
const ContractsList    = lazy(() => import('./pages/HPO/ContractsList'))
const ArbitrationsList = lazy(() => import('./pages/HPO/ArbitrationsList'))
const AlertsList       = lazy(() => import('./pages/HPO/AlertsList'))
const Hardware         = lazy(() => import('./pages/Hardware'))
const NewHardware      = lazy(() => import('./pages/Hardware/NewHardware'))
const HardwareDetail   = lazy(() => import('./pages/Hardware/HardwareDetail'))
const Reports          = lazy(() => import('./pages/Reports'))
const Subscriptions    = lazy(() => import('./pages/Subscriptions'))
const Settings         = lazy(() => import('./pages/Settings'))
const Categories       = lazy(() => import('./pages/Categories'))
const AppSettings      = lazy(() => import('./pages/AppSettings'))
const Analytics        = lazy(() => import('./pages/Analytics'))
const Calendar         = lazy(() => import('./pages/Calendar'))
const Roles            = lazy(() => import('./pages/Roles'))
const Security         = lazy(() => import('./pages/Security'))
const Notifications    = lazy(() => import('./pages/Notifications'))

function RouteTracker() {
  const { pathname } = useLocation()
  useEffect(() => { trackView(pathname) }, [pathname])
  return null
}

// ─── Module Documentation ───
// Les barrels (Releases/, Issues/) exposent désormais `default` grâce au
// correctif des index.js. Les dossiers sans barrel (Features/, Adrs/,
// Glossary/) utilisent `index.jsx` comme point d'entrée — donc `lazy()` y
// trouve aussi un `default`. Uniforme et simple.
const DocsDashboard      = lazy(() => import('./pages/Docs/Dashboard'))
const FeaturesPage       = lazy(() => import('./pages/Docs/Features'))
const FeatureDetailPage  = lazy(() => import('./pages/Docs/Features/FeatureDetail'))
const ReleasesPage       = lazy(() => import('./pages/Docs/Releases'))
const ReleaseDetailPage  = lazy(() => import('./pages/Docs/Releases/ReleaseDetail'))
const IssuesPage         = lazy(() => import('./pages/Docs/Issues'))
const IssueDetailPage    = lazy(() => import('./pages/Docs/Issues/IssueDetail'))
const PagesPage          = lazy(() => import('./pages/Docs/Pages'))
const PageDetailPage     = lazy(() => import('./pages/Docs/Pages/PageDetail'))
const AdrsPage           = lazy(() => import('./pages/Docs/Adrs'))
const AdrDetailPage      = lazy(() => import('./pages/Docs/Adrs/AdrDetail'))
const RunbooksPage       = lazy(() => import('./pages/Docs/Runbooks'))
const GlossaryPage       = lazy(() => import('./pages/Docs/Glossary'))
const ActivityPage       = lazy(() => import('./pages/Docs/Activity'))
const TestCampaignsPage  = lazy(() => import('./pages/Tests/Campaigns'))
const TestCampaignDetail = lazy(() => import('./pages/Tests/Campaigns/CampaignDetail'))
const TestScenariosPage  = lazy(() => import('./pages/Tests/Scenarios'))
const TestReleasesPage   = lazy(() => import('./pages/Tests/Releases'))
const TestScenarioDetail = lazy(() => import('./pages/Tests/Scenarios/ScenarioDetail'))
const TestFindingsPage   = lazy(() => import('./pages/Tests/Findings'))
const Portal = lazy(() => import('./pages/Portal'))
const TestFindingDetail  = lazy(() => import('./pages/Tests/Findings/FindingDetail'))

// Autorise la route si l'utilisateur a au moins une des permissions demandées
const RequirePermission = ({ anyOf, children }) => {
  const allowed = useAuthStore((s) => anyOf.some((p) => s.permissions.includes(p)))
  const navigate = useNavigate()
  return allowed ? children : (
    <Unavailable variant="forbidden" code="403"
      action={{ label: 'Tableau de bord', onClick: () => navigate('/dashboard') }}
      secondaryAction={{ label: 'Retour', onClick: () => navigate(-1) }} />
  )
}

/** Les rôles sans accès au tableau de bord (ex. Marketing) atterrissent sur leur première page autorisée. */
const DashboardGate = () => {
  const permissions = useAuthStore((s) => s.permissions)
  if (permissions.includes('view_dashboard')) return <Dashboard />
  // Rôle sans tableau de bord (Marketing, rôle personnalisé…) : première page de la navigation qui lui est ouverte.
  const first = mainNavigation
    .flatMap((d) => (d.children ? d.children : [d]))
    .find((p) => p.path && p.path !== '/dashboard' && p.path !== '/logout' && (!p.permissions || p.permissions.some((x) => permissions.includes(x))))
  if (first) return <Navigate to={first.path} replace />
  return <Unavailable variant="forbidden" code="403" title="Aucun accès configuré"
    description="Votre rôle n'ouvre encore aucune page. Contactez un super administrateur." />
}

const NotFound = () => {
  const navigate = useNavigate()
  return (
    <Unavailable variant="notfound" code="404"
      action={{ label: 'Tableau de bord', onClick: () => navigate('/dashboard') }}
      secondaryAction={{ label: 'Retour', onClick: () => navigate(-1) }} />
  )
}

function App() {
  const contentRef = useEdgeScrollbar()
  const { isAuthenticated } = useAuthStore()

  useEffect(() => {
    if (window.location.pathname !== '/set-password') useAuthStore.getState().checkSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const store = useAuthStore.getState()
      if (event === 'SIGNED_OUT') store.handleSignedOut()
      if (event === 'TOKEN_REFRESHED') store.handleTokenRefreshed(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Permissions toujours à jour : au retour sur l'onglet et toutes les 5 minutes.
  useEffect(() => {
    if (!isAuthenticated) return undefined
    const refresh = () => useAuthStore.getState().refreshPermissions()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const t = setInterval(refresh, 5 * 60 * 1000)
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [isAuthenticated])

  // Sous-domaine public des testeurs (VITE_PORTAL_URL) : il ne sert QUE le portail, jamais l'administration.
  const portalHost = (() => { try { return import.meta.env.VITE_PORTAL_URL ? new URL(import.meta.env.VITE_PORTAL_URL).hostname : '' } catch { return '' } })()
  const isPublicPath = ['/join/', '/onboard/', '/set-password'].some((x) => window.location.pathname.startsWith(x))
  if (portalHost && window.location.hostname === portalHost && !isPublicPath) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif', color: '#334155' }}>
        <div><div style={{ fontSize: 20, fontWeight: 700, color: '#1e3a5f', marginBottom: 8 }}>Handyra</div>
          <div style={{ fontSize: 14 }}>Ouvrez le lien personnel que vous avez reçu par e-mail, WhatsApp ou SMS.</div></div>
      </div>
    )
  }

  // Portail testeur : public, accessible par lien d'invitation (sans compte)
  if (window.location.pathname.startsWith('/join/')) {
    return (
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes><Route path="/join/:token/*" element={<Portal />} /></Routes>
        </Suspense>
      </BrowserRouter>
    )
  }

  // Choix du mot de passe (lien e-mail envoyé à l'artisan approuvé) : public
  if (window.location.pathname === '/set-password') {
    return (
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes><Route path="/set-password" element={<SetPassword />} /></Routes>
        </Suspense>
      </BrowserRouter>
    )
  }

  // Dossier candidat artisan : public, par lien
  if (window.location.pathname.startsWith('/onboard/')) {
    return (
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes><Route path="/onboard/:token" element={<Onboard />} /></Routes>
        </Suspense>
      </BrowserRouter>
    )
  }

  if (!isAuthenticated) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*"      element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    )
  }

  return (
    <BrowserRouter>
      <div className="app">
        <RouteTracker />
        <Sidebar />
        <TitleTooltips />
        <div className="shell">
          <TopBar />
          <main className="content" ref={contentRef}>
            <ErrorBoundary>
            <Suspense fallback={
              <div className="suspense-fallback">
                <Spinner size="lg" />
              </div>
            }>
              <Routes>
                <Route path="/"               element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard"      element={<DashboardGate />} />
                <Route path="/artisans"       element={<RequirePermission anyOf={['view_artisans']}><Artisans /></RequirePermission>} />
                <Route path="/artisans/:id"   element={<RequirePermission anyOf={['view_artisans']}><ArtisanDetail /></RequirePermission>} />
                <Route path="/missions"       element={<Missions />} />
                <Route path="/missions/:id"   element={<MissionDetail />} />
                <Route path="/users"          element={<RequirePermission anyOf={['view_users']}><Users /></RequirePermission>} />
                <Route path="/users/:id"      element={<RequirePermission anyOf={['view_users']}><UserDetail /></RequirePermission>} />
                <Route path="/payments"       element={<Payments />} />
                <Route path="/hpo"            element={<HPO />}>
                  <Route index               element={<HPOIndex />} />
                  <Route path="supervisors"  element={<SupervisorsList />} />
                  <Route path="agents"       element={<AgentsList />} />
                  <Route path="contracts"    element={<ContractsList />} />
                  <Route path="arbitrations" element={<ArbitrationsList />} />
                  <Route path="alerts"       element={<AlertsList />} />
                </Route>
                <Route path="/hardware"       element={<Hardware />} />
                <Route path="/hardware/new"   element={<NewHardware />} />
                <Route path="/hardware/:id"   element={<HardwareDetail />} />
                <Route path="/reports"        element={<Reports />} />
                <Route path="/subscriptions"  element={<Subscriptions />} />
                <Route path="/settings"       element={<Settings />} />
                <Route path="/categories"     element={
                  <RequirePermission anyOf={['view_categories', 'manage_categories']}>
                    <Categories />
                  </RequirePermission>
                } />
                <Route path="/onboarding"     element={
                  <RequirePermission anyOf={['manage_onboarding']}>
                    <Onboarding />
                  </RequirePermission>
                } />
                <Route path="/calendar"       element={
                  <RequirePermission anyOf={['manage_missions', 'view_missions']}>
                    <Calendar />
                  </RequirePermission>
                } />
                <Route path="/roles"          element={
                  <RequirePermission anyOf={['manage_roles']}>
                    <Roles />
                  </RequirePermission>
                } />
                <Route path="/activity"       element={<RequirePermission anyOf={['view_activity_logs']}><UserActivityJournal /></RequirePermission>} />
                <Route path="/desintermediation" element={<RequirePermission anyOf={['view_desintermediation', 'manage_desintermediation']}><Desintermediation /></RequirePermission>} />
                <Route path="/notifications"  element={
                  <RequirePermission anyOf={['view_notifications', 'manage_notifications']}>
                    <Notifications />
                  </RequirePermission>
                } />
                <Route path="/security"       element={
                  <RequirePermission anyOf={['manage_security']}>
                    <Security />
                  </RequirePermission>
                } />
                <Route path="/analytics"      element={
                  <RequirePermission anyOf={['view_analytics']}>
                    <Analytics />
                  </RequirePermission>
                } />
                <Route path="/app-settings"   element={
                  <RequirePermission anyOf={['manage_app_settings']}>
                    <AppSettings />
                  </RequirePermission>
                } />

                {/* ─── Module Documentation ─── */}
                <Route path="/docs" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_features', 'manage_pages', 'manage_issues', 'manage_releases', 'manage_adrs', 'manage_runbooks', 'manage_glossary']}>
                    <DocsDashboard />
                  </RequirePermission>
                } />
                <Route path="/docs/features" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_features']}>
                    <FeaturesPage />
                  </RequirePermission>
                } />
                <Route path="/docs/features/:ref" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_features']}>
                    <FeatureDetailPage />
                  </RequirePermission>
                } />
                <Route path="/docs/releases" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_releases']}>
                    <ReleasesPage />
                  </RequirePermission>
                } />
                <Route path="/docs/releases/:ref" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_releases']}>
                    <ReleaseDetailPage />
                  </RequirePermission>
                } />
                <Route path="/docs/issues" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_issues']}>
                    <IssuesPage />
                  </RequirePermission>
                } />
                <Route path="/docs/issues/:ref" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_issues']}>
                    <IssueDetailPage />
                  </RequirePermission>
                } />
                <Route path="/docs/pages" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_pages']}>
                    <PagesPage />
                  </RequirePermission>
                } />
                <Route path="/docs/pages/:ref" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_pages']}>
                    <PageDetailPage />
                  </RequirePermission>
                } />
                <Route path="/docs/adrs" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_adrs']}>
                    <AdrsPage />
                  </RequirePermission>
                } />
                <Route path="/docs/adrs/:ref" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_adrs']}>
                    <AdrDetailPage />
                  </RequirePermission>
                } />
                <Route path="/docs/runbooks" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_runbooks']}>
                    <RunbooksPage />
                  </RequirePermission>
                } />
                <Route path="/docs/glossary" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs', 'manage_glossary']}>
                    <GlossaryPage />
                  </RequirePermission>
                } />
                <Route path="/docs/activity" element={
                  <RequirePermission anyOf={['view_docs', 'manage_docs']}>
                    <ActivityPage />
                  </RequirePermission>
                } />

                {/* ─── Module Tests de validation ─── */}
                <Route path="/tests" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestCampaignsPage />
                  </RequirePermission>
                } />
                <Route path="/tests/campaigns/:ref" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestCampaignDetail />
                  </RequirePermission>
                } />
                <Route path="/tests/scenarios" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestScenariosPage />
                  </RequirePermission>
                } />
                <Route path="/tests/scenarios/:ref" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestScenarioDetail />
                  </RequirePermission>
                } />
                <Route path="/tests/releases" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestReleasesPage />
                  </RequirePermission>
                } />
                <Route path="/tests/findings" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestFindingsPage />
                  </RequirePermission>
                } />
                <Route path="/tests/findings/:ref" element={
                  <RequirePermission anyOf={['view_tests', 'manage_tests']}>
                    <TestFindingDetail />
                  </RequirePermission>
                } />

                <Route path="*"               element={<NotFound />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </BrowserRouter>
  )
}

export default App