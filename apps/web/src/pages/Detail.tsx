import { LinkedIssue } from './GitHubBridge'
import { Pending } from '../components/ui/Kit'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Loading, Badge, Time, Modal } from '../components/ui/Kit'
import {
  useSession,
  usePeople,
  useData,
  request,
  pretty,
  Failure,
  type Incident,
  type Activity,
} from '../services/workspace'
function Editor({
  action,
  item,
  refreshError,
  refreshing,
  refresh,
  close,
}: {
  action: string
  item: Incident
  refreshError: Error | null
  refreshing: boolean
  refresh: () => void
  close: () => void
}) {
  const session = useSession(),
    people = usePeople(),
    cache = useQueryClient()
  const [version, setVersion] = useState(item.version)
  const [conflicted, setConflicted] = useState(false)
  const target = item.allowedActions?.[action]
  const path = ['verification', 'assignment', 'notes'].includes(target || '')
    ? target
    : 'transitions'
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const body: Record<string, unknown> = { expectedVersion: version }
      for (const [key, value] of form.entries()) {
        const text = String(value).trim()
        if (key === 'passed') body.passed = text === 'yes'
        else if (key === 'evidenceReferences')
          body[key] = text
            .split('\n')
            .map((v) => v.trim())
            .filter(Boolean)
        else if (text) body[key] = text
        else if (path === 'assignment') body[key] = null
      }
      if (path === 'transitions') body.toStatus = target
      return request<Incident>(
        '/incidents/' + item._id + '/' + path,
        session,
        body,
        undefined,
        path === 'assignment' ? 'PATCH' : 'POST',
      )
    },
    onSuccess: async (updated) => {
      await cache.invalidateQueries({ queryKey: ['workspace'] })
      session.notify(
        updated.incidentNumber + ' saved · ' + pretty(updated.status),
      )
      close()
    },
    onError: (error) => {
      if (error instanceof Failure && error.code === 'VERSION_CONFLICT') {
        setConflicted(true)
        refresh()
      }
    },
  })
  const changed = version !== item.version
  const stale = !!refreshError || refreshing
  const text = (name: string, label: string, optional = false, max = 2000) => (
    <label>
      {label}
      <textarea name={name} required={!optional} maxLength={max} rows={2} />
    </label>
  )
  return (
    <Modal title={action} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (target && !changed && !conflicted && !stale && !save.isPending)
            save.mutate(new FormData(e.currentTarget))
        }}
      >
        <p>
          {item.incidentNumber} · {pretty(item.status)}
        </p>
        {action === 'Edit assignment' && (
          <>
            <label>
              Assigned to
              <select name="assignedTo" defaultValue={item.assignedTo || ''}>
                <option value="">Unassigned</option>
                {people.data
                  ?.filter(
                    (p) =>
                      session.user.role === 'ADMIN' || p.id === session.user.id,
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            {session.user.role === 'ADMIN' && (
              <label>
                Assignment group
                <input
                  name="assignmentGroup"
                  defaultValue={item.assignmentGroup || ''}
                  maxLength={64}
                />
              </label>
            )}
          </>
        )}
        {action === 'Add work note' && text('text', 'Private work note')}
        {action === 'Resolve incident' && (
          <>
            <label>
              Resolution code
              <select name="resolutionCode" required>
                <option value="">Select a code</option>
                {[
                  'Code Fix',
                  'Configuration Fix',
                  'Infrastructure Recovery',
                  'Workaround',
                  'User Guidance',
                  'Other',
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {text('resolutionNotes', 'Resolution notes', false, 4000)}
          </>
        )}
        {[
          'Cancel incident',
          'Put on hold',
          'Reopen incident',
          'Return to investigation',
        ].includes(action) && text('reason', 'Reason')}
        {action === 'Review resolution' && (
          <>
            <label>
              Verification method
              <select name="method">
                <option value="MANUAL_TEST">Manual test</option>
                <option value="AUTOMATED_TEST">Automated test</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            {text('testPerformed', 'Test performed')}
            {text('expectedResult', 'Expected result')}
            {text('actualResult', 'Actual result')}
            <fieldset>
              <legend>Outcome</legend>
              <div className="actions">
                <label>
                  <input required name="passed" type="radio" value="yes" />{' '}
                  Passed
                </label>
                <label>
                  <input required name="passed" type="radio" value="no" />{' '}
                  Failed
                </label>
              </div>
            </fieldset>
            {text('verificationNotes', 'Verification notes (optional)', true)}
            {text(
              'evidenceReferences',
              'Evidence references (one per line, optional)',
              true,
              5000,
            )}
          </>
        )}
        {save.error && <Alert error={save.error} />}
        {refreshError && (
          <Alert
            error={
              new Error(
                'Showing cached incident details. ' + refreshError.message,
              )
            }
            retry={refresh}
          />
        )}
        {conflicted && !changed && !stale && (
          <Alert
            error={
              new Error(
                'The latest version is not available yet. Refresh before submitting.',
              )
            }
            retry={refresh}
          />
        )}
        {changed && (
          <div role="alert">
            Record changed. Current status is {pretty(item.status)}.{' '}
            {target && !stale ? (
              <button
                type="button"
                onClick={() => {
                  setVersion(item.version)
                  setConflicted(false)
                  save.reset()
                }}
              >
                Use latest version
              </button>
            ) : !target && !stale ? (
              'This action is no longer available. Copy your draft before closing.'
            ) : null}
          </div>
        )}
        <button
          disabled={
            !target ||
            changed ||
            conflicted ||
            stale ||
            save.isPending ||
            (path === 'assignment' && !people.data)
          }
          className="primary"
        >
          <Pending
            busy={save.isPending}
            label={
              (action === 'Add work note'
                ? 'Saving note'
                : action === 'Edit assignment'
                  ? 'Updating assignment'
                  : action === 'Review resolution'
                    ? 'Submitting review'
                    : 'Saving changes') + '…'
            }
          >
            Save changes
          </Pending>
        </button>
      </form>
    </Modal>
  )
}
export default function Detail() {
  const { id } = useParams(),
    { user } = useSession(),
    people = usePeople()
  const record = useData<Incident>('/incidents/' + id)
  const visible = user.role !== 'VIEWER'
  const history = useData<Activity[]>('/incidents/' + id + '/activity', visible)
  const [action, edit] = useState(''),
    [notes, filter] = useState(false)
  if (record.error && !record.data)
    return <Alert error={record.error} retry={record.refetch} />
  if (!record.data) return <Loading shape="detail" label="incident details" />
  const item = record.data,
    github = item.github
  const trusted =
    github &&
    github.issueUrl ===
      'https://github.com/' +
        github.repositoryFullName +
        '/issues/' +
        github.issueNumber
  return (
    <>
      <Link to="/incidents">← All incidents</Link>
      <div className="actions">
        {item.incidentNumber}
        <Badge value={item.status} />
        <Badge value={item.priority} />
        {item.monitorId ? (
          <Link to={'/reliability/services/' + item.monitorId}>
            Monitoring history
          </Link>
        ) : (
          pretty(item.source)
        )}
      </div>
      <h1>{item.shortDescription}</h1>
      {record.error && !action && (
        <Alert
          error={
            new Error(
              'Showing cached incident details. ' + record.error.message,
            )
          }
          retry={record.refetch}
        />
      )}
      <div className="actions">
        {Object.keys(item.allowedActions ?? {}).map((label, i) => (
          <button
            className={i === 0 ? 'primary' : ''}
            key={label}
            disabled={!!record.error || record.isFetching}
            onClick={() => edit(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {action && (
        <Editor
          action={action}
          item={item}
          refreshError={record.error}
          refreshing={record.isFetching}
          refresh={() => void record.refetch()}
          close={() => edit('')}
        />
      )}
      <div className="split">
        <div>
          <section className="panel">
            <h2>Overview</h2>
            <p>{item.description}</p>
            {item.resolutionCode && (
              <>
                <h2>Resolution · {item.resolutionCode}</h2>
                <p>{item.resolutionNotes}</p>
                <p>Resolved by {people.name(item.resolvedBy)}</p>
              </>
            )}
            {item.status === 'RESOLVED' && item.resolvedBy === user.id && (
              <p>A different reviewer must verify your resolution.</p>
            )}
            {item.testPerformed && (
              <>
                <h2>Verification · {pretty(item.verificationStatus)}</h2>
                <p>{item.testPerformed}</p>
                <p>Expected — {item.expectedResult}</p>
                <p>Observed — {item.actualResult}</p>
              </>
            )}
          </section>
          <LinkedIssue key={item._id} item={item} />
          {visible && (
            <section className="panel">
              <div className="row">
                <h2>Investigation</h2>
                <label>
                  <input
                    type="checkbox"
                    checked={notes}
                    onChange={(e) => filter(e.target.checked)}
                  />{' '}
                  Notes only
                </label>
              </div>
              {history.error ? (
                <Alert error={history.error} retry={history.refetch} />
              ) : !history.data ? (
                <Loading shape="timeline" label="incident activity" />
              ) : (
                <ol className="timeline">
                  {history.data
                    .filter((a) => !notes || a.action === 'WORK_NOTE_ADDED')
                    .map((a) => (
                      <li key={a.eventId}>
                        <strong>{pretty(a.action)}</strong> ·{' '}
                        <Time date={a.timestamp} />
                        <p>
                          {a.actorId === 'github'
                            ? 'GitHub'
                            : people.name(a.actorId)}{' '}
                          {a.fromStatus && pretty(a.fromStatus)}{' '}
                          {a.toStatus && '→ ' + pretty(a.toStatus)}
                        </p>
                        {Object.entries(a.details || {}).map(
                          ([key, value]) =>
                            value != null &&
                            String(value) && (
                              <p key={key}>
                                {key.replace(
                                  /[A-Z]/g,
                                  (c) => ' ' + c.toLowerCase(),
                                )}{' '}
                                —{' '}
                                {['assignedTo', 'previousAssignee'].includes(
                                  key,
                                )
                                  ? people.name(String(value))
                                  : String(value)}
                              </p>
                            ),
                        )}
                      </li>
                    ))}
                </ol>
              )}
            </section>
          )}
        </div>
        <aside className="panel">
          <h2>Incident details</h2>
          <dl>
            {Object.entries({
              'Assigned to': people.name(item.assignedTo),
              'Assignment group': item.assignmentGroup || 'None',
              Service: item.serviceName,
              Category: item.category,
              Subcategory: item.subcategory,
              Environment: item.environment,
              Impact: item.impact,
              Urgency: item.urgency,
              Source: github ? github.repositoryFullName : 'Manual report',
            }).map(
              ([key, value]) =>
                value && (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {github && (
            <p>
              {trusted ? (
                <a href={github.issueUrl} target="_blank" rel="noreferrer">
                  Issue #{github.issueNumber}
                </a>
              ) : (
                'Issue #' + github.issueNumber
              )}{' '}
              · {github.issueAuthor}
            </p>
          )}
          <dl>
            {Object.entries({
              Created: item.createdAt,
              Updated: item.updatedAt,
              'First response': item.firstResponseAt,
              Resolved: item.resolvedAt,
              Verified: item.verifiedAt,
              Closed: item.closedAt,
              Reopened: item.reopenedAt,
            }).map(
              ([key, date]) =>
                date && (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>
                      <Time date={date} />
                    </dd>
                  </div>
                ),
            )}
          </dl>
        </aside>
      </div>
    </>
  )
}
