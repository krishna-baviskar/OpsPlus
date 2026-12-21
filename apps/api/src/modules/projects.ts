import {
  active,
  allowedIds,
  local,
  manager,
  projectActor,
  workspaceKey,
  roleIn,
  denied,
} from './tenancy.ts'
import { AsyncLocalStorage } from 'node:async_hooks'
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { Connection } from 'mongoose'
import { ApiError, parse, send } from '../middleware/api.ts'
import { objectId, permit, type Actor, type auth } from './auth/auth.ts'
import { roles, type Users } from './auth/user.ts'
import type { IncidentModels } from './incidents/model.ts'
import { sla } from './monitoring/policy.ts'

export const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/)
export const preferences = z.strictObject({
  open: z.boolean().default(true),
  closed: z.boolean().default(false),
  automatic: z.boolean().default(true),
  metadata: z.boolean().default(true),
  closure: z.boolean().default(true),
  convert: z.boolean().default(true),
  labels: z
    .array(z.string().trim().min(1).max(64).toLowerCase())
    .min(1)
    .max(20)
    .default(['bug']),
  severity: z.enum(['auto', '1', '2', '3']).default('auto'),
})
const fields = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).default(''),
    icon: z.string().max(8).default('OP'),
    tags: z.array(z.string().trim().max(32)).max(12).default([]),
    owner: objectId.optional(),
    members: z
      .array(z.strictObject({ id: objectId, role: z.enum(roles) }))
      .max(200)
      .default([]),
    preferences: preferences.prefault({}),
  })
  .refine((v) => new Set(v.members.map((x) => x.id)).size === v.members.length)
export const creation = fields.safeExtend({ slug })
export type Project = z.infer<typeof creation> & {
  organisationId?: string | null
  archived: boolean
  createdAt: Date
  events: { at: Date; action: string; user: string }[]
}
export function projects(c: Connection) {
  return c.db!.collection<Project>('projects')
}
export async function initProjects(c: Connection) {
  const p = projects(c)
  await p.createIndex({ slug: 1 }, { unique: true })
  await p.createIndex({ 'members.id': 1, archived: 1 })
  await p.updateOne(
    { slug: 'default' },
    {
      $setOnInsert: {
        ...creation.parse({ slug: 'default', name: 'Default workspace' }),
        archived: false,
        createdAt: new Date(),
        events: [],
      },
    },
    { upsert: true },
  )
}
export const visible = (a: Actor) =>
  a.tenant
    ? {
        organisationId: a.tenant.slug,
        ...(!manager(active(a.tenant, a.id)!) && {
          slug: {
            $in: active(a.tenant, a.id)!.projects.map((g) =>
              workspaceKey(a, g.project),
            ),
          },
        }),
      }
    : {
        organisationId: { $in: ['legacy', null] },
        ...(a.role === 'ADMIN'
          ? {}
          : { $or: [{ slug: 'default' }, { 'members.id': a.id }] }),
      }
export function effective(p: Project, a: Actor) {
  if (a.tenant) return projectActor(a, local(p.slug))
  if (a.role === 'ADMIN' || p.slug === 'default') return a
  const member = p.members.find((x) => x.id === a.id)
  if (!member) throw missing()
  return { ...a, role: member.role === a.role ? a.role : ('VIEWER' as const) }
}
export const missing = () =>
  new ApiError(404, 'MISSING', 'Project or record unavailable.')
