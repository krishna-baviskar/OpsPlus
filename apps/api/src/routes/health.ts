import { Router } from 'express'

export function healthRoutes(
  isReady: () => boolean | Promise<boolean>,
  environment: string,
) {
  const router = Router()
  const service = 'opsplus-api'
  router.get('/health', (_request, response) => {
    response
      .set('Cache-Control', 'no-store')
      .json({ success: true, service, status: 'ok', environment })
  })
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
