import { useTheme } from './services/theme'
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  Navigate,
  Route,
  Routes,
  useNavigate,
  useNavigationType,
  useLocation,
  Link,
} from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  Team,
  OrganisationSettings,
  OrganisationSummary,
  Account,
} from './pages/Team'
import OrganisationGate from './pages/OrganisationGate'
import Identity from './pages/Identity'
import {
  forgetSession,
  restoreSession,
  savedSession,
  type BrowserSession,
} from './services/browserSession'
import { write, review, Failure } from './services/workspace'
import { StartupReady, RouteLoadingOverlay } from './components/ui/Loading'
import { Foundation } from './pages/Foundation'
import Login from './pages/Login'
import Projects, { ProjectSummary } from './pages/Projects'
import Shell from './pages/Shell'
const Reliability = lazy(() => import('./pages/Reliability'))
const Landing = lazy(() => import('./landing/Landing'))
const LegalPage = lazy(() => import('./legal/LegalPage'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Explorer = lazy(() => import('./pages/Explorer'))
const Create = lazy(() => import('./pages/Create'))
const Detail = lazy(() => import('./pages/Detail'))
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="panel">
        <h1>Unable to display this page</h1>
        <button onClick={() => window.location.reload()}>Reload OpsPlus</button>
      </main>
    ) : (
      this.props.children
    )
  }
}
function Denied() {
  return (
    <>
      <h1>Access denied</h1>
      <Link to="/dashboard">Return to dashboard</Link>
    </>
  )
}
function PublicStatus() {
  const { theme } = useTheme()
  return (
    <div className={theme + ' public-status'}>
      <Link className="back" to="/login">
        Sign in
      </Link>
      <Foundation />
    </div>
  )
}
export function App() {
  const [auth, set] = useState<BrowserSession | null>(null)
  const [restore, attempt] = useState(savedSession)
  const [failed, fail] = useState(false)
  const [retry, retryRestore] = useState(0)
  const [expired, expire] = useState(false)
  const [toast, notify] = useState('')
  const cache = useQueryClient()
  const startSession = useCallback(
    ({ directory, ...session }: BrowserSession) => {
      if (directory)
        cache.setQueryData(['directory', session.user.id], directory)
      set(session)
    },
    [cache],
  )
  const [signedOut, markOut] = useState(false)
  const signOut = useCallback(
    (timeout = false) => {
      forgetSession()
      attempt('')
      cache.clear()
      set(null)
      expire(timeout)
      notify('')
      markOut(true)
    },
    [cache],
  )
  const location = useLocation()
  const navigate = useNavigate()
  const isLegalRoute =
    location.pathname === '/privacy' || location.pathname === '/terms'
  useEffect(() => {
    if (!restore || isLegalRoute) return
    let active = true
    void restoreSession(restore)
      .then((session) => {
        if (active) {
          startSession(session)
          attempt('')
        }
      })
      .catch((error) => {
        if (!active) return
        if (error instanceof Failure && [400, 401, 403].includes(error.status))
          signOut(true)
        else fail(true)
      })
    return () => {
      active = false
    }
  }, [restore, retry, signOut, startSession, isLegalRoute])
  useEffect(() => {
    if (auth) {
      const timer = setTimeout(
        () => signOut(true),
        Math.max(0, auth.expires - Date.now()),
      )
      return () => clearTimeout(timer)
    }
  }, [auth, signOut])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [toast])
  const [last, save] = useState('all')
  const chosen = new URLSearchParams(location.hash.slice(1)).get('p')
  const historyAction = useNavigationType()
  const project =
    chosen && /^[a-z0-9-]{1,48}$/.test(chosen)
      ? chosen
      : historyAction === 'POP'
        ? 'all'
        : last
  useEffect(() => {
    if (!auth) {
      save('all')
      return
    }
    if (chosen || historyAction === 'POP') save(project)
    else if (project !== 'all')
      navigate(
        { ...location, hash: '#p=' + project },
        { replace: true, state: location.state },
      )
  }, [auth, chosen, location, navigate, project, historyAction])
  const destination =
    typeof location.state?.from === 'string' &&
    /^\/(?:dashboard|incidents|projects|team|organisation|my-work|verification|settings|reliability|system|integrations)(?:[/?#]|$)/.test(
      location.state.from,
    ) &&
    !location.state.from.includes('\\')
      ? location.state.from
      : undefined
  if (isLegalRoute) {
    return (
      <Boundary>
        <Suspense fallback={<RouteLoadingOverlay />}>
          <StartupReady />
          <LegalPage
            doc={location.pathname === '/privacy' ? 'privacy' : 'terms'}
          />
        </Suspense>
      </Boundary>
    )
  }
  if (restore) {
    if (!failed) return <RouteLoadingOverlay />
    return (
      <main className="panel">
        <StartupReady />
        <h1>Unable to restore your session</h1>
        <p role="alert">Check your connection and try again.</p>
        <button
          onClick={() => {
            fail(false)
            retryRestore((n) => n + 1)
          }}
        >
          Retry
        </button>
        <button onClick={() => signOut()}>Sign out</button>
      </main>
    )
  }
  const home = auth ? '/dashboard' : '/login'
  const login = <Login expired={expired} signedIn={startSession} />
  return (
    <Boundary>
      <Suspense fallback={<RouteLoadingOverlay />}>
        <StartupReady />
        <Routes>
          <Route path="/" element={<Landing signedIn={!!auth} />} />
          <Route
            path="/login"
            element={
              auth ? (
                <Navigate
                  replace
                  to={
                    /^\/invite#token=[a-f0-9]{64}$/.test(
                      location.state?.from || '',
                    )
                      ? location.state.from
                      : signedOut
                        ? home
                        : destination || home
                  }
                />
              ) : (
                login
              )
            }
          />
          {['register', 'forgot-password', 'reset-password', 'invite'].map(
            (path) => (
              <Route
                key={path}
                path={'/' + path}
                element={
                  <Identity
                    key={path + location.hash}
                    session={
                      auth
                        ? {
                            ...auth,
                            signOut,
                            notify,
                            refreshAccess: async () => {
                              cache.removeQueries({
                                queryKey: ['directory', auth.user.id],
                              })
                            },
                          }
                        : undefined
                    }
                  />
                }
              />
            ),
          )}
          {!auth && <Route path="/system/status" element={<PublicStatus />} />}
          {auth ? (
            <Route
              path="/*"
              element={
                <OrganisationGate
                  session={{ ...auth, signOut, notify, project }}
                >
                  {(user) => (
                    <Shell>
                      <Suspense fallback={<RouteLoadingOverlay />}>
                        <Routes>
                          <Route
                            path="/projects/:section?"
                            element={<Projects />}
                          />
                          <Route
                            path="/dashboard"
                            element={
                              <>
                                <OrganisationSummary />
                                <ProjectSummary />
                                <Dashboard />
                              </>
                            }
                          />
                          <Route
                            path="/reliability/:section/:id?"
                            element={<Reliability />}
                          />
                          {[
                            '/incidents',
                            '/my-work',
                            '/integrations/github',
                          ].map((path) => (
                            <Route
                              key={path}
                              path={path}
                              element={<Explorer />}
                            />
                          ))}
                          <Route
                            path="/verification"
                            element={review(user) ? <Explorer /> : <Denied />}
                          />
                          <Route
                            path="/incidents/new"
                            element={write(user) ? <Create /> : <Denied />}
                          />
                          <Route
                            path="/incidents/:id"
                            element={<Detail key={location.pathname} />}
                          />
                          <Route
                            path="/system/status"
                            element={<Foundation />}
                          />
                          <Route
                            path="/settings/profile"
                            element={<Account />}
                          />
                          <Route path="/team" element={<Team />} />
                          <Route
                            path="/organisation"
                            element={<OrganisationSettings />}
                          />
                          <Route
                            path="*"
                            element={
                              <>
                                <h1>Page not found</h1>
                                <Link to="/dashboard">Dashboard</Link>
                              </>
                            }
                          />
                        </Routes>
                      </Suspense>
                      {toast && (
                        <button className="toast" onClick={() => notify('')}>
                          <span role="status">{toast}</span> ×
                        </button>
                      )}
                    </Shell>
                  )}
                </OrganisationGate>
              }
            />
          ) : (
            <Route
              path="*"
              element={
                <Navigate
                  replace
                  to="/login"
                  state={{
                    from: location.pathname + location.search + location.hash,
                  }}
                />
              }
            />
          )}
        </Routes>
      </Suspense>
    </Boundary>
  )
}