type Scope = {
  tenant?: string
  ids: (string | null)[]
  selected: string
  members?: string[]
}
export const context = new AsyncLocalStorage<Scope>()
export const scope = () => ({
  projectId: { $in: context.getStore()?.ids ?? ['default', null] },
})
export const tenantId = () => context.getStore()?.tenant
export const current = () => context.getStore()?.selected ?? 'default'
export const filterFor = (id: string) => ({
  projectId: id === 'default' ? { $in: ['default', null] } : id,
})
export function projectRoutes(
  c: Connection,
  users: Users,
  models: IncidentModels,
  authenticate: ReturnType<typeof auth>['authenticate'],
) {
  const router = Router(),
    table = projects(c),
    db = c.db!
  const limits = new Map<string, { until: number; n: number }>()
  router.use('/projects', async (req, res, next) => {
    const actor = await authenticate(req)
    let limit = limits.get(actor.id)
    if (limits.size > 1000)
      for (const [key, value] of limits)
        if (value.until < Date.now()) limits.delete(key)
    if (!limit || limit.until < Date.now()) {
      limit = { until: Date.now() + 60000, n: 0 }
      limits.set(actor.id, limit)
    }
    if (++limit.n > 180)
      throw new ApiError(429, 'LIMIT', 'Please try again later.')
    res.locals.actor = actor
    next()
  })
  router.get('/projects', async (_, res) => {
    const actor: Actor = res.locals.actor
    const rows = await table.find(visible(actor)).sort({ name: 1 }).toArray()
    if (actor.tenant)
      for (const p of rows)
        p.members = actor.tenant.members.flatMap((m) => {
          const role = roleIn(m, local(p.slug))
          return m.status === 'Active' && role ? [{ id: m.id, role }] : []
        })
    if (!rows.length) return send(res, [])
    const peopleQuery = users
      .find({
        _id: {
          $in: [
            ...new Set(
              rows.flatMap((p) => [
                ...p.members.map((m) => m.id),
                ...(p.owner ? [p.owner] : []),
              ]),
            ),
          ],
        },
      })
      .select('name')
    // Batch only the already-authorised project keys. Legacy records lack a projectId.
    const ids = rows.map((p) => p.slug)
    const f = {
      projectId: { $in: ids.includes('default') ? [...ids, null] : ids },
    }

    const active = { ...f, status: { $nin: ['CLOSED', 'CANCELED'] as const } }
    const [people, allRepos, counts, allMonitors, allItems] = await Promise.all(
      [
        peopleQuery,
        db
          .collection('repositories')
          .find(
            { projectId: { $in: ids } },
            {
              projection: {
                projectId: 1,
                id: 1,
                name: 1,
                status: 1,
                ...(process.env.VERCEL === '1' && {
                  resumeDue: {
                    $or: [
                      {
                        $and: [
                          {
                            $in: [
                              '$status',
                              ['Queued', 'Partial', 'Completed'],
                            ],
                          },
                          { $lte: ['$next', '$$NOW'] },
                        ],
                      },
                      {
                        $and: [
                          { $eq: ['$status', 'Synchronizing'] },
                          { $lte: ['$until', '$$NOW'] },
                        ],
                      },
                    ],
                  },
                }),
                last: 1,
                count: 1,
                error: 1,
              },
            },
          )
          .toArray(),
        db
          .collection('githubIssues')
          .aggregate<{ _id: string; count: number }>([
            { $match: { projectId: { $in: ids } } },
            { $group: { _id: '$projectId', count: { $sum: 1 } } },
          ])
          .toArray(),
        db
          .collection('monitors')
          .find(f, { projection: { projectId: 1, health: 1 } })
          .toArray(),
        models.incidents
          .find(active)
          .select(
            'projectId priority createdAt status firstResponseAt resolvedAt activity.action activity.timestamp',
          )
          .lean(),
      ],
    )
    const names = new Map(people.map((u) => [String(u._id), u.name]))
    const byProject = <T>(values: T[], key: (v: T) => string) => {
      const groups = new Map<string, T[]>()
      for (const value of values) {
        const id = key(value)
        const group = groups.get(id)
        if (group) group.push(value)
        else groups.set(id, [value])
      }
      return groups
    }
    const repositories = byProject(allRepos, (r) => r.projectId)
    const issueCounts = new Map(counts.map((c) => [c._id, c.count]))
    const services = byProject(allMonitors, (m) => m.projectId ?? 'default')
    const incidents = byProject(allItems, (i) => i.projectId ?? 'default')
    const output = []
    for (const p of rows) {
      const repos = (repositories.get(p.slug) ?? []).map(
        ({ id, name, status, resumeDue, last, count, error, _id }) => ({
          _id,
          id,
          name,
          status,
          resumeDue,
          last,
          count,
          error,
        }),
      )
      const issues = issueCounts.get(p.slug) ?? 0
      const monitors = services.get(p.slug) ?? []
      const items = incidents.get(p.slug) ?? []
      output.push({
        ...p,
        slug: local(p.slug),
        ...(actor.tenant && {
          members: actor.tenant.members
            .filter((m) => m.status === 'Active' && roleIn(m, local(p.slug)))
            .map((m) => ({ id: m.id, role: roleIn(m, local(p.slug)) })),
        }),
        role: effective(p, actor).role,
        team: [
          ...new Set([
            ...(p.owner ? [p.owner] : []),
            ...p.members.map((m) => m.id),
          ]),
        ].map((id) => names.get(id) || 'Inactive member'),
        repos,
        issues,
        monitors: monitors.length,
        down: monitors.filter((x) => x.health === 'DOWN').length,
        active: items.length,
        critical: items.filter((x) => x.priority === 'P1').length,
        breaches: items.filter((x) =>
          sla(x).some((t) => t.state === 'BREACHED'),
        ).length,
      })
    }
    send(res, output)
  })
  router.get('/projects/people', async (_, res) => {
    permit(res.locals.actor, 'ADMIN')
    send(
      res,
      await users
        .find({
          isActive: true,
          ...(res.locals.actor.tenant
            ? {
                _id: {
                  $in: (res.locals.actor as Actor)
                    .tenant!.members.filter((m) => m.status === 'Active')
                    .map((m) => m.id),
                },
              }
            : { selfService: { $ne: true } }),
        })
        .select('name role')
        .sort({ name: 1 })
        .limit(500)
        .lean(),
    )
  })
  const validate = async (data: z.infer<typeof fields>) => {
    const people = await users.find({
      selfService: { $ne: true },
      isActive: true,
      _id: {
        $in: [
          ...data.members.map((x) => x.id),
          ...(data.owner ? [data.owner] : []),
        ],
      },
    })
    if (
      (data.owner &&
        !people.some((x) => x.id === data.owner && x.role === 'ADMIN')) ||
      data.members.some(
        (x) =>
          !people.some(
            (u) => u.id === x.id && (x.role === 'VIEWER' || x.role === u.role),
          ),
      )
    )
      throw new ApiError(
        422,
        'ROLE',
        'Select active members within their organisation roles.',
      )
  }
  router.post('/projects', async (req, res) => {
    const actor: Actor = res.locals.actor
    permit(actor, 'ADMIN')
    const data = parse(creation, req.body)
    if (['all', 'default', 'people', 'new'].includes(data.slug))
      throw new ApiError(409, 'RESERVED', 'Choose another identifier.')
    if (actor.tenant) {
      if (
        data.members.length ||
        (data.owner &&
          !actor.tenant.members.some(
            (m) => m.id === data.owner && m.status === 'Active' && manager(m),
          ))
      )
        throw denied()
    } else await validate(data)
    const doc = {
      ...data,
      slug: workspaceKey(actor, data.slug),
      organisationId: actor.tenant?.slug ?? 'legacy',
      owner: data.owner ?? actor.id,
      createdAt: new Date(),
      archived: false,
      events: [{ at: new Date(), action: 'Created', user: actor.id }],
    }
    try {
      await table.insertOne(doc)
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        throw new ApiError(409, 'DUPLICATE', 'Identifier in use.')
      throw e
    }
    send(res, { ...doc, slug: data.slug }, 201)
  })
  router.use('/projects/:slug', async (req, res, next) => {
    const actor: Actor = res.locals.actor
    const p = await table.findOne({
      $and: [
        visible(actor),
        { slug: workspaceKey(actor, parse(slug, req.params.slug)) },
      ],
    })
    if (!p || (p.archived && req.method !== 'GET')) throw missing()
    res.locals.project = p
    res.locals.actor = effective(p, actor)
    if (
      req.method !== 'GET' &&
      !/^\/github\/bridge\/[a-f0-9]{24}$/.test(req.path) &&
      !/^\/github\/issues\/\d+\/convert$/.test(req.path)
    )
      permit(res.locals.actor, 'ADMIN')
    next()
  })
  router.get('/projects/:slug', (_, res) => send(res, res.locals.project))
  router.patch('/projects/:slug', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const data = parse(fields, req.body)
    const p: Project = res.locals.project
    if (res.locals.actor.tenant) {
      if (data.members.length || (data.owner && data.owner !== p.owner))
        throw denied()
    } else await validate(data)
    await table.updateOne(
      { slug: p.slug, archived: false },
      {
        $set: data,
        $push: {
          events: {
            $each: [
              {
                action: 'Updated settings',
                user: res.locals.actor.id,
                at: new Date(),
              },
            ],
            $slice: -100,
          },
        },
      },
    )
    send(res, { saved: true })
  })
  router.post('/projects/:slug/archive', async (_, res) => {
    permit(res.locals.actor, 'ADMIN')
    const p: Project = res.locals.project
    if (
      res.locals.actor.tenant &&
      !manager(active(res.locals.actor.tenant, res.locals.actor.id)!)
    )
      throw denied()
    if (p.slug === 'default')
      throw new ApiError(409, 'DEFAULT', 'Default workspace is required.')
    if (res.locals.actor.tenant) {
      const org = res.locals.actor.tenant as import('./tenancy.ts').Organisation
      const { persist, record } = await import('./tenancy.ts')
      for (const i of org.invitations)
        if (
          i.status === 'Pending' &&
          i.projects.some((g) => g.project === local(p.slug))
        )
          i.status = 'Revoked'
      for (const m of org.members)
        m.projects = m.projects.filter((g) => g.project !== local(p.slug))
      record(
        org,
        res.locals.actor.id,
        'Project archived',
        undefined,
        local(p.slug),
      )
      await persist(c, org)
    }
    await table.updateOne(
      { slug: p.slug },
      {
        $set: { archived: true },
        $push: {
          events: {
            action: 'Archived',
            user: res.locals.actor.id,
            at: new Date(),
          },
        },
      },
    )
    await db
      .collection('repositories')
      .updateMany({ projectId: p.slug }, { $set: { status: 'Disconnected' } })
    await db
      .collection('monitors')
      .updateMany({ projectId: p.slug }, { $set: { enabled: false } })
    send(res, { archived: true })
  })
  async function scoped(req: Request) {
    const actor = await authenticate(req)
    const requested = req.get('X-Project')
    const all = !requested || requested === 'all'
    const records = await table
      .find(
        {
          $and: [
            visible(actor),
            {
              archived: false,
              ...(!all && {
                slug: workspaceKey(actor, parse(slug, requested)),
              }),
            },
          ],
        },
        { projection: { slug: 1, members: 1 } },
      )
      .toArray()
    const state = context.getStore()
    if (!state || (!records.length && !all)) throw missing()
    state.tenant = actor.tenant?.slug
    state.ids = records.map((x) => x.slug)
    if (state.ids.includes('default')) state.ids.push(null)
    let p = all ? undefined : records[0]
    // Narrow aggregate detail and write requests to the parent record.
    let path: string
    try {
      path = decodeURIComponent(req.path)
    } catch {
      throw missing()
    }
    const detail = /^\/([a-f0-9]{24})(?:\/|$)/i.exec(path)
    if (all && detail && req.baseUrl.toLowerCase().endsWith('/incidents')) {
      const item = await models.incidents
        .findOne({ ...scope(), _id: detail[1] })
        .select('projectId version')
      if (!item)
        throw new ApiError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.')
      p = records.find((x) => x.slug === (item.projectId ?? 'default'))
    }
    if (
      all &&
      req.method !== 'GET' &&
      !p &&
      !req.baseUrl.toLowerCase().endsWith('/notifications') &&
      !detail
    )
      p = records.find((x) => x.slug === 'default')
    if (
      !p &&
      actor.tenant &&
      req.method !== 'GET' &&
      !req.baseUrl.toLowerCase().endsWith('/notifications')
    )
      throw new ApiError(409, 'SELECT_PROJECT', 'Choose a project first.')
    if (!p) return actor
    state.selected = p.slug
    state.ids = p.slug === 'default' ? ['default', null] : [p.slug]
    if (actor.tenant) state.members = allowedIds(actor.tenant, local(p.slug))
    else if (p.slug !== 'default')
      state.members = p.members
        .filter((x) => x.role === 'ENGINEER')
        .map((x) => x.id)
    return effective(p, actor)
  }
  return { router, scoped }
}
