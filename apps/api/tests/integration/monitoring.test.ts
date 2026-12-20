import { it, expect, vi } from 'vitest'
import { Types } from 'mongoose'
import express from 'express'
import request from 'supertest'
import { monitoringRoutes } from '../../src/modules/monitoring/routes.ts'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../../src/database/mongoose.ts'
import { isolatedUri } from '../fixtures/isolated-uri.ts'
import { engine } from '../../src/modules/monitoring/engine.ts'
import { incidentModels } from '../../src/modules/incidents/model.ts'
import { userModel } from '../../src/modules/auth/user.ts'
import { incidentService } from '../../src/modules/incidents/service.ts'
it('fences stale claims, recovers pending work and deduplicates outages and SLA alerts', async () => {
  const url = new URL(isolatedUri())
  const database = 'opsplus_test_worker_' + randomUUID().replaceAll('-', '')
  url.pathname = '/' + database
  const db = await openDatabase(url.href).asPromise()
  try {
    const models = incidentModels(db),
      users = userModel(db)
    await models.incidents.init()
    await models.counters.create({ _id: 'incidents', sequence: 0 })
    await users.create({
      name: 'Test',
      email: 'test@example.com',
      role: 'ADMIN',
      passwordHash: 'unused',
    })
    const jobs = engine(db, models, users)
    await jobs.init()
    const app = express()
    app.use(
      '/api',
      monitoringRoutes(jobs, async () => ({
        id: 'viewer',
        name: 'Viewer',
        role: 'VIEWER',
        email: 'viewer@example.com',
        isActive: true,
      })),
    )
    await request(app).get('/api/monitoring/services').expect(200)
    await request(app).post('/api/monitoring/services').expect(403)
    await request(app).patch('/api/monitoring/services/abc').expect(403)
    await request(app).post('/api/monitoring/services/abc/check').expect(403)
    await jobs.services.insertOne({
      name: 'Orders',
      endpointUrl: 'https://ops.example.com/',
      description: '',
      createdBy: 'test',
      createdAt: new Date(),
      intervalSeconds: 60,
      timeoutMs: 5000,
      environment: 'Production',
      critical: true,
      serviceType: 'API',
      ownerGroup: 'Orders',
      enabled: true,
      health: 'UNKNOWN',
      failures: 0,
      successes: 0,
      failureThreshold: 1,
      recoveryThreshold: 2,
      expectedStatusCodes: [200],
      next: new Date(),
    })
    const enabledService = (await jobs.services.findOne())!
    const scheduled = await jobs.changeSchedule(
      enabledService._id,
      'check',
      'admin',
    )
    expect(scheduled.matchedCount).toBe(1)
    const repeated = await jobs.changeSchedule(
      enabledService._id,
      'check',
      'admin',
    )
    expect(repeated.matchedCount).toBe(0)
    const manualAt = (await jobs.services.findOne({ _id: enabledService._id }))!
      .manualAt!
    const now = vi.spyOn(Date, 'now')
    try {
      now.mockReturnValue(+manualAt + 30000)
      expect(
        (await jobs.changeSchedule(enabledService._id, 'check', 'admin'))
          .matchedCount,
      ).toBe(0)
      now.mockReturnValue(+manualAt + 30001)
      expect(
        (await jobs.changeSchedule(enabledService._id, 'check', 'admin'))
          .matchedCount,
      ).toBe(1)
    } finally {
      now.mockRestore()
    }
    const fail = async () => ({
      kind: 'TIMEOUT',
      latencyMs: 100,
      ok: false,
      statusCode: undefined,
    })
    expect(
      await jobs.check(async () => {
        await jobs.services.updateOne({}, { $set: { until: new Date(0) } })
        return fail()
      }),
    ).toBe(false)
    expect(
      (await Promise.all([jobs.check(fail), jobs.check(fail)])).filter(Boolean),
    ).toHaveLength(1)
    const restart = engine(db, models, users)
    await Promise.all(Array.from({ length: 20 }, () => restart.drain()))
    expect(await jobs.history.countDocuments()).toBe(1)
    expect(await jobs.incidents.countDocuments()).toBe(1)
    const incident = await jobs.incidents.findOne().orFail()
    expect(incident.assignmentGroup).toBe('Orders')
    await jobs.incidents.collection.updateOne(
      { _id: incident._id },
      { $set: { createdAt: new Date(Date.now() - 7200000) } },
    )
    for (let i = 0; i < 4; i++) await jobs.reconcile()
    expect(await jobs.notices.countDocuments()).toBe(3)
    const originalNotices = await jobs.notices.find().sort({ key: 1 }).toArray()
    const notice = originalNotices[0]!
    const notification = '/api/notifications/' + notice._id
    await request(app)
      .patch(notification + '/read')
      .expect(404)
    await request(app).post('/api/notifications/read-all').expect(200)
    expect(await jobs.notices.find().sort({ key: 1 }).toArray()).toEqual(
      originalNotices,
    )
    const recipient = express()
    recipient.use(
      '/api',
      monitoringRoutes(jobs, async () => ({
        id: notice.user,
        name: 'Recipient',
        role: 'ADMIN',
        email: 'admin@example.com',
        isActive: true,
      })),
    )
    await Promise.all([
      request(recipient)
        .patch(notification + '/read')
        .expect(200),
      request(recipient).post('/api/notifications/read-all').expect(200),
    ])
    await jobs.incidents.updateOne(
      { _id: incident._id },
      { $unset: { notifiedVersion: '' } },
    )
    await restart.reconcile()
    expect(await jobs.notices.countDocuments()).toBe(3)
    expect(await jobs.notices.countDocuments({ read: true })).toBe(3)
    const notices = await jobs.notices.find().sort({ key: 1 }).toArray()
    expect(notices).toEqual(originalNotices.map((n) => ({ ...n, read: true })))
    const withSla = await models.incidents
      .findById(incident._id)
      .select('+activity')
      .orFail()
    expect(
      withSla.activity
        .filter((entry) => entry.action.endsWith('_BREACHED'))
        .map((entry) => entry.eventId)
        .sort(),
    ).toEqual(['Resolution_BREACHED', 'Response_BREACHED'])
    for (let i = 0; i < 2; i++) {
      await jobs.services.updateOne({}, { $set: { next: new Date() } })
      await jobs.check(async () => ({
        kind: 'SUCCESS',
        latencyMs: 10,
        ok: true,
        statusCode: 200,
      }))
      if (i === 1) {
        const update = models.incidents.updateOne.bind(models.incidents)
        const conflict = vi
          .spyOn(models.incidents, 'updateOne')
          .mockImplementationOnce(() =>
            update({ _id: new Types.ObjectId() }, { $inc: { version: 1 } }),
          )
        try {
          await jobs.drain()
          expect((await jobs.services.findOne())?.pending).toBeDefined()
        } finally {
          conflict.mockRestore()
        }
        const admin = await users.findOne({ role: 'ADMIN' }).orFail()
        const service = incidentService(models, users)
        const actor = {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role: 'ADMIN' as const,
          isActive: true,
        }
        const before = await models.incidents.findById(incident._id).orFail()
        // Interleave a genuine human note between the worker read and its fenced append.
        const humanWrite = vi
          .spyOn(models.incidents, 'updateOne')
          .mockImplementationOnce(
            (filter, change, options) =>
              service
                .addNote(actor, incident.id, {
                  expectedVersion: before.version,
                  text: 'Confirmed checkout recovery.',
                })
                .then(() => update(filter, change, options)) as ReturnType<
                typeof update
              >,
          )
        try {
          await restart.drain()
          expect((await jobs.services.findOne())?.pending).toBeDefined()
        } finally {
          humanWrite.mockRestore()
        }
        await restart.drain()
        const after = await models.incidents
          .findById(incident._id)
          .select('+activity')
          .orFail()
        expect(after.version).toBe(before.version + 2)
        expect(after.activity.slice(-2).map((entry) => entry.action)).toEqual([
          'WORK_NOTE_ADDED',
          'SERVICE_RECOVERED',
        ])
        expect((await jobs.services.findOne())?.pending).toBeUndefined()
        await restart.drain()
      } else await jobs.drain()
    }
    expect((await jobs.services.findOne())?.health).toBe('HEALTHY')
    expect((await jobs.incidents.findOne())?.status).toBe('NEW')
    expect(
      await jobs.incidents.countDocuments({
        'activity.action': 'SERVICE_RECOVERED',
      }),
    ).toBe(1)
    const current = await jobs.incidents
      .findById(incident._id)
      .select('+activity')
      .orFail()
    const recovery = current.activity.find(
      (entry) => entry.action === 'SERVICE_RECOVERED',
    )!
    const stored = (await jobs.services.findOne())!.last!
    const serviceId = (await jobs.services.findOne())!._id
    const replay = { ...stored, changed: true }
    // Replaying a committed event must acknowledge without appending a duplicate.
    await jobs.services.updateOne(
      { _id: serviceId },
      { $set: { pending: replay } },
    )
    await restart.drain()
    expect((await jobs.services.findOne())?.pending).toBeUndefined()
    expect(
      (
        await jobs.incidents.findById(incident._id).select('+activity')
      )?.activity.filter((a) => a.eventId === recovery.eventId),
    ).toHaveLength(1)
    // Replay the recovery ID so the history upsert remains idempotent.
    const pending = replay
    await jobs.incidents.updateOne(
      { _id: incident._id },
      {
        $set: {
          activity: Array.from({ length: 179 }, (_, i) => ({
            ...recovery,
            eventId: 'capacity-' + i,
          })),
        },
      },
    )
    await jobs.services.updateOne({ _id: serviceId }, { $set: { pending } })
    await restart.drain()
    expect((await jobs.services.findOne())?.pending).toBeUndefined()
    expect(
      (await jobs.incidents.findById(incident._id).select('+activity'))
        ?.activity,
    ).toHaveLength(179)
    await jobs.incidents.updateOne(
      { _id: incident._id },
      { $set: { activity: [] } },
    )
    await jobs.services.updateOne({ _id: serviceId }, { $set: { pending } })
    const update = models.incidents.updateOne.bind(models.incidents)
    const close = vi
      .spyOn(models.incidents, 'updateOne')
      .mockImplementationOnce(
        () =>
          update(
            { _id: incident._id },
            { $set: { status: 'CLOSED' }, $inc: { version: 1 } },
          ).then(() => ({ modifiedCount: 0 })) as ReturnType<typeof update>,
      )
    try {
      await restart.drain()
    } finally {
      close.mockRestore()
    }
    expect((await jobs.services.findOne())?.pending).toBeUndefined()
    expect(
      (await jobs.incidents.findById(incident._id).select('+activity'))
        ?.activity,
    ).toHaveLength(0)
    const template = await jobs.services.findOne({}, { projection: { _id: 0 } })
    if (!template) throw new Error('Missing service fixture')
    await jobs.services.updateMany({}, { $set: { enabled: false } })
    await jobs.services.insertMany(
      Array.from({ length: 12 }, (_, index) => ({
        ...template,
        endpointUrl: 'https://ops.example.com/' + index,
        next: new Date(0),
        failureThreshold: 3,
      })),
    )
    let running = 0,
      peak = 0
    const started = performance.now()
    async function processQueue() {
      const restarted = engine(db, models, users)
      while (
        await restarted.check(async () => {
          running++
          peak = Math.max(peak, running)
          await new Promise((resolve) => setTimeout(resolve, 30))
          running--
          return fail()
        })
      )
        await restarted.drain()
    }
    await Promise.all([processQueue(), processQueue()])
    expect(peak).toBe(2)
    expect(
      await jobs.services.countDocuments({ health: 'DEGRADED', failures: 1 }),
    ).toBe(12)
    expect(await jobs.history.countDocuments()).toBe(15)
    console.log('Worker benchmark', {
      checks: 12,
      peak,
      ms: Math.round(performance.now() - started),
    })
  } finally {
    if (db.name === database && db.db)
      for (const collection of await db.db.collections())
        await collection.drop()
    await db.destroy()
  }
}, 20000)
