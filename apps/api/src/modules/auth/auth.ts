import {
  tenantAuth,
  allowedIds,
  active,
  manager,
  roleIn,
  denied,
  type Organisation,
} from '../tenancy.ts'
import { Router, type Request } from 'express'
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

export function auth(users: Users, secret: string) {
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
    let identity: { id: string; version: number }
    try {
      const { payload } = await jwtVerify(token, key, {
        ...tokenPolicy,
        algorithms: ['HS256'],
        requiredClaims: ['sub', 'iat', 'exp'],
        maxTokenAge: '15m',
      })
      identity = {
        id: objectId.parse(payload.sub),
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
    if (!user || (user.selfService && !user.verifiedAt)) throw unauthorized()
    return {
      ...(user.selfService && { selfService: true }),
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    }
  }

  const router = Router()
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
    const user = await users
      .findOne({ email: input.email })
      .select('+passwordHash')
    const match = await verifyPassword(input.password, user?.passwordHash)
    if (!user?.isActive || !match) throw unauthorized()
    if (user.selfService && !user.verifiedAt)
      throw new ApiError(
        409,
        'VERIFY',
        'Verify your email before signing in. Use Resend verification for a new link.',
      )
    const accessToken = await new SignJWT({ ver: user.tokenVersion })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer(tokenPolicy.issuer)
      .setAudience(tokenPolicy.audience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(key)
    send(response, { accessToken, tokenType: 'Bearer', expiresIn: 900 })
  })
  router.get('/me', async (request, response) =>
    send(response, await authenticate(request)),
  )
  return { router, authenticate }
}
