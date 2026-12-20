import {
  Component,
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
} from 'react'
import { useIsFetching } from '@tanstack/react-query'
import { useLocation } from 'react-router'
import { CloudOff, RefreshCw } from 'lucide-react'
import { useTheme } from '../../services/theme'
import '../../styles/loading.css'

export class StartupBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="op-retry" role="alert">
        OpsPlus could not load.{' '}
        <button onClick={() => window.location.reload()}>Retry</button>
      </main>
    ) : (
      this.props.children
    )
  }
}
const Core = lazy(() => import('./OperationalCore'))
const Startup = createContext<() => void>(() => {})
const bootTime = 760
const transition = 220
function useDelay(ms: number, active = true) {
  const [visible, set] = useState(false)
  useEffect(() => {
    if (!active) {
      set(false)
      return
    }
    const timer = setTimeout(() => set(true), ms)
    return () => clearTimeout(timer)
  }, [active, ms])
  return visible && active
}

export function InlineLoadingIndicator({ children }: { children?: ReactNode }) {
  return (
    <span className="op-signal" role="status">
      <i aria-hidden="true" />
      {children}
    </span>
  )
}
export function ButtonLoadingState({
  busy,
  label,
  children,
}: {
  busy: boolean
  label: string
  children: ReactNode
}) {
  const slow = useDelay(3500, busy)
  return busy ? (
    <InlineLoadingIndicator>
      {label}
      {slow ? ' Still working…' : null}
    </InlineLoadingIndicator>
  ) : (
    children
  )
}
export type Shape =
  | 'hero'
  | 'form'
  | 'metrics'
  | 'table'
  | 'detail'
  | 'timeline'
  | 'cards'
  | 'rows'
  | 'monitor'
  | 'sla'
  | 'people'
function routeShape(path: string): [Shape, string] {
  if (path === '/') return ['hero', 'homepage']
  if (path === '/dashboard') return ['metrics', 'dashboard']
  if (path.includes('monitor')) return ['monitor', 'monitoring']
  if (path.includes('sla')) return ['sla', 'service levels']
  if (path.includes('notifications')) return ['timeline', 'notifications']
  if (path.includes('team')) return ['people', 'team']
  if (
    path.endsWith('/new') ||
    /settings|organisation|login|register|password/.test(path)
  )
    return ['form', 'form']
  if (path.includes('issues') || path.includes('github'))
    return ['table', 'GitHub issues']
  if (path.includes('projects')) return ['cards', 'projects']
  if (path.startsWith('/incidents/')) return ['detail', 'incident']
  return ['table', 'incidents']
}
export function SectionLoadingState({
  shape = 'rows',
  label = 'content',
  page = false,
}: {
  shape?: Shape
  label?: string
  page?: boolean
}) {
  const show = useDelay(140),
    slow = useDelay(3500)
  if (!show) return <span className="sr-only" role="status" aria-busy="true" />
  const count = {
    hero: 2,
    metrics: 6,
    table: 7,
    rows: 3,
    detail: 4,
    timeline: 5,
    cards: 6,
    form: 4,
    monitor: 3,
    sla: 4,
    people: 5,
  }[shape]
  return (
    <div
      className={'op-load ' + (page ? 'op-page ' : '') + 'op-' + shape}
      aria-busy="true"
      aria-label={'Loading ' + label}
    >
      <InlineLoadingIndicator>
        {slow
          ? 'Still loading ' + label + ' — this is taking longer than usual.'
          : 'Loading ' + label + '…'}
      </InlineLoadingIndicator>
      <div className="op-ghosts" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <div key={i}>
            <i />
            <b />
            <b />
          </div>
        ))}
      </div>
    </div>
  )
}
export function PageLoadingSkeleton() {
  const { pathname } = useLocation()
  const { theme } = useTheme()
  const [shape, label] = routeShape(pathname)
  return (
    <div className={pathname === '/' ? theme : undefined}>
      <SectionLoadingState shape={shape} label={label} page />
    </div>
  )
}
export function RouteLoadingOverlay() {
  const slow = useDelay(10000)
  return (
    <>
      <PageLoadingSkeleton />
      {slow && (
        <div className="op-retry" role="alert">
          Page resources are taking too long.{' '}
          <button onClick={() => window.location.reload()}>Reload page</button>
        </div>
      )}
    </>
  )
}
export function LoadingErrorState({
  error,
  retry,
}: {
  error: Error
  retry?: () => void
}) {
  return (
    <div className="alert op-error" role="alert">
      {error.message}{' '}
      {retry && (
        <button onClick={retry}>
          <RefreshCw />
          Retry
        </button>
      )}
    </div>
  )
}

