import { parent, local, organisations, roleIn } from '../tenancy.ts'
import { projects } from '../projects.ts'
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
  organisationId?: string
  projectId?: string | null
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
  const history = db.collection<
    Sample & { serviceId: string; organisationId?: string }
  >('checks')
  const notices = db.collection<{
    organisationId?: string
    projectId?: string | null
    user: string
    key: string
    title: string
    incidentId: string
    at: Date
    read: boolean
  }>('notifications')
  const heartbeat = db.collection<{ worker: string; at: Date }>('heartbeats')
  const { incidents } = models
  const idle = {
    lease: { $exists: false },
    pending: { $exists: false },
  } as const
  async function getHistory(serviceId: string, days: number) {
    const filter = {
      serviceId,
      at: { $gte: new Date(Date.now() - days * 86400000) },
    }
    const [metrics] = await history
      .aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            success: { $sum: { $cond: ['$ok', 1, 0] } },
            average: { $avg: '$latencyMs' },
          },
        },
      ])
      .toArray()
    return {
      metrics,
      checks: await history
        .find({ serviceId })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
      incidents: await incidents
        .find({ monitorId: serviceId })
        .select('incidentNumber status')
        .sort({ createdAt: -1 })
        .limit(10),
    }
  }
  function updateSettings(
    id: Types.ObjectId,
    changes: Partial<Settings>,
    user: string,
  ) {
    return services.updateOne(
      {
        _id: id,
        ...idle,
      },
      {
        $set: {
          ...changes,
          updatedBy: user,
          updatedAt: new Date(),
        },
      },
    )
  }
  function changeSchedule(id: Types.ObjectId, action: string, user: string) {
    const manual = action === 'check'
    return services.updateOne(
      {
        _id: id,
        enabled: action !== 'enable',
        ...(manual
          ? {
              $or: [
                { manualAt: { $exists: false } },
                { manualAt: { $lt: new Date(Date.now() - 30000) } },
              ],
              ...idle,
            }
          : {}),
      },
      {
        $set: manual
          ? { next: new Date(), manualAt: new Date() }
          : {
              enabled: action === 'enable',
              next: new Date(),
              updatedBy: user,
              updatedAt: new Date(),
            },
        ...(!manual ? { $unset: { lease: '', until: '' } as const } : {}),
      },
    )
  }
  async function init() {
    await Promise.all([
      users.init(),
      models.incidents.init(),
      models.counters.init(),
    ])
    await models.counters.updateOne(
      { _id: 'incidents' },
      { $setOnInsert: { sequence: 0 } },
      { upsert: true },
    )
    await Promise.all([
      services.createIndex({ endpointUrl: 1 }, { unique: true }),
      notices.createIndex({ projectId: 1, user: 1, at: -1 }),
      services.createIndex({ projectId: 1, health: 1 }),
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
    const org = parent(service.projectId ?? 'default')
    if (
      org &&
      !(await organisations(connection).findOne({ slug: org, archived: false }))
    ) {
      await services.updateOne(
        { _id: service._id, lease },
        { $set: { enabled: false }, $unset: { lease: '', until: '' } },
      )
      return false
    }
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
        {
          $setOnInsert: {
            ...sample,
            serviceId,
            organisationId: service.organisationId ?? 'legacy',
          },
        },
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
            organisationId: service.organisationId ?? 'legacy',
            projectId: service.projectId ?? 'default',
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
        const outcome = await repository(models).recordAutomation(
          existing,
          {
            ...event(action, 'automation', { timestamp: sample.at }),
            eventId: sample.id,
          },
          'monitoring',
        )
        if (outcome === 'RETRYABLE_CONFLICT') continue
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
        'projectId version status priority createdAt firstResponseAt resolvedAt incidentNumber assignedTo reportedBy activity.eventId activity.action activity.timestamp notifiedVersion',
      )
    const admins = await users
      .find({ isActive: true, role: 'ADMIN', selfService: { $ne: true } })
      .select('_id')
    const workspaces = await projects(connection)
      .find({
        slug: { $in: [...new Set(batch.map((i) => i.projectId ?? 'default'))] },
      })
      .toArray()
    const tenants = await organisations(connection)
      .find({
        archived: false,
        slug: { $in: workspaces.map((p) => p.organisationId || 'legacy') },
      })
      .toArray()
    for (const item of batch) {
      const project = workspaces.find((p) => p.slug === item.projectId)
      const org = parent(item.projectId ?? 'default')
      const tenant = org ? tenants.find((o) => o.slug === org) : undefined
      const team = tenant?.members.filter(
        (m) => m.status === 'Active' && roleIn(m, local(item.projectId!)),
      )
      if (project?.archived || (org && (!team || !project))) {
        cursor = item._id
        continue
      }
      for (const clock of sla(item)) {
        if (!['AT_RISK', 'BREACHED'].includes(clock.state)) continue
        const key = clock.target + '_' + clock.state
        if (item.activity.some((a) => a.eventId === key)) continue
        await repository(models).recordAutomation(
          item,
          {
            ...event(key, 'automation'),
            eventId: key,
          },
          'sla',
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
          ...(team
            ? team
                .filter((m) => {
                  const role = roleIn(m, local(item.projectId!))
                  return (
                    role === 'ADMIN' ||
                    (role === 'REVIEWER' && entry.action === 'RESOLVED')
                  )
                })
                .map((m) => m.id)
            : admins.map((a) => String(a._id))),
          String(item.assignedTo ?? ''),
          String(item.reportedBy ?? ''),
        ])
        for (const user of recipients) {
          if (
            !user ||
            (team
              ? !team.some((m) => m.id === user)
              : project &&
                project.slug !== 'default' &&
                !admins.some((a) => String(a._id) === user) &&
                !project.members.some((m) => m.id === user))
          )
            continue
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
                organisationId: org ?? 'legacy',
                projectId: item.projectId ?? 'default',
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
    getHistory,
    updateSettings,
    changeSchedule,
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
