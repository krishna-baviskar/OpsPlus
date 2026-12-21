import { scope } from '../projects.ts'
import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import { ApiError } from '../../middleware/api.ts'
import type { IncidentModels } from './model.ts'
import type { listing } from './inputs.ts'
import type { Status } from './policy.ts'

export type Activity = {
  eventId: string
  action: string
  actorType: 'USER' | 'SYSTEM'
  actorId: string
  timestamp: Date
  fromStatus?: Status
  toStatus?: Status
  details?: unknown
}

export function event(
  action: string,
  actorId: string,
  fields: Partial<
    Pick<Activity, 'details' | 'fromStatus' | 'toStatus' | 'timestamp'>
  > = {},
): Activity {
  return {
    eventId: randomUUID(),
    action,
    actorType: ['github', 'automation'].includes(actorId) ? 'SYSTEM' : 'USER',
    actorId,
    timestamp: new Date(),
    ...fields,
  }
}

export function repository({ incidents, counters }: IncidentModels) {
  type Incident = Awaited<ReturnType<typeof get>>
  async function nextNumber() {
    const counter = await counters.findOneAndUpdate(
      { _id: 'incidents' },
      { $inc: { sequence: 1 } },
      { returnDocument: 'after' },
    )
    if (!counter) throw new Error('Incident counter was not initialized.')
    return 'OPS-' + String(counter.sequence).padStart(6, '0')
  }

  async function get(id: string) {
    const record = await incidents.findOne({ ...scope(), _id: id })
    if (!record)
      throw new ApiError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.')
    return record
  }

  function publicRecord(record: Incident) {
    const fields = record.toObject()
    for (const key of [
      'bridge',
      'githubRequest',
      'githubLease',
      'githubUntil',
      'githubReservation',
      'githubDirty',
      'githubRevision',
      'activity',
    ])
      Reflect.deleteProperty(fields, key)
    return fields
  }

  async function update(
    record: Incident,
    fields: Record<string, unknown>,
    entry: Activity,
  ) {
    const updated = await incidents
      .findOneAndUpdate(
        {
          ...scope(),
          _id: record._id,
          version: record.version,
          status: record.status,
          'activity.199': { $exists: false },
        },
        {
          $set: {
            ...fields,
            ...(fields.status && record.github ? { githubDirty: true } : {}),
          },
          $inc: {
            version: 1,
            ...(fields.status && record.github ? { githubRevision: 1 } : {}),
          },
          $push: { activity: entry },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 11000 &&
          record.monitorId
        )
          throw new ApiError(
            409,
            'ACTIVE_OUTAGE',
            'This service already has an active incident.',
          )
        throw error
      })
    if (!updated) {
      const current = await get(record.id)
      if (current.version !== record.version)
        throw new ApiError(
          409,
          'VERSION_CONFLICT',
          'Reload the incident before trying again.',
        )
      throw new ApiError(
        409,
        'ACTIVITY_LIMIT',
        'This incident reached its activity limit.',
      )
    }
    return publicRecord(updated)
  }

  async function list(input: z.infer<typeof listing>) {
    const { page, pageSize, search, sort, order, ...filters } = input
    const filter: Record<string, unknown> = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== undefined),
    )
    Object.assign(filter, scope())
    if (search) {
      if (/^OPS-\d{0,18}$/i.test(search))
        filter.incidentNumber = new RegExp('^' + search.toUpperCase())
      else filter.$text = { $search: search }
    }
    const direction = order === 'asc' ? 1 : -1
    const [items, total] = await Promise.all([
      incidents
        .find(filter)
        .select(
          '-description -resolutionNotes -verificationNotes -testPerformed -expectedResult -actualResult -evidenceReferences',
        )
        .sort({ [sort]: direction, _id: direction })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      incidents.countDocuments(filter),
    ])
    return {
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    }
  }

  async function dashboard() {
    const [result] = await incidents.aggregate([
      { $match: scope() },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: 100 },
      {
        $facet: {
          items: [
            { $limit: 6 },
            {
              $project: {
                incidentNumber: 1,
                shortDescription: 1,
                status: 1,
                priority: 1,
                source: 1,
                createdAt: 1,
              },
            },
          ],
          history: [
            { $project: { _id: 0, createdAt: 1, resolvedAt: 1, priority: 1 } },
          ],
        },
      },
    ])
    return result
  }

  async function stats() {
    const [result] = await incidents.aggregate<{
      total: { count: number }[]
      status: { _id: string; count: number }[]
      source: { _id: string; count: number }[]
      priority: { _id: string; count: number }[]
    }>([
      {
        $match: scope(),
      },
      {
        $facet: {
          total: [{ $count: 'count' }],
          status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          source: [{ $group: { _id: '$source', count: { $sum: 1 } } }],
          priority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        },
      },
    ])
    const counts = (
      keys: readonly string[],
      rows: { _id: string; count: number }[] = [],
    ) => ({
      ...Object.fromEntries(keys.map((key) => [key, 0])),
      ...Object.fromEntries(rows.map((row) => [row._id, row.count])),
    })
    return {
      total: result?.total[0]?.count ?? 0,
      byStatus: counts(
        [
          'NEW',
          'IN_PROGRESS',
          'ON_HOLD',
          'RESOLVED',
          'VERIFIED',
          'CLOSED',
          'CANCELED',
        ],
        result?.status,
      ),
      bySource: counts(['MANUAL', 'GITHUB', 'MONITORING'], result?.source),
      byPriority: counts(['P1', 'P2', 'P3', 'P4'], result?.priority),
    }
  }
  async function recordAutomation(
    record: Pick<Incident, '_id' | 'version' | 'status'>,
    entry: Activity,
    kind: 'monitoring' | 'sla',
  ) {
    // Preserve space for SLA and human activity in the embedded history.
    const capacity = kind === 'monitoring' ? 179 : 189
    const terminal =
      kind === 'monitoring' ? ['CLOSED', 'CANCELED'] : ['CANCELED']
    const result = await incidents.updateOne(
      {
        _id: record._id,
        version: record.version,
        status: record.status,
        'activity.eventId': { $ne: entry.eventId },
        [`activity.${capacity}`]: { $exists: false },
      },
      { $push: { activity: entry }, $inc: { version: 1 } },
    )
    if (result.modifiedCount) return 'APPLIED'
    const current = await incidents
      .findById(record._id)
      .select('status +activity')
    if (current?.activity.some((a) => a.eventId === entry.eventId))
      return 'ALREADY_RECORDED'
    if (
      !current ||
      terminal.includes(current.status) ||
      current.activity.length >= capacity
    )
      return 'SKIPPED_BY_POLICY'
    return 'RETRYABLE_CONFLICT'
  }
  return {
    nextNumber,
    get,
    publicRecord,
    update,
    list,
    dashboard,
    stats,
    recordAutomation,
  }
}
