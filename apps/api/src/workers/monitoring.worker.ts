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
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    stopping = true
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
    while (!stopping) {
      try {
        await jobs.heartbeat.updateOne(
          { worker },
          { $set: { at: new Date() } },
          { upsert: true },
        )
        await jobs.drain()
        if (await jobs.check()) log.info('Check committed')
        await jobs.drain()
        await jobs.reconcile()
      } catch {
        log.warn('Worker cycle interrupted, retrying')
      }
      await delay(2000)
    }
  } finally {
    await connection.destroy()
  }
}
main().catch(() => {
  log.error('Worker startup failed')
  process.exitCode = 1
})
