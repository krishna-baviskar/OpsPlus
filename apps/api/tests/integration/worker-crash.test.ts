import { once } from 'node:events'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { isolatedUri } from '../fixtures/isolated-uri.ts'
import { openDatabase } from '../../src/database/mongoose.ts'
import { incidentModels } from '../../src/modules/incidents/model.ts'
import { userModel } from '../../src/modules/auth/user.ts'
import { engine } from '../../src/modules/monitoring/engine.ts'

it('recovers one persisted sample through two abrupt worker exits', async () => {
  const uri = new URL(isolatedUri())
  const name = 'opsplus_test_crash_' + randomUUID().replaceAll('-', '')
  uri.pathname = '/' + name
  const db = await openDatabase(uri.href).asPromise()
  const models = incidentModels(db)
  const jobs = engine(db, models, userModel(db))
  async function run(mode: 'pending' | 'before-ack' | 'recover') {
    const child = fork(
      fileURLToPath(
        new URL('../fixtures/monitoring-child.ts', import.meta.url),
      ),
      [mode],
      {
        env: { ...process.env, OPSPLUS_WORKER_FIXTURE_URI: uri.href },
        execArgv: [],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      },
    )
    const exited = once(child, 'exit')
    const checkpoint = once(child, 'message')
    const timeout = setTimeout(() => child.kill('SIGKILL'), 8000)
    try {
      if (mode === 'recover') expect((await exited)[0]).toBe(0)
      else {
        expect((await Promise.race([checkpoint, exited]))[0]).toBe('checkpoint')
        expect(child.kill('SIGKILL')).toBe(true)
        expect((await exited)[0]).not.toBe(0)
      }
    } finally {
      clearTimeout(timeout)
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGKILL')
      await exited
    }
  }
  try {
    await jobs.init()
    const { insertedId } = await jobs.services.insertOne({
      name: 'Crash fixture',
      endpointUrl: 'https://fixture.example.test/',
      description: '',
      environment: 'Production',
      critical: false,
      serviceType: 'API',
      intervalSeconds: 60,
      timeoutMs: 5000,
      failureThreshold: 1,
      recoveryThreshold: 1,
      expectedStatusCodes: [200],
      enabled: true,
      health: 'DOWN',
      failures: 1,
      successes: 0,
      createdAt: new Date(),
      createdBy: 'fixture',
      next: new Date(0),
    })
    const record = await models.incidents.create({
      incidentNumber: 'OPS-000001',
      source: 'MONITORING',
      monitorId: String(insertedId),
      shortDescription: 'Offline',
      description: 'Fixture',
      serviceName: 'Crash fixture',
      category: 'Infrastructure',
      environment: 'Production',
      impact: 1,
      urgency: 2,
      priority: 'P2',
      status: 'NEW',
    })
    await run('pending')
    const pending = (await jobs.services.findOne({ _id: insertedId }))?.pending
    expect(pending?.id).toBeTruthy()
    expect((await models.incidents.findById(record._id))?.version).toBe(0)
    await run('before-ack')
    expect(
      (await jobs.services.findOne({ _id: insertedId }))?.pending?.id,
    ).toBe(pending?.id)
    expect((await models.incidents.findById(record._id))?.version).toBe(1)
    await run('recover')
    expect(
      (await jobs.services.findOne({ _id: insertedId }))?.pending,
    ).toBeUndefined()
    expect(await jobs.history.countDocuments({ id: pending?.id })).toBe(1)
    const final = await models.incidents
      .findById(record._id)
      .select('+activity')
      .orFail()
    expect(final.version).toBe(1)
    expect(final.activity).toMatchObject([
      { eventId: pending?.id, action: 'SERVICE_RECOVERED' },
    ])
  } finally {
    if (db.name === name && db.db)
      for (const collection of await db.db.collections())
        await collection.drop()
    await db.destroy()
  }
}, 30000)
