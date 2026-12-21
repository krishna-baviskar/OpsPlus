import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  RefreshCw,
  ArrowUpRight,
  ChevronRight,
  Activity,
  Clock,
  CircleCheck,
  AlertTriangle,
  Inbox,
  ArrowUp,
} from 'lucide-react'
import {
  ComposedChart,
  Bar,
  Line,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import {
  useData,
  useSession,
  pretty,
  review,
  type Incident,
  type Stats,
} from '../services/workspace'
import { Alert, Loading } from '../components/ui/Kit'
import { Table } from './Explorer'
const colors = [
  '#6531f7',
  '#36bd91',
  '#f1b661',
  '#ad91fc',
  '#51d5a1',
  '#8193ad',
  '#ea808a',
]
function Distribution({
  title,
  values,
  field,
}: {
  title: string
  values: Record<string, number>
  field: string
}) {
  const rows = Object.entries(values)
    .filter(([name]) => name !== 'MONITORING')
    .map(([name, value], index) => ({
      name,
      value,
      fill:
        field === 'priority'
          ? ['#ff7e89', '#ffbe76', '#6531f7', '#8193ad'][index]
          : colors[index],
    }))
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="dist">
        {rows.some((r) => r.value > 0) ? (
          <div inert>
            <PieChart accessibilityLayer={false} width={118} height={118}>
              <Pie
                data={rows}
                dataKey="value"
                innerRadius={38}
                outerRadius={55}
                paddingAngle={2}
                stroke="none"
                isAnimationActive={false}
              >
                {rows.map((row) => (
                  <Cell key={row.name} fill={row.fill} />
                ))}
              </Pie>
            </PieChart>
          </div>
        ) : (
          <p>No incidents yet</p>
        )}
        <div>
          {rows.map((row) => (
            <Link key={row.name} to={'/incidents?' + field + '=' + row.name}>
              <i style={{ background: row.fill }} />
              {field === 'priority' ? row.name : pretty(row.name)}
              <strong>{row.value}</strong>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

type HistoryPoint = Pick<Incident, 'createdAt' | 'priority' | 'resolvedAt'>
function ActivityChart({ items }: { items: HistoryPoint[] }) {
  const [days, setDays] = useState(10)
  const [hidden, toggle] = useState<string[]>([])
  const series = [
    ['Created', '#7949ff'],
    ['Resolved', '#26bd66'],
    ['Critical', '#ff514c'],
  ] as const
  const rows = Array.from({ length: days }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - days + 1 + i)
    const matches = (value?: string) =>
      value && new Date(value).toDateString() === date.toDateString()
    const created = items.filter((item) => matches(item.createdAt))
    return {
      day: date.toLocaleDateString('en', { month: 'short', day: 'numeric' }),
      Created: created.length,
      Resolved: items.filter((item) => matches(item.resolvedAt)).length,
      Critical: created.filter((item) => item.priority === 'P1').length,
    }
  })
  return (
    <section className="panel history">
      <div className="row">
        <h2>Incident activity</h2>
        <select
          aria-label="Activity period"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 10, 14, 30].map((n) => (
            <option key={n} value={n}>
              {n} days
            </option>
          ))}
        </select>
      </div>
      <div className="frost">
        <div className="series">
          {series.map(([name, color]) => (
            <button
              key={name}
              aria-pressed={!hidden.includes(name)}
              onClick={() =>
                toggle(
                  hidden.includes(name)
                    ? hidden.filter((n) => n !== name)
                    : [...hidden, name],
                )
              }
            >
              <i style={{ background: color }} />
              {name}
            </button>
          ))}
        </div>
        {items.length ? (
          <ResponsiveContainer width="100%" height={210}>
            <ComposedChart
              data={rows}
              margin={{ top: 12, right: 20, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                stroke="currentColor"
                opacity={0.12}
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                fontSize={10}
                stroke="currentColor"
                minTickGap={10}
              />
              <YAxis
                allowDecimals={false}
                width={34}
                fontSize={11}
                stroke="currentColor"
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--popup)',
                  borderRadius: 12,
                  border: 0,
                }}
              />
              {series.slice(1).map(([name, color]) => (
                <Bar
                  key={name}
                  hide={hidden.includes(name)}
                  dataKey={name}
                  maxBarSize={12}
                  fill={color}
                  radius={[3, 3, 0, 0]}
                />
              ))}
              <Line
                type="monotone"
                dataKey="Created"
                hide={hidden.includes('Created')}
                stroke={series[0][1]}
                strokeWidth={3}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <p>No recent activity</p>
        )}
        <small>
          Based on the latest {items.length} incidents · Critical counts P1s
          created
        </small>
      </div>
    </section>
  )
}
function Overview({
  data,
  items,
  failed,
}: {
  data: Stats
  items?: HistoryPoint[]
  failed: boolean
}) {
  const navigate = useNavigate()
  const { total, byStatus, byPriority } = data
  const cards = [
    ['Total incidents', total, 'All priorities and sources', '', Activity],
    ['New', byStatus.NEW, 'Awaiting initial triage', '?status=NEW', Inbox],
    [
      'In progress',
      byStatus.IN_PROGRESS,
      'Currently being worked on',
      '?status=IN_PROGRESS',
      Clock,
    ],
    [
      'Critical · P1',
      byPriority.P1,
      'Highest priority across all states',
      '?priority=P1',
      AlertTriangle,
    ],
    [
      'Resolved',
      byStatus.RESOLVED,
      'Ready for verification',
      '?status=RESOLVED',
      CircleCheck,
    ],
  ] as const
  return (
    <>
      <div className="metrics">
        {cards.map(([label, value, note, path, Icon]) => (
          <Link key={label} to={'/incidents' + path}>
            <div className="frost">
              <h2>
                <Icon />
                {label}
              </h2>
              <strong>
                {value ?? 0}
                <small>
                  {total ? Math.round(((value ?? 0) * 100) / total) : 0}%
                </small>
              </strong>
            </div>
            <div className="hint">
              <em>{note}</em>
              <ChevronRight />
            </div>
          </Link>
        ))}
      </div>
      <div className="analysis-grid">
        {items ? (
          <ActivityChart items={items} />
        ) : (
          <section className="panel">
            <h2>Incident activity</h2>
            {failed ? (
              <p>Recent incident data unavailable.</p>
            ) : (
              <Loading shape="timeline" label="incident activity" />
            )}
          </section>
        )}
        <section className="panel insights">
          <h2>Operations insights</h2>
          <div className="signals">
            <Link className="frost" to="/incidents?status=ON_HOLD">
              <h3>⚠️ On hold</h3>
              <em>
                {byStatus.ON_HOLD ?? 0} incidents are on hold. Check what is
                blocking the next step.
              </em>
              <span>
                View queue <ChevronRight />
              </span>
            </Link>
            <Link className="frost" to="/incidents?status=NEW">
              <h3>💡 Triage</h3>
              <em>
                {total ? Math.round(((byStatus.NEW ?? 0) * 100) / total) : 0}%
                of incidents are new. Review ownership and priority.
              </em>
              <span>
                View new <ChevronRight />
              </span>
            </Link>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const query = new FormData(e.currentTarget).get('search')
              navigate(
                '/incidents?search=' + encodeURIComponent(String(query).trim()),
              )
            }}
          >
            <input
              name="search"
              required
              maxLength={100}
              aria-label="Filter incidents"
              placeholder="Find an incident…"
            />
            <button aria-label="Open filtered list">
              <ArrowUp />
            </button>
          </form>
        </section>
      </div>
    </>
  )
}
export default function Dashboard() {
  const { user } = useSession()
  const stats = useData<Stats>('/incidents/stats'),
    recent = useData<{ items: Incident[]; history: HistoryPoint[] }>(
      '/incidents/dashboard',
    )
  const data = stats.data
  return (
    <>
      {stats.error && stats.data ? (
        <small role="status">
          Showing last saved statistics.{' '}
          <button onClick={() => void stats.refetch()}>Retry</button>
        </small>
      ) : (
        stats.error && <Alert error={stats.error} retry={stats.refetch} />
      )}
      {stats.error && !data ? null : data ? (
        <>
          <Overview
            data={data}
            items={recent.data?.history}
            failed={!!recent.error}
          />
          <div className="charts">
            <Distribution
              field="status"
              title="By status"
              values={data.byStatus}
            />
            <Distribution
              field="priority"
              title="By priority"
              values={data.byPriority}
            />
            <Distribution
              field="source"
              title="By source"
              values={data.bySource}
            />
          </div>
        </>
      ) : (
        <Loading shape="metrics" label="operational overview" />
      )}
      <div className="actions">
        {' '}
        <div className="refresh-row">
          <h1 className="sr-only">Operations dashboard</h1>
          <button
            disabled={stats.isFetching || recent.isFetching}
            onClick={() => {
              void stats.refetch()
              void recent.refetch()
            }}
          >
            <RefreshCw />
            Refresh
          </button>
        </div>
        <Link to="/my-work">
          My work <ArrowUpRight />
        </Link>
        {review(user) && (
          <Link to="/verification">
            Review resolved incidents <ArrowUpRight />
          </Link>
        )}
      </div>
      <section className="panel flush">
        <div className="row">
          <h2>Recent incidents</h2>
          <Link to="/incidents">View all incidents</Link>
        </div>
        {recent.error && recent.data ? (
          <small role="status">
            Showing last saved incidents.{' '}
            <button onClick={() => void recent.refetch()}>Retry</button>
          </small>
        ) : (
          recent.error && <Alert error={recent.error} retry={recent.refetch} />
        )}
        {recent.error && !recent.data ? null : recent.data ? (
          <Table items={recent.data.items.slice(0, 6)} />
        ) : (
          <Loading shape="table" label="recent incidents" />
        )}
      </section>
    </>
  )
}
