import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config/env.ts'
import { ApiError, parse, send } from '../middleware/api.ts'
import { email, objectId, type Actor, type auth } from './auth/auth.ts'
import { verifyPassword } from './auth/password.ts'
import type { Users } from './auth/user.ts'
import { digest, newToken, type Mailer } from './auth/mail.ts'
import { invalid, throttle, token } from './auth/accounts.ts'
import { projects } from './projects.ts'
import {
  organisations,
  active,
  manager,
  roleIn,
  local,
  identifier,
  grants,
  delegated,
  denied,
  conflict,
  persist,
  record,
  type Organisation,
  type Invite,
  type Member,
} from './tenancy.ts'

const details = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(''),
  website: z
    .union([z.literal(''), z.url({ protocol: /^https$/ }).max(256)])
    .default(''),
  logo: z.string().max(8).default(''),
  size: z.string().max(40).default(''),
})
const version = z.number().int().nonnegative()
const sensitive = z.strictObject({
  version,
  password: z.string().min(1).max(256),
})
const changes = z.strictObject({
  version,
  role: delegated,
  status: z.enum(['Active', 'Removed', 'Suspended']),
  projects: grants,
})
const summary = (o: Organisation, m: Member) => ({
  name: o.name,
  slug: o.slug,
  logo: o.logo,
  role: m.role,
  projects: m.projects,
  version: o.version,
  onboarding: o.onboarding,
})
const pending = (i: Invite) => i.status === 'Pending' && i.expires > new Date()
const publicInvite = (i: Invite) => ({
  id: i.id,
  email: i.email,
  inviter: i.inviter,
  name: i.name,
  message: i.message,
  role: i.role,
  projects: i.projects,
  created: i.created,
  expires: i.expires,
  status: i.status === 'Pending' && !pending(i) ? 'Expired' : i.status,
  delivery: i.delivery,
})
const requireVersion = (o: Organisation, v: number) => {
  if (v !== o.version) throw conflict()
}
const orgInfo = (o: Organisation) => ({
  name: o.name,
  slug: o.slug,
  logo: o.logo,
  size: o.size,
  website: o.website,
  description: o.description,
  version: o.version,
})
export async function directory(users: Users, a: Actor, verified?: boolean) {
  const table = organisations(users.db)
  // Login and restore already loaded the active user. Other callers verify here.
  const [list, invited] = await Promise.all([
    table
      .find({
        slug: { $ne: 'legacy' },
        archived: false,
        members: { $elemMatch: { id: a.id, status: 'Active' } },
      })
      .toArray(),
    (async () => {
      const eligible =
        verified ??
        (await users.exists({ _id: a.id, verifiedAt: { $type: 'date' } }))
      return eligible
        ? table
            .find({ archived: false, 'invitations.email': a.email })
            .toArray()
        : []
    })(),
  ])
  const available = list.map((o) => summary(o, active(o, a.id)!))
  const invitations = invited.flatMap((o) =>
    o.invitations
      .filter((i) => i.email === a.email && pending(i))
      .map((i) => ({
        ...publicInvite(i),
        organisation: o.name,
        slug: o.slug,
        version: o.version,
      })),
  )
  return { legacy: !a.selfService, available, invitations }
}

