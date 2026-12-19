import { Router } from 'express'
import { Types } from 'mongoose'
import { ApiError, parse, send } from '../../middleware/api.ts'
import { objectId, permit, type auth, type Actor } from '../auth/auth.ts'
import { settings, sla, targets } from './policy.ts'
import type { Engine } from './engine.ts'

export function monitoringRoutes(
  e: Engine,
  authenticate: ReturnType<typeof auth>['authenticate'],
) {
  const router = Router()
  const base = '/monitoring/services'
  const id = (value: unknown) => new Types.ObjectId(parse(objectId, value))
  router.use(
    [
      '/monitoring',
      '/slas',
      '/notifications',
      '/automation',
      '/incidents/:id/sla',
    ],
    async (req, res, next) => {
      const actor: Actor = await authenticate(req)
      res.locals.user = actor.id
      if (
        req.method !== 'GET' &&
        req.baseUrl.toLowerCase().endsWith('/monitoring')
      )
        permit(actor, 'ADMIN')
      next()
    },
  )
  const missing = () => new ApiError(404, 'MISSING', 'Record unavailable.')
  router.get([base, '/monitoring/overview'], async (_, res) =>
    send(
      res,
      await e.services
        .find({}, { projection: { lease: 0, pending: 0 } })
        .sort({ name: 1 })
        .limit(100)
        .toArray(),
    ),
  )
  router.post(base, async (req, res) => {
    const input = parse(settings, req.body)
    if ((await e.services.countDocuments()) >= 100)
      throw new ApiError(409, 'LIMIT', 'Service limit reached.')
    try {
      send(
        res,
        await e.services.insertOne({
          ...input,
          enabled: true,
          createdBy: res.locals.user,
          createdAt: new Date(),
          next: new Date(),
          health: 'UNKNOWN',
          failures: 0,
          successes: 0,
        }),
        201,
      )
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000)
        throw new ApiError(409, 'DUPLICATE', 'Endpoint already monitored.')
      throw error
    }
  })
  router.get(base + '/:id', async (req, res) => {
    const service = await e.services.findOne(
      { _id: id(req.params.id) },
      { projection: { lease: 0, pending: 0 } },
    )
    if (!service) throw missing()
    send(res, service)
  })
  router.get(base + '/:id/history', async (req, res) => {
    const serviceId = id(req.params.id).toString()
    const days = req.query.days === '7' ? 7 : req.query.days === '30' ? 30 : 1
    const filter = {
      serviceId,
      at: { $gte: new Date(Date.now() - days * 86400000) },
    }
    const [metrics] = await e.history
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
    send(res, {
      metrics,
      checks: await e.history
        .find({ serviceId })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
      incidents: await e.incidents
        .find({ monitorId: serviceId })
        .select('incidentNumber status')
        .sort({ createdAt: -1 })
        .limit(10),
    })
  })
  router.patch(base + '/:id', async (req, res) => {
    const changes = parse(
      settings
        .pick({
          failureThreshold: true,
          recoveryThreshold: true,
          timeoutMs: true,
          intervalSeconds: true,
          expectedStatusCodes: true,
          ownerGroup: true,
          critical: true,
        })
        .partial(),
      req.body,
    )
    const result = await e.services.updateOne(
      {
        _id: id(req.params.id),
        pending: { $exists: false },
        lease: { $exists: false },
      },
      {
        $set: {
          ...Object.fromEntries(
            Object.entries(changes).filter(([field]) =>
              Object.hasOwn(req.body, field),
            ),
          ),
          updatedBy: res.locals.user,
          updatedAt: new Date(),
        },
      },
    )
    if (!result.matchedCount)
      throw new ApiError(
        409,
        'BUSY',
        'Check in progress or service unavailable.',
      )
    send(res, result)
  })
  for (const action of ['check', 'enable', 'disable']) {
    router.post(base + '/:id/' + action, async (req, res) => {
      const manual = action === 'check'
      const result = await e.services.updateOne(
        {
          _id: id(req.params.id),
          enabled: action !== 'enable',
          ...(manual
            ? {
                $or: [
                  { manualAt: { $exists: false } },
                  { manualAt: { $lt: new Date(Date.now() - 30000) } },
                ],
                lease: { $exists: false },
                pending: { $exists: false },
              }
            : {}),
        },
        {
          $set: manual
            ? { next: new Date(), manualAt: new Date() }
            : {
                enabled: action === 'enable',
                next: new Date(),
                updatedBy: res.locals.user,
                updatedAt: new Date(),
              },
          ...(!manual ? { $unset: { lease: '', until: '' } as const } : {}),
        },
      )
      if (!result.matchedCount)
        throw new ApiError(
          409,
          'BUSY',
          'Check already requested, disabled or unavailable.',
        )
      send(res, result)
    })
  }
  router.get('/monitoring/worker-status', async (_, res) =>
    send(res, { latest: await e.heartbeat.findOne({}, { sort: { at: -1 } }) }),
  )
  router.get('/automation/rules', (_, res) =>
    send(res, [
      'Explicit service owner group takes precedence',
      'API → Backend',
      'Website → Web operations',
      'Critical production → P1',
      'Production → P2',
      'Staging → P3',
      'Development → P4',
    ]),
  )
  router.get('/slas/policies', (_, res) => send(res, targets))
  router.get(
    ['/slas/incidents', '/slas/overview', '/incidents/:id/sla'],
    async (req, res) => {
      const rows = await e.incidents
        .find(
          req.params.id
            ? { _id: id(req.params.id) }
            : { status: { $nin: ['CLOSED', 'CANCELED'] } },
        )
        .select(
          'incidentNumber priority createdAt resolvedAt firstResponseAt status activity.action activity.timestamp',
        )
        .sort({ createdAt: 1 })
        .limit(100)
      if (req.params.id && !rows.length) throw missing()
      send(
        res,
        rows.map((i) => ({
          _id: i._id,
          incidentNumber: i.incidentNumber,
          status: i.status,
          priority: i.priority,
          clocks: sla(i),
        })),
      )
    },
  )
  router.get('/notifications', async (_, res) =>
    send(
      res,
      await e.notices
        .find({ user: res.locals.user })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
    ),
  )
  router.get('/notifications/unread-count', async (_, res) =>
    send(res, {
      count: await e.notices.countDocuments({
        user: res.locals.user,
        read: false,
      }),
    }),
  )
  router.patch('/notifications/:id/read', async (req, res) => {
    const result = await e.notices.updateOne(
      { user: res.locals.user, _id: id(req.params.id) },
      { $set: { read: true } },
    )
    if (!result.matchedCount) throw missing()
    send(res, result)
  })
  router.post('/notifications/read-all', async (_, res) =>
    send(
      res,
      await e.notices.updateMany(
        { user: res.locals.user, read: false },
        { $set: { read: true } },
      ),
    ),
  )
  return router
}
