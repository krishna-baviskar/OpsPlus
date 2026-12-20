import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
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
          autoComplete={fresh ? 'new-password' : 'current-password'}
          maxLength={256}
          minLength={fresh ? 12 : 1}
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
      <small>
        Access begins only after you verify your email, sign in and accept.
      </small>
    </>
  )
}
export default function Identity({ session }: { session?: Session }) {
  const { pathname, hash } = useLocation()
  const route = pathname.slice(1)
  const [token] = useState(
    () => new URLSearchParams(hash.slice(1)).get('token') || '',
  )
  const [invite, setInvite] = useState<Invitation>()
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [done, finish] = useState('')
  const signup = route === 'register',
    reset = route === 'reset-password',
    preview = route === 'invite',
    verify = route === 'verify-email'
  const title = signup
    ? 'Create Account'
    : reset
      ? 'Reset password'
      : preview
        ? 'Your invitation'
        : verify
          ? 'Verify email'
          : route === 'forgot-password'
            ? 'Forgot password'
            : 'Resend verification'
  useEffect(() => {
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
        await request('/invitations/accept', session, { token })
        finish('Invitation accepted')
      } else {
        await request('/auth/' + route, undefined, {
          ...data,
          ...(signup && token
            ? { invitation: token }
            : reset || verify
              ? { token }
              : {}),
        })
        finish(
          reset
            ? 'Password reset'
            : verify
              ? 'Email verified'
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
    <Link to="/login" state={invite ? { invitedEmail: invite.email } : null}>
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
                ? 'If eligible, you will receive an email with the next steps. Check spam or request another link. Already registered? Sign in instead.'
                : preview
                  ? 'Your access is active.'
                  : 'Sign in with your email and password to continue.'}
            </p>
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
                      <button className="primary" disabled={busy}>
                        Accept invitation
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
                </>
              ) : (
                !error && <p role="status">Checking invitation…</p>
              )
            ) : (
              <>
                <p>
                  {signup
                    ? 'Use your email and a password to join OpsPlus.'
                    : reset
                      ? 'Choose a new password. This signs you out of existing sessions.'
                      : verify
                        ? 'Confirm your email address before signing in.'
                        : 'Enter your email to request a new link.'}
                </p>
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
                {!reset && !verify && (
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
                        readOnly={!!token}
                        key={invite?.email}
                        defaultValue={invite?.email}
                      />
                    </div>
                  </label>
                )}
                {(signup || reset) && (
                  <>
                    <Secret
                      label={signup ? 'Password' : 'New password'}
                      name="password"
                      fresh
                    />
                    <Secret
                      label="Confirm password"
                      name="confirmPassword"
                      fresh
                    />
                  </>
                )}
                <button
                  className="primary"
                  disabled={busy || Boolean(signup && token && !invite)}
                >
                  {busy
                    ? 'Working…'
                    : verify
                      ? 'Verify email'
                      : signup
                        ? 'Create Account'
                        : reset
                          ? 'Reset password'
                          : 'Send email'}
                  <ArrowRight />
                </button>
                <div className="identity-links">
                  {signup ? 'Already have an account? ' : ''}
                  {signIn}
                </div>
              </>
            )}
            {error && (
              <div role="alert">
                {error}{' '}
                <Link to={reset ? '/forgot-password' : '/resend-verification'}>
                  {reset ? 'Request a new reset link' : 'Resend verification'}
                </Link>
              </div>
            )}
          </>
        )}
      </form>
    </AuthFrame>
  )
}
