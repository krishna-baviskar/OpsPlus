import { Pending } from '../components/ui/Kit'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useData, request, useSession } from '../services/workspace'
import { Alert, Badge, Loading, Time, Modal } from '../components/ui/Kit'
const base = '/monitoring/services'
type Sample = {
  id: string
  at: string
  kind: string
  latencyMs: number
  statusCode?: number
  health: string
}
type Service = {
  _id: string
  name: string
  environment: string
  enabled: boolean
  health: string
  endpointUrl: string
  last?: Sample
  next: string
  ownerGroup?: string
  intervalSeconds: number
  failureThreshold: number
  recoveryThreshold: number
}
function Feed<T>({
  path,
  children,
}: {
  path: string
  children: (data: T) => ReactNode
}) {
  const query = useData<T>(path, true, 15000)
  if (query.error && !query.data)
    return <Alert error={query.error} retry={() => query.refetch()} />
  if (!query.data)
    return (
      <Loading
        shape={
          path.includes('notification')
            ? 'timeline'
            : path.includes('sla')
              ? 'sla'
              : 'monitor'
        }
        label={
          path.includes('notification')
            ? 'notifications'
            : path.includes('sla')
              ? 'service levels'
              : 'monitoring data'
        }
      />
    )
  return (
    <>
      {query.error && (
        <Alert
          error={new Error('Refresh failed. Showing the last saved results.')}
          retry={() => query.refetch()}
        />
      )}
      {children(query.data)}
    </>
  )
}
function useAction() {
  const session = useSession(),
    client = useQueryClient()
  return useMutation({
    mutationFn: ({
      path,
      body = {},
      method = 'POST',
    }: {
      path: string
      body?: object
      method?: string
    }) => request(path, session, body, undefined, method),
    onSuccess: (_, { path }) =>
      client.invalidateQueries({
        queryKey: ['workspace', session.user.id],
        ...(path.startsWith('/notifications/')
          ? {
              predicate: (query) =>
                query.queryKey[2] === '/notifications' ||
                query.queryKey[2] === '/notifications/unread-count',
            }
          : {}),
      }),
  })
}
function Controls({ service }: { service?: Service }) {
  const [open, setOpen] = useState(false)
  const action = useAction()
  const path = service ? base + '/' + service._id : base
  const title = service ? 'Edit thresholds' : 'Register service'
  const session = useSession()
  if (session.user.role !== 'ADMIN') return null
  if (session.organisation && session.project === 'all')
    return <p>Choose a project in the sidebar to manage monitoring.</p>
  return (
    <div className="actions">
      <button
        className="primary"
        onClick={() => {
          action.reset()
          setOpen(true)
        }}
      >
        {title}
      </button>
      {service && (
        <>
          <button
            disabled={action.isPending || !service.enabled}
            onClick={() => action.mutate({ path: path + '/check' })}
          >
            <Pending
              busy={
                action.isPending && action.variables.path.endsWith('/check')
              }
              label="Requesting check…"
            >
              Run check now
            </Pending>
          </button>
          <button
            disabled={action.isPending}
            onClick={() =>
              action.mutate({
                path: path + (service.enabled ? '/disable' : '/enable'),
              })
            }
          >
            <Pending
              busy={
                action.isPending && !action.variables.path.endsWith('/check')
              }
              label="Updating service…"
            >
              {service.enabled ? 'Disable' : 'Enable'}
            </Pending>
          </button>
        </>
      )}
      {action.isSuccess && <span role="status">Request accepted</span>}
      {!open && action.error && <Alert error={action.error} />}
      {open && (
        <Modal title={title} close={() => setOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              const body: Record<string, unknown> = {}
              for (const [key, value] of form)
                if (value)
                  body[key] = [
                    'intervalSeconds',
                    'failureThreshold',
                    'recoveryThreshold',
                  ].includes(key)
                    ? Number(value)
                    : key === 'critical'
                      ? true
                      : value
              action.mutate(
                { path, body, method: service ? 'PATCH' : 'POST' },
                { onSuccess: () => setOpen(false) },
              )
            }}
          >
            {!service && (
              <>
                <label>
                  Service name
                  <input name="name" required minLength={2} />
                </label>
                <label>
                  Approved HTTPS endpoint
                  <input
                    type="url"
                    name="endpointUrl"
                    placeholder="https://example.com/health"
                    required
                  />
                </label>
                <label>
                  Environment
                  <select name="environment">
                    <option>Production</option>
                    <option>Staging</option>
                    <option>Development</option>
                  </select>
                </label>
                <label>
                  Type
                  <select name="serviceType">
                    <option>API</option>
                    <option>WEBSITE</option>
                  </select>
                </label>
                <label>
                  <input type="checkbox" name="critical" /> Critical production
                  service
                </label>
              </>
            )}
            <label>
              Owner group
              <input name="ownerGroup" defaultValue={service?.ownerGroup} />
            </label>
            <label>
              Interval in seconds
              <input
                name="intervalSeconds"
                required
                type="number"
                min="30"
                max="3600"
                defaultValue={service?.intervalSeconds ?? 60}
              />
            </label>
            <label>
              Failures to declare outage
              <input
                required
                name="failureThreshold"
                type="number"
                min="1"
                max="10"
                defaultValue={service?.failureThreshold ?? 3}
              />
            </label>
            <label>
              Successes to confirm recovery
              <input
                required
                name="recoveryThreshold"
                type="number"
                min="1"
                max="10"
                defaultValue={service?.recoveryThreshold ?? 2}
              />
            </label>
            {action.error && <Alert error={action.error} />}
            <button className="primary" disabled={action.isPending}>
              <Pending busy={action.isPending} label="Saving service…">
                Save
              </Pending>
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
type RecordLink = { _id: string; incidentNumber: string; status: string }
function Countdown({ due }: { due: number }) {
  const [now, refresh] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => refresh(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  return (
    <>
      {' '}
      · {Math.ceil(Math.abs(due - now) / 60000)} min{' '}
      {due < now ? 'overdue' : 'remaining'}
    </>
  )
}
function Detail({ id }: { id: string }) {
  const [days, setDays] = useState('1')
  return (
    <>
      <Link to="/reliability/services">All services</Link>
      <Feed<Service> path={base + '/' + id}>
        {(s) => (
          <section className="panel">
            <h1>{s.name}</h1>
            <Badge value={s.enabled ? s.health : 'DISABLED'} />
            <p style={{ overflowWrap: 'anywhere' }}>{s.endpointUrl}</p>
            <p>
              {s.environment} · Every {s.intervalSeconds}s ·{' '}
              {s.failureThreshold} failures / {s.recoveryThreshold} successes
            </p>
            <Controls service={s} />
          </section>
        )}
      </Feed>
      <Feed<{
        checks: Sample[]
        metrics?: { total: number; success: number; average: number }
        incidents: RecordLink[]
      }>
        path={base + '/' + id + '/history?days=' + days}
      >
        {({ metrics, checks, incidents }) => (
          <section className="panel">
            <label>
              Check statistics
              <select value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </label>
            {metrics ? (
              <p>
                {((100 * metrics.success) / metrics.total).toFixed(2)}%
                successful · {metrics.total} checks ·{' '}
                {Math.round(metrics.average)} ms average
              </p>
            ) : (
              <p>Awaiting checks</p>
            )}
            {incidents.map((i) => (
              <p key={i._id}>
                <Link to={'/incidents/' + i._id}>
                  {i.incidentNumber} · {i.status}
                </Link>
              </p>
            ))}
            <h2>Recent checks</h2>
            {checks.length > 0 && (
              <div
                aria-hidden="true"
                style={{
                  display: 'flex',
                  alignItems: 'end',
                  height: 68,
                  gap: 4,
                  marginBlock: 16,
                }}
              >
                {checks
                  .slice()
                  .reverse()
                  .map((c) => (
                    <span
                      key={c.id}
                      title={c.latencyMs + ' ms · ' + c.kind}
                      style={{
                        flex: 1,
                        height: Math.max(
                          4,
                          (64 * c.latencyMs) /
                            Math.max(1, ...checks.map((v) => v.latencyMs)),
                        ),
                        background:
                          c.kind === 'SUCCESS' ? '#0e806b' : '#bb4133',
                        borderRadius: 4,
                      }}
                    />
                  ))}
              </div>
            )}
            {checks.map((c) => (
              <div className="row" key={c.id}>
                <Time date={c.at} />
                <span>
                  {c.kind} {c.statusCode} · {c.latencyMs} ms
                </span>
                <Badge value={c.health} />
              </div>
            ))}
          </section>
        )}
      </Feed>
    </>
  )
}
type Notice = {
  _id: string
  title: string
  incidentId: string
  at: string
  read: boolean
}
type Clock = { target: string; due: number; state: string; finished: boolean }
export default function Reliability() {
  const { section, id } = useParams()
  const action = useAction()
  const [filter, setFilter] = useState('')
  if (section === 'services' && id) return <Detail id={id} />
  if (section === 'rules')
    return (
      <section className="panel">
        <h1>Routing rules</h1>
        <Feed<string[]> path="/automation/rules">
          {(rules) => rules.map((rule) => <p key={rule}>{rule}</p>)}
        </Feed>
      </section>
    )
  if (section === 'notifications')
    return (
      <section className="panel">
        <h1>Notifications</h1>
        <button
          disabled={action.isPending}
          onClick={() => action.mutate({ path: '/notifications/read-all' })}
        >
          <Pending
            busy={
              action.isPending && action.variables.path.endsWith('/read-all')
            }
            label="Updating inbox…"
          >
            Mark all read
          </Pending>
        </button>
        {action.error && <Alert error={action.error} />}
        <Feed<Notice[]> path="/notifications">
          {(rows) =>
            rows.length ? (
              rows.map((n) => (
                <div key={n._id} className="row">
                  <Link
                    to={n.incidentId ? '/incidents/' + n.incidentId : '/team'}
                  >
                    {n.title}
                  </Link>
                  <Time date={n.at} />
                  {!n.read && (
                    <button
                      disabled={action.isPending}
                      onClick={() =>
                        action.mutate({
                          path: '/notifications/' + n._id + '/read',
                          method: 'PATCH',
                        })
                      }
                    >
                      <Pending
                        busy={
                          action.isPending &&
                          action.variables.path ===
                            '/notifications/' + n._id + '/read'
                        }
                        label="Updating…"
                      >
                        Mark read
                      </Pending>
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p>No notifications</p>
            )
          }
        </Feed>
      </section>
    )
  if (section === 'slas')
    return (
      <>
        <h1>Service levels</h1>
        <label>
          Target state
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All</option>
            {['AT_RISK', 'BREACHED', 'MET', 'ON_TRACK'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <Feed<
          (RecordLink & { priority: string; clocks: Clock[] })[]
        > path="/slas/incidents">
          {(rows) =>
            rows.length ? (
              rows
                .filter(
                  (i) => !filter || i.clocks.some((c) => c.state === filter),
                )
                .map((i) => (
                  <section className="panel" key={i._id}>
                    <Link to={'/incidents/' + i._id}>{i.incidentNumber}</Link> ·{' '}
                    {i.priority} · {i.status}
                    {i.clocks.map((c) => (
                      <p key={c.target}>
                        {c.target} · {c.state.replace('_', ' ')} · Due{' '}
                        {new Date(c.due).toLocaleString()}
                        {!c.finished && <Countdown due={c.due} />}
                      </p>
                    ))}
                  </section>
                ))
            ) : (
              <p>No active incidents</p>
            )
          }
        </Feed>
      </>
    )
  return (
    <>
      <div className="row">
        <h1>Monitoring</h1>
        <Controls />
      </div>
      <Feed<{ latest?: { at: string } }> path="/monitoring/worker-status">
        {({ latest }) => (
          <p>
            Worker heartbeat ·{' '}
            {latest ? new Date(latest.at).toLocaleString() : 'Unavailable'}
          </p>
        )}
      </Feed>
      <Feed<Service[]> path={base}>
        {(rows) =>
          rows.length ? (
            rows.map((s) => (
              <section className="panel" key={s._id}>
                <div className="row">
                  <Link to={'/reliability/services/' + s._id}>{s.name}</Link>
                  <Badge value={s.enabled ? s.health : 'DISABLED'} />
                </div>
                {s.environment} ·{' '}
                {s.last ? s.last.latencyMs + ' ms' : 'Awaiting first check'}{' '}
                <Time date={s.last?.at} />
              </section>
            ))
          ) : (
            <section className="panel">No services registered</section>
          )
        }
      </Feed>
    </>
  )
}
