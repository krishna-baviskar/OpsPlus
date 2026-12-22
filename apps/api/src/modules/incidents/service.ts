import { repos } from '../github/app.ts'
import {
  prepare,
  duplicate,
  policy,
  job,
  activeStatus,
} from '../github/link.ts'
import { z } from 'zod'
import { tenantId, current, scope, context } from '../projects.ts'
import { ApiError, parse } from '../../middleware/api.ts'
import { permit, type Actor } from '../auth/auth.ts'
import type { Users } from '../auth/user.ts'
import {
  creation,
  type assignment,
  type note,
  type transition,
  type verification,
} from './inputs.ts'
import type { IncidentModels } from './model.ts'
import { priority, transitions, type Status } from './policy.ts'
import { event, repository } from './repository.ts'

export type GitHubIdentity = {
  repositoryId: number
  repositoryFullName: string
  issueId: number
  issueNumber: number
  issueUrl: string
  issueAuthor: string
  deliveryId: string
}

function transitionRole(
  actor: Pick<Actor, 'id' | 'role'>,
  record: ActionRecord,
  target: Status,
) {
  if (target === 'CLOSED' || record.status === 'RESOLVED')
    return ['ADMIN', 'REVIEWER'].includes(actor.role)
  if (record.status === 'CLOSED' || target === 'CANCELED')
    return actor.role === 'ADMIN'
  return canOwn(actor, record)
}
type ActionRecord = {
  status: Status
  assignedTo?: unknown
  resolvedBy?: unknown
}
function canOwn(actor: Pick<Actor, 'id' | 'role'>, record: ActionRecord) {
  return (
    actor.role === 'ADMIN' ||
    (actor.role === 'ENGINEER' &&
      (!record.assignedTo || String(record.assignedTo) === actor.id))
  )
}
const labels: Partial<Record<Status, string>> = {
  IN_PROGRESS: 'Start investigation',
  CANCELED: 'Cancel incident',
  RESOLVED: 'Resolve incident',
  ON_HOLD: 'Put on hold',
  CLOSED: 'Close incident',
}
export function allowedActions(
  record: ActionRecord,
  actor: Pick<Actor, 'id' | 'role'>,
) {
  const actions: Record<string, string> = {}
  if (
    record.status === 'RESOLVED' &&
    ['ADMIN', 'REVIEWER'].includes(actor.role) &&
    String(record.resolvedBy) !== actor.id
  )
    actions['Review resolution'] = 'verification'
  const targets = transitions[record.status].toSorted(
    (left, right) => Number(right === 'RESOLVED') - Number(left === 'RESOLVED'),
  )
  for (const target of targets) {
    if (target === 'VERIFIED' || !transitionRole(actor, record, target))
      continue
    const label =
      target !== 'IN_PROGRESS'
        ? labels[target]
        : ((
            {
              ON_HOLD: 'Resume investigation',
              RESOLVED: 'Return to investigation',
              CLOSED: 'Reopen incident',
            } as Partial<Record<Status, string>>
          )[record.status] ?? labels.IN_PROGRESS)
    if (label) actions[label] = target
  }
  if (canOwn(actor, record)) actions['Edit assignment'] = 'assignment'
  if (['ADMIN', 'ENGINEER'].includes(actor.role))
    actions['Add work note'] = 'notes'
  return actions
}

