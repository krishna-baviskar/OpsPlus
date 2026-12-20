import { once } from 'node:events'
import { createServer } from 'node:http'
import pino from 'pino'
import { createApp } from './app.ts'
import { readConfig } from './config/env.ts'
import { databaseReady, openDatabase } from './database/mongoose.ts'
import { phase2Routes } from './modules/phase2.ts'

async function start() {
  const config = readConfig(process.env)
  const logger = pino({
    level: config.LOG_LEVEL,
    redact: ['password', 'uri', 'authorization', 'cookie'],
  })
  const database = openDatabase(
    config.MONGODB_URI,
    config.NODE_ENV === 'production',
  )
  database.on('connected', () => logger.info('MongoDB connected'))
  database.on('disconnected', () => logger.warn('MongoDB disconnected'))
  database.on('error', (error: Error) =>
    logger.error({ errorName: error.name }, 'MongoDB connection error'),
  )

  const server = createServer({
    headersTimeout: 10000,
    requestTimeout: 20000,
    keepAliveTimeout: 5000,
    connectionsCheckingInterval: 5000,
  })
  let stopping = false
  async function stop(signal: string) {
    if (stopping) return
    stopping = true
    logger.info({ signal }, 'Shutting down')
    const timeout = setTimeout(() => process.exit(1), 10_000)
    try {
      if (server.listening) {
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        )
      }
      await database.destroy()
    } catch {
      logger.error('Shutdown failed')
      process.exitCode = 1
    } finally {
      clearTimeout(timeout)
    }
  }

  process.once('SIGINT', () => void stop('SIGINT'))
  process.once('SIGTERM', () => void stop('SIGTERM'))
  try {
    await database.asPromise()
    if (stopping) return
    const modules = await phase2Routes(database, config)
    if (stopping) return
    server.on(
      'request',
      createApp({
        config,
        logger,
        isReady: () => databaseReady(database),
        modules,
      }),
    )
    const listening = once(server, 'listening')
    server.listen(config.PORT, config.HOST)
    await listening
    logger.info({ host: config.HOST, port: config.PORT }, 'API listening')
  } catch (error) {
    if (stopping) return
    logger.fatal(
      { errorName: error instanceof Error ? error.name : undefined },
      'Startup failed. Check MongoDB and the HTTP listener configuration.',
    )
    process.exitCode = 1
    await stop('startup failure')
  }
}

start().catch((error: Error) => {
  console.error(
    error.message.startsWith('Invalid environment variables:')
      ? error.message
      : 'Unexpected API startup error.',
  )
  process.exitCode = 1
})
