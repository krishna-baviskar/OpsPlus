import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams, useNavigate } from 'react-router'
import { RefreshCw, SlidersHorizontal, Github, ShieldCheck } from 'lucide-react'
import {
  useData,
  usePeople,
  useSession,
  review,
  pretty,
  type Incident,
  type Page,
} from '../services/workspace'
import { Badge, Time, Alert, Loading } from '../components/ui/Kit'
export function Table({
  items,
  full = false,
  queue = false,
}: {
  items: Incident[]
  full?: boolean
  queue?: boolean
}) {
  const people = usePeople(full)
  const navigate = useNavigate()
  const columns = [
    'Incident',
    'Short description',
    'Status',
    'Priority',
    'Source',
    ...(full ? ['Service', 'Assigned to', 'Category', 'Updated'] : []),
    queue ? 'Resolved' : 'Created',
  ]
  if (!items.length) return <div className="empty">No incidents to show</div>
  return (
    <div
      className="scroll"
      tabIndex={0}
      role="region"
      aria-label="Incident records"
    >
      <table className={full ? 'records extended' : 'records'}>
        <thead>
          <tr>
            {columns.map((title) => (
              <th key={title}>{title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr
              key={i._id}
              onClick={(e) => {
                if (!(e.target as Element).closest('a'))
                  navigate('/incidents/' + i._id)
              }}
            >
              <td data-label={columns[0]}>
                <Link to={'/incidents/' + i._id}>{i.incidentNumber}</Link>
              </td>
              <td data-label={columns[1]} className="summary">
                {i.shortDescription}
              </td>
              <td data-label={columns[2]}>
                <Badge value={i.status} />
              </td>
              <td data-label={columns[3]}>
                <Badge value={i.priority} />
              </td>
              <td data-label={columns[4]}>{pretty(i.source)}</td>
              {full && (
                <>
                  <td data-label={columns[5]}>{i.serviceName}</td>
                  <td data-label={columns[6]}>{people.name(i.assignedTo)}</td>
                  <td data-label={columns[7]}>{i.category}</td>
                  <td data-label={columns[8]}>
                    <Time date={i.updatedAt} />
                  </td>
                </>
              )}
              <td data-label={columns[columns.length - 1]}>
                <Time date={queue ? i.resolvedAt : i.createdAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export default function Explorer() {
  const { pathname } = useLocation()
  const queue = pathname === '/verification',
    mine = pathname === '/my-work',
    github = pathname === '/integrations/github'
  const { user } = useSession(),
    people = usePeople()
  const [params, set] = useSearchParams()
  const current = params.get('search') || ''
  const [term, input] = useState(current),
    [filters, toggle] = useState(false),
    [typing, setTyping] = useState(false)
  useEffect(() => {
    input(current)
    setTyping(false)
  }, [current])
  function change(fields: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params)
    next.delete('page')
    for (const [key, value] of Object.entries(fields)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    set(next, { replace })
  }
  useEffect(() => {
    if (!typing || term.trim() === current) return
    const timer = setTimeout(() => change({ search: term.trim() }, true), 300)
    return () => clearTimeout(timer)
  }, [term, current, params, typing])
  const query = new URLSearchParams(params)
  if (queue) query.set('status', 'RESOLVED')
  if (github) query.set('source', 'GITHUB')
  if (mine) {
    query.set('assignedTo', user.id)
    if (!query.has('sort')) query.set('sort', 'updatedAt')
  }
  const result = useData<Page>('/incidents?' + query)
  const page = result.data?.pagination
  function filter(key: string, label: string, values: string[]) {
    return (
      <label>
        {label}
        <select
          value={params.get(key) || ''}
          onChange={(e) => change({ [key]: e.target.value })}
        >
          <option value="">All</option>
          {values.map((v) => (
            <option key={v} value={v}>
              {pretty(v)}
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <>
      <div className="row">
        <h1>
          {queue
            ? 'Verification centre'
            : mine
              ? 'My work'
              : github
                ? 'GitHub integration'
                : 'All incidents'}
        </h1>
        <button disabled={result.isFetching} onClick={() => result.refetch()}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {github && (
        <section className="panel">
          <h2>
            <Github />
            GitHub Issues
          </h2>
          <p>Local signed delivery tested. Public delivery unconfirmed.</p>
          <p>
            Set the repository ID allowlist and webhook secret on the server. In
            GitHub, enable Issues events with JSON and the matching secret at
            your public HTTPS host.
          </p>
          <code>POST /api/webhooks/github</code>
          <p>
            Opened issues with the bug label and issues newly labeled bug are
            eligible. HMAC-SHA256 protects delivery. Each repository and issue
            pair creates one incident.
          </p>
          <h2>Imported incidents</h2>
        </section>
      )}
      {queue && (
        <div className="panel">
          <h2>
            <ShieldCheck />
            Awaiting independent review
          </h2>
          <p>
            Open a resolved incident to inspect the fix and record test
            evidence. The resolver needs a different reviewer.
          </p>
        </div>
      )}
      {mine && (
        <div className="actions">
          {[
            ['', 'Recently updated'],
            ['IN_PROGRESS', 'In progress'],
            ['ON_HOLD', 'On hold'],
            ['NEW', 'New'],
          ].map(([status, label]) => (
            <button
              key={label}
              onClick={() =>
                change({
                  status: status || '',
                  sort: 'updatedAt',
                  order: 'desc',
                })
              }
            >
              {label}
            </button>
          ))}
          {review(user) && <Link to="/verification">Pending reviews</Link>}
        </div>
      )}
      <section className="panel flush">
        <div className="tools">
          <input
            aria-label="Search this list"
            placeholder="Search by number or title…"
            maxLength={100}
            value={term}
            onChange={(e) => {
              setTyping(true)
              input(e.target.value)
            }}
          />
          <button aria-expanded={filters} onClick={() => toggle(!filters)}>
            <SlidersHorizontal />
            Filters
          </button>
          <select
            aria-label="Sort by"
            value={query.get('sort') || 'createdAt'}
            onChange={(e) => change({ sort: e.target.value })}
          >
            <option value="createdAt">Created</option>
            <option value="updatedAt">Updated</option>
            <option value="incidentNumber">Number</option>
          </select>
          <button
            onClick={() =>
              change({ order: query.get('order') === 'asc' ? 'desc' : 'asc' })
            }
          >
            {query.get('order') === 'asc' ? 'Ascending' : 'Descending'}
          </button>
          <button
            onClick={() => {
              input('')
              set({})
            }}
          >
            Clear all
          </button>
        </div>
        {filters && (
          <div className="tools reveal">
            {!queue &&
              filter('status', 'Status', [
                'NEW',
                'IN_PROGRESS',
                'ON_HOLD',
                'RESOLVED',
                'VERIFIED',
                'CLOSED',
                'CANCELED',
              ])}
            {filter('priority', 'Priority', ['P1', 'P2', 'P3', 'P4'])}
            {!github &&
              filter('source', 'Source', ['MANUAL', 'GITHUB', 'MONITORING'])}
            {!mine && (
              <label>
                Assigned to
                <select
                  value={params.get('assignedTo') || ''}
                  onChange={(e) => change({ assignedTo: e.target.value })}
                >
                  <option value="">All</option>
                  {people.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {result.error && <Alert error={result.error} retry={result.refetch} />}
        {result.error && !result.data ? null : result.data ? (
          <Table full queue={queue} items={result.data.items} />
        ) : (
          <Loading shape="table" label="incidents" />
        )}
        {page && (
          <div className="tools">
            <span>
              {page.total} incidents · Page {page.page} of{' '}
              {Math.max(1, page.totalPages)}
            </span>
            <button
              disabled={page.page <= 1}
              onClick={() => change({ page: String(page.page - 1) })}
            >
              Previous
            </button>
            <button
              disabled={page.page >= Math.min(page.totalPages, 1000)}
              onClick={() => change({ page: String(page.page + 1) })}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  )
}