export function incidentService(
  models: IncidentModels,
  users: Users,
  dispatch?: (project: string, id: string, key: string) => void,
) {
  const { incidents } = models
  const repo = repository(models)
  type Incident = Awaited<ReturnType<typeof repo.get>>

  async function validateAssignment(id: string | null | undefined) {
    if (
      id &&
      !(await users.exists({
        ...(tenantId()
          ? {
              _id: {
                $in: context.getStore()?.members?.includes(id) ? [id] : [],
              },
            }
          : {
              selfService: { $ne: true },
              ...(context.getStore()?.members &&
              !context.getStore()?.members?.includes(id)
                ? { role: 'ADMIN' }
                : { role: { $in: ['ADMIN', 'ENGINEER'] } }),
              _id: id,
            }),
        isActive: true,
      }))
    ) {
      throw new ApiError(
        422,
        'INVALID_ASSIGNEE',
        'Choose an active engineer or administrator.',
      )
    }
  }

  async function create(actor: Actor, body: unknown) {
    permit(actor, 'ADMIN', 'ENGINEER')
    const { githubPublication, submission, githubOptOut, ...input } = parse(
      creation.extend({
        githubPublication: z.unknown().optional(),
        submission: z.uuid().optional(),
        githubOptOut: z.boolean().optional(),
      }),
      body,
    )
    const githubRequest = submission
      ? [current(), actor.id, submission].join(':')
      : undefined
    const prior = async () =>
      incidents
        .findOne({ projectId: current(), githubRequest })
        .select('+bridge')
    const response = (doc: NonNullable<Awaited<ReturnType<typeof prior>>>) => ({
      ...repo.publicRecord(doc),
      ...(doc.bridge && { synchronization: doc.bridge.state }),
    })
    if (githubRequest) {
      const existing = await prior()
      if (existing) return response(existing)
    }
    if (githubPublication && !githubRequest)
      throw new ApiError(422, 'SUBMISSION', 'Missing submission identifier.')
    let bridge = githubPublication
      ? await prepare(users.db, current(), actor.id, githubPublication)
      : undefined
    if (
      actor.role === 'ENGINEER' &&
      (input.assignmentGroup ||
        (input.assignedTo && input.assignedTo !== actor.id))
    ) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Engineers may only assign a new incident to themselves.',
      )
    }
    await validateAssignment(input.assignedTo)
    const incidentNumber = await repo.nextNumber()
    const rules = githubPublication
      ? undefined
      : await policy(users.db, current())
    let automatic = false
    if (
      !bridge &&
      rules?.auto &&
      rules.defaultRepo &&
      !githubOptOut &&
      githubRequest
    ) {
      const r = await repos(users.db).findOne({
        projectId: current(),
        id: rules.defaultRepo,
        status: activeStatus,
      })
      if (r) {
        automatic = true
        bridge = {
          ...job(r, actor.id, 'create', 0),
          desired: {
            title: 'OpsPlus incident ' + incidentNumber,
            body: 'Tracked in OpsPlus.',
            labels: [],
            assignees: [],
            milestone: null,
          },
        }
      }
    }
    const incident = await incidents
      .create({
        ...input,
        ...(bridge && { bridge }),
        ...(githubRequest && { githubRequest }),
        incidentNumber,
        priority: priority(input.impact, input.urgency),
        organisationId: tenantId() ?? 'legacy',
        projectId: current(),
        source: 'MANUAL',
        status: 'NEW',
        createdBy: actor.id,
        reportedBy: actor.id,
        activity: [
          ...(bridge
            ? [
                event('GITHUB_CREATE_QUEUED', actor.id, {
                  details: {
                    correlation: bridge.key,
                    repositoryId: bridge.repo,
                  },
                }),
              ]
            : []),
          event('MANUAL_CREATED', actor.id, {
            toStatus: 'NEW',
            details: {
              ...(rules?.auto && {
                githubAutomation: automatic
                  ? 'queued'
                  : githubOptOut
                    ? 'opted out'
                    : 'not eligible',
              }),
              assignedTo: input.assignedTo ?? null,
              assignmentGroup: input.assignmentGroup ?? null,
            },
          }),
        ],
      })
      .catch(async (e) => {
        if (githubRequest && duplicate(e)) {
          const found = await prior()
          if (found) return found
        }
        throw e
      })
    if (bridge) dispatch?.(current(), String(incident._id), bridge.key)
    return response(incident)
  }

  async function createFromGithub(
    body: unknown,
    github: GitHubIdentity,
    projectId = 'default',
  ) {
    const input = parse(creation, body)
    const identity = {
      projectId:
        projectId === 'default' ? { $in: ['default', null] } : projectId,
      'github.repositoryId': github.repositoryId,
      'github.issueId': github.issueId,
    }
    const existing = await incidents.findOne(identity)
    if (existing)
      return { created: false, incident: repo.publicRecord(existing) }
    try {
      const incident = await incidents.create({
        ...input,
        github,
        githubReservation: github.repositoryId + ':' + github.issueId,
        organisationId: projectId.includes('~')
          ? projectId.split('~')[0]
          : 'legacy',
        projectId,
        incidentNumber: await repo.nextNumber(),
        priority: priority(input.impact, input.urgency),
        source: 'GITHUB',
        status: 'NEW',
        activity: [
          event('GITHUB_CREATED', 'github', {
            toStatus: 'NEW',
            details: { deliveryId: github.deliveryId },
          }),
        ],
      })
      return { created: true, incident: repo.publicRecord(incident) }
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 11000))
        throw error
      const canonical = await incidents.findOne(identity)
      if (!canonical) throw error
      return { created: false, incident: repo.publicRecord(canonical) }
    }
  }

  async function fresh(id: string, expectedVersion: number) {
    const record = await repo.get(id)
    if (record.version !== expectedVersion)
      throw new ApiError(
        409,
        'VERSION_CONFLICT',
        'Reload the incident before trying again.',
      )
    return record
  }

  function canInvestigate(actor: Actor, record: Incident) {
    permit(actor, 'ADMIN', 'ENGINEER')
    if (
      actor.role === 'ENGINEER' &&
      record.assignedTo &&
      String(record.assignedTo) !== actor.id
    ) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'This incident is assigned to another engineer.',
      )
    }
  }

  async function assign(
    actor: Actor,
    id: string,
    input: z.infer<typeof assignment>,
  ) {
    permit(actor, 'ADMIN', 'ENGINEER')
    const record = await fresh(id, input.expectedVersion)
    canInvestigate(actor, record)
    const fields = {
      assignedTo: input.assignedTo,
      assignmentGroup: input.assignmentGroup,
    }
    if (
      actor.role === 'ENGINEER' &&
      (fields.assignmentGroup !== undefined ||
        (fields.assignedTo && fields.assignedTo !== actor.id))
    ) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Engineers may only claim or release their own assignments.',
      )
    }
    await validateAssignment(fields.assignedTo)
    return repo.update(
      record,
      fields,
      event(
        record.assignedTo || record.assignmentGroup ? 'REASSIGNED' : 'ASSIGNED',
        actor.id,
        {
          details: {
            previousAssignee: record.assignedTo,
            previousGroup: record.assignmentGroup,
            ...fields,
          },
        },
      ),
    )
  }

  async function addNote(
    actor: Actor,
    id: string,
    input: z.infer<typeof note>,
  ) {
    permit(actor, 'ADMIN', 'ENGINEER')
    const record = await fresh(id, input.expectedVersion)
    return repo.update(
      record,
      {},
      event('WORK_NOTE_ADDED', actor.id, { details: { text: input.text } }),
    )
  }

  async function changeStatus(
    actor: Actor,
    id: string,
    input: z.infer<typeof transition>,
  ) {
    permit(actor, 'ADMIN', 'ENGINEER', 'REVIEWER')
    const record = await fresh(id, input.expectedVersion)
    const { toStatus, reason, resolutionCode, resolutionNotes } = input
    if (
      !transitions[record.status].includes(toStatus) ||
      toStatus === 'VERIFIED'
    ) {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'This transition is unavailable. Verification requires the evidence endpoint.',
      )
    }

    if (!transitionRole(actor, record, toStatus)) {
      if (
        actor.role === 'ENGINEER' &&
        record.assignedTo &&
        String(record.assignedTo) !== actor.id
      )
        canInvestigate(actor, record)
      throw new ApiError(403, 'FORBIDDEN', 'This action is not permitted.')
    }

    const now = new Date()
    const fields: Record<string, unknown> = { status: toStatus }
    let action = 'STATUS_CHANGED'
    let details: unknown = reason ? { reason } : undefined

    if (
      toStatus === 'ON_HOLD' ||
      toStatus === 'CANCELED' ||
      record.status === 'RESOLVED' ||
      record.status === 'CLOSED'
    ) {
      if (!reason)
        throw new ApiError(
          422,
          'REASON_REQUIRED',
          'This transition requires a reason.',
        )
    }
    if (toStatus === 'IN_PROGRESS' && !record.firstResponseAt)
      fields.firstResponseAt = now
    if (toStatus === 'RESOLVED') {
      if (!resolutionCode || !resolutionNotes)
        throw new ApiError(
          422,
          'RESOLUTION_REQUIRED',
          'Provide a resolution code and notes.',
        )
      Object.assign(fields, {
        resolutionCode,
        resolutionNotes,
        resolvedBy: actor.id,
        resolvedAt: now,
        verificationStatus: 'PENDING',
        verificationMethod: null,
        testPerformed: null,
        expectedResult: null,
        actualResult: null,
        verificationNotes: null,
        verifiedBy: null,
        verifiedAt: null,
        evidenceReferences: [],
      })
      details = { resolutionCode, resolutionNotes }
      action = 'RESOLVED'
    }
    if (record.status === 'RESOLVED') {
      fields.reopenedAt = now
      fields.verificationStatus = 'FAILED'
      action = 'RESOLUTION_REJECTED'
    }
    if (record.status === 'CLOSED') {
      if (
        record.monitorId &&
        (await incidents.exists({
          monitorId: record.monitorId,
          status: { $nin: ['CLOSED', 'CANCELED'] },
        }))
      )
        throw new ApiError(
          409,
          'ACTIVE_OUTAGE',
          'This service already has an active incident.',
        )
      fields.reopenedAt = now
      fields.verificationStatus = 'PENDING'
      action = 'REOPENED'
    }
    if (toStatus === 'CLOSED') {
      fields.closedAt = now
      action = 'CLOSED'
    }
    if (toStatus === 'CANCELED') action = 'CANCELED'

    return repo.update(
      record,
      fields,
      event(action, actor.id, {
        timestamp: now,
        fromStatus: record.status,
        toStatus,
        details,
      }),
    )
  }

  async function verify(
    actor: Actor,
    id: string,
    input: z.infer<typeof verification>,
  ) {
    permit(actor, 'ADMIN', 'REVIEWER')
    const record = await fresh(id, input.expectedVersion)
    if (record.status !== 'RESOLVED')
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only a resolved incident can be verified.',
      )
    if (String(record.resolvedBy) === actor.id) {
      throw new ApiError(
        403,
        'INDEPENDENT_REVIEW_REQUIRED',
        'A different reviewer must verify this resolution.',
      )
    }
    const now = new Date()
    const {
      method,
      passed,
      testPerformed,
      expectedResult,
      actualResult,
      verificationNotes,
      evidenceReferences,
    } = input
    const evidence = {
      testPerformed,
      expectedResult,
      actualResult,
      verificationNotes,
      evidenceReferences,
    }
    const toStatus = passed ? 'VERIFIED' : 'IN_PROGRESS'
    return repo.update(
      record,
      {
        ...evidence,
        status: toStatus,
        verificationMethod: method,
        verificationStatus: passed ? 'PASSED' : 'FAILED',
        verifiedBy: actor.id,
        verifiedAt: now,
        ...(!passed && { reopenedAt: now }),
      },
      event(
        passed ? 'VERIFICATION_PASSED' : 'VERIFICATION_REJECTED',
        actor.id,
        {
          timestamp: now,
          fromStatus: 'RESOLVED',
          toStatus,
          details: { method, ...evidence },
        },
      ),
    )
  }

  async function activity(actor: Actor, id: string) {
    permit(actor, 'ADMIN', 'ENGINEER', 'REVIEWER')
    const record = await incidents
      .findOne({ ...scope(), _id: id })
      .select('activity')
    if (!record)
      throw new ApiError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.')
    return record.activity
  }

  return {
    create,
    createFromGithub,
    assign,
    addNote,
    changeStatus,
    verify,
    activity,
    list: repo.list,
    dashboard: repo.dashboard,
    stats: repo.stats,
    detail: async (id: string, actor: Actor) => {
      const record = await repo.get(id)
      return {
        ...repo.publicRecord(record),
        allowedActions: allowedActions(record, actor),
      }
    },
  }
}
export type IncidentService = ReturnType<typeof incidentService>
