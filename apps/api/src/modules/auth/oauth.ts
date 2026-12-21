import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import type { Config } from '../../config/env.ts'
import { ApiError, parse, send } from '../../middleware/api.ts'
import type { Users } from './user.ts'
import type { auth } from './auth.ts'
import { hashPassword } from './password.ts'
import { organisations } from '../tenancy.ts'
import { digest } from './mail.ts'
import {
  providers,
  provider,
  random,
  OAuthError,
  type Profile,
  type Provider,
} from './providers.ts'

type Flow = {
  _id: string
  created: Date
  correlation: string
  expires: Date
  p: Provider
  binding: string
  owner?: string
  version?: number
  invitation?: string
}
type RecordType = Flow &
  (
    | { step: 'authorize'; verifier: string; nonce: string }
    | { step: 'exchange'; profile: Profile }
    | { step: 'pending'; profile: Profile; owner: string }
  )
function trace(
  res: Response,
  p: Provider | undefined,
  stage: string,
  correlation = String(res.getHeader('X-Request-Id')),
) {
  const start = performance.now()
  const log = {
    provider: p,
    correlation,
    stage,
    result: 'processing',
    stages: {} as Record<string, number>,
  }
  res.locals.oauth = log
  res.prependOnceListener('finish', () => {
    if (log.result === 'processing')
      log.result = res.statusCode >= 400 ? 'failure' : 'success'
  })
  return (next: string) => {
    log.stages[log.stage] = Math.round(performance.now() - start)
    log.stage = next
  }
}
const event = (action: string) => ({
  securityEvents: { $each: [{ action, at: new Date() }], $slice: -50 },
})
const invalid = () =>
  new ApiError(
    422,
    'OAUTH',
    'Authorization expired or invalid. Please try again.',
  )
const conflict = () =>
  new ApiError(
    409,
    'LINK',
    'This identity is already connected or the account changed. Review your connected accounts.',
  )
