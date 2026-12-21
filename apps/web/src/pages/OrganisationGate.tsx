import { Building2, Users, Settings, Plus, Mail } from 'lucide-react'
import {
  rememberOrganisation,
  savedOrganisation,
} from '../services/browserSession'
import { WorkspaceTransition } from '../components/ui/Loading'
import { Pending, Signal } from '../components/ui/Kit'
import { useState, type ReactNode, type FormEvent } from 'react'
import { useLocation, useNavigate, Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Context,
  readPolicy,
  transient,
  request,
  useSession,
  useData,
  type Affiliation,
  type Session,
  type User,
} from '../services/workspace'
import { Alert, Loading } from '../components/ui/Kit'
import { AuthFrame } from './Login'
import { InvitationDetails, type Invitation } from './Identity'
import { Access, connect, validUrls, type Project } from './Projects'

export type Directory = {
  available: Affiliation[]
  legacy: boolean
  invitations: Invitation[]
}
export default function OrganisationGate({
  session,
  children,
}: {
  session: Session
  children: (user: User) => ReactNode
}) {
  const location = useLocation()
  const [choice, choose] = useState<string>(
      typeof location.state?.joined === 'string'
        ? location.state.joined
        : savedOrganisation(),
    ),
    [ignored, ignore] = useState(false)
  const nav = useNavigate(),
    cache = useQueryClient()
  const q = useQuery({
    queryKey: ['directory', session.user.id],
    staleTime: 1000,
    queryFn: ({ signal }) =>
      request<Directory>('/organisations', session, undefined, signal),
    ...readPolicy,
    refetchInterval: 10000,
    refetchOnWindowFocus: 'always',
  })
  if (q.error && (!q.data || !transient(q.error)))
    return (
      <AuthFrame>
        <form>
          <Alert error={q.error} retry={() => q.refetch()} />
          <button type="button" onClick={() => session.signOut()}>
            Sign out
          </button>
        </form>
      </AuthFrame>
    )
  if (!q.data) return <Loading shape="cards" label="workspace access" />
  const { available, legacy, invitations } = q.data
  const all = available.length + Number(legacy)
  const id =
    choice || (all === 1 ? (legacy ? 'legacy' : available[0]!.slug) : '')
  const membership = available.find((o) => o.slug === id)
  const isLegacy = id === 'legacy' && legacy
  const current = membership?.projects.find(
    (g) => g.project === session.project,
  )
  const role = membership
    ? membership.role === 'MEMBER'
      ? current?.role || 'VIEWER'
      : 'ADMIN'
    : session.user.role
  const user = { ...session.user, role } as User
  const switchTo = (org: string, path = '/dashboard#p=all') => {
    void cache.cancelQueries({ queryKey: ['workspace'] })
    cache.removeQueries({ queryKey: ['workspace'] })
    rememberOrganisation(org)
    choose(org)
    ignore(true)
    nav(path, { replace: true })
  }
  const refreshAccess = async () => {
    await q.refetch()
    await cache.invalidateQueries({ queryKey: ['workspace', user.id] })
  }
  const s = {
    ...session,
    user,
    legacy,
    membership,
    organisations: available,
    organisation: membership?.slug,
    pending: invitations.length,
    switchTo,
    refreshAccess,
  }
  const showInvites =
    location.pathname === '/invitations' ||
    (!choice && !ignored && invitations.length > 0)
  const create = location.pathname === '/organisations/new'
  const needsOrg = !membership && !isLegacy
  const onboard =
    create ||
    !all ||
    (membership?.role === 'OWNER' &&
      (membership.onboarding < 6 || location.pathname === '/onboarding'))
  const key = [
    id,
    session.project,
    membership?.role,
    JSON.stringify(membership?.projects),
  ].join('/')
  return (
    <Context.Provider key={key} value={s}>
      {membership && (
        <WorkspaceTransition name={current?.project || membership.name} />
      )}
      {showInvites ? (
        <Inbox
          items={invitations}
          back={() => {
            ignore(true)
            nav('/dashboard')
          }}
        />
      ) : onboard ? (
        <Onboarding
          key={create ? 'new' : id}
          org={create ? undefined : membership}
        />
      ) : needsOrg ? (
        <AuthFrame>
          <form className="account-flow">
            <h1>Choose organisation</h1>
            <p>Open an authorised workspace.</p>
            {available.map((o) => (
              <button
                type="button"
                className="primary"
                key={o.slug}
                onClick={() => switchTo(o.slug, home(o))}
              >
                {o.name} / {o.role}
              </button>
            ))}
            {legacy && (
              <button type="button" onClick={() => switchTo('legacy')}>
                Legacy workspace
              </button>
            )}
            <Link to="/organisations/new">Create organisation</Link>
            <button type="button" onClick={() => session.signOut()}>
              Sign out
            </button>
          </form>
        </AuthFrame>
      ) : membership?.role === 'MEMBER' &&
        session.project === 'all' &&
        membership.projects.length === 1 &&
        location.pathname === '/dashboard' ? (
        <Enter project={membership.projects[0]!.project} />
      ) : (
        children(user)
      )}
    </Context.Provider>
  )
}
import { Navigate } from 'react-router'
function Enter({ project }: { project: string }) {
  return <Navigate replace to={'/dashboard#p=' + project} />
}
const home = (o: Affiliation) =>
  '/dashboard#p=' +
  (o.role === 'MEMBER' && o.projects.length === 1
    ? o.projects[0]!.project
    : 'all')
