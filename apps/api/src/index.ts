import helmet from 'helmet'
import cors from 'cors'
import { randomUUID } from 'node:crypto'
import { liveness } from './routes/health.ts'
import express from 'express'
import pino from 'pino'
import { createApp } from './app.ts'
import { ConfigurationError, readConfig } from './config/env.ts'
import { databaseReady, openDatabase } from './database/mongoose.ts'
import { phase2Routes } from './modules/phase2.ts'

// Never serialize driver messages, stack traces, URIs or duplicate key values.
const types = new Set([
  'MongoServerError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongooseServerSelectionError',
  'MongooseError',
  'MongoParseError',
  'MongoInvalidArgumentError',
  'MongoAuthenticationError',
  'MongoOperationTimeoutError',
  'TypeError',
  'RangeError',
  'SyntaxError',
])
const reasons = new Map<string | number, string>([
  [13, 'not-authorized'],
  [18, 'authentication'],
  [8000, 'atlas-error'],
  [85, 'index-options-conflict'],
  [86, 'index-key-conflict'],
  [11000, 'duplicate-key'],
  [50, 'timeout'],
  [26, 'namespace-missing'],
  [48, 'namespace-exists'],
  ['ENOTFOUND', 'dns'],
  ['EAI_AGAIN', 'dns'],
  ['ECONNREFUSED', 'connection-refused'],
  ['ECONNRESET', 'connection-reset'],
  ['ETIMEDOUT', 'timeout'],
  ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls-hostname'],
  ['CERT_HAS_EXPIRED', 'tls-expired'],
  ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'tls-chain'],
])
function report(
  stage: string,
  error: unknown,
  state: number | undefined,
  started: number,
  failure = 'initialization-failed',
) {
  const presence = Object.fromEntries(
    ['NODE_ENV', 'MONGODB_URI', 'JWT_SECRET', 'CORS_ORIGIN'].map((name) => [
      name,
      Boolean(process.env[name]),
    ]),
  )
  const details = {
    event:
      stage === 'readiness'
        ? 'api.readiness.failure'
        : 'api.initialization.failure',
    stage,
    state: state ?? 'unopened',
    durationMs: Math.round(performance.now() - started),
    presence,
    failure,
  }
  if (error instanceof ConfigurationError) {
    console.error(
      JSON.stringify({
        ...details,
        message: 'Invalid or missing environment configuration',
        type: 'ConfigurationError',
        fields: error.fields,
      }),
    )
    return
  }
  const type =
    error instanceof Error && types.has(error.name) ? error.name : 'Error'
  let cause = error
  for (let depth = 0; depth < 5 && cause instanceof Error; depth++) {
    const code = 'code' in cause ? cause.code : undefined
    if (
      typeof code === 'number' ||
      (typeof code === 'string' && reasons.has(code))
    ) {
      console.error(
        JSON.stringify({
          ...details,
          type,
          code,
          message: reasons.get(code) ?? 'driver-error',
        }),
      )
      return
    }
    // Mongoose keeps individual server errors inside the topology description.
    const topology = 'reason' in cause ? cause.reason : undefined
    const servers =
      topology && typeof topology === 'object' && 'servers' in topology
        ? topology.servers
        : undefined
    const nested: unknown =
      servers instanceof Map
        ? Array.from(servers.values()).find(
            (server) => server?.error instanceof Error,
          )?.error
        : undefined
    cause = nested ?? cause.cause
  }
  console.error(
    JSON.stringify({
      ...details,
      type: error === undefined ? 'Unavailable' : type,
      message:
        failure === 'initialization-failed' ? 'Startup stage failed' : failure,
    }),
  )
}

async function initialize() {
  let started = performance.now()
  let stage = 'configuration'
  let database: ReturnType<typeof openDatabase> | undefined
  try {
    const config = readConfig(process.env)
    const logger = pino({ level: config.LOG_LEVEL })
    started = performance.now()
    stage = 'mongodb-open'
    const connection = openDatabase(
      config.MONGODB_URI,
      config.NODE_ENV === 'production',
    )
    database = connection
    connection.on('error', (error) => {
      if (stage === 'running')
        report(
          'mongodb-connection',
          error,
          connection.readyState,
          started,
          'driver-error',
        )
    })
    stage = 'mongodb-connect'
    await connection.asPromise()
    started = performance.now()
    stage = 'mongodb-native'
    if (!connection.db) throw new Error('Missing native database')
    stage = 'models'
    const modules = await phase2Routes(
      connection,
      config,
      undefined,
      (value) => {
        stage = value
      },
    )
    stage = 'express'
    const handler = createApp({
      config,
      logger,
      isReady: () => {
        const pingStart = performance.now()
        return databaseReady(connection, (error, reason) =>
          report('readiness', error, connection.readyState, pingStart, reason),
        )
      },
      modules,
    })
    stage = 'running'
    return handler
  } catch (error) {
    report(stage, error, database?.readyState, started)
    try {
      await database?.destroy()
    } catch (cleanupError) {
      report('mongodb-cleanup', cleanupError, database?.readyState, started)
    }
    throw error
  }
}

// Concurrent requests share one initialization and pool per warm instance.
let ready: ReturnType<typeof initialize> | undefined
const app = express()
app.disable('x-powered-by')
// Liveness only describes this process. Never send readiness or login through this route.
app.get('/api/health', helmet(), (req, res, next) => {
  res.set('X-Request-Id', randomUUID())
  const environment = process.env.NODE_ENV
  const origin = process.env.CORS_ORIGIN
  const allowed =
    origin &&
    /^https?:\/\//.test(origin) &&
    URL.canParse(origin) &&
    new URL(origin).origin === origin
  cors({ origin: allowed ? origin : false })(req, res, () =>
    liveness(
      environment === 'production' || environment === 'test'
        ? environment
        : 'development',
    )(req, res, next),
  )
})
app.use(async (req, res, next) => {
  const started = performance.now()
  ready ??= initialize().catch((error) => {
    ready = undefined
    throw error
  })
  const handler = await ready.catch(() => undefined)
  res.set(
    'Server-Timing',
    'initialization;dur=' + Math.round(performance.now() - started),
  )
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
