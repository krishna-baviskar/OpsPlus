import { randomUUID } from 'node:crypto'
import {
  tenantAuth,
  allowedIds,
  active,
  manager,
  roleIn,
  denied,
  type Organisation,
} from '../tenancy.ts'
import { Router, type Request, type Response } from 'express'
import { SignJWT, jwtVerify } from 'jose'
import { z } from 'zod'
import { ApiError, parse, send } from '../../middleware/api.ts'
import type { Role, Users } from './user.ts'
import { verifyPassword } from './password.ts'

export const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i)
  .toLowerCase()
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
export const tokenPolicy = { issuer: 'opsplus', audience: 'opsplus-api' }
export type Actor = {
  selfService?: boolean
  tenant?: Organisation
  id: string
  name: string
  email: string
  role: Role
  isActive: boolean
}
const login = z.strictObject({ email, password: z.string().min(1).max(256) })
const unauthorized = () =>
  new ApiError(401, 'UNAUTHENTICATED', 'Valid authentication is required.')

export function permit(actor: Actor, ...allowed: Role[]) {
  if (!allowed.includes(actor.role))
    throw new ApiError(403, 'FORBIDDEN', 'This action is not permitted.')
}

function publicUser(
  user: Pick<Actor, 'id' | 'name' | 'email' | 'role' | 'isActive'> & {
    selfService?: boolean | null
  },
): Actor {
  return {
    ...(user.selfService && { selfService: true }),
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  }
}

