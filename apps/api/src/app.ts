import { randomUUID } from 'node:crypto'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import type { Logger } from 'pino'
import type { Config } from './config/env.ts'
import { healthRoutes } from './routes/health.ts'

type Dependencies = {
  config: Pick<Config, 'CORS_ORIGIN' | 'NODE_ENV'>
  logger: Logger
  isReady: () => boolean | Promise<boolean>
}

export function createApp({ config, logger, isReady }: Dependencies) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use((request, response, next) => {
    const requestId = randomUUID()
    const started = performance.now()
    response.setHeader('X-Request-Id', requestId)
    response.on('finish', () => {
      logger.info(
        {
          requestId,
          method: request.method,
          statusCode: response.statusCode,
          durationMs: Math.round(performance.now() - started),
        },
        'HTTP request',
      )
    })
    next()
  })
  app.use(cors({ origin: config.CORS_ORIGIN }))
  app.use(express.json({ limit: '32kb' }))
  app.use('/api', healthRoutes(isReady, config.NODE_ENV))
  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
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
    const details =
      type === 'entity.parse.failed'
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
    if (details.status === 500) {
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
    })
  }
  app.use(handleError)
  return app
}
