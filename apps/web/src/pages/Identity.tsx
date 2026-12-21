import { Social } from './Social'
import { Pending, Signal } from '../components/ui/Kit'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { rememberOrganisation } from '../services/browserSession'
import {
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
  ArrowRight,
} from 'lucide-react'
import { AuthFrame } from './Login'
import { request, type Session } from '../services/workspace'
import '../styles/collaboration.css'
export function Secret({
  label,
  name,
  fresh = false,
}: {
  label: string
  name: string
  fresh?: boolean
}) {
  const [show, reveal] = useState(false),
    [value, set] = useState('')
  return (
    <>
      <label htmlFor={name}>{label}</label>
      <div className="inputIcon">
        <LockKeyhole />
        <input
          required
          id={name}
          name={name}
          value={value}
          onChange={(e) => set(e.target.value)}
          autoComplete={
            name === 'answer' || name === 'recoveryKey'
              ? 'off'
              : fresh
                ? 'new-password'
                : 'current-password'
          }
          maxLength={256}
          minLength={
            name === 'answer' ? 4 : name === 'recoveryKey' ? 32 : fresh ? 12 : 1
          }
          type={show ? 'text' : 'password'}
        />
        <button
          type="button"
          aria-label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}
          aria-pressed={show}
          onClick={() => reveal(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {name === 'password' && fresh && (
        <small aria-live="polite">
          {value.trim().length >= 12
            ? 'Length requirement met'
            : 'Use at least 12 characters. Choose a unique passphrase.'}
        </small>
      )}
    </>
  )
}
export type Invitation = {
  email: string
  name: string
  organisation: string
  id: string
  slug: string
  version: number
  role: string
  projects: { project: string; role: string }[]
}
export function InvitationDetails({ invite }: { invite: Invitation }) {
  return (
    <>
      <h2>{invite.organisation}</h2>
      <p>
        {invite.name} invited {invite.email} as {invite.role}.
      </p>
      {invite.projects.map((g) => (
        <p key={g.project}>
          {g.project} / {g.role}
        </p>
      ))}
      <small>Access begins only after you sign in and accept.</small>
    </>
  )
}
export function RecoverySetup({ current }: { current?: string }) {
  return (
    <>
      <label htmlFor="question">Security question</label>
      <div className="inputIcon">
        <LockKeyhole />
        <input
          name="question"
          id="question"
          defaultValue={current}
          required
          minLength={8}
          maxLength={160}
          placeholder="Write a private question"
          autoComplete="off"
        />
      </div>
      <Secret name="answer" label="Security answer" />
      <small>Use at least 4 characters. Choose an answer only you know.</small>
    </>
  )
}
export function RecoveryKey({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <section className="recovery-key" aria-label="Save your recovery key">
      <strong>Save your recovery key</strong>
      <p>
        Store this key in your password manager. You need it and your security
        answer to reset your password. It appears only once.
      </p>
      <code>{value}</code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
          } catch {
            const code = document.querySelector('.recovery-key code')
            if (code) window.getSelection()?.selectAllChildren(code)
          }
        }}
      >
        {copied ? 'Copied' : 'Copy recovery key'}
      </button>
    </section>
  )
}
export default function Identity({ session }: { session?: Session }) {
  const { pathname, hash } = useLocation()
  const navigate = useNavigate()
  const route = pathname.slice(1)
  const [token] = useState(
    () => new URLSearchParams(hash.slice(1)).get('token') || '',
  )
  const [invite, setInvite] = useState<Invitation>()
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [done, finish] = useState('')
  const [key, setKey] = useState('')
  const [question, ask] = useState('')
  const [emailReset, toggle] = useState(false)
  const [canEmail, allowEmail] = useState(false)
  const signup = route === 'register',
    preview = route === 'invite',
    forgot = route === 'forgot-password',
    reset = route === 'reset-password' || !!question
  const title = signup
    ? 'Create Account'
    : reset
      ? 'Reset password'
      : preview
        ? 'Your invitation'
        : 'Forgot password'
  useEffect(() => {
    if (forgot)
      void request<{ email: boolean }>('/auth/recovery-options')
        .then((options) => allowEmail(options.email))
        .catch(() => allowEmail(false))
    document.title = title + ' · OpsPlus'
    if (!(preview || (signup && token))) return
    let active = true
    request<Invitation>('/invitations/preview', undefined, { token })
      .then((i) => {
        if (active) setInvite(i)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [preview, signup, title, token])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if ((signup || reset) && data.password !== data.confirmPassword) {
      fail('Passwords must match.')
      return
    }
    wait(true)
    fail('')
    try {
      if (preview && session) {
        const joined = await request<{
          slug: string
          projects: { project: string }[]
        }>('/invitations/accept', session, { token })
        // Login may have supplied the directory before this membership existed.
        await session.refreshAccess?.()
        rememberOrganisation(joined.slug)
        navigate(
          '/dashboard#p=' +
            (joined.projects.length === 1
              ? joined.projects[0]!.project
              : 'all'),
          { replace: true, state: { joined: joined.slug } },
        )
      } else {
        const action = question
          ? 'recover'
          : emailReset
            ? 'request-reset-email'
            : route
        const result = await request<{
          question?: string
          recoveryKey?: string
        }>('/auth/' + action, undefined, {
          ...data,
          ...(signup && token
            ? { invitation: token }
            : route === 'reset-password'
              ? { token }
              : {}),
        })
        if (result.question) {
          ask(result.question)
          return
        }
        setKey(result.recoveryKey || '')
        finish(
          signup
            ? 'Account created'
            : reset
              ? 'Password reset'
              : 'Check your email',
        )
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const signIn = (
    <Link
      to="/login"
      state={
        invite
          ? { invitedEmail: invite.email, from: '/invite#token=' + token }
          : null
      }
    >
      Sign In
    </Link>
  )
  return (
    <AuthFrame>
      <form className="account-flow" onSubmit={submit}>
        <h1>{done || title}</h1>
        {done ? (
          <>
            <p role="status">
              {done === 'Check your email'
                ? 'For accounts with email recovery enabled, a reset link will arrive shortly. Check your spam folder too.'
                : preview
                  ? 'Your access is active.'
                  : 'Sign in with your email and password to continue.'}
            </p>
            {key && <RecoveryKey value={key} />}
            {preview ? <Link to="/dashboard">Open Workspace</Link> : signIn}
            {done === 'Check your email' && (
              <button type="button" onClick={() => finish('')}>
                Back to form
              </button>
            )}
          </>
        ) : (
          <>
            {preview ? (
              invite ? (
                <>
                  <InvitationDetails invite={invite} />
                  {session ? (
                    session.user.email === invite.email ? (
                      <button
                        className="primary"
                        aria-busy={busy}
                        disabled={busy}
                      >
                        <Pending busy={busy} label="Joining organisation…">
                          Accept invitation
                        </Pending>
                      </button>
                    ) : (
                      <button type="button" onClick={() => session.signOut()}>
                        Sign out and use the invited account
                      </button>
                    )
                  ) : (
                    <div className="identity-links">
                      <Link to={'/register#token=' + token}>
                        Create Account
                      </Link>
                      {signIn}
                    </div>
                  )}
                  <small className="auth-legal-note">
                    Before joining, review the{' '}
                    <Link to="/privacy">Privacy Policy</Link> and{' '}
                    <Link to="/terms">Terms of Service</Link>.
                  </small>
                </>
              ) : (
                !error && <Signal>Checking invitation…</Signal>
              )
            ) : (
              <>
                <p>
                  {signup
                    ? 'Use your email and a password to join OpsPlus.'
                    : reset
                      ? 'Choose a new password. This signs you out of existing sessions.'
                      : emailReset
                        ? 'For older accounts with email recovery enabled.'
                        : 'Enter your email and the recovery key you saved in OpsPlus.'}
                </p>
                <div className={signup ? 'signup-pair' : undefined}>
                  {signup && (
                    <label>
                      Full name
                      <div className="inputIcon">
                        <UserRound />
                        <input
                          name="name"
                          required
                          maxLength={100}
                          autoComplete="name"
                        />
                      </div>
                    </label>
                  )}
                  {(signup || forgot) && (
                    <label>
                      Email address
                      <div className="inputIcon">
                        <Mail />
                        <input
                          name="email"
                          type="email"
                          autoComplete="email"
                          maxLength={254}
                          placeholder="you@company.com"
                          required
                          readOnly={!!token || !!question}
                          key={invite?.email}
                          defaultValue={invite?.email}
                        />
                      </div>
                    </label>
                  )}
                </div>
                {forgot && !emailReset && (
                  <div hidden={!!question}>
                    <Secret name="recoveryKey" label="Recovery key" />
                  </div>
                )}
                {question && (
                  <>
                    <p className="recovery-prompt">{question}</p>
                    <Secret label="Security answer" name="answer" />
                  </>
                )}
                {(signup || reset) && (
                  <div className={signup ? 'signup-pair' : undefined}>
                    <div>
                      <Secret
                        label={signup ? 'Password' : 'New password'}
                        name="password"
                        fresh
                      />
                    </div>
                    <div>
                      <Secret
                        label="Confirm password"
                        name="confirmPassword"
                        fresh
                      />
                    </div>
                  </div>
                )}
                {signup && <RecoverySetup />}
                <button
                  className="primary"
                  aria-busy={busy}
                  disabled={busy || Boolean(signup && token && !invite)}
                >
                  {busy ? (
                    <Signal>
                      {signup
                        ? 'Creating your account…'
                        : reset
                          ? 'Resetting password…'
                          : emailReset
                            ? 'Requesting email…'
                            : 'Checking recovery key…'}
                    </Signal>
                  ) : signup ? (
                    'Create Account'
                  ) : reset ? (
                    'Reset password'
                  ) : emailReset ? (
                    'Send email'
                  ) : (
                    'Continue'
                  )}
                  <ArrowRight />
                </button>
                {forgot && (canEmail || !!question) && (
                  <button
                    type="button"
                    className="alternate-recovery"
                    onClick={() => {
                      fail('')
                      if (question) ask('')
                      else toggle(!emailReset)
                    }}
                  >
                    {question
                      ? 'Use a different key'
                      : emailReset
                        ? 'Use recovery key'
                        : 'Older account? Use email recovery'}
                  </button>
                )}
                {signup && (
                  <small className="auth-legal-note">
                    By creating an account, you acknowledge that you have read
                    the <Link to="/privacy">Privacy Policy</Link> and agree to
                    the <Link to="/terms">Terms of Service</Link>.
                  </small>
                )}
                <div className="identity-links">
                  {signup ? 'Already have an account? ' : ''}
                  {signIn}
                </div>
              </>
            )}
            {error && (
              <div role="alert">
                {error}{' '}
                {route === 'reset-password' && (
                  <Link to="/forgot-password">Request a new reset link</Link>
                )}
              </div>
            )}
          </>
        )}
      </form>
      {!session && !done && (signup || (preview && invite)) && (
        <Social disabled={busy} invitation={token} />
      )}
    </AuthFrame>
  )
}
