import { Link } from 'react-router'
import { RefreshCw, ArrowUpRight } from 'lucide-react'
import { PieChart, Pie, Cell } from 'recharts'
import {
  useData,
  useSession,
  pretty,
  review,
  type Page,
  type Stats,
} from '../services/workspace'
import { Alert, Loading } from '../components/ui/Kit'
import { Table } from './Explorer'
const colors = [
  '#6298ff',
  '#59cfdd',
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
          ? ['#ff7e89', '#ffbe76', '#6298ff', '#8193ad'][index]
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
export default function Dashboard() {
  const { user } = useSession()
  const stats = useData<Stats>('/incidents/stats'),
    recent = useData<Page>('/incidents?pageSize=6')
  const data = stats.data
  return (
    <>
      <div className="row">
        <h1>Operations dashboard</h1>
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
      {stats.error ? (
        <Alert error={stats.error} retry={stats.refetch} />
      ) : data ? (
        <>
          <div className="metrics">
            {Object.entries({
              'Total incidents': data.total,
              New: data.byStatus.NEW,
              'In progress': data.byStatus.IN_PROGRESS,
              'Critical · P1': data.byPriority.P1,
            }).map(([label, count]) => (
              <div key={label}>
                {label}
                <strong key={count}>{count}</strong>
              </div>
            ))}
          </div>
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
        <Loading />
      )}
      <div className="actions">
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
        {recent.error ? (
          <Alert error={recent.error} retry={recent.refetch} />
        ) : recent.data ? (
          <Table items={recent.data.items} />
        ) : (
          <Loading />
        )}
      </section>
    </>
  )
}
