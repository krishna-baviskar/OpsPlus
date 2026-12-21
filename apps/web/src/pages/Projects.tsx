import { BridgeSettings } from './GitHubBridge'
import { SettingsNav } from '../components/ui/SettingsNav'
import { MoreHorizontal, RefreshCw } from 'lucide-react'
import { Pending, Signal } from '../components/ui/Kit'
import { useState, useEffect, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { FolderKanban, Plus, Github, ChevronDown, Layers } from 'lucide-react'
import { useSession, useData, request, type User } from '../services/workspace'
import { Alert, Loading, Modal } from '../components/ui/Kit'
import '../styles/projects.css'

const options = {
  open: 'Import open issues',
  closed: 'Import closed issues as history',
  automatic: 'Sync new issues automatically',
  metadata: 'Refresh titles, labels and assignments',
  closure: 'Track closure and reopening on GitHub only',
  convert: 'Create incidents for open issues matching any eligible label',
}
const defaults = {
  open: true,
  closed: false,
  automatic: true,
  metadata: true,
  closure: true,
  convert: true,
  labels: ['bug'],
  severity: 'auto',
}
type Member = { id: string; role: User['role'] }
export type Repo = {
  id: number
  name: string
  status: string
  last?: string
  count?: number
  resumeDue?: boolean
  error?: string
}
export type Project = {
  name: string
  slug: string
  team: string[]
  role: User['role']
  description: string
  icon: string
  tags: string[]
  owner?: string
  members: Member[]
  preferences: typeof defaults
  archived: boolean
  repos: Repo[]
  issues: number
  down: number
  monitors: number
  active: number
  critical: number
  breaches: number
  events: { at: string; action: string; user: string }[]
}
type Person = { _id: string; name: string; role: User['role'] }
const split = (value: string) =>
  value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
const attention = (p: Project) =>
  p.down ||
  p.critical ||
  p.breaches ||
  p.repos.some((r) => r.status === 'Failed' || r.status === 'Reconnect')
const syncing = (r: Repo) =>
  ['Queued', 'Synchronizing', 'Partial'].includes(r.status)
const connected = (p: Project) =>
  p.repos.filter((r) => !['Disconnected', 'Reconnect'].includes(r.status))
    .length
const projectUrl = (p: Project, path = 'dashboard') =>
  '/' + path + '#p=' + p.slug
export function ProjectNav() {
  const { project, user, organisation, membership } = useSession(),
    q = useData<Project[]>('/projects')
  const rows = Array.isArray(q.data) ? q.data.filter((p) => !p.archived) : []
  const [recent, remember] = useState<string[]>([])
  useEffect(() => {
    try {
      const key = 'ops-recent-' + user.id + (organisation || '')
      const ids = (sessionStorage.getItem(key) || '').split(',').filter(Boolean)
      const next =
        project && project !== 'all'
          ? [project, ...ids.filter((x) => x !== project)].slice(0, 4)
          : ids
      remember(next)
      sessionStorage.setItem(key, next.join(','))
    } catch {
      /* Storage is optional. */
    }
  }, [project, user.id, organisation])
  const selected = rows.find((p) => p.slug === project)
  return (
    <div className="project-nav">
      <Link title="Projects" to="/projects">
        <FolderKanban />
        <span>Projects</span>
      </Link>
      <details>
        <summary aria-busy={q.isLoading}>
          <Layers aria-hidden="true" />
          <span>
            {q.isLoading ? (
              <Signal>Projects</Signal>
            ) : (
              selected?.name || (project === 'all' ? 'All Projects' : project)
            )}
          </span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="project-options">
          <Link to="/dashboard#p=all">All Projects</Link>
          {[...rows]
            .sort(
              (a, b) =>
                (recent.includes(a.slug) ? recent.indexOf(a.slug) : 9) -
                (recent.includes(b.slug) ? recent.indexOf(b.slug) : 9),
            )
            .map((p) => (
              <Link key={p.slug} to={projectUrl(p)}>
                {attention(p) ? '!' : '•'} {p.name}
              </Link>
            ))}
        </div>
        {user.role === 'ADMIN' && membership?.role !== 'MEMBER' && (
          <Link to="/projects/new">
            <Plus />
            New Project
          </Link>
        )}
      </details>
      {selected && (
        <>
          <Link to="/projects/issues">
            <Github />
            <span>GitHub Issues</span>
          </Link>
          <Link to="/projects/settings">
            <span>Project settings</span>
          </Link>
        </>
      )}
    </div>
  )
}
export function ProjectSummary() {
  const { project } = useSession()
  const q = useData<Project[]>(
    '/projects',
    !!project && project !== 'all',
    30000,
  )
  const unread = useData<{ count: number }>(
    '/notifications/unread-count',
    !!project && project !== 'all' && q.isFetched,
    30000,
  )
  const p =
    Array.isArray(q.data) &&
    q.data.find((v) => v.slug === project && !v.archived)
  return p ? (
    <>
      <section className="panel project-row">
        <strong>
          {p.icon} {p.name}
        </strong>
        <Link to="/projects/settings">
          {connected(p)} {connected(p) === 1 ? 'repository' : 'repositories'}
        </Link>
        <Link to="/projects/issues">
          {p.issues} GitHub {p.issues === 1 ? 'issue' : 'issues'}
        </Link>
        <span>
          {p.down} down / {p.monitors} monitors
        </span>
        <span>
          {p.breaches} SLA {p.breaches === 1 ? 'breach' : 'breaches'}
        </span>
        <Link to="/reliability/notifications">
          {unread.data?.count ?? '...'} unread
        </Link>
        <Link to="/projects/activity">Activity</Link>
        <details>
          <summary>Repository status</summary>
          {p.repos.length ? (
            p.repos.map((r) => (
              <p key={r.id}>
                {r.name} / {r.status} / {r.count ?? 0} issues processed
              </p>
            ))
          ) : (
            <Link to="/projects/settings">Connect a repository</Link>
          )}
        </details>
      </section>
      <IssueList p={p} activity />
    </>
  ) : null
}
export default function Projects() {
  const { section } = useParams(),
    session = useSession()
  const q = useData<Project[]>('/projects', true, 10000)
  const people = useData<Person[]>(
    '/projects/people',
    session.user.role === 'ADMIN' && !session.organisation,
  )
  const [search, set] = useState(''),
    [filter, select] = useState('Active'),
    [order, sort] = useState('Name'),
    [grid, toggle] = useState(true)
  const current = q.data?.find(
    (project) => !project.archived && project.slug === session.project,
  )
  useEffect(() => {
    if (!section || !current || current.role !== 'ADMIN' || q.error) return
    const due = current.repos.find((r) => r.resumeDue)
    if (!due) return
    void request(
      '/projects/' + current.slug + '/repositories/' + due.id + '/resume',
      session,
      {},
    ).catch(() => {
      // A later project refresh retries due imports. Manual sync surfaces request errors.
    })
  }, [current, session, section, q.dataUpdatedAt, q.error])
  if (q.error && !q.data) return <Alert error={q.error} retry={q.refetch} />
  if (!q.data) return <Loading shape="cards" label="projects" />
  const rows = q.data.filter((p) => !p.archived)
  const p = rows.find((v) => v.slug === session.project),
    admin = session.user.role === 'ADMIN'
  if (section === 'new' && admin && session.membership?.role !== 'MEMBER')
    return <Wizard people={people.data || []} />
  if (section && p)
    return (
      <div className="projects project-page">
        <div className="project-crumb">
          <Link to="/projects">Projects</Link> / <h1>{p.name}</h1>
          <span className="desk-pill positive">Active</span>
        </div>
        <div className="project-links">
          {[
            'dashboard',
            ...(session.organisation ? ['team'] : []),
            'projects/issues',
            'projects/settings',
            'projects/activity',
            'reliability/services',
            'reliability/slas',
            'reliability/notifications',
          ].map((path) => (
            <Link
              key={path}
              aria-current={path === 'projects/' + section ? 'page' : undefined}
              to={projectUrl(p, path)}
            >
              {path === 'team'
                ? 'Members'
                : path
                    .split('/')
                    .pop()
                    ?.replace(/^./, (c) => c.toUpperCase())
                    .replace('Slas', 'SLAs')}
            </Link>
          ))}
        </div>
        {section === 'activity' ? (
          <section className="panel">
            <IssueList p={p} activity />
            <h2>Project activity</h2>
            {p.events
              .slice()
              .reverse()
              .map((e) => (
                <p key={e.at}>
                  {new Date(e.at).toLocaleString()} · {e.action} ·{' '}
                  {people.data?.find((x) => x._id === e.user)?.name || e.user}
                </p>
              ))}
          </section>
        ) : section === 'issues' ? (
          <IssueList p={p} />
        ) : (
          <ProjectSettings
            key={p.slug}
            p={p}
            admin={admin}
            people={people.data || []}
          />
        )}
      </div>
    )
  const shown = q.data
    .filter(
      (v) =>
        (filter === 'Archived' ? v.archived : !v.archived) &&
        (filter !== 'Attention' || attention(v)) &&
        (v.name + ' ' + v.slug + ' ' + v.tags.join(' '))
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      order === 'Name' ? a.name.localeCompare(b.name) : b.active - a.active,
    )
  return (
    <div className="projects">
      <div className="project-row">
        <h1>Projects</h1>
        {q.error && <Alert error={q.error} retry={q.refetch} />}
        {admin && session.membership?.role !== 'MEMBER' && (
          <Link className="button primary" to="/projects/new">
            <Plus /> New Project
          </Link>
        )}
      </div>
      <div className="panel project-row">
        {[
          ['Projects', rows.length],
          ['Repositories', rows.reduce((n, v) => n + connected(v), 0)],
          ['Active incidents', rows.reduce((n, v) => n + v.active, 0)],
          ['Critical', rows.reduce((n, v) => n + v.critical, 0)],
          ['Need attention', rows.filter(attention).length],
        ].map(([label, value]) => (
          <div key={label}>
            <strong>{value}</strong>{' '}
            {value === 1 && label === 'Active incidents'
              ? 'Active incident'
              : label}
          </div>
        ))}
      </div>
      <div className="project-row">
        <input
          placeholder="Search projects"
          aria-label="Filter projects"
          value={search}
          onChange={(e) => set(e.target.value)}
        />
        <select aria-label="Status" onChange={(e) => select(e.target.value)}>
          <option>Active</option>
          <option>Attention</option>
          <option>Archived</option>
        </select>
        <select aria-label="Sort" onChange={(e) => sort(e.target.value)}>
          <option>Name</option>
          <option>Active incidents</option>
        </select>
        <button onClick={() => toggle(!grid)}>
          {grid ? 'List' : 'Grid'} view
        </button>
      </div>
      <div className={grid ? 'project-grid' : 'projects'}>
        {shown.map((v) => (
          <article className="panel" key={v.slug}>
            <h2>
              <b className="project-icon">{v.icon}</b>
              {v.name}
            </h2>
            <small>{[v.slug, ...v.tags].join(' · ')}</small>
            {v.description && <p>{v.description}</p>}
            <div className="project-row">
              <strong>{v.active} active</strong>
              <span>{v.critical} critical</span>
              <span>
                {v.breaches} SLA {v.breaches === 1 ? 'breach' : 'breaches'}
              </span>
            </div>
            <p>
              {v.monitors ? v.down + ' down of ' + v.monitors : 'No monitors'} ·{' '}
              {connected(v)} connected{' '}
              {connected(v) === 1 ? 'repository' : 'repositories'}
            </p>
            {v.repos.map((r) => (
              <p key={r.id}>
                {r.name} · {r.status} ·{' '}
                {r.last ? new Date(r.last).toLocaleString() : 'Never synced'}
              </p>
            ))}
            <p>Team · {v.team.join(', ') || 'Organisation'}</p>
            {!v.archived && (
              <div className="project-row">
                <Link className="button" to={projectUrl(v)}>
                  Open project
                </Link>
                <Link to={projectUrl(v, 'projects/settings')}>Settings</Link>
                <Link to={projectUrl(v, 'projects/activity')}>Activity</Link>
              </div>
            )}
          </article>
        ))}
      </div>
      {!shown.length && <p role="status">No matching projects.</p>}
    </div>
  )
}
function ProjectSettings({
  p,
  admin,
  people,
}: {
  p: Project
  admin: boolean
  people: Person[]
}) {
  const s = useSession()
  const location = useLocation()
  const [tab, select] = useState(
    p.repos.length || location.state?.urls || !admin ? 'GitHub' : 'General',
  )
  const advanced = s.membership?.role !== 'MEMBER' && p.slug !== 'default'
  const active = admin ? tab : 'GitHub'
  return (
    <div className="desk">
      <h2>Project settings</h2>
      {admin && (
        <SettingsNav
          items={[
            'General',
            'GitHub',
            'Synchronization',
            'Members',
            ...(advanced ? ['Advanced'] : []),
          ]}
          active={active}
          select={select}
        />
      )}
      <div hidden={active !== 'GitHub'}>
        <Repositories p={p} />
        {admin && active === 'GitHub' && (
          <BridgeSettings key={p.slug} slug={p.slug} />
        )}
      </div>
      {admin && <Wizard p={p} people={people} tab={active} select={select} />}
    </div>
  )
}
function Wizard({
  p,
  people,
  tab,
  select,
}: {
  p?: Project
  people: Person[]
  tab?: string
  select?: (v: string) => void
}) {
  const s = useSession(),
    nav = useNavigate(),
    cache = useQueryClient()
  const [step, go] = useState(0),
    [name, title] = useState(p?.name || ''),
    [slug, id] = useState(p?.slug || ''),
    [description, describe] = useState(p?.description || ''),
    [icon, mark] = useState(p?.icon || 'OP'),
    [tags, tag] = useState(p?.tags.join(', ') || ''),
    [owner, own] = useState(p?.owner || s.user.id),
    [prefs, configure] = useState(p?.preferences || defaults),
    [labels, label] = useState(prefs.labels.join(', ')),
    [members, team] = useState<Member[]>(p?.members || [])
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [confirm, ask] = useState(false)
  const [urls, change] = useState('')
  const [ticket, grant] = useState('')
  const [approved, allow] = useState<string[]>([])
  const existing = useData<Project[]>('/projects')
  const steps = ['General', 'GitHub', 'Synchronization', 'Members', 'Review']
  const [stage, report] = useState('')
  async function save(event?: FormEvent) {
    event?.preventDefault()
    if (busy) return
    if (p && (!name.trim() || !labels.trim())) {
      select?.(!name.trim() ? 'General' : 'Synchronization')
      fail(!name.trim() ? 'Enter a project name.' : 'Enter an eligible label.')
      return
    }
    if (!p && step < 4) {
      if (
        step === 0 &&
        (['default', 'all', 'new', 'people'].includes(slug) ||
          existing.data?.some((v) => v.slug === slug))
      ) {
        fail('Choose a unique project identifier.')
        return
      }
      if (step === 1 && urls.trim() && !validUrls(urls, approved)) {
        fail(
          'Select repositories you have authorised, or clear the links to continue without GitHub.',
        )
        return
      }
      fail('')
      go(step + 1)
      return
    }
    report(p ? 'Saving settings…' : 'Creating project…')
    wait(true)
    fail('')
    try {
      const data = {
        name,
        description,
        icon,
        tags: split(tags),
        owner,
        members: s.organisation ? [] : members,
        preferences: { ...prefs, labels: split(labels) },
      }
      await request(
        p ? '/projects/' + slug : '/projects',
        s,
        p ? data : { ...data, slug },
        undefined,
        p ? 'PATCH' : 'POST',
      )
      report('Refreshing projects…')
      await cache.invalidateQueries({
        queryKey: ['workspace', s.user.id, '/projects'],
      })
      if (!p && urls.trim() && ticket) {
        try {
          await connect(s, slug, urls, ticket, report)
        } catch (e) {
          nav('/projects/settings#p=' + slug, {
            state: { urls, message: (e as Error).message },
          })
          return
        }
        await cache.invalidateQueries({
          queryKey: ['workspace', s.user.id, '/projects'],
        })
      }
      s.notify(p ? 'Settings saved' : 'Project created')
      nav('/projects/settings#p=' + slug, { state: null })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function archive() {
    try {
      await request('/projects/' + slug + '/archive', s, {})
      cache.clear()
      nav('/projects#p=all')
    } catch (e) {
      fail((e as Error).message)
      ask(false)
    }
  }
  return (
    <form
      hidden={tab === 'GitHub'}
      className={p ? 'panel desk-stack' : 'panel projects'}
      onSubmit={save}
    >
      {!p && <h1>New Project</h1>}
      {!p && (
        <div className="project-row">
          {steps.map((v, i) => (
            <span key={v} aria-current={i === step ? 'step' : undefined}>
              {i + 1} · {v}
            </span>
          ))}
        </div>
      )}
      <section
        className={p ? 'desk-grid project-fields' : 'projects'}
        key={step}
      >
        {tab === 'Advanced' && (
          <>
            <h2>Archive project</h2>
            <p className="wide">
              Archiving stops monitoring and synchronization. Historical records
              are retained.
            </p>
          </>
        )}
        {(p ? tab === 'General' : step === 0) && (
          <>
            <h2>General</h2>
            <label>
              Project name
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => {
                  title(e.target.value)
                  grant('')
                  allow([])
                  if (!p)
                    id(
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
                disabled={!!p}
                pattern="[a-z0-9][a-z0-9\-]{0,47}"
                value={slug}
                onChange={(e) => {
                  grant('')
                  allow([])
                  id(e.target.value)
                }}
              />
            </label>
            <label>
              Description
              <textarea
                maxLength={500}
                value={description}
                onChange={(e) => describe(e.target.value)}
              />
            </label>
            <div className="project-row">
              <label>
                Icon
                <input
                  maxLength={8}
                  value={icon}
                  onChange={(e) => mark(e.target.value)}
                />
              </label>
              <label>
                Tags, comma separated
                <input value={tags} onChange={(e) => tag(e.target.value)} />
              </label>
              <label>
                Owner
                <select value={owner} onChange={(e) => own(e.target.value)}>
                  {s.organisation && (
                    <option value={owner}>
                      {s.user.id === owner ? s.user.name : 'Project owner'}
                    </option>
                  )}
                  {people
                    .filter((x) => x.role === 'ADMIN')
                    .map((x) => (
                      <option key={x._id} value={x._id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <label>
              GitHub repository URLs, one per line
              <textarea
                value={urls}
                onChange={(e) => change(e.target.value)}
                placeholder="https://github.com/owner/repository"
              />
            </label>
            <Access
              {...{ slug, urls, change, ticket, grant, approved, allow }}
            />
            <p>Optional. Leave the list empty to continue without GitHub.</p>
          </>
        )}
        {(p ? tab === 'Synchronization' : step === 2) && (
          <>
            <h2>Synchronization</h2>
            {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={prefs[k]}
                  onChange={(e) =>
                    configure({ ...prefs, [k]: e.target.checked })
                  }
                />{' '}
                {options[k]}
              </label>
            ))}
            <label>
              Eligible labels
              <input
                required
                value={labels}
                onChange={(e) => label(e.target.value)}
              />
            </label>
            <label>
              Impact and urgency
              <select
                value={prefs.severity}
                onChange={(e) =>
                  configure({ ...prefs, severity: e.target.value })
                }
              >
                <option value="auto">Calculate from GitHub labels</option>
                {[1, 2, 3].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {(p ? tab === 'Members' : step === 3) && (
          <>
            <h2>Members and permissions</h2>
            {s.organisation && (
              <p>
                {p ? (
                  <Link to="/team">
                    Open project Members to assign roles and invite
                    collaborators
                  </Link>
                ) : (
                  'Create the project first, then assign members or send invitations in Team.'
                )}
              </p>
            )}
            {!s.organisation && (
              <p>
                {slug === 'default'
                  ? 'The default workspace includes everyone.'
                  : 'Organisation administrators have full access. Other members can use their organisation role or read only.'}
              </p>
            )}
            {!s.organisation &&
              slug !== 'default' &&
              people
                .filter((x) => x.role !== 'ADMIN')
                .map((x) => (
                  <label key={x._id}>
                    {x.name}
                    <select
                      value={members.find((v) => v.id === x._id)?.role || ''}
                      onChange={(e) =>
                        team([
                          ...members.filter((v) => v.id !== x._id),
                          ...(e.target.value
                            ? [
                                {
                                  id: x._id,
                                  role: e.target.value as Member['role'],
                                },
                              ]
                            : []),
                        ])
                      }
                    >
                      <option value="">No access</option>
                      <option>VIEWER</option>
                      {x.role !== 'VIEWER' && <option>{x.role}</option>}
                    </select>
                  </label>
                ))}
          </>
        )}
        {step === 4 && (
          <>
            <h2>
              {icon} {name} · {slug}
            </h2>
            <p>{description}</p>
            <p>
              {urls || 'No repositories'}{' '}
              {ticket && approved.length ? 'Access verified' : ''} ·{' '}
              {members.length} {members.length === 1 ? 'member' : 'members'}
            </p>
            <p>
              Owner {people.find((x) => x._id === owner)?.name || s.user.name}
            </p>
            {members.map((m) => (
              <p key={m.id}>
                {people.find((x) => x._id === m.id)?.name} / {m.role}
              </p>
            ))}
            <p>Severity {prefs.severity}</p>
            <p>
              {Object.entries(options)
                .filter(([k]) => prefs[k as keyof typeof options])
                .map(([, v]) => v)
                .join(' · ')}{' '}
              · {labels}
            </p>
          </>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <div className={p ? 'desk-actions' : 'project-row'}>
        {step > 0 && (
          <button type="button" onClick={() => go(step - 1)}>
            Back
          </button>
        )}
        <button
          hidden={tab === 'Advanced' || (tab === 'Members' && !!s.organisation)}
          className="primary"
          disabled={busy}
        >
          {busy ? (
            <Signal>{stage}</Signal>
          ) : p ? (
            'Save settings'
          ) : step === 4 ? (
            'Create Project'
          ) : (
            'Continue'
          )}
        </button>
        {p &&
          tab === 'Advanced' &&
          s.membership?.role !== 'MEMBER' &&
          slug !== 'default' && (
            <button type="button" onClick={() => ask(true)}>
              Archive project
            </button>
          )}
      </div>
      {confirm && (
        <Modal title="Archive project?" close={() => ask(false)}>
          <p>
            Monitoring and synchronization will stop. Historical records are
            retained.
          </p>
          <button type="button" onClick={archive}>
            Confirm archive
          </button>
        </Modal>
      )}
    </form>
  )
}

function lines(urls: string) {
  return [
    ...new Set(
      urls
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ]
}
export function validUrls(urls: string, approved: string[]) {
  return lines(urls).every((v) =>
    approved.some(
      (n) =>
        'https://github.com/' + n.toLowerCase() ===
        v
          .replace(/\/$/, '')
          .replace(/\.git$/i, '')
          .toLowerCase(),
    ),
  )
}
export async function connect(
  s: ReturnType<typeof useSession>,
  slug: string,
  urls: string,
  ticket: string,
  report?: (message: string) => void,
) {
  const errors: string[] = []
  const repositories = lines(urls)
  for (const [index, url] of repositories.entries()) {
    report?.(
      'Connecting repository ' +
        (index + 1) +
        ' of ' +
        repositories.length +
        '…',
    )
    try {
      await request('/projects/' + slug + '/repositories', s, { url, ticket })
    } catch (e) {
      errors.push(url + ' · ' + (e as Error).message)
    }
  }
  if (errors.length) throw Error(errors.join('\n'))
}
export function Access({
  slug,
  urls,
  change,
  ticket,
  grant,
  approved,
  allow,
  connectedNames = [],
}: {
  slug: string
  urls: string
  change: (v: string) => void
  ticket: string
  grant: (v: string) => void
  approved: string[]
  connectedNames?: string[]
  allow: (v: string[]) => void
}) {
  const s = useSession()
  const [message, set] = useState('')
  const [opening, open] = useState(false)
  const [search, find] = useState('')
  const matches = approved.filter((n) =>
    n.toLowerCase().includes(search.trim().toLowerCase()),
  )
  async function start(existing: boolean) {
    if (opening) return
    open(true)
    find('')
    grant('')
    allow([])
    set('Opening GitHub…')
    try {
      const data = await request<{ ticket: string; url: string }>(
        '/integrations/github/start',
        s,
        { projectId: slug, existing },
      )
      grant(data.ticket)
      window.open(data.url, '_blank', 'noopener,noreferrer')
      set('Complete access in GitHub. Allow pop-ups if no tab opens.')
    } catch (e) {
      set((e as Error).message)
    } finally {
      open(false)
    }
  }
  useEffect(() => {
    if (!ticket || approved.length) return
    let active = true,
      checking = false
    const abort = new AbortController()
    const timer = setInterval(async () => {
      if (checking) return
      checking = true
      try {
        const result = await request<{ status: string; choices: string[] }>(
          '/integrations/github/choices',
          s,
          { ticket, projectId: slug },
          abort.signal,
        )
        if (!active) return
        if (result.status === 'Ready') {
          if (!result.choices.length) {
            grant('')
            set('No authorised repositories found. Check access and try again.')
            return
          }
          allow(result.choices)
          set('Access verified. Choose repositories below.')
        }
        if (result.status === 'Denied') {
          grant('')
          set('Access denied. Retry with a repository administrator account.')
        }
      } catch {
        if (active) {
          grant('')
          set('Access check failed or expired. Reconnect to GitHub.')
        }
      } finally {
        checking = false
      }
    }, 2500)
    return () => {
      active = false
      abort.abort()
      clearInterval(timer)
    }
  }, [ticket, slug, s, approved, grant, allow])
  return (
    <>
      <div className="project-row">
        <button type="button" disabled={opening} onClick={() => start(false)}>
          <Github />
          Connect GitHub
        </button>
        <button type="button" disabled={opening} onClick={() => start(true)}>
          Use existing installation
        </button>
        {ticket && (
          <button
            type="button"
            onClick={() => {
              grant('')
              allow([])
              set('Cancelled')
            }}
          >
            Cancel access
          </button>
        )}
      </div>
      <p role="status">
        {(opening || (!!ticket && !approved.length)) && <Signal />}
        {message || (approved.length ? 'Access verified' : '')}
      </p>
      {approved.length > 0 && (
        <label className="repo-search">
          Search repositories
          <input
            type="search"
            value={search}
            onChange={(e) => find(e.target.value)}
            placeholder="Filter by owner or repository"
          />
        </label>
      )}
      {approved.length > 0 && (
        <div
          className="repo-results"
          role="group"
          aria-label="Available repositories"
        >
          {!matches.length && <p>No matching repositories.</p>}
          {matches.map((n) => {
            const url = 'https://github.com/' + n
            if (validUrls(url, connectedNames))
              return <p key={n}>{n} (connected)</p>
            return (
              <label key={n}>
                <input
                  type="checkbox"
                  checked={lines(urls).some((v) => validUrls(v, [n]))}
                  onChange={(e) =>
                    change(
                      (e.target.checked
                        ? [...lines(urls), url]
                        : lines(urls).filter((v) => !validUrls(v, [n]))
                      ).join('\n'),
                    )
                  }
                />
                {n}
              </label>
            )
          })}
        </div>
      )}
    </>
  )
}
function Repositories({ p }: { p: Project }) {
  const s = useSession(),
    cache = useQueryClient(),
    location = useLocation()
  const [urls, change] = useState<string>(location.state?.urls || ''),
    [ticket, grant] = useState(''),
    [approved, allow] = useState<string[]>([]),
    [error, set] = useState(location.state?.message || ''),
    [disconnect, ask] = useState<Repo>(),
    [busy, wait] = useState(false)
  const connectedNames = p.repos
    .filter((r) => !['Disconnected', 'Reconnect'].includes(r.status))
    .map((r) => r.name)
  const pending = lines(urls)
    .filter((url) => !validUrls(url, connectedNames))
    .join('\n')
  const [adding, setAdding] = useState(Boolean(location.state?.urls))
  const prefix = '/projects/' + p.slug
  const history = useData<
    { at: string; name: string; status: string; count: number }[]
  >(prefix + '/sync-jobs', true, 10000)
  const [operation, showOperation] = useState('')
  async function run(r?: Repo, action?: string) {
    if (busy) return
    showOperation(
      action === 'sync'
        ? 'Queueing synchronization…'
        : action === 'refresh'
          ? 'Refreshing metadata…'
          : r
            ? 'Disconnecting repository…'
            : 'Connecting repositories…',
    )
    set('')
    wait(true)
    ask(undefined)
    try {
      if (r)
        await request(prefix + '/repositories/' + r.id + '/' + action, s, {})
      else {
        await connect(s, p.slug, pending, ticket, showOperation)
        change('')
        grant('')
        allow([])
        setAdding(false)
      }
    } catch (e) {
      set((e as Error).message)
    } finally {
      wait(false)
      void cache.invalidateQueries({
        queryKey: ['workspace', s.user.id, '/projects'],
      })
    }
  }
  return (
    <section className="panel desk-stack repo-panel">
      <div className="desk-foot repo-top">
        <h2>
          <Github size={19} /> GitHub integration
        </h2>
        <div className="desk-line">
          {connectedNames.length > 0 && (
            <Link to={projectUrl(p, 'projects/issues')}>
              View GitHub issues ({p.issues})
            </Link>
          )}
          {s.user.role === 'ADMIN' && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                set('')
                setAdding(true)
              }}
            >
              <Plus size={16} />
              {connectedNames.length
                ? 'Add another repository'
                : 'Add repository'}
            </button>
          )}
        </div>
      </div>
      {!p.repos.length && (
        <p>No repositories connected. Connect GitHub to import issues.</p>
      )}
      {busy && !adding && <Signal>{operation}</Signal>}
      {p.repos.map((r) => (
        <article key={r.id} className="repo-row">
          <div className="repo-info">
            <div className="desk-line">
              <h3>{r.name}</h3>
              <span
                className={
                  'desk-pill ' + (r.status === 'Completed' ? 'positive' : '')
                }
              >
                {syncing(r) && <Signal />}
                {r.status}
              </span>
            </div>
            <p role="status">
              {r.count || 0} processed &middot;{' '}
              {r.last
                ? 'Last sync ' + new Date(r.last).toLocaleString()
                : 'No successful sync'}{' '}
              {r.error}
            </p>
          </div>
          {s.user.role === 'ADMIN' &&
            (['Disconnected', 'Reconnect'].includes(r.status) ? (
              <button
                onClick={() => {
                  setAdding(true)
                  change('https://github.com/' + r.name)
                }}
              >
                Reconnect repository
              </button>
            ) : (
              <div className="desk-line repo-actions">
                <button
                  disabled={
                    busy || (r.status === 'Synchronizing' && !r.resumeDue)
                  }
                  onClick={() => run(r, 'sync')}
                >
                  <RefreshCw size={15} />
                  {syncing(r)
                    ? r.status === 'Synchronizing' && !r.resumeDue
                      ? 'Syncing...'
                      : 'Resume sync'
                    : 'Sync now'}
                </button>
                <button disabled={busy} onClick={() => run(r, 'refresh')}>
                  Refresh metadata
                </button>
                <details
                  className="repo-more"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.currentTarget.open = false
                      e.currentTarget.querySelector('summary')?.focus()
                    }
                  }}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget))
                      e.currentTarget.open = false
                  }}
                >
                  <summary aria-label={'More actions for ' + r.name}>
                    <MoreHorizontal size={18} aria-hidden />
                  </summary>
                  <button
                    disabled={busy}
                    onClick={(e) => {
                      const menu = e.currentTarget.closest('details')!
                      menu.open = false
                      menu.querySelector('summary')?.focus()
                      ask(r)
                    }}
                  >
                    Disconnect
                  </button>
                </details>
              </div>
            ))}
        </article>
      ))}
      {disconnect && (
        <Modal title="Disconnect repository?" close={() => ask(undefined)}>
          <p>
            Stop syncing {disconnect.name}. Existing issues and incidents will
            remain.
          </p>
          <button onClick={() => run(disconnect, 'disconnect')}>
            Confirm disconnect
          </button>
        </Modal>
      )}
      <details>
        <summary>Synchronization history</summary>
        {history.error && (
          <Alert error={history.error} retry={history.refetch} />
        )}
        {history.isPending && <Loading shape="timeline" label="sync history" />}
        {history.data?.map((h, i) => (
          <p key={i}>
            {new Date(h.at).toLocaleString()} · {h.name} · {h.status} ·{' '}
            {h.count} issues
          </p>
        ))}
      </details>
      {s.user.role === 'ADMIN' && adding && (
        <Modal
          title="Add GitHub repositories"
          close={() => {
            setAdding(false)
            set('')
          }}
        >
          <div className="repo-picker">
            <label>
              Add repositories, one GitHub URL per line
              <textarea value={urls} onChange={(e) => change(e.target.value)} />
            </label>
            <Access
              connectedNames={connectedNames}
              {...{
                slug: p.slug,
                urls,
                change,
                ticket,
                grant,
                approved,
                allow,
              }}
            />
            {busy && <Signal>{operation}</Signal>}
            {error && <p role="alert">{error}</p>}
          </div>
          <div className="desk-foot picker-footer">
            <span>{lines(pending).length} selected</span>
            <div className="desk-actions">
              <button
                disabled={busy}
                onClick={() => {
                  setAdding(false)
                  set('')
                }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={
                  busy || !ticket || !pending || !validUrls(pending, approved)
                }
                onClick={() => run()}
              >
                Add selected
              </button>
            </div>
          </div>
        </Modal>
      )}
      {!adding && error && <p role="alert">{error}</p>}
    </section>
  )
}
type Issue = {
  id: number
  number: number
  title: string
  url: string
  name: string
  repositoryId: number
  labels: string[]
  assignees: string[]
  state: string
  updated_at: string
  synced: string
  incidentId?: string
  incidentNumber?: string
}
function IssueList({
  p,
  activity = false,
}: {
  p: Project
  activity?: boolean
}) {
  const s = useSession(),
    nav = useNavigate()
  const [filters, filter] = useState<Record<string, string>>({}),
    [page, set] = useState(1),
    [selected, choose] = useState<Issue>(),
    [error, fail] = useState('')
  const [expanded, expand] = useState(true)
  const path = '/projects/' + p.slug + '/github/issues'
  const q = useData<{ items: Issue[]; total: number }>(
    activity
      ? '/projects/' + p.slug + '/github/activity'
      : path + '?' + new URLSearchParams({ ...filters, page: String(page) }),
    !activity || expanded,
    p.repos.some(syncing) ? 5000 : activity ? 60000 : 30000,
  )
  function update(key: string, v: string) {
    const next = { ...filters }
    if (v) next[key] = v
    else delete next[key]
    filter(next)
    set(1)
  }
  const [converting, convertBusy] = useState(false)
  async function convert() {
    if (converting) return
    convertBusy(true)
    try {
      const result = await request<{ incidentId: string }>(
        path + '/' + selected?.id + '/convert',
        s,
        {},
      )
      nav('/incidents/' + result.incidentId)
    } catch (e) {
      fail((e as Error).message)
      choose(undefined)
    } finally {
      convertBusy(false)
    }
  }
  if (activity)
    return (
      <details
        className="panel projects"
        open={expanded}
        onToggle={(event) => expand(event.currentTarget.open)}
      >
        <summary>GitHub activity</summary>
        {q.error && q.data ? (
          <small role="status">
            Showing previous activity.{' '}
            <button onClick={() => void q.refetch()}>Retry</button>
          </small>
        ) : (
          q.error && <Alert error={q.error} retry={q.refetch} />
        )}
        {q.isPending && <Loading shape="timeline" label="GitHub activity" />}
        {q.data?.items.slice(0, 6).map((i) => (
          <article key={i.id + i.synced}>
            <Link to="/projects/issues">
              {i.name} #{i.number} · {i.title}
            </Link>
            <small>
              {i.state} · Synced {new Date(i.synced).toLocaleString()}
            </small>
          </article>
        ))}
        {q.data?.items.length === 0 && <p>No issue activity yet.</p>}
      </details>
    )
  return (
    <section className="panel projects">
      {['ADMIN', 'ENGINEER'].includes(p.role) && (
        <Link to={'/incidents/new#p=' + p.slug}>
          Create incident with GitHub issue
        </Link>
      )}
      <h2>GitHub Issues · {q.data?.total ?? '…'}</h2>
      <div className="project-row">
        <input
          placeholder="Search issue titles"
          aria-label="Search issue titles"
          onChange={(e) => update('search', e.target.value)}
        />
        <input
          placeholder="Label"
          aria-label="Label"
          onChange={(e) => update('label', e.target.value)}
        />
        <select
          aria-label="GitHub priority"
          onChange={(e) => update('priority', e.target.value)}
        >
          <option value="">Any priority</option>
          {['P1', 'P2', 'P3', 'P4'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="Issue order"
          onChange={(e) => update('sort', e.target.value)}
        >
          <option value="recent">Newest updates</option>
          <option value="oldest">Oldest updates</option>
        </select>
        <input
          aria-label="GitHub assignee"
          placeholder="GitHub assignee"
          onChange={(e) => update('assignee', e.target.value)}
        />
        <select
          aria-label="Repository"
          onChange={(e) => update('repositoryId', e.target.value)}
        >
          <option value="">All repositories</option>
          {p.repos.map((r) => (
            <option value={r.id} key={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Issue state"
          onChange={(e) => update('state', e.target.value)}
        >
          <option value="">Any state</option>
          <option>open</option>
          <option>closed</option>
        </select>
        <select
          aria-label="Linked incident"
          onChange={(e) => update('linked', e.target.value)}
        >
          <option value="">Any link</option>
          <option value="yes">Linked</option>
          <option value="no">Unlinked</option>
        </select>
        <button onClick={() => q.refetch()}>Refresh</button>
      </div>
      {p.repos.filter(syncing).map((r) => (
        <p role="status" key={r.id}>
          {r.name} · {r.status} · {r.count ?? 0} processed. {r.error} Issues
          appear here automatically.
        </p>
      ))}
      {q.error ? (
        <Alert error={q.error} retry={q.refetch} />
      ) : !q.data ? (
        <Loading shape="table" label="GitHub issues" />
      ) : !q.data.items.length ? (
        !p.repos.some(syncing) && (
          <p role="status">
            No matching issues. Check repository access and synchronization in
            settings.
          </p>
        )
      ) : (
        <div className="scroll-issues">
          <table>
            <thead>
              <tr>
                {[
                  'Issue',
                  'Repository',
                  'Labels',
                  'State',
                  'Incident',
                  'Assignees',
                  'Updated',
                  'Sync',
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((i) => (
                <tr key={i.id}>
                  <td>
                    <a href={i.url} target="_blank" rel="noreferrer">
                      #{i.number} {i.title}
                    </a>
                  </td>
                  <td>{i.name}</td>
                  <td>{i.labels.join(', ')}</td>
                  <td>{i.state}</td>
                  <td>
                    {i.incidentId ? (
                      <Link to={'/incidents/' + i.incidentId}>
                        {i.incidentNumber}
                      </Link>
                    ) : ['ADMIN', 'ENGINEER'].includes(p.role) ? (
                      <button onClick={() => choose(i)}>Convert</button>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{i.assignees.join(', ')}</td>
                  <td>{new Date(i.updated_at).toLocaleString()}</td>
                  <td>
                    {p.repos.find((r) => r.id === i.repositoryId)?.status}
                    <br />
                    {new Date(i.synced).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="project-row">
        <button disabled={page <= 1} onClick={() => set(page - 1)}>
          Previous
        </button>
        Page {page}
        <button
          disabled={page * 25 >= (q.data?.total || 0)}
          onClick={() => set(page + 1)}
        >
          Next
        </button>
      </div>
      {selected && (
        <Modal title="Create linked incident?" close={() => choose(undefined)}>
          <p>
            {selected.name} #{selected.number} · {selected.title}
          </p>
          <p>
            This incident will follow the {p.name} resolution and verification
            workflow.
          </p>
          <button disabled={converting} onClick={convert}>
            <Pending busy={converting} label="Creating incident…">
              Create incident
            </Pending>
          </button>
        </Modal>
      )}
    </section>
  )
}