export function auth(
  users: Users,
  secret: string,
  production = false,
  loadDirectory?: (actor: Actor, verified: boolean) => Promise<unknown>,
) {
  const cookie = {
    path: '/api/auth/session',
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: production,
  }
  const cookieName = (id: string) =>
    (production ? '__Secure-' : '') + 'opsplus-' + id
  const key = Buffer.from(secret)
  const attempts = new Map<string, number>()
  let windowEndsAt = 0

  function claimLoginAttempt(ip: string) {
    const now = Date.now()
    if (now >= windowEndsAt) {
      attempts.clear()
      windowEndsAt = now + 60_000
    }
    const count = attempts.get(ip) ?? 0
    if (count >= 10 || (count === 0 && attempts.size >= 4096)) {
      throw new ApiError(
        429,
        'LOGIN_RATE_LIMIT',
        'Too many login attempts. Try again in a minute.',
      )
    }
    attempts.set(ip, count + 1)
  }

  async function authenticate(request: Request): Promise<Actor> {
    const token = request
      .get('authorization')
      ?.match(/^Bearer ([\w.-]{1,2048})$/i)?.[1]
    if (!token) throw unauthorized()
    return (await verify(token)).user
  }

  async function verify(token: string, sessionId?: string) {
    let expires: number

    let identity: { id: string; version: number; issued: number }
    try {
      const { payload } = await jwtVerify(token, key, {
        ...tokenPolicy,
        algorithms: ['HS256'],
        requiredClaims: ['sub', 'iat', 'exp'],
        maxTokenAge: '15m',
      })
      if (sessionId && payload.jti !== sessionId) throw unauthorized()
      expires = payload.exp!
      identity = {
        id: objectId.parse(payload.sub),
        issued: z.number().parse(payload.iat),
        version: z.number().int().nonnegative().parse(payload.ver),
      }
    } catch {
      throw unauthorized()
    }
    const user = await users.findOne({
      _id: identity.id,
      isActive: true,
      tokenVersion: identity.version,
    })
    if (!user) throw unauthorized()
    return {
      user: publicUser(user),
      verified: user.verifiedAt instanceof Date,
      issued: identity.issued,
      version: identity.version,
      expires,
    }
  }

  const router = Router()
  // A tab identifies its own HttpOnly cookie. Other routes still require a bearer.
  router.post('/session', async (req, res) => {
    const { sessionId, logout } = parse(
      z.strictObject({ sessionId: z.uuid(), logout: z.boolean().optional() }),
      req.body,
    )
    const name = cookieName(sessionId)
    if (logout) {
      res.clearCookie(name, cookie)
      return send(res, { signedOut: true })
    }
    const token = req
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(name + '='))
      ?.slice(name.length + 1)
    if (!token || token.length > 2048) throw unauthorized()
    const started = performance.now()
    const { user, expires, verified } = await verify(token, sessionId)
    const checked = performance.now()
    const directory = await loadDirectory?.(user, verified)
    res.locals.timings = {
      sessionMs: Math.round(checked - started),
      directoryMs: Math.round(performance.now() - checked),
    }
    const expiresIn = expires - Math.floor(Date.now() / 1000)
    if (expiresIn <= 0) throw unauthorized()
    send(res, { user, accessToken: token, expiresIn, sessionId, directory })
  })
  router.get('/assignees', async (request, response) => {
    const actor = await tenantAuth(users.db, authenticate)(request)
    const selection = request.get('X-Project')
    if (actor.tenant) {
      const o = actor.tenant,
        member = active(o, actor.id)!
      const list =
        selection && selection !== 'all'
          ? [selection]
          : manager(member)
            ? []
            : member.projects.map((g) => g.project)
      if (list.some((x) => !roleIn(member, x))) throw denied()
      const ids = list.length
        ? [...new Set(list.flatMap((p) => allowedIds(o, p)))]
        : o.members
            .filter(
              (m) =>
                m.status === 'Active' &&
                (manager(m) ||
                  m.projects.some((g) =>
                    ['ADMIN', 'ENGINEER'].includes(g.role),
                  )),
            )
            .map((m) => m.id)
      const result = await users
        .find({ _id: { $in: ids }, isActive: true })
        .select('name')
        .sort({ name: 1 })
      return send(
        response,
        result.map((v) => ({ id: v.id, name: v.name })),
      )
    }
    let members: string[] | undefined
    if (selection && selection !== 'all' && selection !== 'default') {
      const { projects, visible, slug, missing } =
        await import('../projects.ts')
      const project = await projects(users.db).findOne({
        ...visible(actor),
        slug: parse(slug, selection),
        archived: false,
      })
      if (!project) throw missing()
      members = project.members
        .filter((m) => m.role === 'ENGINEER')
        .map((m) => m.id)
    }
    const people = await users
      .find({
        isActive: true,
        selfService: { $ne: true },
        ...(members
          ? {
              $or: [
                { role: 'ADMIN' },
                { role: 'ENGINEER', _id: { $in: members } },
              ],
            }
          : { role: { $in: ['ENGINEER', 'ADMIN'] } }),
      })
      .select('name')
      .sort({ name: 1, _id: 1 })
      .limit(500)
      .lean()
    send(
      response,
      people.map((person) => ({ id: String(person._id), name: person.name })),
    )
  })
  router.post('/login', async (request, response) => {
    claimLoginAttempt(request.ip ?? 'unknown')
    const input = parse(login, request.body)
    const started = performance.now()
    const user = await users
      .findOne({ email: input.email })
      .select('+passwordHash')
    const loaded = performance.now()
    const match = await verifyPassword(input.password, user?.passwordHash)
    const checked = performance.now()
    response.locals.timings = {
      lookupMs: Math.round(loaded - started),
      passwordMs: Math.round(checked - loaded),
    }
    if (!user?.isActive || !match) throw unauthorized()
    const persist = request.get('X-OpsPlus-Session') === 'tab'
    await issue(response, user, persist)
  })
  async function issue(
    response: Response,
    user: InstanceType<Users>,
    persist = true,
    beforeSend?: () => Promise<void>,
  ) {
    const checked = performance.now()
    response.locals.timings ??= {}
    const actor = publicUser(user)
    const directory = persist
      ? await loadDirectory?.(actor, user.verifiedAt instanceof Date)
      : undefined
    response.locals.timings.directoryMs = Math.round(
      performance.now() - checked,
    )
    const sessionId = randomUUID()
    const accessToken = await new SignJWT({ ver: user.tokenVersion })
      .setJti(sessionId)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer(tokenPolicy.issuer)
      .setAudience(tokenPolicy.audience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(key)
    await beforeSend?.()
    if (persist)
      response.cookie(cookieName(sessionId), accessToken, {
        ...cookie,
        maxAge: 900000,
      })
    send(response, {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: actor,
      directory,
      ...(persist && { sessionId }),
    })
  }
  async function recent(req: Request) {
    const token = req
      .get('authorization')
      ?.match(/^Bearer ([\w.-]{1,2048})$/i)?.[1]
    if (!token) throw unauthorized()
    const result = await verify(token)
    if (Date.now() / 1000 - result.issued > 300)
      throw new ApiError(
        403,
        'RECENT',
        'Sign out and sign in again before changing connected accounts.',
      )
    return result
  }
  router.get('/me', async (request, response) =>
    send(response, await authenticate(request)),
  )
  return { router, authenticate, issue, recent }
}
