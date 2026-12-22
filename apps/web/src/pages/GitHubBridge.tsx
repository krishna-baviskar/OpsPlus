import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Github } from 'lucide-react'
import {
  useData,
  useSession,
  request,
  write,
  type Incident,
} from '../services/workspace'
import { Alert, Signal, Loading } from '../components/ui/Kit'
import '../styles/bridge.css'

type Rules = {
  defaultRepo: number | null
  auto: boolean
  incoming: string
  exclude: string[]
  priorities: string[]
  priority: boolean
  statusLabels: boolean
  close: boolean
  reopen: boolean
  cancel: boolean
  title: boolean
  body: boolean
  comments: boolean
}
type Directory = {
  repos: {
    id: number
    name: string
    status: string
    stats?: {
      fetched: number
      created: number
      existing: number
      skipped: number
    }
  }[]
  policy: Rules
  revision: number
}
type Shared = {
  title: string
  body: string
  labels: string[]
  assignees: string[]
  milestone: number | null
}
type Options = {
  name: string
  public: boolean
  labels: { name: string; color: string }[]
  assignees: { login: string }[]
  milestones: { title: string; number: number; state: string }[]
}
type Info = Shared & { updated: string; state: string; milestoneTitle?: string }
type Entry = {
  _id: string
  action: string
  actor: string
  at: string
  operation?: string
  incidentId?: string
  direction?: string
  reason?: string
}
type Card = {
  delayed?: boolean
  state: string
  version: number
  operation?: string
  key?: string
  last?: string
  dirty?: boolean
  review?: string
  error?: string
  base?: Info
  desired?: Shared
  remote?: Info
  link?: {
    repositoryId: number
    repositoryFullName: string
    issueNumber: number
    issueUrl: string
  }
  history: Entry[]
  comments: {
    id: number
    body: string
    author: string
    actor?: string
    updated: string
    deleted: boolean
  }[]
}
export type Publication = { repo: number; confirmed: true; fields: Shared }
const root = (slug: string) => '/projects/' + slug + '/github/bridge'
const time = (value?: string) =>
  value ? new Date(value).toLocaleString() : '—'
