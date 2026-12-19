import { useState, useEffect } from 'react'
import {
  Panel,
  Switcher,
  Choices,
  Wave,
  targets,
  clock,
  usePlayer,
  useVisible,
} from './engine'
const names = [
  'Checkout',
  'Application API',
  'Authentication',
  'Notifications',
  'Database',
]
function service() {
  return {
    samples: [90, 100, 70, 85, 105],
    checks: 0,
    fail: 0,
    success: 0,
    down: false,
    incident: false,
    events: ['Baseline healthy'],
  }
}
export function sample(s: ReturnType<typeof service>, ms: number) {
  const fail = ms < 0 ? s.fail + 1 : 0,
    success = ms >= 0 ? s.success + 1 : 0
  const down = fail >= 3 || (s.down && success < 2)
  const text =
    down && !s.down
      ? s.incident
        ? 'Down again · linked to active incident'
        : 'Threshold reached · incident created'
      : s.down && !down
        ? 'Recovery recorded · human review still required'
        : fail
          ? down
            ? 'Failure correlated · same incident'
            : 'Failed check ' + fail + '/3'
          : s.down
            ? 'Recovery check 1/2'
            : ms + ' ms · healthy'
  return {
    samples: [...s.samples, ms].slice(-15),
    checks: s.checks + 1,
    fail,
    success,
    down,
    incident: s.incident || down,
    events: [text, ...s.events].slice(0, 5),
  }
}
export function Monitor() {
  const [all, set] = useState(() => names.map(service)),
    [index, select] = useState(0)
  const s = all[index]!
  const actions: Record<string, number[]> = {
    Healthy: [82],
    'Temporary failure': [-1, 94],
    'Sustained outage': [-1, -1, -1],
    'Slow response': [1250],
    Recovery: [110, 86],
  }
  return (
    <>
      <Choices
        label="Service"
        names={names.map((n, i) => n + ' · ' + (all[i]?.down ? 'Down' : 'Up'))}
        value={index}
        onChange={select}
      />
      <div className="well">
        <div className="line">
          <h3>{names[index]}</h3>
          <b className={s.down ? 'danger' : 'ok'}>
            {s.down ? 'Down' : 'Healthy'}
          </b>
        </div>
        <Wave
          values={s.samples.map((n) => (n < 0 ? 1500 : n))}
          label={
            'Recent milliseconds, −1 means timeout. ' + s.samples.join(', ')
          }
        />
        <small>
          30s interval · Last check +{s.checks * 30}s ·{' '}
          {s.samples.at(-1) === -1 ? 'Timeout' : s.samples.at(-1) + ' ms'} ·
          Peaks at 1,500 represent timeouts
        </small>
        <div className="stats">
          <div>
            Failures<b>{s.fail}</b>
          </div>
          <div>
            Successes<b>{s.success}</b>
          </div>
          <div>
            Incident<b>{s.incident ? '#' + (1042 + index) : 'None'}</b>
          </div>
        </div>
      </div>
      <div className="choices">
        {Object.entries(actions).map(([name, values]) => (
          <button
            key={name}
            onClick={() =>
              set(
                all.map((r, i) => (i === index ? values.reduce(sample, r) : r)),
              )
            }
          >
            {name}
          </button>
        ))}
        <button onClick={() => set(names.map(service))}>Reset services</button>
      </div>
      <ol className="steps" key={index + '-' + s.checks} aria-live="polite">
        {s.events.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ol>
    </>
  )
}
function SlaClock({ priority }: { priority: keyof typeof targets }) {
  const [response, resolution] = targets[priority]
  const [time, set] = useState({
    now: 0,
    responded: undefined as number | undefined,
    resolved: undefined as number | undefined,
    log: [] as string[],
  })
  const { now, responded, resolved, log } = time
  const [playing, play] = useState(false)
  const { ref, visible } = useVisible()
  function advance(n: number) {
    set((prev) => {
      const now = prev.now + n,
        log = new Set(prev.log)
      targets[priority].forEach((due, i) => {
        const state = clock(due, now, i ? prev.resolved : prev.responded)
        if (state === 'At risk' || state === 'Breached')
          log.add((i ? 'Resolution' : 'Response') + ' · ' + state)
      })
      return { ...prev, now, log: [...log] }
    })
  }
  useEffect(() => {
    if (!playing || !visible) return
    const timer = setInterval(() => advance(1), 700)
    return () => clearInterval(timer)
  }, [playing, visible, priority])
  return (
    <div ref={ref}>
      <div className="line">
        <h3>+{now} min</h3>
        <small>Simulated elapsed time</small>
      </div>
      {targets[priority].map((due, i) => {
        const end = i ? resolved : responded,
          state = clock(due, now, end),
          left = due - (end ?? now)
        return (
          <div key={i} className="well">
            <div className="line">
              <strong>
                {i ? 'Resolution' : 'Response'} · {due} min
              </strong>
              <b className={state === 'Breached' ? 'danger' : ''}>{state}</b>
            </div>
            <progress
              max={due}
              value={Math.min(due, end ?? now)}
              aria-label={i ? 'Resolution clock' : 'Response clock'}
            />
            <small>
              {Math.abs(left)} min{' '}
              {left < 0 ? 'late' : end === undefined ? 'remaining' : 'to spare'}
            </small>
          </div>
        )
      })}
      <div className="choices">
        <button onClick={() => play(!playing)}>
          {playing ? 'Pause clock' : 'Play clock'}
        </button>
        {[1, 5, 60].map((n) => (
          <button key={n} onClick={() => advance(n)}>
            +{n} min
          </button>
        ))}
        <button onClick={() => advance(0)}>Check again</button>
        <button
          onClick={() => {
            play(false)
            set({ now: 0, responded: undefined, resolved: undefined, log: [] })
          }}
        >
          Reset clock
        </button>
      </div>
      <div className="choices">
        <button
          disabled={responded !== undefined}
          onClick={() => set({ ...time, responded: now })}
        >
          Start investigation
        </button>
        <button
          disabled={resolved !== undefined || responded === undefined}
          onClick={() => set({ ...time, resolved: now })}
        >
          Submit resolution
        </button>
        <button
          onClick={() =>
            advance(
              Math.max(
                0,
                (responded === undefined ? response : resolution) * 0.8 - now,
              ),
            )
          }
        >
          Jump to risk window
        </button>
      </div>
      <small>Escalation events · {log.length}</small>
      <p role="status">{log.join(' / ') || 'No escalations yet.'}</p>
      <p>
        The last 20% is at risk. Finishing exactly on time meets the target.
        Each observed warning or breach is recorded once. Holds count,
        cancellation removes the obligation and reopening keeps the first cycle.
      </p>
    </div>
  )
}
export function Sla() {
  return (
    <Switcher label="Example SLA policy" options={Object.keys(targets)}>
      {(i) => <SlaClock priority={(['P1', 'P2', 'P3', 'P4'] as const)[i]!} />}
    </Switcher>
  )
}
const retry = [
  'Schedule a due check',
  'Claim a 30s lease',
  'Persist the pending sample',
  'Interrupt worker before acknowledgement',
  'Replacement reads pending work',
  'Apply incident activity once using sample identity',
  'Acknowledge original sample',
  'Resume two-second loop',
]
function Worker() {
  const p = usePlayer(retry.length - 1)
  return (
    <div ref={p.ref}>
      <div className="line">
        <strong>Sample 081</strong>
        <span className="tag">
          {p.step < 2 ? 'Scheduled' : p.step < 6 ? 'Pending' : 'Acknowledged'}
        </span>
      </div>
      <ol className="steps">
        {retry.map((r, i) => (
          <li key={r} aria-current={i === p.step ? 'step' : undefined}>
            {i < p.step ? '✓ ' : ''}
            {r}
          </li>
        ))}
      </ol>
      {p.controls}
      <div className="choices">
        <button onClick={() => p.seek(3)}>Interrupt after persistence</button>
        <button disabled={p.step !== 3} onClick={() => p.seek(4)}>
          Start replacement
        </button>
      </div>
      <details>
        <summary>Retry delays and shutdown</summary>
        <div className="bars">
          {[2, 4, 8, 16, 30, 30].map((n, i) => (
            <div key={i} style={{ height: 32 + n * 3 }}>
              {n}s
            </div>
          ))}
        </div>
        <p>
          Failed cycles back off to 30 seconds plus 0–499 ms of jitter. Success
          resets the loop. A stop signal lets the current cycle finish. A
          supervisor must restart a stopped process. Recovery was exercised
          locally.
        </p>
      </details>
    </div>
  )
}
export default function Reliability() {
  return (
    <>
      <Panel
        id="monitor"
        kicker="03 / Reliability"
        title="When does a failure become an incident?"
        intro="Try three failed checks, repeat the outage, then recover. Two successes restore health. A healthy endpoint still needs a human to resolve and verify the incident."
      >
        <Monitor />
      </Panel>
      <Panel
        id="sla"
        kicker="Service levels"
        title="Two clocks. One starting point."
        intro="Advance time from creation. Only a human investigation satisfies response. The first resolution stops the second clock. Example policies are for demonstration."
      >
        <Sla />
      </Panel>
      <Panel
        id="worker"
        kicker="Worker recovery"
        title="Pick up the unfinished check."
        intro="Interrupt the simulation between storage and acknowledgement. Watch a replacement worker process pending work without duplicating activity."
      >
        <Worker />
      </Panel>
    </>
  )
}
