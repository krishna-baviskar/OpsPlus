import { useState } from 'react'
import { Panel, Switcher, Flow, Wave, Choices, usePlayer } from './engine'
const nodes = [
  'React & TypeScript',
  'Node.js / Express',
  'Authentication',
  'Incident domain',
  'GitHub adapter',
  'Monitoring',
  'SLA processing',
  'Notifications',
  'MongoDB',
  'Worker',
]
const routes: [string, string, number[]][] = [
  [
    'Sign in',
    'Express validates the login and reads the user before issuing a short-lived token.',
    [0, 1, 2, 8],
  ],
  [
    'Manual report',
    'An authorized operator submits a validated incident with calculated priority.',
    [0, 1, 2, 3, 8],
  ],
  [
    'GitHub issue',
    'A signed bug event passes repository checks and maps to a unique issue identity.',
    [1, 4, 3, 8],
  ],
  [
    'Monitor failure',
    'The worker persists a check, then creates or correlates the outage.',
    [9, 5, 8, 3, 8],
  ],
  [
    'Assignment',
    'The domain checks ownership and saves the new version with an activity entry.',
    [0, 1, 2, 3, 8],
  ],
  [
    'Resolution',
    'A resolution code and notes enter the record for review.',
    [0, 1, 2, 3, 8],
  ],
  [
    'Verification',
    'A different reviewer records a test outcome against the current version.',
    [0, 1, 2, 3, 8],
  ],
  [
    'Notification',
    'A worker observes an SLA stage, records activity and reconciles recipients. The workspace fetches the inbox.',
    [9, 6, 3, 8, 7, 8, 1, 0],
  ],
]
function ArchitecturePath({ route }: { route: number[] }) {
  const player = usePlayer(route.length - 1)
  const active = route[player.step]!
  const coords = [
    [70, 40],
    [270, 40],
    [470, 40],
    [270, 145],
    [70, 145],
    [470, 145],
    [70, 250],
    [470, 250],
    [270, 250],
    [270, 355],
  ]
  function position(i: number) {
    return coords[i]!.join(',')
  }
  return (
    <div ref={player.ref}>
      <div className="network">
        <svg
          aria-hidden="true"
          viewBox="0 0 540 395"
          preserveAspectRatio="none"
        >
          {route.slice(1).map((to, i) => (
            <path
              key={i}
              pathLength="1"
              d={'M' + position(route[i]!) + ' L' + position(to)}
              fill="none"
              className={i === player.step - 1 ? 'trace' : ''}
              stroke="currentColor"
              opacity={i < player.step ? 1 : 0.26}
              strokeWidth={i < player.step ? 3 : 1.5}
            />
          ))}
        </svg>
        {nodes.map((name, i) => (
          <button
            key={name}
            disabled={!route.includes(i)}
            aria-pressed={active === i}
            style={{
              left: (coords[i]![0]! / 540) * 100 + '%',
              top: (coords[i]![1]! / 395) * 100 + '%',
            }}
            onClick={() => player.seek(route.indexOf(i))}
          >
            {name}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {route.map((n, i) => (
          <span key={i}>
            {i > 0 ? ' → ' : ''}
            {player.step === i ? <b>{nodes[n]}</b> : nodes[n]}
          </span>
        ))}
      </p>
      {player.controls}
    </div>
  )
}
const scenarios: [string, string[]][] = [
  [
    'Checkout failure',
    [
      'Orders stop completing',
      'Three probes fail',
      'Worker creates one outage',
      'Engineer restores the pool and submits evidence',
      'Reviewer repeats checkout',
      'Verified incident closes',
    ],
  ],
  [
    'GitHub bug',
    [
      'A defect sits in an issue',
      'Maintainer labels it bug',
      'Signature and repository pass',
      'OpsPlus opens an incident',
      'Repeat delivery finds the same record',
    ],
  ],
  [
    'SLA escalation',
    [
      'P1 remains unanswered',
      'Four minutes elapse',
      'Response enters risk window',
      'Worker records the warning',
      'Assignee sees an in-app notice',
      'Engineer responds at minute five',
    ],
  ],
  [
    'Service recovery',
    [
      'Checkout is down',
      'Two checks succeed',
      'Recovery activity saved',
      'Engineer submits a fix',
      'Independent test still required',
    ],
  ],
  [
    'Conflicting updates',
    [
      'Two owners read v7',
      'Both try to claim',
      'First write commits v8',
      'Second write conflicts',
      'Engineer reloads one consistent change',
    ],
  ],
  [
    'Database outage',
    [
      'Engineer drafts a note',
      'Another edit wins',
      'Refresh fails',
      'Cached version is labeled',
      'Engineer accepts fresh data',
      'Explicit resubmission saves the draft',
    ],
  ],
  [
    'Worker interruption',
    [
      'Sample persisted',
      'Worker stops',
      'Operator restarts worker',
      'Pending check resumes',
      'One activity recorded',
      'Sample acknowledged',
    ],
  ],
]
const modes = [
  'Normal operations',
  'Critical outage',
  'High volume',
  'SLA escalation',
  'Service recovery',
  'Verified resolution',
]
const metrics = [
  [6, 0, 5, 0, 1, 2],
  [7, 1, 4, 0, 2, 3],
  [24, 3, 4, 2, 9, 11],
  [7, 1, 4, 1, 4, 3],
  [7, 1, 5, 1, 5, 3],
  [6, 0, 5, 0, 6, 2],
] as const
export function Showcase() {
  return (
    <Switcher label="Dashboard scenario" options={modes}>
      {(i) => {
        const [count, p1, up, risk, unread, fresh] = metrics[i]!
        return (
          <div className="well">
            <div className="line">
              <h3>Operations overview</h3>
              <small>Demo · {unread} unread</small>
            </div>
            <div className="stats">
              <div>
                Active<b>{count}</b>
              </div>
              <div>
                Healthy<b>{up}/5</b>
              </div>
              <div>
                SLA at risk<b>{risk}</b>
              </div>
            </div>
            <Wave
              values={[4, 6, 3, 5, 7, 5, 6, 8, 6, count]}
              label={'Active incident trend ending at ' + count}
            />
            <p>
              New {fresh} · In progress {count - fresh} · P1 {p1} / P2 2 / P3{' '}
              {count - p1 - 3} / P4 1
            </p>
            <strong>
              {
                [
                  'Worker check completed',
                  'Checkout unavailable',
                  'Reports awaiting triage',
                  'Response warning recorded',
                  'Service healthy, review pending',
                  'Reviewer closed OPS-1042',
                ][i]
              }
            </strong>
          </div>
        )
      }}
    </Switcher>
  )
}
const controls = [
  [
    'Identity',
    'Short-lived access tokens are checked against the server’s token version. Passwords use scrypt. Login attempts are rate limited.',
  ],
  [
    'Incoming requests',
    'Request size limits and validation constrain inputs. GitHub events require a valid signature and an allowed repository ID.',
  ],
  [
    'Data boundaries',
    'Monitoring restricts destinations. MongoDB TLS verification protects configured encrypted connections. Notifications are scoped to their recipient.',
  ],
  [
    'Incident integrity',
    'The API checks roles and record versions. Independent review, activity history and safe error responses help teams resolve disputes without exposing internal errors.',
  ],
]
function Access() {
  const [role, set] = useState(0),
    [result, show] = useState('')
  return (
    <>
      <Choices
        label="Authorization example"
        names={['Viewer', 'Resolver', 'Independent reviewer']}
        value={role}
        onChange={(i) => {
          set(i)
          show('')
        }}
      />
      <button
        onClick={() =>
          show(
            [
              'Denied · read-only role',
              'Denied · cannot verify your own resolution',
              'Allowed · independent reviewer, current version and complete passing test',
            ][role]!,
          )
        }
      >
        Check verification permission
      </button>
      <p role="status">{result}</p>
      {controls.map(([name, copy]) => (
        <details key={name}>
          <summary>{name}</summary>
          <p>{copy}</p>
        </details>
      ))}
    </>
  )
}
export default function Systems() {
  return (
    <>
      <Panel
        id="safeguards"
        kicker="05 / Security"
        title="What makes a change valid?"
        intro="Try the same verification decision as three different people. This local example explains authorization without requesting access."
      >
        <Access />
      </Panel>
      <Panel
        id="architecture"
        kicker="Architecture"
        title="Trace a request through OpsPlus."
        intro="Follow the components involved in each workflow. The worker processes checks and reconciles activity separately from interactive API requests."
      >
        <Switcher
          label="Architecture workflow"
          options={routes.map((r) => r[0])}
        >
          {(i) => (
            <>
              <p>{routes[i]![1]}</p>
              <ArchitecturePath route={routes[i]![2]} />
            </>
          )}
        </Switcher>
      </Panel>
      <Panel
        id="showcase"
        kicker="Dashboard showcase"
        title="Read the operational picture."
        intro="Change the synthetic scenario to compare workload, priority mix, service health and deadline pressure."
      >
        <Showcase />
      </Panel>
      <Panel
        id="scenarios"
        kicker="Scenario player"
        title="Replay a day on call."
        intro="Step through an outage, a review decision or a recovery. Each replay runs entirely in this page."
      >
        <Switcher label="Use case" options={scenarios.map((s) => s[0])}>
          {(i) => <Flow steps={scenarios[i]![1]} />}
        </Switcher>
      </Panel>
      <Panel
        id="quality"
        kicker="Engineering quality"
        title="What the local checks covered."
        intro="The landing-page test run passed 134 tests locally. The earlier release report recorded 122 on rerun and 86.84% API line coverage. Coverage was not remeasured."
      >
        <Switcher
          label="Release test category"
          options={['72 API unit', '30 React', '32 MongoDB integration']}
        >
          {(i) => (
            <p>
              {
                [
                  'Authentication, authorization, lifecycle decisions, SLA boundaries, retry delays and production configuration.',
                  'Sign-in, role controls, incident operations, frontend error recovery and public simulations. The earlier release baseline included 18 React tests.',
                  'Concurrent writes, webhook deduplication, worker recovery and notification consistency. The earlier release run timed out in a login rate-limit test. All 32 passed on rerun.',
                ][i]
              }
            </p>
          )}
        </Switcher>
        <small>
          Lint, types, both builds and a local Chrome journey passed in that
          report. Hosted CI for this candidate and production verification
          remain unconfirmed.
        </small>
      </Panel>
    </>
  )
}
