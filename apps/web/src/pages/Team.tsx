import { Connected } from './Social'
import { SettingsNav } from '../components/ui/SettingsNav'
import { useLocation } from 'react-router'
import { Pending, Signal } from '../components/ui/Kit'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { request, useSession, useData, type User } from '../services/workspace'
import { Modal, Loading, Alert } from '../components/ui/Kit'
import { RecoverySetup, RecoveryKey, Secret, type Invitation } from './Identity'
import type { Project } from './Projects'

type Assignment = { project: string; role: User['role']; count?: number }
type Person = {
  name: string
  email?: string
  id: string
  joined: string
  status: string
  projects: Assignment[]
  role: string
}
type Entry = {
  actor: string
  at: string
  action: string
  target?: string
  resource?: string
  number?: string
  project?: string
}
type Invite = Invitation & {
  created: string
  status: string
  expires: string
  delivery: string
  message: string
}
type Org = {
  name: string
  description: string
  logo: string
  size: string
  website: string
  slug: string
  role: string
  version: number
  members: Person[]
  projects: { slug: string; name: string; role: string }[]
  invitations: Invite[]
  events: Entry[]
}
const when = (v: string) => new Date(v).toLocaleString()
const roles = ['ADMIN', 'ENGINEER', 'REVIEWER', 'VIEWER']
function useOrg(enabled = true) {
  const s = useSession()
  return useData<Org>(
    '/organisations/' + s.organisation,
    enabled && !!s.organisation,
    15000,
  )
}
function Timeline({ org, project }: { org: Org; project?: string }) {
  const name = (id?: string) => org.members.find((m) => m.id === id)?.name
  const events = org.events.filter((e) => !project || e.project === project)
  return (
    <section className="panel projects">
      <h2>Collaboration activity</h2>
      {!events.length && <p>No activity yet.</p>}
      {events.map((e, index) => (
        <div className="project-row" key={index}>
          <span>
            <strong>{name(e.actor) || 'Automation'}</strong> /{' '}
            {e.action.replaceAll('_', ' ')} {name(e.target) || ''} {e.project}
          </span>
          {e.resource && (
            <Link to={'/incidents/' + e.resource + '#p=' + e.project}>
              {e.number}
            </Link>
          )}
          <small>{when(e.at)}</small>
        </div>
      ))}
    </section>
  )
}
export function OrganisationSummary() {
  const s = useSession(),
    visible = !!s.organisation && s.project === 'all',
    q = useOrg(visible),
    list = useData<Project[]>('/projects', visible)
  if (!s.organisation || s.project !== 'all') return null
  if (!q.data || !list.data)
    return q.error || list.error ? (
      <Alert
        error={q.error || list.error || new Error('Workspace unavailable')}
        retry={() => {
          void q.refetch()
          void list.refetch()
        }}
      />
    ) : (
      <Loading shape="cards" label="organisation summary" />
    )
  const o = q.data,
    rows = list.data.filter((v) => !v.archived),
    repos = rows.flatMap((p) => p.repos)
  return (
    <section className="panel projects">
      <h2>{o.name}</h2>
      <div className="project-row">
        <Link to="/projects">
          {rows.length} active / {list.data.length} projects
        </Link>
        <Link to="/team">
          {o.members.filter((m) => m.status === 'Active').length} active members
        </Link>
        <Link to="/team?tab=invites">
          {o.invitations.filter((i) => i.status === 'Pending').length} pending
          invitations
        </Link>
        <span>
          {
            repos.filter(
              (r) => !['Disconnected', 'Reconnect'].includes(r.status),
            ).length
          }{' '}
          connected repositories
        </span>
        <span>
          {
            repos.filter((r) => ['Reconnect', 'Failed'].includes(r.status))
              .length
          }{' '}
          need attention
        </span>
        <span>{rows.reduce((n, p) => n + p.active, 0)} active incidents</span>
        <span>{rows.reduce((n, p) => n + p.critical, 0)} critical</span>
        <span>{rows.reduce((n, p) => n + p.breaches, 0)} SLA breaches</span>
        <span>{rows.reduce((n, p) => n + p.down, 0)} monitors down</span>
      </div>
      <details>
        <summary>Recent activity</summary>
        <Timeline org={o} />
      </details>
    </section>
  )
}
export function Team() {
  const [share, setShare] = useState('')
  const s = useSession(),
    q = useOrg()
  const [tab, open] = useState(
    location.search.includes('invites') ? 'Invitations' : 'Members',
  )
  const [search, setSearch] = useState(''),
    [status, filter] = useState(''),
    [role, setRole] = useState(''),
    [project, select] = useState(s.project === 'all' ? '' : s.project || '')
  const [grid, toggle] = useState(false),
    [edit, manage] = useState<Person | 'invite'>(),
    [pending, ask] = useState<{ id: string; action: string }>()
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  if (!s.organisation)
    return <p>Select an organisation to manage team access.</p>
  if (q.error) return <Alert error={q.error} retry={q.refetch} />
  if (!q.data) return <Loading shape="people" label="team members" />
  const org = q.data,
    admin = org.role !== 'MEMBER',
    manageable = org.projects.filter((v) => v.role === 'ADMIN')
  const canManage = admin || manageable.length > 0
  const base = '/organisations/' + org.slug
  const count = (n: number, noun: string) =>
    n + ' ' + noun + (n === 1 ? '' : 's')
  const members = org.members.filter(
    (m) => !project || m.projects.some((g) => g.project === project),
  )
  const invites = org.invitations.filter(
    (i) => !project || i.projects.some((g) => g.project === project),
  )
  const needle = search.toLowerCase()
  const shown = members.filter(
    (m) =>
      (m.name + ' ' + (m.email || '')).toLowerCase().includes(needle) &&
      (!status || m.status === status) &&
      (!role ||
        m.role === role ||
        m.projects.some(
          (g) => (!project || g.project === project) && g.role === role,
        )),
  )
  const selected = invites.filter(
    (i) =>
      (i.email + ' ' + i.name).toLowerCase().includes(needle) &&
      (!status || status === i.status || status === i.delivery) &&
      (!role || role === i.role || i.projects.some((g) => g.role === role)),
  )
  async function change() {
    if (!pending || busy) return
    wait(true)
    fail('')
    try {
      const issued = await request<{ invitationToken?: string }>(
        base + '/invitations/' + pending.id + '/' + pending.action,
        s,
        {},
      )
      await s.refreshAccess?.()
      setShare(issued.invitationToken || '')
      s.notify('Invitation updated')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      ask(undefined)
      wait(false)
    }
  }
  return (
    <div className="projects">
      <div className="project-row">
        <h1>
          {project
            ? org.projects.find((p) => p.slug === project)?.name + ' members'
            : 'Team'}
        </h1>
        {canManage && (
          <button className="primary" onClick={() => manage('invite')}>
            Invite Member
          </button>
        )}
      </div>
      <div className="panel project-row">
        <span>{count(members.length, 'member')}</span>
        <span>
          {members.filter((m) => m.status === 'Active').length} active
        </span>
        <span>
          {invites.filter((i) => i.status === 'Pending').length} pending
        </span>
        <span>
          {count(
            members.filter((m) => m.role === 'ADMIN').length,
            'organisation admin',
          )}
        </span>
        {roles.map((role) => (
          <span key={role}>
            {count(
              members.filter(
                (m) =>
                  m.status === 'Active' &&
                  m.projects.some(
                    (g) =>
                      (!project || g.project === project) && g.role === role,
                  ),
              ).length,
              role === 'ADMIN' ? 'project admin' : role.toLowerCase(),
            )}
          </span>
        ))}
      </div>
      <div className="project-row">
        {['Members', 'Invitations', 'Activity'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className={tab === t ? 'primary' : ''}
            onClick={() => {
              open(t)
              filter('')
              setSearch('')
              setRole('')
            }}
          >
            {t}
          </button>
        ))}
        {tab === 'Members' && (
          <button onClick={() => toggle(!grid)}>
            {grid ? 'List' : 'Cards'}
          </button>
        )}
      </div>
      <div className="team-tools">
        <select
          aria-label="Project filter"
          value={project}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All authorised projects</option>
          {org.projects.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name}
            </option>
          ))}
        </select>
        {tab !== 'Activity' && (
          <>
            <input
              aria-label="Search team"
              placeholder="Search name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Role filter"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="">All roles</option>
              {['OWNER', 'MEMBER', ...roles].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <select
              aria-label="Status filter"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Any status</option>
              {(tab === 'Members'
                ? ['Active', 'Suspended', 'Removed']
                : [
                    'Pending',
                    'Expired',
                    'Revoked',
                    'Declined',
                    'Accepted',
                    'Failed',
                  ]
              ).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === 'Activity' ? (
        <Timeline org={org} project={project} />
      ) : tab === 'Members' ? (
        <>
          {project && canManage && (
            <button
              onClick={() => {
                select('')
                s.notify(
                  'Choose Manage access beside an existing member to add projects.',
                )
              }}
            >
              Add existing member
            </button>
          )}
          <div className={grid ? 'project-grid' : 'projects team-list'}>
            {shown.map((m) => (
              <article className="panel" key={m.id}>
                <div>
                  <h2>
                    <b className="project-icon">
                      {m.name
                        .split(' ')
                        .slice(0, 2)
                        .map((v) => v[0])
                        .join('')
                        .toUpperCase()}
                    </b>
                    {m.name}
                  </h2>
                  <p>{m.email}</p>
                </div>
                <div>
                  <strong>
                    {m.role} / {m.status}
                  </strong>
                  <p>Joined {when(m.joined)}</p>
                </div>
                <div>
                  {m.projects.map((g) => (
                    <p key={g.project}>
                      {g.project} / {g.role} / {g.count} active
                    </p>
                  ))}
                </div>
                {canManage &&
                  m.id !== s.user.id &&
                  m.role !== 'OWNER' &&
                  (org.role === 'OWNER' || m.role === 'MEMBER') &&
                  m.status !== 'Removed' && (
                    <button onClick={() => manage(m)}>Manage access</button>
                  )}
              </article>
            ))}
          </div>
          {!shown.length && <p role="status">No matching members.</p>}
        </>
      ) : (
        <>
          {selected.map((i) => (
            <article className="panel" key={i.id}>
              <h2>{i.email}</h2>
              <p>
                Invited by {i.name} / {i.role} / {i.status} / Email {i.delivery}
              </p>
              <p>
                Created {when(i.created)} / Expires {when(i.expires)}
              </p>
              <p>
                {i.projects.map((g) => g.project + ' / ' + g.role).join(', ')}
              </p>
              <p>{i.message}</p>
              {canManage && ['Pending', 'Expired'].includes(i.status) && (
                <div className="project-row">
                  {['resend', 'revoke'].map((action) => (
                    <button
                      key={action}
                      onClick={() => ask({ id: i.id, action })}
                    >
                      {action === 'resend' ? 'Resend' : 'Revoke'}
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))}
          {!selected.length && <p role="status">No matching invitations.</p>}
        </>
      )}
      {pending && (
        <Modal title="Update invitation?" close={() => ask(undefined)}>
          <p>The previous link will stop working.</p>
          <button disabled={busy} onClick={change}>
            <Pending busy={busy} label="Updating invitation…">
              Confirm {pending.action}
            </Pending>
          </button>
        </Modal>
      )}
      {share && (
        <Modal title="Private invitation link" close={() => setShare('')}>
          <p>
            Share this link privately with the invited person. It will only
            appear once.
          </p>
          <input
            aria-label="Invitation link"
            readOnly
            value={window.location.origin + '/invite#token=' + share}
            onFocus={(e) => e.target.select()}
          />
          <button onClick={() => setShare('')}>Done</button>
        </Modal>
      )}
      {edit && (
        <AccessDialog
          org={org}
          target={edit}
          initial={project}
          close={() => manage(undefined)}
          saved={(link) => {
            setShare(link || '')
            manage(undefined)
            if (edit === 'invite') {
              open('Invitations')
              filter('')
              setSearch('')
              setRole('')
            }
          }}
        />
      )}
    </div>
  )
}
function AccessDialog({
  org,
  target,
  initial,
  close,
  saved,
}: {
  org: Org
  target: Person | 'invite'
  initial: string
  close: () => void
  saved: (link?: string) => void
}) {
  const s = useSession(),
    person = target === 'invite' ? undefined : target
  const choices = org.projects.filter((g) => g.role === 'ADMIN')
  const [access, set] = useState<Assignment[]>(
    person
      ? person.projects.filter((g) => choices.some((p) => p.slug === g.project))
      : initial && choices.some((p) => p.slug === initial)
        ? [{ project: initial, role: 'ENGINEER' }]
        : [],
  )
  const [role, change] = useState(person?.role || 'MEMBER'),
    [status, select] = useState(person?.status || 'Active'),
    [review, confirm] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [address, email] = useState(person?.email || ''),
    [message, write] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!review) {
      confirm(true)
      return
    }
    wait(true)
    fail('')
    try {
      const data = {
        role,
        projects: access.map(({ project, role }) => ({ project, role })),
      }
      const result = await request<{
        delivery?: string
        invitationToken?: string
      }>(
        '/organisations/' +
          org.slug +
          (person ? '/members/' + person.id : '/invitations'),
        s,
        person
          ? { ...data, status, version: org.version }
          : { ...data, email: address, message },
        undefined,
        person ? 'PATCH' : 'POST',
      )
      await s.refreshAccess?.()
      s.notify(
        person
          ? 'Membership updated'
          : 'Invitation created / ' + result.delivery,
      )
      saved(result.invitationToken)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={person ? 'Manage access' : 'Invite Member'} close={close}>
      <form className="collab-dialog" onSubmit={submit}>
        {review ? (
          <>
            <h2>Review access</h2>
            <p>
              {address || person?.name} / {role} / {status}
            </p>
            <p>
              {status !== 'Active'
                ? 'Access will be revoked. History is retained.'
                : role === 'ADMIN'
                  ? 'Administrator access to all organisation projects.'
                  : access.map((g) => g.project + ' / ' + g.role).join(', ') ||
                    'No project access'}
            </p>
            <p>{message}</p>
            <button type="button" onClick={() => confirm(false)}>
              Back
            </button>
          </>
        ) : (
          <>
            {person ? (
              <h2>{person.name}</h2>
            ) : (
              <label>
                Email address
                <input
                  type="email"
                  required
                  value={address}
                  onChange={(e) => email(e.target.value)}
                />
              </label>
            )}
            <label>
              Organisation role
              <select value={role} onChange={(e) => change(e.target.value)}>
                <option>MEMBER</option>
                {org.role === 'OWNER' && <option>ADMIN</option>}
              </select>
            </label>
            {person && org.role !== 'MEMBER' && (
              <label>
                Membership status
                <select value={status} onChange={(e) => select(e.target.value)}>
                  <option>Active</option>
                  <option>Suspended</option>
                  <option>Removed</option>
                </select>
              </label>
            )}
            {role === 'MEMBER' &&
              choices.map((p) => (
                <label key={p.slug}>
                  {p.name}
                  <select
                    aria-label={p.name}
                    value={access.find((x) => x.project === p.slug)?.role || ''}
                    onChange={(e) =>
                      set([
                        ...access.filter((g) => g.project !== p.slug),
                        ...(e.target.value
                          ? [
                              {
                                project: p.slug,
                                role: e.target.value as User['role'],
                              },
                            ]
                          : []),
                      ])
                    }
                  >
                    <option value="">No access</option>
                    {roles
                      .filter((r) => org.role !== 'MEMBER' || r !== 'ADMIN')
                      .map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                  </select>
                </label>
              ))}
            {!person && (
              <label>
                Optional message
                <textarea
                  maxLength={600}
                  value={message}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? (
            <Signal>
              {person ? 'Updating access…' : 'Creating invitation…'}
            </Signal>
          ) : review ? (
            person ? (
              'Confirm changes'
            ) : (
              'Send invitation'
            )
          ) : (
            'Review access'
          )}
        </button>
      </form>
    </Modal>
  )
}
export function OrganisationSettings() {
  const s = useSession(),
    q = useOrg()
  const [tab, select] = useState('General')
  const [action, ask] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  if (!s.organisation)
    return <Link to="/organisations/new">Create organisation</Link>
  if (q.error) return <Alert error={q.error} retry={q.refetch} />
  if (!q.data) return <Loading shape="form" label="organisation settings" />
  const org = q.data,
    admin = org.role !== 'MEMBER'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    wait(true)
    fail('')
    try {
      await request(
        '/organisations/' + org.slug + (action ? '/' + action : ''),
        s,
        {
          ...Object.fromEntries(new FormData(e.currentTarget)),
          version: org.version,
        },
        undefined,
        action ? 'POST' : 'PATCH',
      )
      if (action === 'archive') {
        s.signOut()
        return
      }
      ask('')
      await s.refreshAccess?.()
      s.notify('Organisation updated')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="desk" key={org.slug}>
      <div className="desk-head">
        <h1>Organisation settings</h1>
        <div className="desk-line">
          <strong>{org.name}</strong>
          <span className="desk-pill">{org.role}</span>
        </div>
      </div>
      <SettingsNav
        items={[
          'General',
          'Members',
          'Activity',
          ...(org.role === 'OWNER' ? ['Advanced'] : []),
        ]}
        active={tab}
        select={select}
      />
      <section hidden={tab !== 'Members'} className="panel desk-stack">
        <h2>Members and invitations</h2>
        <div className="desk-line">
          <Link to="/team">Members</Link>
          <Link to="/team?tab=invites">Invitations</Link>
        </div>
      </section>
      <form
        hidden={tab !== 'General'}
        className="panel desk-grid"
        onSubmit={submit}
      >
        <h2 className="wide">Organisation details</h2>
        {(
          [
            ['name', 'Organisation name'],
            ['size', 'Organisation size'],
            ['website', 'Website'],
            ['logo', 'Logo URL'],
            ['description', 'Description'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className={k === 'description' ? 'wide' : ''}>
            {label}
            {k === 'description' ? (
              <textarea
                rows={3}
                name={k}
                disabled={!admin}
                defaultValue={org[k]}
              />
            ) : (
              <input name={k} disabled={!admin} defaultValue={org[k]} />
            )}
          </label>
        ))}
        <div className="wide desk-foot">
          <div className="desk-line">
            <Link to="/projects">Projects and GitHub integrations</Link>
            <Link to="/settings/profile?tab=password">Account security</Link>
          </div>
          {admin && (
            <div className="desk-actions">
              <button type="reset" disabled={busy}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                <Pending busy={busy} label="Saving organisation...">
                  Save organisation
                </Pending>
              </button>
            </div>
          )}
        </div>
      </form>
      {!action && error && <p role="alert">{error}</p>}
      {tab === 'Activity' && <Timeline org={org} />}
      {org.role === 'OWNER' && tab === 'Advanced' && (
        <div className="panel desk-stack">
          <h2>Ownership and archiving</h2>
          <div className="desk-line">
            <button onClick={() => ask('transfer')}>Transfer ownership</button>
            <button onClick={() => ask('archive')}>Archive organisation</button>
          </div>
        </div>
      )}
      {action && (
        <Modal
          title={
            action === 'transfer'
              ? 'Transfer ownership?'
              : 'Archive organisation?'
          }
          close={() => ask('')}
        >
          <form className="collab-dialog" onSubmit={submit}>
            {action === 'transfer' ? (
              <label>
                New owner
                <select required name="id">
                  <option value="">Choose active member</option>
                  {org.members
                    .filter((m) => m.id !== s.user.id && m.status === 'Active')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <p>
                All projects will be archived and monitoring and sync will stop.
                This ends your current session.
              </p>
            )}
            <Secret label="Current password" name="password" />
            {error && <p role="alert">{error}</p>}
            <button disabled={busy}>
              <Pending busy={busy} label="Updating organisation…">
                Confirm {action}
              </Pending>
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
export function Account() {
  const s = useSession(),
    q = useData<{
      name: string
      email: string
      securityQuestion?: string
      securityEvents?: { action: string; at: string }[]
    }>('/auth/profile')
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [saving, setSaving] = useState('')
  const [newKey, showKey] = useState('')
  const location = useLocation()
  const [tab, select] = useState(
    new URLSearchParams(location.search).has('oauth') ||
      new URLSearchParams(location.search).get('tab') === 'connected'
      ? 'Connected Accounts'
      : new URLSearchParams(location.search).get('tab') === 'password'
        ? 'Password'
        : 'Profile',
  )
  const nav = useNavigate()
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    wait(true)
    fail('')
    const body = Object.fromEntries(new FormData(e.currentTarget))
    try {
      setSaving(
        body.question !== undefined
          ? 'security'
          : body.name !== undefined
            ? 'profile'
            : 'password',
      )
      if (body.question !== undefined) {
        const form = e.currentTarget
        const result = await request<{ recoveryKey: string }>(
          '/auth/security-question',
          s,
          {
            question: body.question,
            answer: body.answer,
            currentPassword: body.confirmIdentity,
          },
        )
        form.reset()
        showKey(result.recoveryKey)
        await q.refetch()
      } else if (body.name !== undefined) {
        await request('/auth/profile', s, body, undefined, 'PATCH')
        await q.refetch()
        s.notify('Name updated. Sign in again to refresh the account menu.')
      } else {
        await request('/auth/change-password', s, body)
        s.signOut()
        nav('/login')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (q.error) return <Alert error={q.error} retry={q.refetch} />
  if (!q.data) return <Loading shape="form" label="account settings" />
  return (
    <div className="desk">
      <div className="desk-head">
        <div className="desk-line">
          <span className="desk-avatar" aria-hidden>
            {q.data.name
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join('')
              .toUpperCase()}
          </span>
          <div>
            <h1>{q.data.name}</h1>
            <p>{s.user.email}</p>
          </div>
          <span className="desk-pill">{s.user.role}</span>
          <span className="desk-pill positive">Active</span>
        </div>
        <button onClick={() => s.signOut()}>Sign out</button>
      </div>
      <SettingsNav
        active={tab}
        select={(v) => {
          fail('')
          select(v)
        }}
        items={[
          'Profile',
          'Memberships',
          'Password',
          'Recovery',
          'Connected Accounts',
        ]}
      />
      {tab === 'Connected Accounts' && <Connected />}
      <form
        hidden={tab !== 'Profile'}
        className="panel desk-profile"
        onSubmit={submit}
      >
        <label>
          Full name
          <input
            name="name"
            defaultValue={q.data.name}
            required
            maxLength={100}
          />
        </label>
        <button disabled={busy}>
          <Pending busy={busy && saving === 'profile'} label="Saving…">
            Save profile
          </Pending>
        </button>
      </form>
      <section hidden={tab !== 'Memberships'} className="panel desk-stack">
        <h2>Memberships</h2>
        {s.legacy && <p>Legacy workspace</p>}
        {s.organisations?.map((o) => (
          <p key={o.slug}>
            {o.name} / {o.role} /{' '}
            {o.role === 'MEMBER'
              ? o.projects.map((g) => g.project + ' ' + g.role).join(', ')
              : 'All projects'}
          </p>
        ))}
        <Link to="/invitations">Review invitations</Link>
      </section>
      <form
        hidden={tab !== 'Password'}
        className="panel desk-stack desk-secret"
        onSubmit={submit}
      >
        <h2>Account security</h2>
        <Secret label="Current password" name="currentPassword" />
        <Secret label="New password" name="password" fresh />
        <Secret label="Confirm password" name="confirmPassword" fresh />
        <p>Changing your password signs you out on every device.</p>
        <button disabled={busy}>
          <Pending busy={busy && saving === 'password'} label="Saving…">
            Change password
          </Pending>
        </button>
        {q.data.securityEvents
          ?.slice(-5)
          .reverse()
          .map((e) => (
            <p key={e.at}>
              {e.action} / {when(e.at)}
            </p>
          ))}
      </form>
      <form
        key={String(q.data.securityQuestion) + Boolean(newKey)}
        hidden={tab !== 'Recovery'}
        className="panel desk-stack desk-secret"
        onSubmit={submit}
      >
        <h2>Security question</h2>
        <p>Saving a question replaces your previous answer and recovery key.</p>
        <Secret label="Confirm current password" name="confirmIdentity" />
        <RecoverySetup current={q.data.securityQuestion} />
        <button disabled={busy}>
          <Pending busy={busy && saving === 'security'} label="Saving…">
            Save security question
          </Pending>
        </button>
      </form>
      {newKey && (
        <Modal title="Recovery updated" close={() => showKey('')}>
          <RecoveryKey value={newKey} />
          <button onClick={() => showKey('')}>I've saved my key</button>
        </Modal>
      )}
      {error && <p role="alert">{error}</p>}
      <section className="panel desk-stack legal-account-card">
        <h2>Legal and privacy</h2>
        <p>
          Review how OpsPlus handles account, organisation, incident, and
          integration data. Self-service account deletion and data export are
          not yet available; contact{' '}
          <a href="mailto:krishnabaviskar40@gmail.com">
            krishnabaviskar40@gmail.com
          </a>{' '}
          for privacy or data requests.
        </p>
        <div className="desk-line">
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms of Service</Link>
          <button type="button" onClick={() => select('Connected Accounts')}>
            Connected Accounts
          </button>
        </div>
      </section>
    </div>
  )
}
