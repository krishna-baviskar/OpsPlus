import { Router } from 'express'
import { parse, send } from '../../middleware/api.ts'
import { objectId, type Actor, type auth } from '../auth/auth.ts'
import {
  assignment,
  listing,
  note,
  transition,
  verification,
} from './inputs.ts'
import type { IncidentService } from './service.ts'

export function incidentRoutes(
  service: IncidentService,
  authenticate: ReturnType<typeof auth>['authenticate'],
) {
  const router = Router()
  router.use(async (request, response, next) => {
    response.locals.actor = await authenticate(request)
    next()
  })
  const actor = (locals: Record<string, unknown>) => locals.actor as Actor

  router.get('/dashboard', async (_request, response) =>
    send(response, await service.dashboard()),
  )
  router.get('/stats', async (_request, response) =>
    send(response, await service.stats()),
  )
  router.get('/', async (request, response) =>
    send(response, await service.list(parse(listing, request.query))),
  )
  router.post('/', async (request, response) =>
    send(
      response,
      await service.create(actor(response.locals), request.body),
      201,
    ),
  )
  router.get('/:id', async (request, response) =>
    send(
      response,
      await service.detail(
        parse(objectId, request.params.id),
        actor(response.locals),
      ),
    ),
  )
  router.get('/:id/activity', async (request, response) =>
    send(
      response,
      await service.activity(
        actor(response.locals),
        parse(objectId, request.params.id),
      ),
    ),
  )
  router.patch('/:id/assignment', async (request, response) =>
    send(
      response,
      await service.assign(
        actor(response.locals),
        parse(objectId, request.params.id),
        parse(assignment, request.body),
      ),
    ),
  )
  router.post('/:id/notes', async (request, response) =>
    send(
      response,
      await service.addNote(
        actor(response.locals),
        parse(objectId, request.params.id),
        parse(note, request.body),
      ),
    ),
  )
  router.post('/:id/transitions', async (request, response) =>
    send(
      response,
      await service.changeStatus(
        actor(response.locals),
        parse(objectId, request.params.id),
        parse(transition, request.body),
      ),
    ),
  )
  router.post('/:id/verification', async (request, response) =>
    send(
      response,
      await service.verify(
        actor(response.locals),
        parse(objectId, request.params.id),
        parse(verification, request.body),
      ),
    ),
  )
  return router
}
