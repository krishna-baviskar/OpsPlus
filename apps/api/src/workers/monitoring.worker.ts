import { processLink } from '../modules/github/operations.ts'
import { syncPage } from '../modules/github/sync.ts'
import { initGithub } from '../modules/github/app.ts'
import { incidentService } from '../modules/incidents/service.ts'
import { randomUUID } from 'node:crypto'
import { runWorkerLoop } from './retry-loop.ts'
import pino from 'pino'
import { openDatabase } from '../database/mongoose.ts'
import { readConfig } from '../config/env.ts'
import { userModel } from '../modules/auth/user.ts'
import { incidentModels } from '../modules/incidents/model.ts'
import { engine } from '../modules/monitoring/engine.ts'

const worker = randomUUID()
const log = pino().child({ worker })
const shutdown = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => shutdown.abort())
async function main() {
  const config = readConfig(process.env)
  const connection = openDatabase(
    config.MONGODB_URI,
    config.NODE_ENV === 'production',
  )
  try {
    await connection.asPromise()
    const models = incidentModels(connection)
    const users = userModel(connection)
    const jobs = engine(connection, models, users)
    const service = incidentService(models, users)
    if (config.GITHUB_APP_ID) await initGithub(connection)
    let sync: Promise<void> | undefined
    await jobs.init()
    log.info('Worker started')
    await runWorkerLoop({
      signal: shutdown.signal,
      onFailure: (failures) =>
        log.warn({ failures }, 'Worker cycle interrupted, retrying'),
      onRecovery: (failures) => log.info({ failures }, 'Worker recovered'),
      cycle: async () => {
        if (config.GITHUB_APP_ID && !sync && !shutdown.signal.aborted)
          sync = Promise.allSettled([
            syncPage(connection, config, service),
            processLink(connection, config),
          ])
            .then((results) => {
              if (results.some((v) => v.status === 'rejected'))
                throw new Error('GitHub operation failed')
            })
            .then(() => {})
            .catch(() => {
              log.warn('GitHub worker cycle interrupted')
            })
            .finally(() => {
              sync = undefined
            })
        const started = performance.now()
        await jobs.heartbeat.updateOne(
          { worker },
          { $set: { at: new Date() } },
          { upsert: true },
        )
        await jobs.drain()
        if (!shutdown.signal.aborted && (await jobs.check()))
          log.info(
            { durationMs: Math.round(performance.now() - started) },
            'Check committed',
          )
        await jobs.drain()
        if (!shutdown.signal.aborted) await jobs.reconcile()
      },
    })
    await sync
  } finally {
    await connection.destroy()
  }
}
main().catch(() => {
  log.error('Worker startup failed')
  process.exitCode = 1
})
