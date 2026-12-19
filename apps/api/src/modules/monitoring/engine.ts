import { randomUUID } from 'node:crypto'
import { Types, type Connection } from 'mongoose'
import type { IncidentModels } from '../incidents/model.ts'
import { event, repository } from '../incidents/repository.ts'
import type { Users } from '../auth/user.ts'
import { classify, probe, sla, type Settings } from './policy.ts'

type Sample = Awaited<ReturnType<typeof probe>> & {
  id: string
  at: Date
  health: string
  changed: boolean
}
export type Monitor = Settings & {
  enabled: boolean
  createdBy: string
  createdAt: Date
  next: Date
  health: string
  failures: number
  successes: number
  lease?: string
  until?: Date
  pending?: Sample
  last?: Sample
  manualAt?: Date
  updatedBy?: string
  updatedAt?: Date
  lastSuccessfulAt?: Date
  lastFailedAt?: Date
}
export function advance(
  s: Pick<
    Monitor,
    | 'health'
    | 'failures'
    | 'successes'
    | 'failureThreshold'
    | 'recoveryThreshold'
  >,
  ok: boolean,
) {
  const failures = ok ? 0 : s.failures + 1,
    successes = ok ? s.successes + 1 : 0
  const health = ok
    ? s.health === 'DOWN' && successes < s.recoveryThreshold
      ? 'DOWN'
      : 'HEALTHY'
    : s.health === 'DOWN' || failures >= s.failureThreshold
      ? 'DOWN'
      : 'DEGRADED'
  return { failures, successes, health }
}
export function engine(
  connection: Connection,
  models: IncidentModels,
  users: Users,
) {
  const db = connection.db!
  const services = db.collection<Monitor>('monitors')
  const history = db.collection<Sample & { serviceId: string }>('checks')
  const notices = db.collection<{
    user: string
    key: string
    title: string
    incidentId: string
    at: Date
    read: boolean
  }>('notifications')
  const heartbeat = db.collection<{ worker: string; at: Date }>('heartbeats')
  const { incidents } = models
  async function init() {
    await Promise.all([
      services.createIndex({ endpointUrl: 1 }, { unique: true }),
      services.createIndex({ enabled: 1, next: 1 }),
      history.createIndex({ id: 1 }, { unique: true }),
      history.createIndex({ serviceId: 1, at: -1 }),
      history.createIndex({ at: 1 }, { expireAfterSeconds: 2592000 }),
      notices.createIndex({ user: 1, key: 1 }, { unique: true }),
      notices.createIndex({ user: 1, read: 1, at: -1 }),
      notices.createIndex({ user: 1, at: -1 }),
      heartbeat.createIndex({ at: 1 }, { expireAfterSeconds: 300 }),
    ])
  }
  async function check(run = probe) {
    const now = new Date(),
      lease = randomUUID()
    const service = await services.findOneAndUpdate(
      {
        enabled: true,
        next: { $lte: now },
        pending: { $exists: false },
        $or: [{ until: { $exists: false } }, { until: { $lte: now } }],
      },
      { $set: { lease, until: new Date(+now + 30000) } },
      { sort: { next: 1 }, returnDocument: 'after' },
    )
    if (!service) return false
    const result = await run(service)
    const state = advance(service, result.ok)
    const at = new Date()
    const last = {
      ...result,
      at,
      id: lease,
      health: state.health,
      changed: service.health !== state.health,
    }
    const saved = await services.updateOne(
      { _id: service._id, lease, until: { $gt: at }, enabled: true },
      {
        $set: {
          ...state,
          ...(result.ok ? { lastSuccessfulAt: at } : { lastFailedAt: at }),
          last,
          pending: last,
          next: new Date(+at + service.intervalSeconds * 1000),
        },
        $unset: { lease: '', until: '' },
      },
    )
    return saved.modifiedCount === 1
  }
  async function drain() {
    for (const service of await services
      .find({ pending: { $exists: true } })
      .limit(20)
      .toArray()) {
      const sample = service.pending!,
        serviceId = service._id.toString()
      await history.updateOne(
        { id: sample.id },
        { $setOnInsert: { ...sample, serviceId } },
        { upsert: true },
      )
      const active = {
        monitorId: serviceId,
        status: { $nin: ['CLOSED', 'CANCELED'] as const },
      }
      const existing = await incidents.findOne(active)
      if (
        sample.health === 'DOWN' &&
        sample.changed &&
        !sample.ok &&
        !existing
      ) {
        const group =
          service.ownerGroup ??
          (service.serviceType === 'API' ? 'Backend' : 'Web operations')
        try {
          await incidents.create({
            monitorId: serviceId,
            signalId: sample.id,
            source: 'MONITORING',
            status: 'NEW',
            incidentNumber: await repository(models).nextNumber(),
            category: 'Infrastructure',
            environment: service.environment,
            serviceName: service.name,
            shortDescription: service.name + ' is unavailable',
            description:
              service.failures +
              ' consecutive failures. Latest result ' +
              sample.kind +
              ' ' +
              (sample.statusCode ?? '') +
              ' at ' +
              sample.at.toISOString(),
            assignmentGroup: group,
            ...classify(service),
            activity: [
              event('MONITOR_DOWN', 'automation', {
                toStatus: 'NEW',
                details: {
                  serviceId,
                  group,
                  rule: service.ownerGroup ? 'Owner' : 'Service type',
                  kind: sample.kind,
                },
              }),
            ],
          })
        } catch (error) {
          if (!(
            error instanceof Error &&
            'code' in error &&
            error.code === 11000
          ))
            throw error
          // Only acknowledge duplicate work if its incident actually exists.
          if (
            !(await incidents.exists({
              $or: [{ signalId: sample.id }, active],
            }))
          )
            throw error
        }
      } else if (
        existing &&
        existing.signalId !== sample.id &&
        sample.changed &&
        ['DOWN', 'HEALTHY'].includes(sample.health)
      ) {
        const action = sample.ok ? 'SERVICE_RECOVERED' : 'SERVICE_DOWN_AGAIN'
        await incidents.updateOne(
          {
            ...active,
            _id: existing._id,
            'activity.eventId': { $ne: sample.id },
            'activity.179': { $exists: false },
          },
          {
            $push: {
              activity: {
                ...event(action, 'automation', { timestamp: sample.at }),
                eventId: sample.id,
              },
            },
            $inc: { version: 1 },
          },
        )
      }
      await services.updateOne(
        { _id: service._id, 'pending.id': sample.id },
        { $unset: { pending: '' } },
      )
    }
  }
  let cursor: Types.ObjectId | undefined
  async function reconcile() {
    const batch = await incidents
      .find(cursor ? { _id: { $gt: cursor } } : {})
      .sort({ _id: 1 })
      .limit(50)
      .select(
        'version status priority createdAt firstResponseAt resolvedAt incidentNumber assignedTo reportedBy activity.eventId activity.action activity.timestamp notifiedVersion',
      )
    const admins = await users
      .find({ isActive: true, role: 'ADMIN' })
      .select('_id')
    for (const item of batch) {
      for (const clock of sla(item)) {
        if (!['AT_RISK', 'BREACHED'].includes(clock.state)) continue
        const key = clock.target + '_' + clock.state
        if (item.activity.some((a) => a.eventId === key)) continue
        await incidents.updateOne(
          {
            _id: item._id,
            version: item.version,
            'activity.eventId': { $ne: key },
            'activity.189': { $exists: false },
          },
          {
            $push: { activity: { ...event(key, 'automation'), eventId: key } },
            $inc: { version: 1 },
          },
        )
      }
      cursor = item._id
      if (item.notifiedVersion === item.version) continue
      for (const entry of item.activity) {
        if (
          entry.action === 'WORK_NOTE_ADDED' ||
          entry.timestamp < new Date(Date.now() - 30 * 86400000)
        )
          continue
        const recipients = new Set([
          ...admins.map((a) => String(a._id)),
          String(item.assignedTo ?? ''),
          String(item.reportedBy ?? ''),
        ])
        for (const user of recipients) {
          if (!user) continue
          const key = item.id + '-' + entry.eventId
          await notices.updateOne(
            { user, key },
            {
              $setOnInsert: {
                user,
                key,
                title:
                  item.incidentNumber +
                  ' · ' +
                  entry.action.replaceAll('_', ' '),
                incidentId: item.id,
                at: entry.timestamp,
                read: false,
              },
            },
            { upsert: true },
          )
        }
      }
      await incidents.updateOne(
        { _id: item._id, version: item.version },
        { $set: { notifiedVersion: item.version } },
        { timestamps: false },
      )
    }
    if (batch.length < 50) cursor = undefined
  }
  return {
    init,
    services,
    history,
    heartbeat,
    notices,
    check,
    drain,
    reconcile,
    incidents,
  }
}
export type Engine = ReturnType<typeof engine>
