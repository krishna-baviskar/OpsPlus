import { useState } from 'react'
import { Panel, Switcher, Choices } from './engine'
const roles = [
  [
    'Administrator',
    'Create and assign incidents, manage monitors, cancel new reports and reopen closed cases.',
    'Verify only someone else’s resolution.',
  ],
  [
    'Engineer',
    'Create reports, add work notes and investigate or resolve unassigned or self-owned incidents.',
    'Cannot verify fixes, cancel or reopen.',
  ],
  [
    'Reviewer',
    'Inspect evidence, reject a fix or verify it independently and close verified work.',
    'Cannot create reports or manage monitors.',
  ],
  [
    'Viewer',
    'Read incident summaries, lists and operational dashboards.',
    'No incident changes or private activity history.',
  ],
]
export function Roles() {
  return (
    <Switcher label="Simulated role" options={roles.map((r) => r[0]!)}>
      {(i) => (
        <div className="well">
          <h3>{roles[i]?.[0]}</h3>
          <p>{roles[i]?.[1]}</p>
          <small>{roles[i]?.[2]}</small>
        </div>
      )}
    </Switcher>
  )
}
const cases = [
  [
    'Checkout timeout',
    'Monitoring',
    'Orders stalled when the connection pool filled.',
    'Three timeouts, then two successful checks.',
    'Increase pool capacity and recycle stale connections.',
    'Place a test order',
    'One order confirmed',
  ],
  [
    'Missing receipt',
    'GitHub',
    'Receipt email skipped after checkout.',
    'No linked monitor.',
    'Restore the receipt job trigger.',
    'Complete checkout',
    'One receipt received',
  ],
] as const
export function Workbench({ index = 0 }: { index?: number }) {
  const [title, source, cause, history, action, test, expected] = cases[index]!
  const [status, set] = useState('NEW'),
    [assigned, assign] = useState(false),
    [note, edit] = useState('Reproduced in staging.'),
    [log, write] = useState(['Created · ' + source]),
    [role, change] = useState(0),
    [reason, explain] = useState('Result could not be reproduced.'),
    [evidence, record] = useState(
      (action + ' Retested successfully.') as string,
    ),
    [submitted, save] = useState(''),
    [valid, choose] = useState(0)
  function event(text: string, next = status) {
    set(next)
    write([...log, (role ? 'Noah' : 'Maya') + ' · ' + text])
  }
  return (
    <>
      <div className="line">
        <h3>
          OPS-{1042 + index} · {title}
        </h3>
        <span className="tag">{status}</span>
      </div>
      <p>{cause}</p>
      <p>{history}</p>
      <small>
        {source} · {index ? 'P3 · 60 min / 24 h' : 'P1 · 5 min / 1 h'} ·{' '}
        {assigned ? 'Maya assigned' : 'Unassigned'}
      </small>
      <Choices
        label="Workspace perspective"
        names={['Maya · Engineer', 'Noah · Reviewer']}
        value={role}
        onChange={change}
      />
      <div className="pair">
        <div className="well stack">
          <h3>01 · Investigation</h3>
          <fieldset disabled={!!role} className="stack">
            <button
              disabled={assigned}
              onClick={() => {
                assign(true)
                event('Assigned to Maya')
              }}
            >
              Assign to Maya
            </button>
            {status === 'NEW' && (
              <button
                onClick={() => event('Investigation started', 'IN_PROGRESS')}
              >
                Begin investigation
              </button>
            )}
            <label>
              Work note
              <textarea
                maxLength={2000}
                value={note}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <button
              disabled={!note.trim()}
              onClick={() => {
                event(note)
                edit('')
              }}
            >
              Add note
            </button>
            {status === 'IN_PROGRESS' && (
              <>
                <button
                  onClick={() =>
                    event('On hold · waiting for staging', 'ON_HOLD')
                  }
                >
                  Hold for staging
                </button>
                <label>
                  Configuration Fix · resolution notes
                  <textarea
                    value={evidence}
                    onChange={(e) => record(e.target.value)}
                  />
                </label>
                <button
                  className="violet"
                  disabled={!evidence.trim()}
                  onClick={() => {
                    save(evidence)
                    event('Submitted configuration fix', 'RESOLVED')
                    change(1)
                  }}
                >
                  Submit fix
                </button>
              </>
            )}
            {status === 'ON_HOLD' && (
              <button
                onClick={() => event('Investigation resumed', 'IN_PROGRESS')}
              >
                Resume
              </button>
            )}
          </fieldset>
        </div>
        <div className="well stack">
          <h3>02 · Verification</h3>
          <p>{submitted || 'Awaiting a proposed fix.'}</p>
          <small>Maya cannot verify her own resolution.</small>
          {status === 'RESOLVED' && (
            <fieldset className="stack enter" disabled={!role}>
              <p>
                Manual test · {test}. Expected · {expected}.
              </p>
              <Choices
                label="Retest outcome"
                names={['Matches expected', 'Insufficient evidence']}
                value={valid}
                onChange={choose}
              />
              {valid === 0 ? (
                <button
                  className="violet"
                  onClick={() =>
                    event(test + ' · ' + expected + ' · passed', 'VERIFIED')
                  }
                >
                  Verify resolution
                </button>
              ) : (
                <>
                  <label>
                    Rejection reason
                    <input
                      value={reason}
                      onChange={(e) => explain(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={!reason.trim()}
                    onClick={() => {
                      event('Failed · ' + reason, 'IN_PROGRESS')
                      change(0)
                      choose(0)
                      save('')
                    }}
                  >
                    Reject and return
                  </button>
                </>
              )}
            </fieldset>
          )}
          {status === 'VERIFIED' && (
            <button
              disabled={!role}
              onClick={() => event('Verified closure', 'CLOSED')}
            >
              Close incident
            </button>
          )}
          {status === 'CLOSED' && (
            <strong className="ok">Verified and closed</strong>
          )}
        </div>
      </div>
      <h3>Incident timeline</h3>
      <ol className="steps" aria-live="polite">
        {log.map((v, i) => (
          <li key={i}>{v}</li>
        ))}
      </ol>
    </>
  )
}
function Conflict() {
  const [step, set] = useState(0),
    [draft, edit] = useState('Reproduced after reconnecting.')
  return (
    <Switcher
      label="Conflict scenario"
      options={['Two assignments', 'Preserve a draft']}
    >
      {(i) =>
        i === 0 ? (
          <Race />
        ) : (
          <div className="stack">
            <label>
              Investigation draft
              <textarea
                value={draft}
                disabled={step === 4}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <p role="status">
              {
                [
                  'Editing version 7.',
                  'Conflict · cached version 7. Refresh failed. Draft preserved.',
                  'Version 8 available · Noah changed the owner. Compare before accepting.',
                  'Version 8 accepted. Confirm the draft still applies.',
                  'Version 9 saved · ' + draft,
                ][step]
              }
            </p>
            <button
              disabled={step < 3 || step === 4 || !draft.trim()}
              onClick={() => set(4)}
            >
              Resubmit draft
            </button>
            {step < 3 && (
              <button onClick={() => set(step + 1)}>
                {
                  [
                    'Simulate conflict and failed refresh',
                    'Retry refresh',
                    'Accept latest version',
                  ][step]
                }
              </button>
            )}
            <button onClick={() => set(0)}>Reset draft scenario</button>
          </div>
        )
      }
    </Switcher>
  )
}
function Race() {
  const [done, set] = useState(false)
  return (
    <>
      <div className="pair">
        {['Maya', 'Leo'].map((n, i) => (
          <div className="well" key={n}>
            <strong>{n} · reads v7</strong>
            <p>
              {done
                ? i
                  ? 'Version conflict · reload v8'
                  : 'Assigned · saved v8'
                : 'Ready to claim'}
            </p>
          </div>
        ))}
      </div>
      <button onClick={() => set(!done)}>
        {done ? 'Reset race' : 'Submit both assignments'}
      </button>
      <p role="status">
        Audit history ·{' '}
        {done ? 'v8 · Maya assigned. One change recorded.' : 'v7 · Unassigned'}
      </p>
    </>
  )
}
const notices = [
  'New incident',
  'Assigned to Maya',
  'Response at risk',
  'Service recovered',
  'Resolution submitted',
  'Verification passed',
]
export function Inbox() {
  const [who, set] = useState(0),
    [filter, change] = useState(0),
    [read, mark] = useState<string[]>([]),
    [opened, open] = useState(false),
    [replay, report] = useState(false),
    [detail, show] = useState(false)
  const visible = [0, 1, 2, 3, 4, 5]
  const key = (n: number) => who + '-' + n
  const unread = visible.filter((n) => !read.includes(key(n)))
  return (
    <>
      <Choices
        label="Notification recipient"
        names={['Maya · Assignee', 'Leo · Reporter']}
        value={who}
        onChange={(i) => {
          set(i)
          show(false)
          report(false)
        }}
      />
      <button onClick={() => open(!opened)} aria-expanded={opened}>
        Inbox · {unread.length} unread
      </button>
      {opened && (
        <>
          <Choices
            label="Notification filter"
            names={['All', 'Unread']}
            value={filter}
            onChange={change}
          />
          {(filter ? unread : visible).map((n) => (
            <div key={n} className="line well">
              <button onClick={() => show(true)}>{notices[n]} · #1042</button>
              {unread.includes(n) ? (
                <button onClick={() => mark([...read, key(n)])}>
                  Mark read
                </button>
              ) : (
                <small>Read</small>
              )}
            </div>
          ))}
          <div className="choices">
            <button onClick={() => mark([...read, ...unread.map(key)])}>
              Mark all read
            </button>
            <button onClick={() => report(true)}>Replay events</button>
          </div>
          {replay && (
            <p role="status">
              Same recipient and event keys · {visible.length} records, no
              duplicates. Read state preserved.
            </p>
          )}
          {detail && (
            <div className="well">
              <h3>OPS-1042 · Checkout timeout</h3>
              <p>
                Verified · pool capacity restored. Noah confirmed a successful
                order.
              </p>
              <button onClick={() => show(false)}>Back to inbox</button>
            </div>
          )}
        </>
      )}
    </>
  )
}
export default function Investigation() {
  const [run, reset] = useState(0)
  return (
    <>
      <Panel
        id="roles"
        kicker="04 / People"
        title="Different roles, clear responsibilities."
        intro="Preview each perspective. Role selection here changes only the example."
      >
        <Roles />
      </Panel>
      <Panel
        id="verification"
        kicker="Investigation and independent verification"
        title="Let someone else test the fix."
        intro="Assign an engineer, start work and submit evidence. As reviewer, confirm the expected result or return the issue with a reason. Notes disappear on reset."
      >
        <Switcher label="Example incident" options={cases.map((c) => c[0])}>
          {(i) => <Workbench index={i} key={run} />}
        </Switcher>
        <button onClick={() => reset(run + 1)}>Reset incident</button>
      </Panel>
      <Panel
        id="concurrency"
        kicker="Concurrent changes"
        title="Two edits, one current version."
        intro="A write must match the saved version. Compare competing assignments or rescue an unsaved note after a failed refresh."
      >
        <Conflict />
      </Panel>
      <Panel
        id="notifications"
        kicker="In-app notifications"
        title="A separate inbox for each recipient."
        intro="Explore sample inbox snapshots. The worker reconciles recent activity for active admins, the reporter and current assignee. Private notes stay out."
      >
        <Inbox />
      </Panel>
    </>
  )
}
