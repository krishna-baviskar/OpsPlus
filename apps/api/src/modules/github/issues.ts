import { mappedPriority, policy, signal, rows } from './link.ts'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import type { Connection } from 'mongoose'
import { z } from 'zod'
import { parse, send, ApiError } from '../../middleware/api.ts'
import { permit } from '../auth/auth.ts'
import { missing, type Project } from '../projects.ts'
import { githubSeverity } from '../incidents/policy.ts'
import type { IncidentService } from '../incidents/service.ts'
import { numeric, repos, type Repository } from './app.ts'

const login = z.object({ login: z.string().max(150) })
const time = z.iso.datetime().transform((v) => new Date(v))
export const external = z.object({
  node_id: z.string().optional(),
  milestone: z
    .object({ number: numeric, title: z.string(), state: z.string() })
    .nullish(),
  id: numeric,
  number: numeric,
  title: z.string().trim().min(1).max(1024),
  body: z
    .string()
    .max(100000)
    .nullish()
    .transform((s) => s || ''),
  labels: z
    .array(z.object({ name: z.string().trim().min(1).max(100) }))
    .max(200)
    .transform((v) => v.map((x) => x.name.toLowerCase())),
  assignees: z
    .array(login)
    .default([])
    .transform((v) => v.map((x) => x.login)),
  user: login.nullable().transform((v) => v?.login || 'deleted'),
  state: z.enum(['open', 'closed']),
  created_at: time,
  updated_at: time,
  closed_at: time.nullish(),
})
export type Imported = z.infer<typeof external> & {
  repositoryId: number
  projectId: string
  name: string
  url: string
  synced: Date
  detached?: boolean
  incidentId?: string
  incidentNumber?: string
}
export const issues = (c: Connection) =>
  c.db!.collection<Imported>('githubIssues')
