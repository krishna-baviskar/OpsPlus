import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import pino from 'pino'
import { openDatabase } from '../database/mongoose.ts'
import { readConfig } from '../config/env.ts'
import { userModel } from '../modules/auth/user.ts'
import { incidentModels } from '../modules/incidents/model.ts'
import { engine } from '../modules/monitoring/engine.ts'

const worker = randomUUID()
const log = pino().child({ worker })
const shutdown = new AbortController()
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    stopping = true
    shutdown.abort()
  })
async function main() {
  const connection = openDatabase(readConfig(process.env).MONGODB_URI)
  try {
    await connection.asPromise()
    const models = incidentModels(connection)
    await models.incidents.init()
    await models.counters.updateOne(
      { _id: 'incidents' },
      { $setOnInsert: { sequence: 0 } },
      { upsert: true },
    )
    const jobs = engine(connection, models, userModel(connection))
    await jobs.init()
    log.info('Worker started')
    let failures = 0
    while (!stopping) {
      const started = performance.now()
      try {
        await jobs.heartbeat.updateOne(
          { worker },
          { $set: { at: new Date() } },
          { upsert: true },
        )
        await jobs.drain()
        if (!stopping && (await jobs.check()))
          log.info(
            { durationMs: Math.round(performance.now() - started) },
            'Check committed',
          )
        await jobs.drain()
        if (!stopping) await jobs.reconcile()
        if (failures) log.info({ failures }, 'Worker recovered')
        failures = 0
      } catch {
        failures++
        log.warn({ failures }, 'Worker cycle interrupted, retrying')
      }
      const interval = failures
        ? Math.min(30000, 1000 * 2 ** Math.min(failures, 5)) +
          Math.floor(Math.random() * 500)
        : 2000
      try {
        await delay(interval, undefined, { signal: shutdown.signal })
      } catch (error) {
        if (!stopping) throw error
      }
    }
  } finally {
    await connection.destroy()
  }
}
main().catch(() => {
  log.error('Worker startup failed')
  process.exitCode = 1
})
