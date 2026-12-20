import { Router, type RequestHandler } from 'express'

const service = 'opsplus-api'

export function liveness(environment: string): RequestHandler {
  return (_request, response) => {
    response
      .set('Cache-Control', 'no-store')
      .json({ success: true, service, status: 'ok', environment })
  }
}

export function healthRoutes(
  isReady: () => boolean | Promise<boolean>,
  environment: string,
) {
  const router = Router()
  router.get('/health', liveness(environment))
  router.get('/ready', async (_request, response) => {
    const ready = await isReady()
    response
      .status(ready ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({
        success: ready,
        service,
        status: ready ? 'ready' : 'unavailable',
        database: ready ? 'connected' : 'unavailable',
      })
  })
  return router
}
