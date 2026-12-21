import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Github, LoaderCircle } from 'lucide-react'
import { request, useSession, useData } from '../services/workspace'
import {
  rememberOrganisation,
  rememberSession,
  type BrowserSession,
  type LoginResponse,
} from '../services/browserSession'
import '../styles/social.css'
const names = { google: 'Google', github: 'GitHub' }
type Provider = keyof typeof names
const providers = Object.keys(names) as Provider[]
type Enabled = Record<Provider, boolean>
const errors: Record<string, string> = {
  cancelled: 'Authorization cancelled. You can try again.',
  expired: 'Authorization expired. Please start again.',
  invalid: 'Invalid provider response. Please try again.',
  email: 'Your provider needs a verified email address.',
  temporary: 'Unable to verify your identity. Try again shortly.',
  limited: 'Too many sign-in attempts. Please wait a minute.',
}
function Icon({ p }: { p: Provider }) {
  return p === 'github' ? (
    <Github size={18} aria-hidden />
  ) : (
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09A6.6 6.6 0 0 1 5.49 12c0-.73.13-1.43.35-2.09V7.07H2.18a11 11 0 0 0 0 9.86Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.82 6.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}
const inviteKey = 'opsplus-oauth-invitation'
export function Social({
  signedIn,
  invitation,
  disabled,
}: {
  signedIn?: (s: BrowserSession) => void
  invitation?: string
  disabled?: boolean
}) {
  const [enabled, set] = useState<Enabled>(),
    [busy, wait] = useState(''),
    [error, fail] = useState('')
  const location = useLocation(),
    nav = useNavigate(),
    started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void request<Enabled>('/auth/providers')
      .then(set)
      .catch(() => fail('Social sign-in is temporarily unavailable.'))
    const params = new URLSearchParams(location.search),
      status = params.get('oauth')
    if (!status || !signedIn) return
    const token = sessionStorage.getItem(inviteKey)
    sessionStorage.removeItem(inviteKey)
    nav('/login', {
      replace: true,
      state: token ? { from: '/invite#token=' + token } : undefined,
    })
    if (status !== 'finish') {
      fail(errors[status] ?? errors.invalid!)
      return
    }
    wait('Verifying your identity…')
    void request<LoginResponse & { linkRequired?: boolean }>(
      '/auth/oauth/exchange',
      undefined,
      { flow: params.get('flow') },
    )
      .then(async (r) => {
        if (r.linkRequired) {
          fail(
            'Sign in with your existing method, then confirm the connection in Profile → Connected Accounts within 10 minutes.',
          )
          if (!token)
            nav('/login', {
              replace: true,
              state: { from: '/settings/profile?tab=connected' },
            })
          return
        }
        if (!r.user || !r.accessToken)
          throw Error('Unable to establish your session.')
        rememberSession(r.sessionId)
        const auth = {
          user: r.user,
          token: r.accessToken,
          expires: Date.now() + r.expiresIn * 1000,
          sessionId: r.sessionId,
          directory: r.directory,
        }
        if (token) {
          wait('Accepting your invitation…')
          try {
            const joined = await request<{
              slug: string
              projects: { project: string }[]
            }>(
              '/invitations/accept',
              { token: r.accessToken, signOut: () => {} },
              { token },
            )
            rememberOrganisation(joined.slug)
            auth.directory = undefined
            nav('/login', {
              replace: true,
              state: {
                from:
                  '/dashboard#p=' +
                  (joined.projects.length === 1
                    ? joined.projects[0]!.project
                    : 'all'),
              },
            })
          } catch {
            /* The invite page retains its validation and manual retry. */
          }
        }
        signedIn(auth)
      })
      .catch((e) => fail(e.message))
      .finally(() => wait(''))
  }, [signedIn, location.search, nav])
  async function start(p: Provider) {
    if (busy) return
    wait('Connecting to ' + names[p] + '…')
    fail('')
    try {
      const token =
        invitation ||
        /^\/invite#token=([a-f0-9]{64})$/.exec(location.state?.from ?? '')?.[1]
      if (token) sessionStorage.setItem(inviteKey, token)
      else sessionStorage.removeItem(inviteKey)
      const { url } = await request<{ url: string }>(
        '/auth/' + p,
        undefined,
        token ? { invitation: token } : {},
      )
      window.location.assign(url)
    } catch (e) {
      fail((e as Error).message)
      wait('')
    }
  }
  return (
    <div className="social-login">
      <span>{busy || 'or continue with'}</span>
      <div>
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled || !!busy || !enabled?.[p]}
            onClick={() => start(p)}
            title={enabled && !enabled[p] ? 'Provider unavailable' : undefined}
          >
            {busy.includes(names[p]) ? (
              <LoaderCircle className="social-spin" size={18} />
            ) : (
              <Icon p={p} />
            )}
            Continue with {names[p]}
          </button>
        ))}
      </div>
      {error && <small role="alert">{error}</small>}
      <small className="social-legal-note">
        Review the <Link to="/privacy">Privacy Policy</Link> and{' '}
        <Link to="/terms">Terms of Service</Link> before continuing with a
        provider.
      </small>
    </div>
  )
}
type Identity = {
  name: string
  email: string
  linkedAt: string
  lastLogin?: string
}
type Connections = {
  enabled: Enabled
  password: boolean
  pending?: Provider
} & Partial<Record<Provider, Identity>>
export function Connected() {
  const s = useSession(),
    q = useData<Connections>('/auth/connected-accounts'),
    nav = useNavigate(),
    loc = useLocation()
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    ran = useRef(false)
  async function change(path: string, body: object = {}, logout = false) {
    wait(true)
    fail('')
    try {
      const result = await request<{ url?: string }>('/auth/' + path, s, body)
      if (result.url) {
        window.location.assign(result.url)
        return
      }
      if (logout) {
        s.signOut()
        nav('/login')
        return
      }
      await q.refetch()
      s.notify('Connected accounts updated.')
    } catch (e) {
      fail(
        (e as Error & { code?: string }).code === 'RECENT'
          ? 'Sign out and sign in again to confirm your identity.'
          : (e as Error).message,
      )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(loc.search),
      status = params.get('oauth')
    if (!status || ran.current) return
    ran.current = true
    nav('/settings/profile?tab=connected', { replace: true })
    if (status === 'finish')
      void change('oauth/exchange', { flow: params.get('flow') })
    else fail(errors[status] ?? errors.invalid!)
  }, [loc.search, nav])
  const d = q.data
  return (
    <section className="panel desk-stack social-settings">
      <h2>Connected Accounts</h2>
      <p>
        Connect a provider with your OpsPlus email within five minutes of
        signing in. GitHub sign-in is separate from repository access.
      </p>
      {error && <p role="alert">{error}</p>}
      {q.error && (
        <button onClick={() => q.refetch()}>Retry loading accounts</button>
      )}
      {!d && !q.error && <p role="status">Loading accounts…</p>}
      {d && (
        <>
          <strong>
            Email and password · {d.password ? 'Enabled' : 'Not set'}
          </strong>
          {!d.password && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                if (f.get('password') !== f.get('confirm'))
                  return fail('Passwords must match.')
                void change(
                  'accounts/password',
                  { password: f.get('password') },
                  true,
                )
              }}
            >
              <label>
                New password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  required
                  name="password"
                />
              </label>
              <label>
                Confirm password
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  name="confirm"
                />
              </label>
              <button disabled={busy}>Set password and sign out</button>
            </form>
          )}
          {providers.map((p) => {
            const a = d[p],
              other = p === 'google' ? 'github' : 'google'
            return (
              <div key={p}>
                <div>
                  <strong>
                    <Icon p={p} /> {names[p]}
                  </strong>
                  <p>
                    {a
                      ? a.name + ' · ' + a.email
                      : d.enabled[p]
                        ? 'Not connected'
                        : 'Provider unavailable'}
                  </p>
                  {a && (
                    <small>
                      Linked {new Date(a.linkedAt).toLocaleString()} · Last
                      sign-in{' '}
                      {a.lastLogin
                        ? new Date(a.lastLogin).toLocaleString()
                        : 'Never'}
                    </small>
                  )}
                </div>
                {a ? (
                  <button
                    disabled={
                      busy || (!d.password && !(d[other] && d.enabled[other]))
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          'Disconnect ' +
                            names[p] +
                            ' and sign out of all sessions?',
                        )
                      )
                        void change(
                          'accounts/' + p + '/unlink',
                          { confirmed: true },
                          true,
                        )
                    }}
                  >
                    Disconnect {names[p]}
                  </button>
                ) : d.pending === p ? (
                  <button
                    disabled={busy}
                    onClick={() => change('accounts/confirm', { provider: p })}
                  >
                    Confirm {names[p]} connection
                  </button>
                ) : (
                  <button
                    disabled={busy || !d.enabled[p]}
                    onClick={() => change('accounts/' + p + '/link')}
                  >
                    Connect {names[p]}
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}
    </section>
  )
}
