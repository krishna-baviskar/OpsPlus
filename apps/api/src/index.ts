import express from 'express'
import pino from 'pino'
import { createApp } from './app.ts'
import { readConfig } from './config/env.ts'
import { databaseReady, openDatabase } from './database/mongoose.ts'
import { phase2Routes } from './modules/phase2.ts'

async function initialize() {
  const config = readConfig(process.env)
  const logger = pino({ level: config.LOG_LEVEL })
  const database = openDatabase(
    config.MONGODB_URI,
    config.NODE_ENV === 'production',
  )
  database.on('error', () => logger.error('MongoDB connection error'))
  try {
    await database.asPromise()
    return createApp({
      config,
      logger,
      isReady: () => databaseReady(database),
      modules: await phase2Routes(database, config),
    })
  } catch (error) {
    await database.destroy()
    throw error
  }
}

// Concurrent requests share one initialization and pool per warm instance.
let ready: ReturnType<typeof initialize> | undefined
const app = express()
app.disable('x-powered-by')
app.use(async (req, res, next) => {
  ready ??= initialize().catch((error) => {
    ready = undefined
    throw error
  })
  const handler = await ready.catch(() => undefined)
  if (!handler) {
    res
      .set('Cache-Control', 'no-store')
      .status(503)
      .json({ error: 'API unavailable' })
    return
  }
  handler(req, res, next)
})

export default app
