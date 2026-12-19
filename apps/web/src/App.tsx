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
import { Navigate, Route, Routes, useLocation, Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Context, write, review, type User } from './services/workspace'
import { Loading } from './components/ui/Kit'
import { Foundation } from './pages/Foundation'
import Login from './pages/Login'
import Shell from './pages/Shell'
const Reliability = lazy(() => import('./pages/Reliability'))
const Landing = lazy(() => import('./landing/Landing'))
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
        <a href="/">Reload OpsPlus</a>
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
  const [auth, set] = useState<{
    user: User
    token: string
    expires: number
  } | null>(null)
  const [expired, expire] = useState(false)
  const [toast, notify] = useState('')
  const cache = useQueryClient()
  const [signedOut, markOut] = useState(false)
  const signOut = useCallback(
    (timeout = false) => {
      cache.clear()
      set(null)
      expire(timeout)
      notify('')
      markOut(true)
    },
    [cache],
  )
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
  const location = useLocation()
  const home = auth ? '/dashboard' : '/login'
  const login = <Login expired={expired} signedIn={set} />
  return (
    <Boundary>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing signedIn={!!auth} />} />
          <Route
            path="/login"
            element={
              auth ? (
                <Navigate
                  replace
                  to={
                    signedOut ? home : (location.state?.from as string) || home
                  }
                />
              ) : (
                login
              )
            }
          />
          {!auth && <Route path="/system/status" element={<PublicStatus />} />}
          {auth ? (
            <Route
              path="/*"
              element={
                <Context.Provider value={{ ...auth, signOut, notify }}>
                  <Shell>
                    <Suspense fallback={<Loading />}>
                      <Routes>
                        <Route path="/dashboard" element={<Dashboard />} />
                        <Route
                          path="/reliability/:section/:id?"
                          element={<Reliability />}
                        />
                        {['/incidents', '/my-work', '/integrations/github'].map(
                          (path) => (
                            <Route
                              key={path}
                              path={path}
                              element={<Explorer />}
                            />
                          ),
                        )}
                        <Route
                          path="/verification"
                          element={
                            review(auth.user) ? <Explorer /> : <Denied />
                          }
                        />
                        <Route
                          path="/incidents/new"
                          element={write(auth.user) ? <Create /> : <Denied />}
                        />
                        <Route
                          path="/incidents/:id"
                          element={<Detail key={location.pathname} />}
                        />
                        <Route path="/system/status" element={<Foundation />} />
                        <Route
                          path="/settings/profile"
                          element={
                            <section className="panel">
                              <h1>{auth.user.name}</h1>
                              <p>{auth.user.email}</p>
                              <p>
                                {auth.user.role} ·{' '}
                                {auth.user.isActive ? 'Active' : 'Inactive'}
                              </p>
                              <button onClick={() => signOut()}>
                                Sign out
                              </button>
                            </section>
                          }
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
                </Context.Provider>
              }
            />
          ) : (
            <Route
              path="*"
              element={
                <Navigate
                  replace
                  to="/login"
                  state={{ from: location.pathname + location.search }}
                />
              }
            />
          )}
        </Routes>
      </Suspense>
    </Boundary>
  )
}