const blank = (title: string): Shared => ({
  title,
  body: '',
  labels: [],
  assignees: [],
  milestone: null,
})
function Preview({ value }: { value: Shared }) {
  return (
    <div className="bridge-preview">
      <small>Public content preview</small>
      <strong>{value.title || 'Untitled'}</strong>
      <div>{value.body}</div>
      <small>
        {value.labels.join(' · ')}{' '}
        {value.assignees.map((v) => '@' + v).join(' ')}{' '}
        {value.milestone ? 'Milestone #' + value.milestone : ''}
      </small>
    </div>
  )
}
function Editor({
  slug,
  dir,
  title,
  level,
  initial,
  fixed,
  change,
}: {
  slug: string
  dir: Directory
  title: string
  level: string
  initial?: Shared
  fixed?: number
  change: (v: Publication | null) => void
}) {
  const [repo, pick] = useState(
    fixed ?? dir.policy.defaultRepo ?? dir.repos[0]?.id ?? 0,
  )
  const [draft, set] = useState<Partial<Shared>>(initial ?? {})
  const [search, find] = useState('')
  const [approved, confirm] = useState(false)
  useEffect(() => {
    confirm(false)
    change(null)
  }, [title, level, change, dir.revision])
  const options = useData<Options>(root(slug) + '/options/' + repo, !!repo)
  const info = options.data
  const value = { ...blank(title), ...draft }
  const rules = dir.policy
  function reset() {
    confirm(false)
    change(null)
  }
  function update(p: Partial<Shared>) {
    set({ ...draft, ...p })
    reset()
  }
  const mapped =
    rules.priority && !initial
      ? rules.priorities[Number(level.slice(1)) - 1]
      : undefined
  const labels = [
    ...new Set([
      ...value.labels,
      ...(mapped ? [mapped] : []),
      ...(rules.statusLabels && !initial ? ['opsplus:new'] : []),
    ]),
  ]
  const chosen = dir.repos.find((v) => v.id === repo)
  if (!dir.repos.length)
    return (
      <p>
        No connected repositories.{' '}
        <Link to={'/projects/settings#p=' + slug}>Repository settings</Link>
      </p>
    )
  return (
    <div className="bridge-fields">
      <label>
        GitHub repository
        <select
          disabled={!!fixed}
          value={repo}
          onChange={(e) => {
            pick(Number(e.target.value))
            set({ title: value.title, body: value.body })
            reset()
          }}
        >
          {dir.repos.map((v) => (
            <option value={v.id} key={v.id}>
              {v.name} · {v.status}
            </option>
          ))}
        </select>
      </label>
      {options.isPending && (
        <Loading shape="timeline" label="repository permissions" />
      )}
      {options.error && <Alert error={options.error} retry={options.refetch} />}
      {info && chosen && (
        <>
          <small>
            {info.public
              ? 'Public repository · Anyone can see this issue.'
              : 'Private repository · Visible to repository collaborators.'}{' '}
            Issues write access verified.
          </small>
          <label>
            Issue title
            <input
              maxLength={200}
              disabled={!!initial && !rules.title}
              value={value.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
          <label>
            Public issue description
            <textarea
              rows={4}
              disabled={!!initial && !rules.body}
              value={value.body}
              maxLength={24000}
              onChange={(e) => update({ body: e.target.value })}
              placeholder="Share only approved details. Internal work notes stay private."
            />
          </label>
          <details>
            <summary>Labels, assignees and milestone</summary>
            <label>
              Find labels
              <input value={search} onChange={(e) => find(e.target.value)} />
            </label>
            <div className="bridge-labels">
              {info.labels
                .filter((l) =>
                  l.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((l) => {
                  const name = l.name.toLowerCase()
                  return (
                    <label key={name}>
                      <input
                        type="checkbox"
                        checked={labels.some((x) => x.toLowerCase() === name)}
                        disabled={mapped?.toLowerCase() === name}
                        onChange={(e) =>
                          update({
                            labels: e.target.checked
                              ? [...value.labels, name]
                              : value.labels.filter(
                                  (x) => x.toLowerCase() !== name,
                                ),
                          })
                        }
                      />
                      <i style={{ background: '#' + l.color }} />
                      {l.name}
                    </label>
                  )
                })}
            </div>
            <label>
              GitHub assignees
              <select
                aria-label="GitHub assignees"
                multiple
                value={value.assignees}
                onChange={(e) =>
                  update({
                    assignees: Array.from(
                      e.target.selectedOptions,
                      (o) => o.value,
                    ),
                  })
                }
              >
                {info.assignees.map((a) => (
                  <option key={a.login}>{a.login}</option>
                ))}
              </select>
            </label>
            <label>
              Milestone
              <select
                value={value.milestone ?? ''}
                onChange={(e) =>
                  update({ milestone: Number(e.target.value) || null })
                }
              >
                <option value="">No milestone</option>
                {info.milestones.map((v) => (
                  <option key={v.number} value={v.number}>
                    {v.title} · {v.state}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <Preview value={{ ...value, labels }} />
          <label className="bridge-check">
            <input
              type="checkbox"
              checked={approved}
              disabled={!value.title.trim() || !!options.error}
              onChange={(e) => {
                confirm(e.target.checked)
                change(
                  e.target.checked
                    ? {
                        repo,
                        fields: {
                          title: value.title,
                          body: value.body,
                          assignees: value.assignees,
                          labels: value.labels,
                          milestone: value.milestone,
                        },
                        confirmed: true,
                      }
                    : null,
                )
              }}
            />
            Approve publication to {info.name}
          </label>
        </>
      )}
    </div>
  )
}
export function Publish({
  slug,
  title,
  level,
  change,
}: {
  slug: string
  title: string
  level: string
  change: (v: Publication | null | undefined) => void
}) {
  const q = useData<Directory>(root(slug))
  const [choice, toggle] = useState<boolean>()
  const enabled = choice ?? !!q.data?.policy?.auto
  useEffect(() => {
    change(enabled ? null : undefined)
  }, [enabled, change, slug, title, level])
  return (
    <div className="wide gh-bridge">
      <h3>
        <Github aria-hidden="true" /> GitHub Integration
      </h3>
      <label className="bridge-check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
        />
        Also create an issue on GitHub
      </label>
      {enabled &&
        (q.error ? (
          <Alert error={q.error} retry={q.refetch} />
        ) : q.data?.repos ? (
          <Editor
            key={slug}
            dir={q.data}
            slug={slug}
            level={level}
            title={title}
            change={change}
          />
        ) : (
          <Signal>Checking access</Signal>
        ))}
    </div>
  )
}
function History({ entries }: { entries: Entry[] }) {
  return (
    <details>
      <summary>Synchronization history ({entries.length})</summary>
      {entries.map((e) => (
        <p key={e._id}>
          <small>
            {time(e.at)} · {e.direction} {e.operation} {e.actor}
          </small>
          <br />
          {e.action} {e.reason}{' '}
          {e.incidentId && (
            <Link to={'/incidents/' + e.incidentId}>Incident</Link>
          )}
        </p>
      ))}
    </details>
  )
}
export function LinkedIssue({ item }: { item: Incident }) {
  const s = useSession(),
    cache = useQueryClient()
  const slug =
    item.projectId?.split('~').at(-1) ||
    (s.project === 'all' ? 'default' : (s.project ?? 'default'))
  const path = root(slug) + '/' + item._id
  const [poll, watch] = useState(false)
  const q = useData<Card>(path, true, poll ? 4000 : 30000)
  const b = q.data
  const linked = b?.link
  const [mode, set] = useState('')
  const [editingVersion, capture] = useState<Pick<Card, 'key' | 'version'>>()
  const [draft, change] = useState<Publication | null>(null)
  const [message, text] = useState('')
  const [editing, edit] = useState<Card['comments'][number]>()
  const [repo, pick] = useState(0),
    [number, choose] = useState('')
  const [error, fail] = useState<Error>(),
    [busy, wait] = useState(false)
  const dir = useData<Directory>(root(slug), !!mode)
  const pending =
    !!b &&
    (['Pending', 'Retry scheduled', 'Synchronizing'].includes(b.state) ||
      (!!b.dirty && b.state === 'Synchronized'))
  useEffect(() => {
    watch(pending && !b?.delayed)
  }, [pending, b?.delayed])
  useEffect(() => {
    if (b?.version !== undefined && b.version > item.version)
      void cache.invalidateQueries({
        queryKey: ['workspace', s.user.id, '/incidents/' + item._id],
      })
  }, [b?.version, item.version, item._id, s.user.id, cache])
  function open(v: string) {
    capture(v && b ? { version: b.version, key: b.key } : undefined)
    set(v)
    change(null)
    fail(undefined)
    text('')
    edit(undefined)
  }
  async function run(action: string, extra: object = {}) {
    if (!b || busy) return
    if (
      editingVersion &&
      (editingVersion.key !== b.key || editingVersion.version !== b.version)
    ) {
      fail(
        new Error(
          'The issue changed. Copy your draft and reopen the editor to compare.',
        ),
      )
      return
    }
    wait(true)
    fail(undefined)
    try {
      await request(path, s, {
        action,
        version: b.version,
        key: b.key,
        confirmed: true,
        ...extra,
      })
      open('')
      s.notify(
        action === 'unlink' ? 'Issue unlinked' : 'Synchronization queued',
      )
      await cache.invalidateQueries({ queryKey: ['workspace', s.user.id] })
    } catch (e) {
      fail(e as Error)
    } finally {
      wait(false)
    }
  }
  if (!b?.state)
    return q.error ? <Alert error={q.error} retry={q.refetch} /> : null
  const admin = s.user.role === 'ADMIN'
  const allowed = write(s.user) && !busy && !pending
  const fields = b.base
  const target = linked && linked.repositoryFullName + ' #' + linked.issueNumber
  const current = mode === 'merge' ? (b.desired ?? b.remote) : fields
  return (
    <section className="panel gh-bridge">
      <h2>
        <Github aria-hidden="true" />
        GitHub issue
      </h2>
      <small role="status">
        {pending && <Signal />} {b.state} {b.last && ' · ' + time(b.last)}
      </small>
      {b.delayed && (
        <div role="status">
          <p>
            GitHub synchronization is overdue. Check the worker if the delay
            continues.
          </p>
          {write(s.user) && (
            <button disabled={busy} onClick={() => run('resume')}>
              Retry pending request
            </button>
          )}
        </div>
      )}
      {b.error && <p role="alert">{b.error}</p>}
      {b.review && <p>{b.review} · Follow the incident review workflow.</p>}
      {linked && (
        <>
          <a
            href={
              'https://github.com/' +
              linked.repositoryFullName +
              '/issues/' +
              linked.issueNumber
            }
            target="_blank"
            rel="noreferrer"
          >
            {target}
          </a>
          {fields && (
            <>
              <strong>{fields.title}</strong>
              <small>
                {fields.state} · {fields.labels.join(' · ')}{' '}
                {fields.assignees.map((a) => '@' + a).join(', ')}{' '}
                {fields.milestoneTitle}
              </small>
              <details>
                <summary>Public description</summary>
                <div className="bridge-preview">{fields.body}</div>
              </details>
            </>
          )}
        </>
      )}
      {error && <Alert error={error} />}
      {allowed && !mode && (
        <div className="bridge-actions">
          {!linked && !b.key && (
            <>
              <button onClick={() => open('create')}>
                Create GitHub Issue
              </button>
              <button onClick={() => open('link')}>Link existing issue</button>
            </>
          )}
          {linked && !b.error && (
            <>
              <button onClick={() => run('refresh')}>Sync now</button>
              {fields && (
                <button onClick={() => open('edit')}>Edit shared fields</button>
              )}
              <button onClick={() => open('comment')}>
                Public GitHub comment
              </button>
            </>
          )}
          {b.error && !b.remote && (
            <button onClick={() => run('retry')}>Retry synchronization</button>
          )}
          {admin && linked && (
            <button
              onClick={() => {
                if (confirm('Unlink without deleting the GitHub issue?'))
                  void run('unlink')
              }}
            >
              Unlink
            </button>
          )}
        </div>
      )}
      {b.remote && admin && (
        <details open>
          <summary>Conflict · compare changes</summary>
          <p>Last synchronized</p>
          {fields && <Preview value={fields} />}
          <p>OpsPlus draft</p>
          {b.desired && <Preview value={b.desired} />}
          <p>GitHub · {time(b.remote.updated)}</p>
          <Preview value={b.remote} />
          <button
            disabled={!allowed}
            onClick={() => {
              if (confirm('Discard this draft and use GitHub values?'))
                void run('remote')
            }}
          >
            Keep GitHub
          </button>
          <button disabled={!allowed} onClick={() => open('merge')}>
            Keep or merge OpsPlus draft
          </button>
        </details>
      )}
      {mode && (
        <div className="bridge-fields">
          {dir.error && <Alert error={dir.error} retry={dir.refetch} />}
          {dir.data && ['edit', 'create', 'merge'].includes(mode) && (
            <>
              <Editor
                key={mode}
                fixed={linked?.repositoryId}
                title={item.shortDescription}
                level={item.priority}
                dir={dir.data}
                slug={slug}
                initial={current}
                change={change}
              />
              <button
                disabled={!allowed || !draft}
                onClick={() => run(mode, draft ?? {})}
              >
                Queue publication
              </button>
            </>
          )}
          {dir.data && mode === 'link' && (
            <>
              <label>
                Connected repository
                <select
                  value={repo}
                  onChange={(e) => pick(Number(e.target.value))}
                >
                  <option value={0}>Select repository</option>
                  {dir.data.repos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Imported issue number
                <input
                  type="number"
                  min={1}
                  value={number}
                  onChange={(e) => choose(e.target.value)}
                />
              </label>
              <button
                disabled={!allowed || !repo || !number}
                onClick={() => run('link', { repo, number: Number(number) })}
              >
                Confirm link
              </button>
            </>
          )}
          {mode === 'comment' && (
            <>
              <label>
                Public comment on {target}
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => text(e.target.value)}
                />
              </label>
              <small>
                May be visible to everyone. For private notes use Add work note.
              </small>
              <button
                disabled={!allowed || !message.trim()}
                onClick={() =>
                  run(editing ? 'editComment' : 'comment', {
                    comment: message,
                    commentId: editing?.id,
                    updated: editing?.updated,
                  })
                }
              >
                Publish to GitHub
              </button>
            </>
          )}
          <button disabled={busy} onClick={() => open('')}>
            Cancel
          </button>
        </div>
      )}
      {!!b.comments?.length && (
        <details>
          <summary>GitHub comments ({b.comments.length})</summary>
          {b.comments.map((v) => (
            <article key={v.id}>
              <small>
                @{v.author} · {time(v.updated)}
              </small>
              <div className="bridge-preview">
                {v.deleted ? 'Deleted' : v.body}
              </div>
              {allowed && !v.deleted && s.user.id === v.actor && (
                <>
                  <button
                    onClick={() => {
                      open('comment')
                      edit(v)
                      text(v.body)
                    }}
                  >
                    Edit comment
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Delete this public GitHub comment?'))
                        void run('deleteComment', {
                          commentId: v.id,
                          updated: v.updated,
                        })
                    }}
                  >
                    Delete comment
                  </button>
                </>
              )}
            </article>
          ))}
        </details>
      )}
      {!!b.history?.length && <History entries={b.history} />}
    </section>
  )
}

type Health = {
  counts: { _id: string; count: number }[]
  linked: number
  last?: string
  worker?: string
  webhook?: string
  recent: Entry[]
}
export function BridgeSettings({ slug }: { slug: string }) {
  const s = useSession()
  const path = root(slug)
  const q = useData<Directory>(path, true, 30000)
  const [filter, select] = useState('')
  const health = useData<Health>(
    path + '/health' + (filter ? '?repo=' + filter : ''),
    true,
    60000,
  )
  const [draft, set] = useState<{ revision: number; policy: Rules }>()
  const [error, fail] = useState<Error>(),
    [busy, wait] = useState(false)
  const rules = draft?.policy ?? q.data?.policy
  const h = health.data
  if (!q.data?.repos || !rules)
    return q.error ? <Alert error={q.error} retry={q.refetch} /> : null
  function update(change: Partial<Rules>) {
    set({
      revision: draft?.revision ?? q.data!.revision,
      policy: { ...rules!, ...change },
    })
  }
  async function save() {
    wait(true)
    fail(undefined)
    try {
      await request(path + '/settings', s, draft)
      await q.refetch()
      set(undefined)
      s.notify('GitHub policy saved')
    } catch (e) {
      fail(e as Error)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel gh-bridge">
      <h2>GitHub synchronization</h2>
      <details>
        <summary>Historical issue import</summary>
        <form
          className="bridge-fields"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const form = new FormData(e.currentTarget)
            const date = (name: string, end = false) =>
              form.get(name)
                ? String(form.get(name)) + (end ? 'T23:59:59Z' : 'T00:00:00Z')
                : undefined
            wait(true)
            fail(undefined)
            try {
              await request(path + '/import', s, {
                repo: Number(form.get('repo')),
                state: form.get('state'),
                since: date('since'),
                until: date('until', true),
                label: form.get('label') || undefined,
              })
              await q.refetch()
              s.notify('Historical import queued')
            } catch (e) {
              fail(e as Error)
            } finally {
              wait(false)
            }
          }}
        >
          <label>
            Import repository
            <select required name="repo">
              <option value="">Select repository</option>
              {q.data.repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Which issues
            <select name="state">
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          <label>
            Label (optional)
            <input name="label" maxLength={50} />
          </label>
          <div className="bridge-actions">
            <label>
              Updated from
              <input type="date" name="since" />
            </label>
            <label>
              Through
              <input type="date" name="until" />
            </label>
          </div>
          <small>
            Open issues follow project conversion rules. Closed issues remain
            available for manual conversion.
          </small>
          <button disabled={busy}>Queue historical import</button>
        </form>
        {q.data.repos.map((r) => (
          <p key={r.id}>
            {r.name} / {r.status}{' '}
            {r.stats && (
              <small>
                {r.stats.fetched} fetched, {r.stats.created} created,{' '}
                {r.stats.existing} linked, {r.stats.skipped} skipped or
                catalogued
              </small>
            )}
          </p>
        ))}
      </details>
      {error && <Alert error={error} />}
      <details>
        <summary>Publishing and import rules</summary>
        <div className="bridge-fields">
          <label>
            Default repository
            <select
              value={rules.defaultRepo ?? ''}
              onChange={(e) =>
                update({ defaultRepo: Number(e.target.value) || null })
              }
            >
              <option value="">None</option>
              {q.data.repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Incoming issues
            <select
              value={rules.incoming}
              onChange={(e) => update({ incoming: e.target.value })}
            >
              <option value="project">Project labels</option>
              <option value="all">All open issues</option>
              <option value="priority">Priority labels</option>
              <option value="manual">Manual import only</option>
            </select>
          </label>
          <label>
            Exclude labels (comma separated)
            <input
              value={rules.exclude.join(',')}
              onChange={(e) =>
                update({
                  exclude: e.target.value
                    ? e.target.value.toLowerCase().split(',')
                    : [],
                })
              }
            />
          </label>
          {(
            [
              [
                'auto',
                'Automatically create GitHub issues for manual incidents',
              ],
              ['title', 'Sync titles'],
              ['body', 'Allow public description edits'],
              ['priority', 'Map priority labels'],
              ['statusLabels', 'Use existing OpsPlus status labels'],
              ['comments', 'Public comments'],
              ['close', 'Close after authorised incident closure'],
              ['reopen', 'Reopen after authorised reopening'],
              ['cancel', 'Close on cancellation'],
            ] as const
          ).map(([key, label]) => (
            <label className="bridge-check" key={key}>
              <input
                type="checkbox"
                checked={rules[key]}
                onChange={(e) => update({ [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          {rules.priority &&
            rules.priorities.map((v, i) => (
              <label key={i}>
                P{i + 1} label
                <input
                  value={v}
                  onChange={(e) =>
                    update({
                      priorities: rules.priorities.map((x, n) =>
                        n === i ? e.target.value : x,
                      ),
                    })
                  }
                />
              </label>
            ))}
          <small>
            Publication requires preview approval. Create mapped labels on
            GitHub first. External closure always requires OpsPlus review.
          </small>
          <button className="primary" disabled={!draft || busy} onClick={save}>
            Save GitHub policy
          </button>
        </div>
      </details>
      <label>
        Integration health
        <select value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">All repositories ({q.data.repos.length})</option>
          {q.data.repos.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {health.error && <Alert error={health.error} retry={health.refetch} />}
      {h?.counts && (
        <>
          <div className="bridge-actions">
            <strong>{h.linked} linked</strong>
            {h.counts.map((v) => (
              <span key={v._id}>
                {v._id} · {v.count}
              </span>
            ))}
          </div>
          <small>
            Worker {time(h.worker)} · Webhook {time(h.webhook)} · Last success{' '}
            {time(h.last)}
          </small>
          <History entries={h.recent} />
        </>
      )}
    </section>
  )
}
