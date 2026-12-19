import { useState } from 'react'
import {
  priority,
  transitions,
  type Status,
} from '../../../api/src/modules/incidents/policy'
import { Panel, Switcher, Flow, Choices, targets } from './engine'
export const states: Record<Status, [string, string, string, string]> = {
  NEW: [
    'New report',
    'Admin or engineer',
    'Assign an owner or start investigation. Only an administrator can cancel with a reason.',
    'Created from a signed bug event.',
  ],
  IN_PROGRESS: [
    'Investigation underway',
    'Admin or eligible engineer',
    'Record work notes. Holding needs a reason. Resolution needs a code and notes.',
    'Maya reproduced the failed order.',
  ],
  ON_HOLD: [
    'Waiting on a dependency',
    'Admin or eligible engineer',
    'Resume investigation when the dependency clears. SLA time continues.',
    'Waiting for the payment provider.',
  ],
  RESOLVED: [
    'Fix submitted',
    'Reviewer or administrator',
    'A different person records method, test, expected and actual results. A failed test or a reasoned rejection returns the issue.',
    'Configuration Fix · restored the connection pool.',
  ],
  VERIFIED: [
    'Independent test passed',
    'Reviewer or administrator',
    'Close only after successful verification.',
    'Noah repeated checkout and confirmed one order.',
  ],
  CLOSED: [
    'Completed',
    'Administrator',
    'Reopen with a reason. A monitored service cannot have another active outage.',
    'Closed after checkout passed.',
  ],
  CANCELED: [
    'Withdrawn',
    'Administrator',
    'Terminal state. No SLA obligation remains.',
    'Canceled as a duplicate report.',
  ],
}
export function Lifecycle() {
  const [path, set] = useState<Status[]>(['NEW']),
    [selected, view] = useState<Status>('NEW')
  const actual = path.at(-1)!
  const [name, role, rule, event] = states[selected]
  const next = transitions[actual]
  return (
    <Panel
      id="lifecycle"
      kicker="01 / How it works"
      title="A fix is only half the story."
      intro="Inspect any state or move the sample incident through a valid transition. Resolution records the change. Verification records a separate person’s test."
    >
      <Choices
        label="Inspect lifecycle state"
        names={Object.keys(states)}
        value={Object.keys(states).indexOf(selected)}
        onChange={(i) => view((Object.keys(states) as Status[])[i]!)}
      />
      <div className="well enter" key={selected}>
        <small>{role}</small>
        <h3>{name}</h3>
        <p>{rule}</p>
        <p>Next states · {transitions[selected].join(' or ') || 'None'}</p>
        <small>Example audit entry · {event}</small>
      </div>
      <p role="status">OPS-1042 · {path.join(' → ')}</p>
      {actual === 'CLOSED' && (
        <p>Reopening reason · The timeout recurred on a second order.</p>
      )}
      {actual === 'RESOLVED' && (
        <p>
          Review options · Confirm one successful order or return the fix
          because the test still times out.
        </p>
      )}
      <div className="choices">
        {next.map((t) => (
          <button
            key={t}
            onClick={() => {
              set([...path, t])
              view(t)
            }}
          >
            {actual === 'RESOLVED' && t === 'IN_PROGRESS'
              ? 'Reject fix'
              : actual === 'CLOSED'
                ? 'Reopen with reason'
                : t === 'VERIFIED'
                  ? 'Pass independent test'
                  : t}
          </button>
        ))}
        <button
          onClick={() => {
            set(['NEW'])
            view('NEW')
          }}
        >
          Reset lifecycle
        </button>
      </div>
      <small>
        Transitions use the example reasons and evidence above. Try the
        investigation below to supply your own.
      </small>
    </Panel>
  )
}
const pipelines = [
  [
    'Issue opened or labeled bug',
    'Signed event received',
    'Repository ID allowed',
    'Classify the issue',
    'Match repository and issue IDs',
    'Create incident once',
    'Show in the workspace',
  ],
  [
    'Check approved service',
    'Count consecutive failures',
    'Reach failure threshold',
    'Create or correlate incident',
    'Continue checks',
    'Record recovery',
    'Wait for human resolution and review',
  ],
  [
    'Enter service and description',
    'Select impact and urgency',
    'Calculate priority',
    'Validate report',
    'Generate incident number',
    'Open in the new queue',
  ],
]
export function GithubLab() {
  const [title, titleSet] = useState('Checkout fails after payment'),
    [body, edit] = useState('Order confirmation returns an error.'),
    [repo, choose] = useState('demo/store'),
    [number, num] = useState('42'),
    [bug, label] = useState(true),
    [opened, toggle] = useState(true)
  const [records, save] = useState<Record<string, string>>({}),
    [result, show] = useState<string[]>([]),
    [run, inc] = useState(0)
  function send() {
    const key = repo + '#' + Number(number),
      old = records[key]
    const stages = ['Event received', 'Sample signature accepted']
    if (repo !== 'demo/store') stages.push('Repository not allowed')
    else {
      stages.push('Repository allowed')
      if (!bug || !opened) stages.push('Ignored · no qualifying bug event')
      else {
        stages.push('Bug classified')
        if (old) stages.push('Duplicate recognized', old)
        else {
          const entry =
            'OPS-' +
            (1042 + Object.keys(records).length) +
            ' · ' +
            title +
            ' · P3 · New · ' +
            body
          save({ ...records, [key]: entry })
          stages.push('No matching issue', entry)
        }
      }
    }
    show(stages)
    inc(run + 1)
  }
  return (
    <div className="pair">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <h3>GitHub issue</h3>
        <label>
          Issue title
          <input
            required
            maxLength={120}
            value={title}
            onChange={(e) => titleSet(e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            maxLength={500}
            value={body}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <div className="pair">
          <label>
            Repository
            <select value={repo} onChange={(e) => choose(e.target.value)}>
              <option>demo/store</option>
              <option>demo/other</option>
            </select>
          </label>
          <label>
            Issue number
            <input
              type="number"
              required
              min="1"
              max="99999"
              value={number}
              onChange={(e) => num(e.target.value)}
            />
          </label>
        </div>
        <label>
          Issue state
          <select
            value={opened ? 'Open' : 'Closed'}
            onChange={(e) => toggle(e.target.value === 'Open')}
          >
            <option>Open</option>
            <option>Closed</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={bug} onChange={() => label(!bug)} />{' '}
          bug label
        </label>
        <button className="violet" disabled={!title.trim()}>
          {run ? 'Send Again' : 'Send simulated event'}
        </button>
      </form>
      <div className="well">
        <h3>OpsPlus · {Object.keys(records).length} created</h3>
        <p>
          Local simulation only. Open sends an issue event. Closed simulates an
          ignored close event.
        </p>
        <ol className="steps" key={run} aria-live="polite">
          {result.map((v, i) => (
            <li style={{ animationDelay: i * 120 + 'ms' }} key={i}>
              {v}
            </li>
          ))}
        </ol>
        <button
          onClick={() => {
            save({})
            show([])
            inc(0)
          }}
        >
          Reset deliveries
        </button>
      </div>
    </div>
  )
}
const levels = ['High', 'Medium', 'Low']
export function Matrix() {
  const [impact, a] = useState(1),
    [urgency, b] = useState(1)
  const value = priority(impact, urgency),
    [response, resolution] = targets[value]
  return (
    <>
      <div className="pair">
        <label>
          Impact
          <select value={impact} onChange={(e) => a(+e.target.value)}>
            {levels.map((v, i) => (
              <option key={v} value={i + 1}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Urgency
          <select value={urgency} onChange={(e) => b(+e.target.value)}>
            {levels.map((v, i) => (
              <option key={v} value={i + 1}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="matrix">
        <small>Impact ↓</small>
        {levels.map((n) => (
          <small key={n}>{n}</small>
        ))}
        {levels.map((name, i) => (
          <div key={name}>
            <small>{name}</small>
            {levels.map((n, j) => (
              <button
                key={n}
                aria-label={
                  priority(i + 1, j + 1) +
                  ' ' +
                  name +
                  ' impact, ' +
                  n +
                  ' urgency'
                }
                aria-pressed={impact === i + 1 && urgency === j + 1}
                onClick={() => {
                  a(i + 1)
                  b(j + 1)
                }}
              >
                {priority(i + 1, j + 1)}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="well enter" key={value} role="status">
        <small>OPS-1042 · Checkout · example policy</small>
        <h3>
          {value} ·{' '}
          {
            {
              P1: 'Critical — broad, urgent disruption',
              P2: 'High — rapid investigation needed',
              P3: 'Medium — prioritize within the queue',
              P4: 'Low — limited impact and urgency',
            }[value]
          }
        </h3>
        Response {response} min · Resolution {resolution / 60} h
      </div>
    </>
  )
}
export default function Intake() {
  return (
    <>
      <Lifecycle />
      <Panel
        id="integrations"
        kicker="02 / Integrations"
        title="Three ways into one queue."
        intro="Follow a report through validation, correlation and routing. Select a step or play the sequence."
      >
        <Switcher
          label="Incident source"
          options={['GitHub', 'Monitoring', 'Manual']}
        >
          {(i) => (
            <>
              <Flow steps={pipelines[i]!} />
              <div className="well">
                <small>Example result · OPS-1042</small>
                <h3>
                  {
                    [
                      'Receipt missing after checkout',
                      'Checkout unavailable',
                      'Unable to confirm order',
                    ][i]
                  }
                </h3>
                {
                  [
                    'GitHub · P3 · Application',
                    'Production monitor · P1 · Critical service',
                    'Manual · P2 · High impact, medium urgency',
                  ][i]
                }
              </div>
            </>
          )}
        </Switcher>
      </Panel>
      <Panel
        id="github"
        kicker="GitHub playground"
        title="Send the same issue twice."
        intro="Try changing the label or repository. The combination of repository and issue IDs determines whether a second delivery creates a record."
      >
        <GithubLab />
      </Panel>
      <Panel
        id="priority"
        kicker="Priority matrix"
        title="Who is affected? How urgent is it?"
        intro="Impact runs down the rows and urgency across the columns. Select a square to see the configured targets. These examples illustrate policy without promising contractual service levels."
      >
        <Matrix />
      </Panel>
    </>
  )
}
