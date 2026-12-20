import { SectionLoadingState } from '../components/ui/Loading'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Link } from 'react-router'
import {
  Activity,
  ArrowRight,
  ArrowDownRight,
  Bell,
  Menu,
  X,
  CirclePlay,
  CheckCircle2,
} from 'lucide-react'
import { Brand } from '../components/ui/Kit'
import { useTheme } from '../services/theme'
import { usePlayer, Wave, Switcher } from './engine'
import { Resources, Footer } from './Resources'
import './landing.css'
const Intake = lazy(() => import('./Intake'))
const Reliability = lazy(() => import('./Reliability'))
const Investigation = lazy(() => import('./Investigation'))
const Systems = lazy(() => import('./Systems'))
const nav = [
  ['Product', 'product'],
  ['Features', 'features'],
  ['How It Works', 'workflow'],
  ['Integrations', 'integrations'],
  ['Reliability', 'reliability'],
  ['Security', 'security'],
  ['Documentation', 'docs'],
] as const
function Navigation({
  access,
  children,
}: {
  access: ReactNode
  children: ReactNode
}) {
  const [open, set] = useState(false),
    [active, mark] = useState('product')
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const update = () => {
      let id: string = 'product'
      for (const [, name] of nav)
        if (
          (document.getElementById(name)?.getBoundingClientRect().top ??
            Infinity) < 155
        )
          id = name
      mark(id)
    }
    document.addEventListener('scroll', update, { passive: true })
    update()
    return () => document.removeEventListener('scroll', update)
  }, [])
  return (
    <header
      className="mast"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          set(false)
          toggle.current?.focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
    >
      <div className="wrap">
        <a href="#product" aria-label="OpsPlus home">
          <Brand />
        </a>
        <button
          className="menuToggle"
          ref={toggle}
          aria-expanded={open}
          aria-controls="public-nav"
          onClick={() => set(!open)}
        >
          {open ? <X /> : <Menu />} Menu
        </button>
        <nav
          id="public-nav"
          aria-label="Product navigation"
          data-open={open}
          onClick={() => set(false)}
        >
          {nav.map(([name, id]) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={active === id ? 'location' : undefined}
            >
              {name}
            </a>
          ))}
          {access}
        </nav>
        {children}
        <div className="navActions">
          {access}
          <a className="violet" href="#demo">
            Explore Demo <ArrowRight />
          </a>
        </div>
      </div>
    </header>
  )
}
const events = [
  'Checkout stops responding',
  'Third failed check recorded',
  'OPS-1042 created',
  'Critical impact and urgency · P1',
  'Maya starts investigation',
  'Service recovers · Maya submits fix',
  'Noah confirms a successful order',
  'Reviewer closes OPS-1042',
  'Dashboard totals reconciled',
]
function Command() {
  const p = usePlayer(8, 0)
  const i = p.step,
    down = i < 5,
    open = i >= 2 && i < 7
  const state = [
    'Failure',
    'Threshold',
    'New',
    'P1',
    'In progress',
    'Resolved',
    'Verified',
    'Closed',
    'Closed',
  ][i]
  const values = [
    10,
    13,
    11,
    14,
    12,
    15,
    11,
    14,
    18,
    14,
    10,
    13,
    9,
    15,
    14,
    18,
    13,
    12,
    16,
    12,
    15,
    13,
    19,
    16,
    21,
    17,
    22,
    29,
    18,
    27,
    23,
    36,
    56,
    39,
    77,
    50,
    92,
    67,
    83,
    55,
    96,
    74,
    down ? 94 : 32,
    down ? 65 : 18,
    down ? 80 : 12,
  ]
  return (
    <div
      className="command glass"
      ref={p.ref}
      role="group"
      aria-label="Interactive command center"
    >
      <div className="line">
        <strong>
          <Activity /> Operations overview
        </strong>
        <small className="tag">Simulation</small>
      </div>
      <div className="stats">
        {[
          ['Active incidents', open ? '07' : '06'],
          ['Services up', down ? '4 / 5' : '5 / 5'],
          ['SLA at risk', open && i === 3 ? '01' : '00'],
        ].map(([a, b]) => (
          <div key={a}>
            {a}
            <b key={b}>{b}</b>
          </div>
        ))}
      </div>
      <div className="well">
        <div className="line">
          <strong>Checkout latency</strong>
          <span className={down ? 'danger' : 'ok'}>
            {down ? 'Timeout' : 'Healthy'}
          </span>
        </div>
        <Wave
          values={values}
          label={
            down
              ? 'Checkout latency spikes into a timeout'
              : 'Checkout latency returns to baseline'
          }
        />
        <div className="line">
          <small>Last 15 minutes</small>
          <small>Worker heartbeat · 2s ago</small>
        </div>
      </div>
      <div className="line">
        <small>Priority mix</small>
        <span className="mix">
          {[open ? 1 : 0, 2, 3, 1].map((n, j) => (
            <small key={j}>
              P{j + 1} <b>{n}</b>
            </small>
          ))}
        </span>
        <small>
          <Bell /> {Math.max(0, i - 1)}
        </small>
      </div>
      <div className="event" key={i}>
        <small>
          09:{String([0, 1, 1, 5, 6, 10, 12, 13, 14][i]).padStart(2, '0')} ·{' '}
          {state}
        </small>
        <strong>{events[i]}</strong>
        <small>{i ? events[i - 1] : 'Monitoring · first failed check'}</small>
      </div>
      <progress value={i + 1} max="9" aria-label="Incident progress" />
      {p.controls}
    </div>
  )
}
const features = [
  [
    'One incident record',
    'An issue, a monitor and a manual report can arrive in different places. OpsPlus brings those sources into one searchable queue. Repository and issue IDs deduplicate deliveries. A monitor correlates repeated failures to its active incident.',
    'integrations',
  ],
  [
    'Priority and ownership',
    'An unassigned alert has no clear next step. Impact and urgency set the priority. Assign an owner, start investigation and keep work notes on the incident timeline.',
    'priority',
  ],
  [
    'Resolution and review',
    'A patch can pass a health check and still fail a customer journey. A separate reviewer tests the fix, records evidence and either verifies it or returns it. Administrators can reopen a closed incident with a reason.',
    'verification',
  ],
  [
    'Deadlines and notifications',
    'When a queue grows, response and resolution clocks identify approaching deadlines. In-app notices bring recipients back to the relevant record.',
    'sla',
  ],
  [
    'Resilient updates',
    'A second engineer can change a record while you type. Version checks protect saved work. Cached details are labeled and drafts survive a failed refresh for explicit resubmission.',
    'concurrency',
  ],
  [
    'Monitoring and recovery',
    'A worker interruption can leave a sample unfinished. Pending samples, bounded retries and acknowledgements let processing resume without repeating activity.',
    'worker',
  ],
  [
    'Visibility across devices',
    'Explore incident distributions and service health, then check database readiness separately. Responsive views, keyboard search and visible focus keep the workspace navigable on smaller screens.',
    'showcase',
  ],
  [
    'Access and accountability',
    'Different jobs need different permissions. Role checks limit actions and incident history records changes so reviewers can reconstruct decisions.',
    'roles',
  ],
]
function Deferred({ children, id }: { children: ReactNode; id: string }) {
  const [ready, set] = useState(false)
  useEffect(() => {
    const load = () => set(true)
    const timer = setTimeout(load, location.hash ? 0 : 500)
    window.addEventListener('hashchange', load)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('hashchange', load)
    }
  }, [])
  return (
    <div id={id} tabIndex={-1} className="deferred">
      <Suspense
        fallback={<SectionLoadingState shape="hero" label="demonstration" />}
      >
        {ready && children}
      </Suspense>
    </div>
  )
}
export default function Landing({ signedIn }: { signedIn: boolean }) {
  const { theme, dark, changeTheme } = useTheme()
  const access = (
    <Link to={signedIn ? '/dashboard' : '/login'}>
      {signedIn ? 'Open Workspace' : 'Sign In'}
    </Link>
  )
  useEffect(() => {
    const before = document.title
    document.title = 'OpsPlus · Detect. Automate. Resolve. Verify.'
    let timer = 0
    let observer: MutationObserver | undefined
    const jump = () => {
      clearTimeout(timer)
      observer?.disconnect()
      const id = location.hash.slice(1)
      if (!id) return
      const focus = () => {
        const el = document.getElementById(id)
        if (!el) return
        el.tabIndex = -1
        el.focus({ preventScroll: true })
        el.scrollIntoView()
      }
      if (document.querySelector('.deferred:not(:has(.exhibit))')) {
        observer = new MutationObserver(() => {
          if (!document.querySelector('.deferred:not(:has(.exhibit))')) {
            observer?.disconnect()
            clearTimeout(timer)
            focus()
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
        timer = window.setTimeout(() => {
          observer?.disconnect()
          focus()
        }, 1500)
      } else focus()
    }
    jump()
    window.addEventListener('hashchange', jump)
    return () => {
      clearTimeout(timer)
      observer?.disconnect()
      window.removeEventListener('hashchange', jump)
      document.title = before
    }
  }, [])
  return (
    <div className={'landing ' + theme}>
      <a className="skip" href="#product">
        Skip to product
      </a>
      <Navigation access={access}>
        <ThemeToggle dark={dark} changeTheme={changeTheme} />
      </Navigation>
      <main className="wrap">
        <section className="heroPublic" id="product" tabIndex={-1}>
          <div>
            <span className="eyebrow">
              <span className="pulse" /> Incident management &amp; service
              reliability
            </span>
            <h1>
              Detect. Automate.
              <br />
              <span>Resolve. Verify.</span>
            </h1>
            <h2>
              From operational disruption to verified resolution — one
              intelligent incident management platform.
            </h2>
            <p>
              Connect automated detection and service monitoring with
              engineering work, SLA deadlines and independent verification in
              one operational workspace.
            </p>
            <div className="actionsPublic">
              <a className="violet" href="#demo">
                Explore Interactive Demo <ArrowRight />
              </a>
              {access}
            </div>
            <div className="minor">
              {!signedIn && <Link to="/register">Create Account</Link>}
              <a href="#recording">
                <CirclePlay /> Watch Product Demonstration
              </a>
              <a href="#workflow">
                Explore How It Works <ArrowDownRight />
              </a>
            </div>
          </div>
          <Command />
        </section>
        <div className="ribbon">
          {['Detect', 'Automate', 'Resolve', 'Verify'].map((s, i) => (
            <a
              key={s}
              href={
                '#' +
                [
                  'reliability',
                  'integrations',
                  'investigation',
                  'verification',
                ][i]
              }
            >
              <small>0{i + 1}</small>
              <strong>{s}</strong>
              <span>
                {
                  [
                    'Catch a failed check',
                    'Route the incident',
                    'Document the fix',
                    'Test the outcome',
                  ][i]
                }
              </span>
              <ArrowDownRight />
            </a>
          ))}
        </div>
        <section id="features" className="spread">
          <div>
            <span className="eyebrow">Product capabilities</span>
            <h2>Follow the work, from alert to evidence.</h2>
            <Switcher
              label="Compare environments"
              options={['Without OpsPlus', 'With OpsPlus']}
            >
              {(i) => (
                <ol className={'compare ' + (i ? 'ordered' : '')}>
                  {(i
                    ? [
                        'Monitor detects the outage',
                        'One GitHub issue, one record',
                        'Priority, owner and SLA clocks',
                        'Versioned notes and investigation history',
                        'Independent test before closure',
                      ]
                    : [
                        'Failure goes unnoticed',
                        'Scattered reports and duplicate tickets',
                        'No owner, unclear priority, missed SLA',
                        'Delayed investigation, lost notes and conflicting edits',
                        'Closed without proof or a shared view',
                      ]
                  ).map((s) => (
                    <li key={s}>
                      {i && <CheckCircle2 />}
                      {s}
                    </li>
                  ))}
                </ol>
              )}
            </Switcher>
          </div>
          <div className="glass">
            {features.map(([title, copy, anchor], i) => (
              <details key={title} open={i === 0}>
                <summary>{title}</summary>
                <p>{copy}</p>
                <a href={'#' + anchor}>
                  Try this workflow <ArrowRight />
                </a>
              </details>
            ))}
          </div>
        </section>
        <div className="stage" id="demo" tabIndex={-1}>
          <span className="eyebrow">Interactive demo</span>
          <h2>Take the controls.</h2>
          <p>
            All exercises use synthetic data in this tab. No sign-in, live
            integrations or saved changes.
          </p>
        </div>
        <Deferred id="workflow">
          <Intake />
        </Deferred>
        <Deferred id="reliability">
          <Reliability />
        </Deferred>
        <Deferred id="investigation">
          <Investigation />
        </Deferred>
        <Deferred id="security">
          <Systems />
        </Deferred>
        <Resources />
        <section id="final" className="stage glass">
          <span className="eyebrow">Detect → Automate → Resolve → Verify</span>
          <h2>
            Every incident deserves ownership. Every resolution deserves
            verification.
          </h2>
          <p>
            Bring the signal, the engineer’s fix and the reviewer’s evidence
            together in one record.
          </p>
          <div className="actionsPublic">
            <a className="violet" href="#demo">
              Explore Interactive Demo
            </a>
            {access}
            <a href="#docs">Read Documentation</a>
            <a href="https://github.com/krishna-baviskar/OpsPlus">
              View GitHub Repository
            </a>
          </div>
        </section>
      </main>
      <Footer access={access} />
    </div>
  )
}
