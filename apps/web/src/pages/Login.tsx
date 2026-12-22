import { Social } from './Social'
import { Pending } from '../components/ui/Kit'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useTheme } from '../services/theme'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Activity,
} from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Brand, Alert } from '../components/ui/Kit'
import {
  rememberSession,
  type BrowserSession,
  type LoginResponse,
} from '../services/browserSession'
import { request, type User } from '../services/workspace'
function Terrain() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current!
    if (!window.ResizeObserver) return
    const ctx = node.getContext('2d')
    if (!ctx) return
    function draw(c: CanvasRenderingContext2D) {
      const w = node.clientWidth,
        h = node.clientHeight
      if (!w || !h) return
      const scale = Math.min(2, window.devicePixelRatio || 1)
      node.width = Math.round(w * scale)
      node.height = Math.round(h * scale)
      c.scale(scale, scale)
      const point = (x: number, z: number) =>
        [
          w * x,
          h *
            (0.45 +
              z * 0.43 -
              0.17 * Math.sin(x * 5 + z * 3 + 0.8) * Math.cos(z * 4 - 0.5) -
              0.075 * Math.sin(x * 9 - z * 4) -
              0.025 * Math.cos(x * 18 + z * 7)),
        ] as const
      for (let row = 0; row < 112; row++) {
        const z = row / 112
        c.beginPath()
        for (let col = 0; col <= 240; col++) {
          const [x, y] = point(col / 240, z)
          c.lineTo(x, y)
        }
        c.strokeStyle =
          'rgba(87,169,255,' + (0.14 + 0.48 * Math.sin(z * Math.PI)) + ')'
        c.lineWidth = 0.75
        c.stroke()
        for (let col = 0; col < 130; col++) {
          const [x, y] = point(col / 130, z)
          c.fillStyle =
            'rgba(177,224,255,' + (0.3 + 0.5 * Math.sin(z * Math.PI)) + ')'
          c.fillRect(x, y, 1, 1)
        }
      }
      for (const [u, v] of [
        [0.19, 0.21],
        [0.53, 0.42],
        [0.83, 0.68],
      ] as const) {
        const [x, y] = point(u, v)
        const glow = c.createRadialGradient(x, y, 1, x, y, 44)
        glow.addColorStop(0, '#9cffff')
        glow.addColorStop(0.16, '#138affbb')
        glow.addColorStop(1, '#108aff00')
        c.fillStyle = glow
        c.fillRect(x - 44, y - 44, 88, 88)
        c.strokeStyle = '#93dfff'
        c.beginPath()
        c.arc(x, y, 11, 0, Math.PI * 2)
        c.stroke()
        c.fillStyle = 'white'
        c.beginPath()
        c.arc(x, y, 4, 0, Math.PI * 2)
        c.fill()
      }
    }
    const observer = new ResizeObserver(() => draw(ctx))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <canvas ref={canvas} aria-hidden="true" />
}
export default function Login({
  expired,
  signedIn,
}: {
  expired: boolean
  signedIn: (auth: BrowserSession) => void
}) {
  const invitedEmail = useLocation().state?.invitedEmail
  const [visible, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState<Error>()
  return (
    <AuthFrame>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          setBusy(true)
          fail(undefined)
          try {
            const body = Object.fromEntries(new FormData(e.currentTarget))
            if (
              invitedEmail &&
              String(body.email).trim().toLowerCase() !==
                invitedEmail.toLowerCase()
            )
              throw Error('Sign in with the email address on your invitation.')
            void import('./Dashboard').catch(() => {})
            const {
              accessToken: token,
              expiresIn,
              directory,
              user: identity,
              sessionId,
            } = await request<LoginResponse>('/auth/login', undefined, body)
            if (!token || !Number.isFinite(expiresIn))
              throw Error('Unexpected login response.')
            const user =
              identity ??
              (await request<User>('/auth/me', {
                token,
                signOut: () => {},
              }))
            if (invitedEmail && user.email !== invitedEmail)
              throw Error('Sign in with the email address on your invitation.')
            rememberSession(sessionId)
            signedIn({
              directory,
              user,
              token,
              expires: Date.now() + expiresIn * 1000,
              sessionId,
            })
          } catch (err) {
            fail(err as Error)
          } finally {
            setBusy(false)
          }
        }}
      >
        <h1>Welcome back</h1>
        <p>
          {expired
            ? 'Your session expired. Sign in again.'
            : 'Sign in to your OpsPlus workspace.'}
        </p>
        <label>
          Email address
          <div className="inputIcon">
            <Mail />
            <input
              name="email"
              defaultValue={invitedEmail}
              type="email"
              placeholder="you@company.com"
              autoComplete="username"
              required
            />
          </div>
        </label>
        <label htmlFor="password">Password</label>
        <div className="inputIcon">
          <LockKeyhole />
          <input
            id="password"
            type={visible ? 'text' : 'password'}
            name="password"
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            aria-label={visible ? 'Hide password' : 'Show password'}
            onClick={() => toggle(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {error && <Alert error={error} />}
        <button aria-busy={busy} disabled={busy} className="primary">
          <Pending busy={busy} label="Signing in…">
            Sign in
          </Pending>
          <ArrowRight />
        </button>
      </form>
      <Social signedIn={signedIn} disabled={busy} />
      <div className="auth-links">
        <Link to="/register">Create Account</Link>
        <Link to="/forgot-password">Forgot Password</Link>
      </div>
    </AuthFrame>
  )
}

export function AuthFrame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const homeLink = /^\/(login|register)\/?$/i.test(pathname)
  const { theme, dark, changeTheme } = useTheme()
  return (
    <main className={'login ' + theme}>
      <ThemeToggle dark={dark} changeTheme={changeTheme} />
      <section className="scene">
        <Brand homeLink={homeLink} />
        <div>
          <h1>
            Detect. Automate.
            <br />
            Resolve. Verify.
          </h1>
          <p>Incident management for engineering teams.</p>
        </div>
        <Terrain />
      </section>
      <section className="auth">
        <Brand homeLink={homeLink} />
        {children}
        <Link to="/system/status">
          <Activity />
          Infrastructure status
        </Link>
        <nav className="auth-legal-links" aria-label="Legal links">
          <Link to="/privacy">Privacy Policy</Link>
          <span aria-hidden="true">·</span>
          <Link to="/terms">Terms of Service</Link>
        </nav>
      </section>
    </main>
  )
}
