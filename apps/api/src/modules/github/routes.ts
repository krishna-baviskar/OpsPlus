import { createHmac, timingSafeEqual } from 'node:crypto'
import { raw, Router } from 'express'
import { z } from 'zod'
import { ApiError, parse, send } from '../../middleware/api.ts'
import { bounded } from '../incidents/inputs.ts'
import { githubSeverity } from '../incidents/policy.ts'
import type { IncidentService } from '../incidents/service.ts'

const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const label = z.object({ name: bounded(64) })
const issueEvent = z.object({
  action: bounded(64),
  repository: z.object({ id: positiveId, full_name: bounded(200) }),
  issue: z.object({
    id: positiveId,
    number: positiveId,
    title: bounded(256),
    body: z.string().max(65536).nullable(),
    html_url: z.url({ protocol: /^https$/ }).max(500),
    user: z.object({ login: bounded(100) }),
    labels: z.array(label).max(100),
    pull_request: z.unknown().optional(),
  }),
  label: label.optional(),
})

export function verifySignature(
  bytes: Buffer,
  header: string | undefined,
  secret: string,
) {
  if (!header || !/^sha256=[0-9a-fA-F]{64}$/.test(header)) return false
  const expected = createHmac('sha256', secret).update(bytes).digest()
  const actual = Buffer.from(header.slice(7), 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function githubRoutes(
  service: IncidentService,
  secret: string,
  repositoryIds: number[],
  route?: (
    event: string,
    data: unknown,
    deliveryId: string,
  ) => Promise<{ outcome: string; incidentId?: string } | undefined>,
) {
  const allowed = new Set(repositoryIds)
  const router = Router()
  router.post(
    '/',
    (request, _response, next) => {
      if (!request.is('application/json')) {
        throw new ApiError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Send an application/json webhook.',
        )
      }
      next()
    },
    raw({ type: 'application/json', limit: '256kb', inflate: false }),
    async (request, response) => {
      if (
        !Buffer.isBuffer(request.body) ||
        !verifySignature(
          request.body,
          request.get('X-Hub-Signature-256'),
          secret,
        )
      ) {
        throw new ApiError(
          401,
          'INVALID_WEBHOOK_SIGNATURE',
          'Webhook signature verification failed.',
        )
      }
      const event = parse(
        z.string().regex(/^[a-z_]{1,64}$/),
        request.get('X-GitHub-Event'),
      )
      const deliveryId = parse(z.uuid(), request.get('X-GitHub-Delivery'))
      let data: unknown
      try {
        data = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(request.body),
        )
      } catch {
        throw new ApiError(
          400,
          'INVALID_WEBHOOK_JSON',
          'Webhook body must contain valid UTF-8 JSON.',
        )
      }
      parse(z.record(z.string(), z.unknown()), data)
      if (event === 'ping')
        return send(response, { outcome: 'pong', deliveryId })
      const routed = await route?.(event, data, deliveryId)
      if (routed)
        return send(
          response,
          { ...routed, deliveryId },
          routed.outcome === 'created' ? 201 : 200,
        )
      if (event !== 'issues')
        return send(response, {
          outcome: 'ignored',
          reason: 'event',
          deliveryId,
        })
      const { action } = parse(z.object({ action: bounded(64) }), data)
      if (action !== 'opened' && action !== 'labeled') {
        return send(response, {
          outcome: 'ignored',
          reason: 'action',
          deliveryId,
        })
      }

      const { issue, repository, label: addedLabel } = parse(issueEvent, data)
      if (!allowed.has(repository.id))
        throw new ApiError(
          403,
          'REPOSITORY_NOT_ALLOWED',
          'Repository is not authorised.',
        )
      const labels = issue.labels.map((item) => item.name.toLowerCase())
      if (
        issue.pull_request !== undefined ||
        !labels.includes('bug') ||
        (action === 'labeled' && addedLabel?.name.toLowerCase() !== 'bug')
      ) {
        return send(response, {
          outcome: 'ignored',
          reason: 'eligibility',
          deliveryId,
        })
      }
      const impact = githubSeverity(labels)
      const input = {
        shortDescription: issue.title.slice(0, 200),
        description:
          issue.body?.trim().slice(0, 10000) ||
          'GitHub issue has no description.',
        category: 'Application',
        serviceName: repository.full_name.slice(0, 100),
        environment: 'Other',
        impact,
        urgency: impact,
        tags: [...new Set(labels)].slice(0, 30),
      }
      const result = await service.createFromGithub(input, {
        repositoryId: repository.id,
        repositoryFullName: repository.full_name,
        issueId: issue.id,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        issueAuthor: issue.user.login,
        deliveryId,
      })
      send(
        response,
        {
          deliveryId,
          outcome: result.created ? 'created' : 'existing',
          incidentId: result.incident._id,
          incidentNumber: result.incident.incidentNumber,
        },
        result.created ? 201 : 200,
      )
    },
  )
  return router
}