async function convert(
  c: Connection,
  service: IncidentService,
  p: Project,
  i: Imported,
  deliveryId: string,
) {
  if (i.incidentId) return { incidentId: i.incidentId, created: false }
  if (/<!-- opsplus:[a-f0-9-]{36} -->/.test(i.body))
    throw new ApiError(
      409,
      'RESERVED',
      'Pending publication requires reconciliation.',
    )
  const level =
    p.preferences.severity === 'auto'
      ? githubSeverity(i.labels)
      : Number(p.preferences.severity)
  const result = await service.createFromGithub(
    {
      shortDescription: i.title.slice(0, 200),
      description: i.body.slice(0, 10000) || 'GitHub issue has no description.',
      category: 'Application',
      serviceName: i.name.slice(0, 100),
      environment: 'Other',
      impact: level,
      urgency: level,
      tags: i.labels.slice(0, 30).map((v) => v.slice(0, 64)),
    },
    {
      repositoryId: i.repositoryId,
      repositoryFullName: i.name,
      issueId: i.id,
      issueNumber: i.number,
      issueUrl: i.url,
      issueAuthor: i.user,
      deliveryId,
    },
    p.slug,
  )
  const incidentId = String(result.incident._id)
  await issues(c).updateOne(
    { projectId: p.slug, id: i.id, repositoryId: i.repositoryId },
    { $set: { incidentId, incidentNumber: result.incident.incidentNumber } },
  )
  await signal(c, p.slug, i.repositoryId, i.id)
  return { incidentId, created: result.created }
}
export async function ingest(
  c: Connection,
  service: IncidentService,
  p: Project,
  r: Repository,
  value: unknown,
  deliveryId: string,
  source: 'initial' | 'manual' | 'automatic',
) {
  if (!value || typeof value !== 'object' || 'pull_request' in value) return
  const data = parse(external, value)
  const pref = p.preferences,
    table = issues(c)
  const identity = { repositoryId: r.id, id: data.id, projectId: p.slug }
  const previous = await table.findOne(identity)
  if (
    !previous &&
    source === 'initial' &&
    !(data.state === 'open' ? pref.open : pref.closed)
  )
    return
  if (!previous && source === 'automatic' && !pref.automatic) return
  if (previous && previous.updated_at > data.updated_at) return
  if (previous && source === 'automatic' && !pref.metadata && !pref.closure)
    return
  if (previous && !pref.closure) {
    data.state = previous.state
    data.closed_at = previous.closed_at
  }
  if (previous && !pref.metadata) {
    data.labels = previous.labels
    data.assignees = previous.assignees
    data.title = previous.title
    data.body = previous.body
  }
  const doc = {
    ...data,
    ...identity,
    organisationId: p.organisationId ?? 'legacy',
    name: r.name,
    url: 'https://github.com/' + r.name + '/issues/' + data.number,
    synced: new Date(),
  }
  // The conditional update never replaces an incident link. Retry a competing first insert by reading the winner.
  try {
    await table.updateOne(
      { ...identity, updated_at: { $lt: data.updated_at } },
      { $set: doc },
      { upsert: !previous },
    )
  } catch (e) {
    if (!(e instanceof Error && 'code' in e && e.code === 11000)) throw e
    await table.updateOne(
      { ...identity, updated_at: { $lt: data.updated_at } },
      { $set: doc },
    )
  }
  const current = await table.findOne(identity)
  if (!current || +current.updated_at !== +data.updated_at) return
  if (current.incidentId) {
    if (!previous || +previous.updated_at !== +current.updated_at)
      await signal(c, p.slug, r.id, current.id)
    return { created: false, incidentId: current.incidentId }
  }
  if (
    /<!-- opsplus:[a-f0-9-]{36} -->/.test(current.body) ||
    (await rows(c).findOne(
      {
        projectId: p.slug,
        'bridge.repo': r.id,
        'bridge.number': current.number,
      },
      { projection: { _id: 1 } },
    ))
  )
    return { created: false }
  const rules = await policy(c, p.slug)
  if (
    !current.detached &&
    pref.convert &&
    current.state === 'open' &&
    !current.labels.some((l) => rules.exclude.includes(l)) &&
    (rules.incoming === 'all' ||
      (rules.incoming === 'priority' &&
        !!mappedPriority(current.labels, rules)) ||
      (rules.incoming === 'project' &&
        current.labels.some((x) => pref.labels.includes(x))))
  )
    return convert(c, service, p, current, deliveryId)
  return { created: false }
}
export function issueRoutes(c: Connection, service: IncidentService) {
  const router = Router({ mergeParams: true })
  router.get('/github/activity', async (_req, res) => {
    const items = await issues(c)
      .find(
        { projectId: String(res.locals.project.slug) },
        {
          projection: {
            _id: 0,
            id: 1,
            name: 1,
            number: 1,
            title: 1,
            state: 1,
            synced: 1,
          },
        },
      )
      .sort({ synced: -1, id: -1 })
      .limit(6)
      .toArray()
    send(res, { items })
  })
  router.get('/github/issues', async (req, res) => {
    const q = parse(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        search: z.string().max(100).optional(),
        repositoryId: z.coerce.number().int().positive().optional(),
        label: z.string().max(100).optional(),
        state: z.enum(['open', 'closed']).optional(),
        linked: z.enum(['yes', 'no']).optional(),
        activity: z.literal('true').optional(),
        assignee: z.string().max(100).optional(),
        priority: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
        sort: z.enum(['recent', 'oldest']).optional(),
      }),
      req.query,
    )
    const priorityLabel = q.priority
      ? (await policy(c, res.locals.project.slug)).priorities[
          Number(q.priority[1]) - 1
        ]?.toLowerCase()
      : undefined
    const filter = {
      projectId: String(res.locals.project.slug),
      ...(q.assignee && { assignees: q.assignee }),
      ...(q.state && { state: q.state }),
      ...(q.repositoryId && { repositoryId: q.repositoryId }),
      ...((q.label || priorityLabel) && {
        labels: {
          $all: [
            ...(q.label ? [q.label.toLowerCase()] : []),
            ...(priorityLabel ? [priorityLabel] : []),
          ],
        },
      }),
      ...(q.linked && { incidentId: { $exists: q.linked === 'yes' } }),
      ...(q.search && {
        title: new RegExp(
          q.search.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&'),
          'i',
        ),
      }),
    }
    const [items, total] = await Promise.all([
      issues(c)
        .find(filter, { projection: { body: 0 } })
        .sort(
          q.activity
            ? { synced: -1, id: -1 }
            : q.sort === 'oldest'
              ? { updated_at: 1, id: 1 }
              : { updated_at: -1, id: -1 },
        )
        .skip((q.page - 1) * 25)
        .limit(25)
        .toArray(),
      issues(c).countDocuments(filter),
    ])
    send(res, { items, total })
  })
  router.post('/github/issues/:id/convert', async (req, res) => {
    permit(res.locals.actor, 'ADMIN', 'ENGINEER')
    const p: Project = res.locals.project
    const i = await issues(c).findOne({
      projectId: p.slug,
      id: parse(z.coerce.number().int().positive(), req.params.id),
    })
    if (
      !i ||
      !(await repos(c).findOne({
        id: i.repositoryId,
        projectId: p.slug,
        status: { $nin: ['Disconnected', 'Reconnect'] },
      }))
    )
      throw missing()
    send(res, await convert(c, service, p, i, randomUUID()))
  })
  return router
}
