import type { z } from 'zod'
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
import { priority, transitions } from './policy.ts'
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

export function incidentService(models: IncidentModels, users: Users) {
  const { incidents } = models
  const repo = repository(models)
  type Incident = Awaited<ReturnType<typeof repo.get>>

  async function validateAssignment(id: string | null | undefined) {
    if (
      id &&
      !(await users.exists({
        _id: id,
        isActive: true,
        role: { $in: ['ADMIN', 'ENGINEER'] },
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
    const input = parse(creation, body)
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
    const incident = await incidents.create({
      ...input,
      incidentNumber: await repo.nextNumber(),
      priority: priority(input.impact, input.urgency),
      source: 'MANUAL',
      status: 'NEW',
      createdBy: actor.id,
      reportedBy: actor.id,
      activity: [
        event('MANUAL_CREATED', actor.id, {
          toStatus: 'NEW',
          details: {
            assignedTo: input.assignedTo ?? null,
            assignmentGroup: input.assignmentGroup ?? null,
          },
        }),
      ],
    })
    return repo.publicRecord(incident)
  }

  async function createFromGithub(body: unknown, github: GitHubIdentity) {
    const input = parse(creation, body)
    const identity = {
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

    if (toStatus === 'CLOSED' || record.status === 'RESOLVED')
      permit(actor, 'ADMIN', 'REVIEWER')
    else if (record.status === 'CLOSED' || toStatus === 'CANCELED')
      permit(actor, 'ADMIN')
    else canInvestigate(actor, record)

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
    const record = await incidents.findById(id).select('activity')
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
    stats: repo.stats,
    detail: async (id: string) => repo.publicRecord(await repo.get(id)),
  }
}
export type IncidentService = ReturnType<typeof incidentService>