export function WorkspaceTransition({ name }: { name: string }) {
  const pending = useIsFetching({
    predicate: (q) =>
      q.queryKey[0] === 'workspace' &&
      q.state.data === undefined &&
      q.getObserversCount() > 0,
  })
  const [initial, start] = useState(true)
  const show = useDelay(160, pending > 0)
  useEffect(() => {
    const timer = setTimeout(() => start(false), 2500)
    return () => clearTimeout(timer)
  }, [])
  return initial && show ? (
    <div className="op-switch">
      <InlineLoadingIndicator>Opening {name}…</InlineLoadingIndicator>
    </div>
  ) : null
}
function BackgroundSyncIndicator() {
  const count = useIsFetching({
    predicate: (q) => q.getObserversCount() > 0 && q.state.data !== undefined,
  })
  const delayed = useDelay(600, count > 0)
  return delayed ? (
    <div className="op-notice">
      <InlineLoadingIndicator>Refreshing workspace…</InlineLoadingIndicator>
    </div>
  ) : null
}
function ConnectionRecoveryState() {
  const [offline, setOffline] = useState(() => !navigator.onLine)
  const [back, reconnected] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function update() {
      setOffline(!navigator.onLine)
      reconnected(navigator.onLine)
      clearTimeout(timer)
      timer = setTimeout(() => reconnected(false), 2400)
    }
    window.addEventListener('offline', update)
    window.addEventListener('online', update)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('offline', update)
      window.removeEventListener('online', update)
    }
  }, [])
  if (!offline && !back) return <BackgroundSyncIndicator />
  return (
    <div role="status" className="op-notice">
      {offline ? (
        <>
          <CloudOff size={16} /> Offline. Waiting for your connection.
        </>
      ) : (
        'Network restored'
      )}
    </div>
  )
}
function NavigationFeedback() {
  const { pathname, hash: fragment } = useLocation()
  const hash = fragment.startsWith('#p=') ? fragment : ''
  const fetching = useIsFetching({
    predicate: (q) => q.getObserversCount() > 0 && q.state.data === undefined,
  })
  const route = useRef(pathname + hash)
  const show = useDelay(220, fetching > 0)
  useLayoutEffect(() => {
    if (route.current === pathname + hash) return
    route.current = pathname + hash
    if (
      pathname === '/' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return
    const main =
      document.getElementById('main') ?? document.querySelector('main')
    const animation = main?.animate?.(
      [
        { opacity: 0.55, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 190, easing: 'cubic-bezier(.2,.75,.22,1)' },
    )
    return () => animation?.cancel()
  }, [pathname, hash])
  return (
    <>
      {show && <div className="op-track" aria-hidden="true" />}
      <ConnectionRecoveryState />
    </>
  )
}

class DecorationBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
function useReduced() {
  const [reduced, set] = useState(() =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  )
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update = () => set(!!m?.matches)
    m?.addEventListener?.('change', update)
    return () => m?.removeEventListener?.('change', update)
  }, [])
  return reduced
}
export function StartupSplash({
  exit,
  skip,
  reduced,
}: {
  exit: boolean
  skip: () => void
  reduced: boolean
}) {
  const { theme } = useTheme()
  const slow = useDelay(3200)
  const lite =
    reduced ||
    navigator.hardwareConcurrency < 4 ||
    !window.CSS?.supports?.('transform-style', 'preserve-3d')
  return (
    <div
      className={theme + ' op-boot' + (exit ? ' op-exit' : '')}
      data-scene={lite ? 'light' : 'spatial'}
    >
      <div className="op-stage" aria-hidden="true">
        {!lite && (
          <DecorationBoundary>
            <Suspense fallback={null}>
              <Core />
            </Suspense>
          </DecorationBoundary>
        )}
        <div className="op-emblem">
          <img width="96" height="96" src="/opsplus.svg" alt="" />
        </div>
      </div>
      <div className="op-signature">
        <strong>OpsPlus</strong>
        <p>Detect. Automate. Resolve. Verify.</p>
      </div>
      <div className="op-phase">
        <InlineLoadingIndicator>
          {slow ? 'Still loading OpsPlus…' : 'Opening OpsPlus'}
        </InlineLoadingIndicator>
      </div>
      <button type="button" className="op-skip" onClick={skip}>
        Skip animation
      </button>
    </div>
  )
}
// This marker commits with the destination, never with a Suspense fallback.
export function StartupReady() {
  const ready = useContext(Startup)
  useEffect(() => ready(), [ready])
  return null
}
export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const [shown, show] = useState(true),
    [ready, setReady] = useState(false),
    [assets, setAssets] = useState(false)
  const reduced = useReduced()
  const assembled = useDelay(bootTime, shown),
    limit = useDelay(4800, shown)
  const commit = useCallback(() => setReady(true), [])
  const exit = limit || (ready && (reduced || (assembled && assets)))
  useEffect(() => {
    if (!shown) return
    let live = true
    const logo = new Image()
    logo.src = '/opsplus.svg'
    void Promise.allSettled([logo.decode?.(), document.fonts?.ready]).then(
      () => {
        if (live) setAssets(true)
      },
    )
    return () => {
      live = false
    }
  }, [shown])
  useEffect(() => {
    if (!exit || !shown) return
    const timer = setTimeout(() => show(false), reduced ? 0 : transition)
    return () => clearTimeout(timer)
  }, [exit, reduced, shown])
  return (
    <Startup.Provider value={commit}>
      <div className="op-root" inert={shown && !exit}>
        {children}
      </div>
      {shown ? (
        <StartupSplash reduced={reduced} exit={exit} skip={() => show(false)} />
      ) : (
        <NavigationFeedback />
      )}
    </Startup.Provider>
  )
}