const valid = () => ({ $gt: new Date() })
function cookie(req: Request, name: string) {
  return (
    req
      .get('cookie')
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(name + '='))
      ?.slice(name.length + 1) ?? ''
  )
}
function duplicate(e: unknown) {
  return e instanceof Error && 'code' in e && e.code === 11000
}
export function oauthRoutes(
  users: Users,
  session: ReturnType<typeof auth>,
  config: Config,
) {
  const router = Router(),
    db = users.db.db!,
    flows = db.collection<RecordType>('oauthFlows')
  const counters = db.collection<{ _id: string; count: number; expires: Date }>(
    'oauthLimits',
  )
  const secure = config.NODE_ENV === 'production'
  const options = {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: secure ? '/' : '/api/auth',
  }
  const prefix = (secure ? '__Host-' : '') + 'ops-oauth-'
  const pending = prefix + 'pending'
  let indexes: Promise<unknown> | undefined
  async function limit(req: Request) {
    indexes ??= Promise.all([
      flows.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      counters.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    ]).catch((e) => {
      indexes = undefined
      throw e
    })
    await indexes
    const now = Date.now()
    const row = await counters.findOneAndUpdate(
      { _id: digest((req.ip ?? 'unknown') + ':' + Math.floor(now / 60000)) },
      { $inc: { count: 1 }, $setOnInsert: { expires: new Date(now + 120000) } },
      { upsert: true, returnDocument: 'after' },
    )
    if (!row || row.count > 50)
      throw new ApiError(
        429,
        'OAUTH_LIMIT',
        'Too many attempts. Try again later.',
      )
  }
  const available = () => ({
    google: !!provider(config, 'google'),
    github: !!provider(config, 'github'),
    password: true,
  })
  router.get('/providers', (_req, res) => send(res, available()))
  async function checkInvitation(hash: string | undefined, email: string) {
    if (
      hash &&
      !(await organisations(users.db).findOne(
        {
          archived: false,
          invitations: {
            $elemMatch: { hash, email, status: 'Pending', expires: valid() },
          },
        },
        { projection: { _id: 1 } },
      ))
    )
      throw new ApiError(
        422,
        'INVITATION',
        'Check the invitation is current and use its verified email address.',
      )
  }
  async function attach(
    p: Provider,
    profile: Profile,
    owner: string,
    version: number,
  ) {
    try {
      const result = await users.updateOne(
        {
          _id: owner,
          isActive: true,
          tokenVersion: version,
          email: profile.email,
          [p]: { $exists: false },
        },
        {
          $set: {
            [p]: { ...profile, linkedAt: new Date() },
            verifiedAt: new Date(),
          },
          $push: event('Connected ' + p),
        },
      )
      if (!result.modifiedCount) throw conflict()
    } catch (e) {
      if (duplicate(e)) throw conflict()
      throw e
    }
  }
  for (const p of providers) {
    const adapter = provider(config, p)
    const start = async (req: Request, res: Response, link: boolean) => {
      const stage = trace(res, p, 'initiation')
      if (!adapter) throw new ApiError(422, 'PROVIDER', 'Provider unavailable.')
      await limit(req)
      const actor = link ? await session.recent(req) : undefined
      const { invitation } = parse(
        z.strictObject({
          invitation: z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .optional(),
        }),
        req.body ?? {},
      )
      const state = random(),
        binding = random(),
        verifier = random(),
        nonce = random()
      const expires = new Date(Date.now() + 600000)
      await flows.insertOne({
        _id: digest(state),
        created: new Date(),
        correlation: res.locals.oauth.correlation,
        p,
        step: 'authorize',
        expires,
        binding: digest(binding),
        verifier,
        nonce,
        ...(actor && { owner: actor.user.id, version: actor.version }),
        ...(invitation && { invitation: digest(invitation) }),
      })
      stage('authorization-redirect')
      return {
        url: adapter.authorize(state, verifier, nonce),
        binding,
        name: prefix + digest(state),
      }
    }
    router.get('/' + p, async (req, res) => {
      const flow = await start(req, res, false)
      res
        .cookie(flow.name, flow.binding, { ...options, maxAge: 600000 })
        .set('Cache-Control', 'no-store')
        .redirect(flow.url)
    })
    for (const link of [true, false])
      router.post(
        link ? '/accounts/' + p + '/link' : '/' + p,
        async (req, res) => {
          const flow = await start(req, res, link)
          res.cookie(flow.name, flow.binding, { ...options, maxAge: 600000 })
          send(res, { url: flow.url })
        },
      )
    router.get('/' + p + '/callback', async (req, res) => {
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
      const stage = trace(res, p, 'callback')
      let target = '/login'
      try {
        await limit(req)
        if (!adapter || typeof req.query.state !== 'string')
          throw new OAuthError('invalid')
        stage('state-validation')
        const id = digest(req.query.state),
          name = prefix + id
        const flow = await flows.findOneAndDelete({
          _id: id,
          p,
          binding: digest(cookie(req, name)),
          step: 'authorize',
          expires: valid(),
        })
        if (!flow || flow.step !== 'authorize') throw new OAuthError('expired')
        res.clearCookie(name, options)
        res.locals.oauth.correlation = flow.correlation
        if (flow.owner) target = '/settings/profile'
        if (req.query.error) throw new OAuthError('cancelled')
        const code = req.query.code
        if (typeof code !== 'string' || !code || code.length > 4096)
          throw new OAuthError('invalid')
        stage('code-exchange')
        const profile = await adapter.identify(
          code,
          flow.verifier,
          flow.nonce,
          stage,
        )
        stage('persist')
        const ticket = random(),
          binding = random()
        await flows.insertOne({
          _id: digest(ticket),
          created: new Date(),
          correlation: flow.correlation,
          step: 'exchange',
          binding: digest(binding),
          p,
          profile,
          expires: new Date(Date.now() + 90000),
          ...(flow.owner && { owner: flow.owner, version: flow.version }),
          ...(flow.invitation && { invitation: flow.invitation }),
        })
        res.cookie(prefix + digest(ticket), binding, {
          ...options,
          maxAge: 90000,
        })
        stage('redirect')
        res.redirect(303, target + '?oauth=finish&flow=' + ticket)
      } catch (e) {
        const reason =
          e instanceof OAuthError
            ? e.message
            : e instanceof ApiError && e.status === 429
              ? 'limited'
              : 'temporary'
        res.locals.oauth.result = reason
        res.redirect(303, target + '?oauth=' + reason)
      }
    })
    router.post('/accounts/' + p + '/unlink', async (req, res) => {
      const { user, version } = await session.recent(req)
      parse(z.strictObject({ confirmed: z.literal(true) }), req.body)
      const other = p === 'google' ? 'github' : 'google'
      const result = await users.updateOne(
        {
          _id: user.id,
          isActive: true,
          tokenVersion: version,
          [p + '.subject']: { $exists: true },
          $or: [
            { passwordHash: { $type: 'string' } },
            ...(available()[other]
              ? [{ [other + '.subject']: { $exists: true } }]
              : []),
          ],
        },
        {
          $unset: { [p]: 1 },
          $inc: { tokenVersion: 1 },
          $push: event('Disconnected ' + p),
        },
      )
      if (!result.modifiedCount)
        throw new ApiError(
          409,
          'FINAL',
          'Keep at least one available sign-in method.',
        )
      send(res, { changed: true })
    })
  }
  router.post('/oauth/exchange', async (req, res) => {
    await limit(req)
    const { flow } = parse(
      z.strictObject({ flow: z.string().length(43) }),
      req.body,
    )
    const id = digest(flow),
      name = prefix + id
    const item = await flows.findOneAndDelete({
      _id: id,
      binding: digest(cookie(req, name)),
      expires: valid(),
      step: 'exchange',
    })
    res.clearCookie(name, options)
    if (!item || item.step !== 'exchange') throw invalid()
    const { profile, p, owner, version, invitation } = item
    const stage = trace(res, p, 'account-resolution', item.correlation)
    await checkInvitation(invitation, profile.email)
    if (owner) {
      const current = await session.recent(req)
      if (
        current.user.id !== owner ||
        version !== current.version ||
        current.user.email !== profile.email
      )
        throw new ApiError(
          422,
          'OWNER',
          'Use the provider account matching your OpsPlus email.',
        )
      stage('account-link')
      await attach(p, profile, owner, version)
      return send(res, { linked: true })
    }
    const query = { [p + '.subject']: profile.subject }
    let user = await users.findOne(query)
    if (!user) {
      try {
        user = await users.create({
          name: profile.name.trim() || profile.email.split('@')[0],
          email: profile.email,
          selfService: true,
          isActive: true,
          role: 'VIEWER',
          verifiedAt: new Date(),
          [p]: { ...profile, linkedAt: new Date() },
          securityEvents: [{ action: 'Registered with ' + p, at: new Date() }],
        })
      } catch (e) {
        if (!duplicate(e)) throw e
        user = await users.findOne(query)
        if (!user) {
          const existing = await users.findOne({
            email: profile.email,
            isActive: true,
            [p]: { $exists: false },
          })
          if (!existing) throw conflict()
          const key = random()
          await flows.insertOne({
            _id: digest(key),
            created: new Date(),
            correlation: item.correlation,
            step: 'pending',
            p,
            profile,
            binding: item.binding,
            owner: existing.id,
            version: existing.tokenVersion,
            expires: new Date(Date.now() + 600000),
          })
          res.cookie(pending, key, { ...options, maxAge: 600000 })
          return send(res, { linkRequired: true })
        }
      }
    }
    if (!user?.isActive)
      throw new ApiError(422, 'DISABLED', 'This account is disabled.')
    if (invitation && user.email !== profile.email) throw invalid()
    stage('session')
    const target = user
    await session.issue(res, target, true, async () => {
      stage('persist-login')
      const current = await users.updateOne(
        {
          ...query,
          _id: target.id,
          isActive: true,
          tokenVersion: target.tokenVersion,
        },
        {
          $set: {
            [p + '.lastLogin']: new Date(),
            [p + '.email']: profile.email,
            [p + '.name']: profile.name,
          },
          $push: event('Signed in with ' + p),
        },
      )
      if (!current.matchedCount) throw invalid()
      stage('session-ready')
    })
  })
  router.get('/connected-accounts', async (req, res) => {
    const actor = await session.authenticate(req)
    const u = await users
      .findById(actor.id)
      .select('+google +github +passwordHash')
    if (!u) throw invalid()
    const offer = await flows.findOne({
      _id: digest(cookie(req, pending)),
      owner: actor.id,
      step: 'pending',
      expires: valid(),
      version: u.tokenVersion,
    })
    send(res, {
      enabled: available(),
      password: !!u.passwordHash,
      google: u.google,
      github: u.github,
      pending: offer?.p,
    })
  })
  router.post('/accounts/confirm', async (req, res) => {
    const { user, version } = await session.recent(req)
    const { provider: p } = parse(
      z.strictObject({ provider: z.enum(providers) }),
      req.body,
    )
    const offer = await flows.findOneAndDelete({
      _id: digest(cookie(req, pending)),
      p,
      owner: user.id,
      step: 'pending',
      expires: valid(),
      version,
    })
    res.clearCookie(pending, options)
    if (!offer || offer.step !== 'pending') throw invalid()
    await attach(p, offer.profile, user.id, version)
    send(res, { linked: true })
  })
  router.post('/accounts/password', async (req, res) => {
    await limit(req)
    const { user, version } = await session.recent(req)
    const { password } = parse(
      z.strictObject({
        password: z
          .string()
          .max(256)
          .refine((v) => v.trim().length >= 12),
      }),
      req.body,
    )
    const changed = await users.updateOne(
      {
        _id: user.id,
        isActive: true,
        tokenVersion: version,
        passwordHash: { $exists: false },
      },
      {
        $set: { passwordHash: await hashPassword(password) },
        $inc: { tokenVersion: 1 },
        $push: event('Password set'),
      },
    )
    if (!changed.modifiedCount) throw conflict()
    send(res, { changed: true })
  })
  return router
}
