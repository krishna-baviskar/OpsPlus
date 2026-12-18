import { useQuery } from '@tanstack/react-query'
import { Activity, Database, Layers3, RefreshCw } from 'lucide-react'
import { StatusCard } from '../components/ui/StatusCard'
import { getHealth, getReadiness } from '../services/status-api'

export function Foundation() {
  const options = { retry: false, refetchInterval: 15_000 }
  const api = useQuery({
    ...options,
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
  })
  const database = useQuery({
    ...options,
    queryKey: ['readiness'],
    queryFn: ({ signal }) => getReadiness(signal),
  })
  const refreshing = api.isFetching || database.isFetching
  const refresh = () => void Promise.all([api.refetch(), database.refetch()])

  return (
    <>
      <header>
        <div className="shell brand">
          <span aria-hidden="true" className="mark">
            O+
          </span>
          OpsPlus
        </div>
      </header>
      <main className="shell">
        <section className="hero" aria-labelledby="tagline">
          <h1 id="tagline">
            Detect. Track. <em>Verify.</em>
          </h1>
          <p>
            OpsPlus is an incident management workspace for teams that track
            bugs in GitHub and verify fixes before closing them.
          </p>
        </section>
        <section aria-labelledby="foundation">
          <div className="section-heading">
            <h2 id="foundation">Foundation status</h2>
            <button className="refresh" onClick={refresh} disabled={refreshing}>
              <RefreshCw aria-hidden="true" size={16} />
              {refreshing ? 'Checking status…' : 'Refresh status'}
            </button>
          </div>
          <div className="status-grid">
            <StatusCard
              icon={Activity}
              title="API connectivity"
              detail="Express liveness"
              status={
                api.isPending
                  ? 'Checking API…'
                  : api.isError
                    ? 'API unreachable'
                    : 'API connected'
              }
              tone={api.isPending ? 'neutral' : api.isError ? 'bad' : 'good'}
            />
            <StatusCard
              icon={Database}
              title="Database readiness"
              detail="MongoDB connectivity"
              status={
                database.isPending
                  ? 'Checking database…'
                  : database.isError
                    ? 'Readiness unknown'
                    : database.data
                      ? 'Database connected'
                      : 'Database unavailable'
              }
              tone={
                database.isPending
                  ? 'neutral'
                  : database.isError || !database.data
                    ? 'bad'
                    : 'good'
              }
            />
            <StatusCard
              icon={Layers3}
              title="Environment"
              detail="API runtime"
              status={
                api.isPending
                  ? 'Checking environment…'
                  : api.isError
                    ? 'Environment unknown'
                    : api.data.environment
              }
              tone="neutral"
            />
          </div>
          {(api.isError || database.isError) && (
            <p className="notice" role="alert">
              Could not check status. Try refreshing.
            </p>
          )}
        </section>
      </main>
    </>
  )
}