export function organisationRoutes(
  users: Users,
  authenticate: ReturnType<typeof auth>['authenticate'],
  cfg: Config,
  mail: Mailer,
) {
  const c = users.db,
    db = c.db!,
    table = organisations(c),
    router = Router()
  async function notify(o: Organisation, m: Member, title: string) {
    for (const grant of m.projects) {
      const key = 'access-' + o.slug + '-' + o.version + '-' + grant.project
      await db.collection('notifications').updateOne(
        { key, user: m.id },
        {
          $setOnInsert: {
            user: m.id,
            key,
            at: new Date(),
            title: title + ' / ' + grant.project + ' / ' + grant.role,
            read: false,
            organisationId: o.slug,
            projectId: o.slug + '~' + grant.project,
          },
        },
        { upsert: true },
      )
    }
  }
  async function validateProjects(o: Organisation, access: Member['projects']) {
    const count = await projects(c).countDocuments({
      organisationId: o.slug,
      archived: false,
      slug: { $in: access.map((x) => o.slug + '~' + x.project) },
    })
    if (count !== access.length)
      throw conflict('An assigned project is unavailable.')
  }
  async function passwordCheck(actor: Actor, value: string) {
    const user = await users.findById(actor.id).select('+passwordHash')
    if (!user || !(await verifyPassword(value, user.passwordHash)))
      throw new ApiError(422, 'PASSWORD', 'Check your current password.')
  }
  router.get('/organisations', async (req, res) => {
    const a = await authenticate(req)
    send(res, await directory(users, a))
  })
  router.post('/organisations', throttle(10), async (req, res) => {
    const a = await authenticate(req)
    const input = parse(details.extend({ slug: identifier }), req.body)
    if (['legacy', 'new', 'all'].includes(input.slug))
      throw conflict('Reserved identifier.')
    const owner: Member = {
      id: a.id,
      role: 'OWNER',
      status: 'Active',
      projects: [],
      joined: new Date(),
    }
    const o: Organisation = {
      ...input,
      archived: false,
      members: [owner],
      invitations: [],
      events: [],
      onboarding: 3,
      version: 0,
    }
    record(o, a.id, 'Organisation created')
    try {
      await table.insertOne(o)
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        throw conflict('Organisation identifier in use.')
      throw e
    }
    send(res, summary(o, owner), 201)
  })
  router.use('/organisations/:org', throttle(150), async (req, res, next) => {
    const a = await authenticate(req),
      id = parse(identifier, req.params.org)
    if (
      id === 'legacy' ||
      (req.get('X-Organisation') && req.get('X-Organisation') !== id)
    )
      throw denied()
    const o = await table.findOne({ slug: id, archived: false })
    const me = o && active(o, a.id)
    if (!o || !me) throw denied()
    Object.assign(res.locals, { o, me, a })
    next()
  })
  router.get('/organisations/:org', async (_, res) => {
    const { o, me } = res.locals as { o: Organisation; me: Member }
    const admin = manager(me)
    const rows = await projects(c)
      .find({ organisationId: o.slug, archived: false })
      .toArray()
    const visible = rows.filter((p) => roleIn(me, local(p.slug)))
    const keys = visible.map((p) => local(p.slug))
    const canManage = (id: string) =>
      keys.includes(id) && roleIn(me, id) === 'ADMIN'
    const members = o.members.filter(
      (m) =>
        admin ||
        m.id === me.id ||
        (m.status === 'Active' && keys.some((k) => roleIn(m, k))),
    )
    const people = await users
      .find({ _id: { $in: members.map((m) => m.id) } })
      .select('name email isActive')
    const byId = new Map(people.map((u) => [String(u._id), u]))
    const activity = await db
      .collection('incidents')
      .aggregate([
        { $match: { projectId: { $in: visible.map((p) => p.slug) } } },
        { $unwind: '$activity' },
        { $sort: { 'activity.timestamp': -1 } },
        { $limit: 60 },
        {
          $project: {
            actor: '$activity.actorId',
            action: '$activity.action',
            at: '$activity.timestamp',
            project: '$projectId',
            number: '$incidentNumber',
          },
        },
      ])
      .toArray()
    const workload = await db
      .collection('incidents')
      .aggregate([
        {
          $match: {
            projectId: { $in: visible.map((p) => p.slug) },
            status: { $nin: ['CLOSED', 'CANCELED'] },
            assignedTo: { $ne: null },
          },
        },
        {
          $group: {
            _id: { project: '$projectId', user: '$assignedTo' },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray()
    send(res, {
      ...orgInfo(o),
      role: me.role,
      projects: visible.map((p) => ({
        slug: local(p.slug),
        name: p.name,
        role: roleIn(me, local(p.slug)),
      })),
      members: members.map((m) => ({
        id: m.id,
        role: m.role,
        status: m.status,
        joined: m.joined,
        name: byId.get(m.id)?.name ?? 'Former user',
        email:
          admin ||
          me.id === m.id ||
          keys.some((k) => canManage(k) && roleIn(m, k))
            ? byId.get(m.id)?.email
            : undefined,
        projects: keys.flatMap((project) => {
          const role = roleIn(m, project)
          return role
            ? [
                {
                  project,
                  role,
                  count:
                    workload.find(
                      (v) =>
                        String(v._id.user) === m.id &&
                        local(v._id.project) === project,
                    )?.count ?? 0,
                },
              ]
            : []
        }),
      })),
      invitations: o.invitations
        .filter(
          (i) =>
            admin ||
            (i.projects.length &&
              i.projects.every((g) => canManage(g.project))),
        )
        .map(publicInvite),
      events: [
        ...o.events.filter(
          (e) =>
            admin ||
            e.target === me.id ||
            (e.project && keys.includes(e.project)),
        ),
        ...activity.map((e) => ({
          actor: e.actor,
          action: e.action,
          at: e.at,
          project: local(e.project),
          resource: String(e._id),
          number: e.number,
        })),
      ]
        .sort((a, b) => +b.at - +a.at)
        .slice(0, 100),
    })
  })
  router.patch('/organisations/:org', async (req, res) => {
    const { o, me } = res.locals as { o: Organisation; me: Member }
    if (!manager(me)) throw denied()
    const data = parse(
      details.partial().extend({
        version,
        onboarding: z.number().int().min(3).max(6).optional(),
      }),
      req.body,
    )
    requireVersion(o, data.version)
    Object.assign(o, data)
    record(o, me.id, 'Organisation settings updated')
    await persist(c, o)
    send(res, orgInfo(o))
  })
  router.post('/organisations/:org/transfer', throttle(6), async (req, res) => {
    const { o, me, a } = res.locals as { o: Organisation; me: Member; a: Actor }
    const body = parse(sensitive.extend({ id: objectId }), req.body)
    const target = active(o, body.id)
    if (
      me.role !== 'OWNER' ||
      !target ||
      target === me ||
      !(await users.exists({
        _id: target.id,
        isActive: true,
      }))
    )
      throw denied()
    requireVersion(o, body.version)
    await passwordCheck(a, body.password)
    target.role = 'OWNER'
    me.role = 'ADMIN'
    record(o, me.id, 'Ownership transferred', target.id)
    await persist(c, o)
    send(res, { transferred: true })
  })
  router.post('/organisations/:org/archive', throttle(6), async (req, res) => {
    const { o, me, a } = res.locals as { o: Organisation; me: Member; a: Actor }
    if (me.role !== 'OWNER') throw denied()
    const data = parse(sensitive, req.body)
    requireVersion(o, data.version)
    await passwordCheck(a, data.password)
    o.archived = true
    record(o, me.id, 'Organisation archived')
    await persist(c, o)
    await projects(c).updateMany(
      { organisationId: o.slug },
      { $set: { archived: true } },
    )
    await db
      .collection('monitors')
      .updateMany({ organisationId: o.slug }, { $set: { enabled: false } })
    await db
      .collection('repositories')
      .updateMany(
        { organisationId: o.slug },
        { $set: { status: 'Disconnected' } },
      )
    send(res, { archived: true })
  })
  router.patch('/organisations/:org/members/:id', async (req, res) => {
    const { o, me } = res.locals as { o: Organisation; me: Member }
    const id = parse(objectId, req.params.id),
      body = parse(changes, req.body)
    requireVersion(o, body.version)
    const target = o.members.find((m) => m.id === id)
    if (
      !target ||
      target.id === me.id ||
      target.role === 'OWNER' ||
      target.status === 'Removed'
    )
      throw denied()
    if (
      me.role !== 'OWNER' &&
      (target.role !== 'MEMBER' || body.role !== 'MEMBER')
    )
      throw denied()
    if (!manager(me)) {
      if (
        body.status !== target.status ||
        body.projects.some(
          (g) => roleIn(me, g.project) !== 'ADMIN' || g.role === 'ADMIN',
        ) ||
        target.projects.some(
          (g) => g.role === 'ADMIN' && roleIn(me, g.project) === 'ADMIN',
        )
      )
        throw denied()
      const managed = me.projects
        .filter((g) => g.role === 'ADMIN')
        .map((g) => g.project)
      if (!managed.length) throw denied()
      await validateProjects(
        o,
        me.projects.filter((g) => g.role === 'ADMIN'),
      )
      body.projects = [
        ...target.projects.filter((g) => !managed.includes(g.project)),
        ...body.projects,
      ]
    }
    await validateProjects(o, body.projects)
    const old = target.projects
    target.role = body.role
    target.status = body.status
    target.projects = body.status === 'Removed' ? [] : body.projects
    for (const project of new Set(
      [...old, ...target.projects].map((g) => g.project),
    )) {
      const before = old.find((g) => g.project === project)?.role,
        after = target.projects.find((g) => g.project === project)?.role
      if (before !== after)
        record(
          o,
          me.id,
          after ? 'Project role assigned ' + after : 'Project access removed',
          id,
          project,
        )
    }
    record(
      o,
      me.id,
      'Membership updated / ' + body.status + ' / ' + body.role,
      id,
    )
    await persist(c, o)
    if (target.status === 'Active')
      await notify(o, target, 'Membership updated')
    send(res, { updated: true })
  })
  function canInvite(
    o: Organisation,
    m: Member,
    role: Invite['role'],
    access: Invite['projects'],
  ) {
    if (role === 'ADMIN' && m.role !== 'OWNER') throw denied()
    if (
      !manager(m) &&
      (!access.length ||
        access.some(
          (g) => roleIn(m, g.project) !== 'ADMIN' || g.role === 'ADMIN',
        ))
    )
      throw denied()
  }
  async function deliver(o: Organisation, i: Invite, raw: string) {
    const delivery = await mail.send(
      i.email,
      'Invitation to ' + o.name,
      i.name +
        ' invited you to ' +
        o.name +
        ' as ' +
        i.role +
        '.\n' +
        i.projects.map((g) => g.project + ' / ' + g.role).join('\n') +
        '\n' +
        i.message +
        '\nOpen the invitation, sign in with your password and review access before accepting.',
      'invite',
      raw,
      i.expires,
    )
    await table.updateOne(
      {
        slug: o.slug,
        invitations: {
          $elemMatch: { id: i.id, hash: i.hash, status: 'Pending' },
        },
      },
      { $set: { 'invitations.$.delivery': delivery }, $inc: { version: 1 } },
    )
    i.delivery = delivery
  }
  router.post(
    '/organisations/:org/invitations',
    throttle(20),
    async (req, res) => {
      const { o, me, a } = res.locals as {
        o: Organisation
        me: Member
        a: Actor
      }
      const input = parse(
        z.strictObject({
          email,
          role: delegated,
          projects: grants,
          message: z.string().trim().max(600).default(''),
        }),
        req.body,
      )
      canInvite(o, me, input.role, input.projects)
      await validateProjects(o, input.projects)
      if (
        input.email === a.email ||
        o.invitations.some((i) => i.email === input.email && pending(i)) ||
        (await users.exists({
          email: input.email,
          _id: {
            $in: o.members
              .filter((m) => m.status !== 'Removed')
              .map((m) => m.id),
          },
        }))
      )
        throw conflict('Membership or an active invitation already exists.')
      const t = newToken(cfg.INVITATION_MINUTES)
      const i: Invite = {
        ...input,
        id: randomUUID(),
        inviter: me.id,
        name: a.name,
        hash: t.hash,
        expires: t.expires,
        created: new Date(),
        status: 'Pending',
        delivery: 'Queued',
      }
      o.invitations.unshift(i)
      record(o, me.id, 'Invitation created', i.id)
      await persist(c, o)
      await deliver(o, i, t.token)
      send(
        res,
        {
          ...publicInvite(i),
          ...(!mail.enabled && { invitationToken: t.token }),
        },
        201,
      )
    },
  )
  router.post(
    '/organisations/:org/invitations/:id/:action',
    throttle(20),
    async (req, res) => {
      const { o, me, a } = res.locals as {
        o: Organisation
        me: Member
        a: Actor
      }
      const id = parse(z.uuid(), req.params.id),
        action = parse(z.enum(['resend', 'revoke']), req.params.action)
      const i = o.invitations.find((v) => v.id === id)
      if (!i || i.status !== 'Pending') throw invalid()
      canInvite(o, me, i.role, i.projects)
      if (action === 'revoke') {
        i.status = 'Revoked'
        record(o, me.id, 'Invitation revoked', id)
        await persist(c, o)
      } else {
        if (
          o.invitations.some(
            (x) =>
              x.id !== id &&
              x.email === i.email &&
              (pending(x) ||
                (x.status === 'Accepted' && x.created > i.created)),
          )
        )
          throw conflict('Use the latest invitation.')
        await validateProjects(o, i.projects)
        const t = newToken(cfg.INVITATION_MINUTES)
        Object.assign(i, {
          hash: t.hash,
          expires: t.expires,
          delivery: 'Queued',
          inviter: me.id,
          name: a.name,
        })
        record(o, me.id, 'Invitation reissued', id)
        await persist(c, o)
        await deliver(o, i, t.token)
        if (!mail.enabled)
          return send(res, { ...publicInvite(i), invitationToken: t.token })
      }
      send(res, publicInvite(i))
    },
  )
  router.post('/invitations/preview', throttle(30), async (req, res) => {
    const hash = digest(parse(z.strictObject({ token }), req.body).token)
    const o = await table.findOne({ archived: false, 'invitations.hash': hash })
    const i = o?.invitations.find((x) => x.hash === hash)
    if (!o || !i) throw invalid()
    if (!pending(i))
      throw new ApiError(
        410,
        'UNAVAILABLE',
        'Invitation ' +
          publicInvite(i).status.toLowerCase() +
          '. Ask the inviter for a new link.',
      )
    send(res, {
      id: i.id,
      slug: o.slug,
      organisation: o.name,
      name: i.name,
      email: i.email,
      projects: i.projects,
      role: i.role,
    })
  })
  for (const action of ['accept', 'decline']) {
    router.post('/invitations/' + action, throttle(20), async (req, res) => {
      const actor = await authenticate(req)
      const input = parse(
        z
          .strictObject({ token })
          .or(z.strictObject({ id: z.uuid(), slug: identifier, version })),
        req.body,
      )
      const o = await table.findOne({
        archived: false,
        ...('token' in input
          ? { 'invitations.hash': digest(input.token) }
          : { slug: input.slug, version: input.version }),
      })
      const i = o?.invitations.find((x) =>
        'token' in input ? x.hash === digest(input.token) : x.id === input.id,
      )
      if (!o || !i || !pending(i)) throw invalid()
      if (actor.email !== i.email)
        throw new ApiError(
          409,
          'EMAIL',
          'Sign in using the invited email address.',
        )
      if (
        !(await users.exists({
          _id: actor.id,
          ...('token' in input ? {} : { verifiedAt: { $type: 'date' } }),
          isActive: true,
          email: i.email,
        }))
      )
        throw new ApiError(
          409,
          'INVITE_LINK',
          'Open your private invitation link to continue.',
        )
      if (action === 'decline') {
        i.status = 'Declined'
        record(o, actor.id, 'Invitation declined', i.id)
        await persist(c, o)
        return send(res, { declined: true })
      }
      const inviter = active(o, i.inviter)
      if (!inviter || !(await users.exists({ _id: i.inviter, isActive: true })))
        throw denied()
      canInvite(o, inviter, i.role, i.projects)
      await validateProjects(o, i.projects)
      if (o.members.some((m) => m.id === actor.id && m.status !== 'Removed'))
        throw conflict('Membership already exists.')
      const member: Member = {
        id: actor.id,
        role: i.role,
        projects: i.projects,
        status: 'Active',
        joined: new Date(),
      }
      o.members = [...o.members.filter((m) => m.id !== actor.id), member]
      i.status = 'Accepted'
      record(o, actor.id, 'Invitation accepted', actor.id)
      for (const g of i.projects)
        record(
          o,
          i.inviter,
          'Project access granted / ' + g.role,
          actor.id,
          g.project,
        )
      if (i.expires <= new Date()) throw invalid()
      await persist(c, o)
      await notify(o, member, 'Membership granted')
      send(res, summary(o, member))
    })
  }

  return router
}