function Inbox({ items, back }: { items: Invitation[]; back: () => void }) {
  const s = useSession(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [acting, setActing] = useState('')
  async function act(i: Invitation, action: string) {
    if (busy) return
    setActing(i.id + action)
    wait(true)
    try {
      const result = await request<Affiliation>('/invitations/' + action, s, {
        id: i.id,
        slug: i.slug,
        version: i.version,
      })
      await s.refreshAccess?.()
      if (action === 'accept') s.switchTo?.(result.slug, home(result))
      else back()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <AuthFrame>
      <form className="account-flow">
        <h1>Invitations</h1>
        <p>Signed in as {s.user.email}</p>
        {!items.length && <p>No pending invitations.</p>}
        {items.map((i) => (
          <section key={i.id}>
            <InvitationDetails invite={i} />
            <button
              type="button"
              disabled={busy}
              className="primary"
              onClick={() => act(i, 'accept')}
            >
              <Pending
                busy={busy && acting === i.id + 'accept'}
                label="Joining organisation…"
              >
                Accept invitation
              </Pending>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(i, 'decline')}
            >
              <Pending
                busy={busy && acting === i.id + 'decline'}
                label="Declining…"
              >
                Decline
              </Pending>
            </button>
          </section>
        ))}
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={back}>
          Continue without accepting
        </button>
        <button type="button" onClick={() => s.signOut()}>
          Sign out
        </button>
      </form>
    </AuthFrame>
  )
}
export function OrganisationSwitcher() {
  const s = useSession()
  if (!s.switchTo) return null
  return (
    <div className="org-switch">
      <div className="org-picker">
        <Building2 aria-hidden="true" />
        <select
          value={s.organisation || 'legacy'}
          aria-label="Organisation"
          onChange={(e) => s.switchTo?.(e.target.value)}
        >
          {s.legacy && <option value="legacy">Legacy workspace</option>}
          {s.organisations?.map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.logo || o.name.slice(0, 2).toUpperCase()} / {o.name}
            </option>
          ))}
        </select>
      </div>
      {s.membership && (
        <>
          <span>{s.membership.role}</span>
          <Link to="/team#p=all">
            <Users aria-hidden="true" />
            Team
          </Link>
          <Link to="/organisation">
            <Settings aria-hidden="true" />
            Organisation settings
          </Link>
        </>
      )}
      <Link to="/organisations/new">
        <Plus aria-hidden="true" />
        Create organisation
      </Link>
      {!!s.pending && (
        <Link to="/invitations">
          <Mail aria-hidden="true" />
          Invitations ({s.pending})
        </Link>
      )}
    </div>
  )
}
function Onboarding({ org }: { org?: Affiliation }) {
  const s = useSession(),
    [step, go] = useState(org?.onboarding || 1)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [name, setName] = useState(''),
    [slug, setSlug] = useState('')
  const [first, select] = useState(''),
    [urls, change] = useState(''),
    [ticket, grant] = useState(''),
    [approved, allow] = useState<string[]>([])
  const [sent, setSent] = useState<string[]>([])
  const projects = useData<Project[]>('/projects', !!org)
  const project = first || projects.data?.find((p) => !p.archived)?.slug || ''
  const headings = [
    'Welcome to OpsPlus',
    'Create organisation',
    'First project',
    'Connect GitHub',
    'Invite colleagues',
    'Workspace ready',
  ]
  const prefix = '/organisations/' + org?.slug
  async function advance(next: number) {
    if (org) {
      await request(
        prefix,
        s,
        { onboarding: next, version: org.version },
        undefined,
        'PATCH',
      )
      if (next !== 6) await s.refreshAccess?.()
    }
    go(next)
    setName('')
    setSlug('')
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const body = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    fail('')
    try {
      if (step === 1) await advance(2)
      if (step === 2) {
        const result = await request<Affiliation>('/organisations', s, {
          ...body,
          name,
          slug,
        })
        await s.refreshAccess?.()
        s.switchTo?.(result.slug, '/onboarding#p=all')
      }
      if (step === 3) {
        if (!projects.data?.some((v) => v.slug === slug)) {
          await request('/projects', s, {
            name,
            slug,
            description: body.description,
          })
          select(slug)
        }
        await advance(4)
      }
      if (step === 4) {
        if (urls.trim()) {
          if (!ticket || !validUrls(urls, approved))
            throw Error('Authorise each repository or skip GitHub for now.')
          await connect(s, project, urls, ticket)
        }
        await advance(5)
      }
      if (step === 5) {
        if (!body.email)
          throw Error('Enter an email address or choose Finish setup.')
        if (body.email) {
          const i = await request<{
            delivery: string
            invitationToken?: string
          }>(prefix + '/invitations', s, {
            email: body.email,
            role: 'MEMBER',
            projects: [{ project, role: body.role }],
          })
          setSent((v) => [
            ...v,
            body.email +
              ' / ' +
              (i.invitationToken
                ? 'Share privately: ' +
                  location.origin +
                  '/invite#token=' +
                  i.invitationToken
                : i.delivery),
          ])
          await s.refreshAccess?.()
        }
      }
      if (step === 6 && org) {
        await s.refreshAccess?.()
        s.switchTo?.(org.slug, '/dashboard#p=' + project)
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const skip = async () => {
    wait(true)
    fail('')
    try {
      await advance(step + 1)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <AuthFrame>
      <form key={step} className="account-flow" onSubmit={submit}>
        <small>Step {step} of 6</small>
        <progress value={step} max={6} aria-label="Onboarding progress" />
        <h1>{headings[step - 1]}</h1>
        {step === 1 && (
          <p>
            Create an independent organisation for your services, projects and
            colleagues. If someone invited you, use the invited account to join
            their workspace.
          </p>
        )}
        {(step === 2 || step === 3) && (
          <>
            <label>
              {step === 2 ? 'Organisation name' : 'Project name'}
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .slice(0, 48),
                  )
                }}
              />
            </label>
            <label>
              Identifier
              <input
                required
                value={slug}
                pattern="[a-z0-9][a-z0-9\-]{0,47}"
                onChange={(e) => setSlug(e.target.value)}
              />
            </label>
            <label>
              Description
              <input name="description" maxLength={500} />
            </label>
            {step === 2 ? (
              <details>
                <summary>Optional details</summary>
                <label>
                  Website
                  <input name="website" type="url" placeholder="https://" />
                </label>
                <label>
                  Logo initials
                  <input name="logo" maxLength={8} />
                </label>
                <label>
                  Team size
                  <input name="size" maxLength={40} />
                </label>
              </details>
            ) : (
              <>
                {project && (
                  <button type="button" onClick={skip}>
                    Continue with {project}
                  </button>
                )}
                <label>
                  GitHub repository URLs (optional)
                  <textarea
                    value={urls}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        {step === 4 && (
          <>
            <p>
              Link repositories to {project} now or later in project settings.
            </p>
            <label>
              Repository URLs
              <textarea value={urls} onChange={(e) => change(e.target.value)} />
            </label>
            <Access
              {...{
                slug: project,
                urls,
                change,
                ticket,
                grant,
                approved,
                allow,
              }}
            />
          </>
        )}
        {step === 5 && (
          <>
            <p>
              Invite one colleague at a time to {project}. You can also invite
              people later from Team.
            </p>
            <label>
              Email address
              <input type="email" name="email" />
            </label>
            <label>
              Project role
              <select name="role">
                <option>ENGINEER</option>
                <option>REVIEWER</option>
                <option>VIEWER</option>
                <option>ADMIN</option>
              </select>
            </label>
          </>
        )}
        {step === 6 && (
          <>
            <p>{org?.name} / Owner</p>
            {projects.data?.map((v) => (
              <p key={v.slug}>
                {v.name} /{' '}
                {v.repos.length
                  ? v.repos.map((r) => r.status).join(', ')
                  : 'GitHub optional'}
              </p>
            ))}
            <p>Manage remaining invitations and access in Team.</p>
          </>
        )}
        {sent.map((x) => (
          <p key={x} role="status" style={{ overflowWrap: 'anywhere' }}>
            {x}
          </p>
        ))}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || (step === 4 && !project)}>
          {busy ? (
            <Signal>
              {step === 2
                ? 'Creating organisation'
                : step === 3
                  ? 'Creating project'
                  : step === 4
                    ? 'Connecting repositories'
                    : step === 5
                      ? 'Creating invitation'
                      : 'Preparing workspace'}
              …
            </Signal>
          ) : step === 6 ? (
            'Open Workspace'
          ) : step === 5 ? (
            'Send invitation'
          ) : step === 2 ? (
            'Create organisation'
          ) : step === 3 ? (
            'Create first project'
          ) : (
            'Continue'
          )}
        </button>
        {[4, 5].includes(step) && (
          <button type="button" disabled={busy} onClick={skip}>
            {step === 5 ? 'Finish setup' : 'Skip GitHub'}
          </button>
        )}
        <div className="identity-links">
          {(s.legacy || s.organisations?.length) && !org ? (
            <Link to="/dashboard">Back to workspace</Link>
          ) : null}
          <button type="button" onClick={() => s.signOut()}>
            Sign out
          </button>
        </div>
      </form>
    </AuthFrame>
  )
}
