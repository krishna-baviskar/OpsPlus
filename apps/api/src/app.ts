import { context } from './modules/projects.ts'
import { randomUUID } from 'node:crypto'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import type { Logger } from 'pino'
import type { Config } from './config/env.ts'
import { healthRoutes } from './routes/health.ts'
import { ApiError } from './middleware/api.ts'
import type { phase2Routes } from './modules/phase2.ts'

type Dependencies = {
  config: Pick<Config, 'CORS_ORIGIN' | 'NODE_ENV'>
  logger: Logger
  isReady: () => boolean | Promise<boolean>
  modules?: Awaited<ReturnType<typeof phase2Routes>>
}

export function createApp({ config, logger, isReady, modules }: Dependencies) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use((request, response, next) => {
    const requestId = randomUUID()
    const started = performance.now()
    response.setHeader('X-Request-Id', requestId)
    response.setHeader('Cache-Control', 'no-store')
    response.on('finish', () => {
      logger.info(
        {
          requestId,
          method: request.method,
          route:
            typeof request.route?.path === 'string'
              ? request.route.path
              : 'unmatched',
          statusCode: response.statusCode,
          timings: response.locals.timings,
          oauth: response.locals.oauth,
          durationMs: Math.round(performance.now() - started),
        },
        'HTTP request',
      )
    })
    next()
  })
  app.use(cors({ origin: config.CORS_ORIGIN }))
  if (modules?.github) app.use('/api/webhooks/github', modules.github)
  app.use(express.json({ limit: '32kb', inflate: false }))
  app.use('/api', healthRoutes(isReady, config.NODE_ENV))
  if (modules?.auth) app.use('/api/auth', modules.auth)
  app.use('/api', (_, __, next) =>
    context.run({ ids: ['default', null], selected: 'default' }, next),
  )
  if (modules?.projects) app.use('/api', modules.projects)
  if (modules?.monitoring) app.use('/api', modules.monitoring)
  if (modules?.incidents) app.use('/api/incidents', modules.incidents)
  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
      ...(modules && { requestId: response.getHeader('X-Request-Id') }),
    })
  })

  const handleError: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    next,
  ) => {
    if (response.headersSent) return next(error)
    const type =
      typeof error === 'object' && error && 'type' in error
        ? error.type
        : undefined
    const databaseUnavailable =
      error instanceof Error &&
      (/^(Mongo(Network|ServerSelection|NotConnected|TopologyClosed|OperationTimeout)|MongooseServerSelection)/.test(
        error.name,
      ) ||
        (error.name === 'MongooseError' &&
          error.message.includes('before initial connection is complete')))
    const details =
      error instanceof ApiError
        ? error
        : databaseUnavailable
          ? {
              status: 503,
              code: 'DATABASE_UNAVAILABLE',
              message: 'Database temporarily unavailable.',
            }
          : type === 'encoding.unsupported'
            ? {
                status: 415,
                code: 'UNSUPPORTED_ENCODING',
                message: 'Unsupported content encoding.',
              }
            : type === 'entity.parse.failed'
              ? {
                  status: 400,
                  code: 'INVALID_JSON',
                  message: 'Request body must contain valid JSON.',
                }
              : type === 'entity.too.large'
                ? {
                    status: 413,
                    code: 'BODY_TOO_LARGE',
                    message: 'Request body exceeds the size limit.',
                  }
                : {
                    status: 500,
                    code: 'INTERNAL_ERROR',
                    message: 'An unexpected error occurred.',
                  }
    if (details.status === 429) response.setHeader('Retry-After', '60')
    if (
      details.status === 401 ||
      details.status === 403 ||
      details.status === 429
    )
      logger.warn(
        { requestId: response.getHeader('X-Request-Id'), code: details.code },
        'Access denied',
      )
    if (details.status >= 500) {
      logger.error(
        {
          requestId: response.getHeader('X-Request-Id'),
          errorName: error instanceof Error ? error.name : undefined,
        },
        'Unhandled request error',
      )
    }
    response.status(details.status).json({
      success: false,
      error: { code: details.code, message: details.message },
      ...(modules && { requestId: response.getHeader('X-Request-Id') }),
    })
  }
  app.use(handleError)
  return app
}
