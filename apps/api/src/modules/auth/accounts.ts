import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { ApiError, parse, send } from '../../middleware/api.ts'
import type { Config } from '../../config/env.ts'
import { email, type auth } from './auth.ts'
import type { Users } from './user.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { newToken, digest, type Mailer } from './mail.ts'
import { organisations } from '../tenancy.ts'

const name = z.string().trim().min(1).max(100)
const password = z
  .string()
  .min(12)
  .max(256)
  .refine((v) => v.trim().length >= 12)
const passwords = { password, confirmPassword: z.string().max(256) }
const match = ({
  password,
  confirmPassword,
}: {
  password: string
  confirmPassword: string
}) => password === confirmPassword
export const token = z.string().regex(/^[a-f0-9]{64}$/)
const signup = z
  .strictObject({ email, name, ...passwords, invitation: token.optional() })
  .refine(match, { path: ['confirmPassword'] })
const passwordUpdate = z
  .strictObject({ ...passwords, token })
  .refine(match, { path: ['confirmPassword'] })
export const invalid = () =>
  new ApiError(
    410,
    'EXPIRED',
    'This link is invalid, expired or already used. Request a fresh link.',
  )
export function throttle(max: number): RequestHandler {
  const counts = new Map<string, number>()
  let until = 0
  return (req, _, next) => {
    if (Date.now() >= until) {
      until = Date.now() + 60000
      counts.clear()
    }
    const key = req.ip ?? 'unknown',
      n = counts.get(key) ?? 0
    if (n >= max || counts.size > 4096)
      throw new ApiError(429, 'LIMIT', 'Try again in a minute.')
    counts.set(key, n + 1)
    next()
  }
}
export const audit = (action: string) => ({
  securityEvents: { $each: [{ action, at: new Date() }], $slice: -100 },
})
export function accountRoutes(
  users: Users,
  authenticate: ReturnType<typeof auth>['authenticate'],
  mail: Mailer,
  cfg: Config,
) {
  const router = Router()
  const enabled = () => {
    if (!mail.enabled)
      throw new ApiError(
        409,
        'EMAIL_DISABLED',
        'An operator must configure email delivery first.',
      )
  }
  const generic = { requested: true }
  const verify = (to: string, t: ReturnType<typeof newToken>) =>
    mail.send(
      to,
      'Verify your email',
      'Confirm your email address, then sign in with your password.',
      'verify-email',
      t.token,
      t.expires,
    )
  router.post('/register', throttle(10), async (req, res) => {
    enabled()
    const data = parse(signup, req.body)
    if (
      data.invitation &&
      !(await organisations(users.db).findOne({
        archived: false,
        invitations: {
          $elemMatch: {
            email: data.email,
            hash: digest(data.invitation),
            status: 'Pending',
            expires: { $gt: new Date() },
          },
        },
      }))
    )
      throw invalid()
    const t = newToken(cfg.VERIFY_MINUTES)
    const passwordHash = await hashPassword(data.password)
    try {
      await users.create({
        email: data.email,
        name: data.name,
        passwordHash,
        selfService: true,
        role: 'VIEWER',
        verification: { hash: t.hash, expires: t.expires },
        securityEvents: [{ action: 'Registered', at: new Date() }],
      })
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        return send(res, generic, 202)
      throw e
    }
    send(res, generic, 202)
    await verify(data.email, t)
  })
  router.post('/verify-email', throttle(20), async (req, res) => {
    const data = parse(z.strictObject({ token }), req.body)
    const result = await users.updateOne(
      {
        isActive: true,
        verifiedAt: { $exists: false },
        'verification.hash': digest(data.token),
        'verification.expires': { $gt: new Date() },
      },
      {
        $set: { verifiedAt: new Date() },
        $unset: { verification: 1 },
        $push: audit('Email verified'),
      },
    )
    if (!result.modifiedCount) throw invalid()
    send(res, { verified: true })
  })
  for (const recovery of [true, false]) {
    const route = recovery ? '/forgot-password' : '/resend-verification'
    router.post(route, throttle(8), async (req, res) => {
      enabled()
      const input = parse(z.strictObject({ email }), req.body)
      const key = recovery ? 'recovery' : 'verification'
      const t = newToken(recovery ? cfg.RESET_MINUTES : cfg.VERIFY_MINUTES)
      const result = await users.updateOne(
        {
          email: input.email,
          isActive: true,
          ...(recovery
            ? {
                $or: [
                  { verifiedAt: { $type: 'date' } },
                  { selfService: { $ne: true } },
                ],
              }
            : { verifiedAt: { $exists: false } }),
        },
        {
          $set: { [key]: { hash: t.hash, expires: t.expires } },
          $push: audit(
            recovery ? 'Recovery requested' : 'Verification requested',
          ),
        },
      )
      send(res, generic, 202)
      if (result.modifiedCount) {
        if (recovery)
          await mail.send(
            input.email,
            'Reset your password',
            'Choose a new password to invalidate all existing sessions.',
            'reset-password',
            t.token,
            t.expires,
          )
        else await verify(input.email, t)
      }
    })
  }
  router.post('/reset-password', throttle(12), async (req, res) => {
    const data = parse(passwordUpdate, req.body)
    const hash = digest(data.token)
    const passwordHash = await hashPassword(data.password)
    const user = await users.findOneAndUpdate(
      {
        isActive: true,
        'recovery.hash': hash,
        'recovery.expires': { $gt: new Date() },
      },
      {
        $set: { passwordHash },
        $inc: { tokenVersion: 1 },
        $unset: { recovery: 1 },
        $push: audit('Password reset'),
      },
    )
    if (!user) throw invalid()
    send(res, { changed: true })
    await mail.send(
      user.email,
      'Security update',
      'Your password was reset. Sign in again using your new password.',
    )
  })
  router.post('/change-password', throttle(8), async (req, res) => {
    const actor = await authenticate(req)
    const data = parse(
      z
        .strictObject({
          ...passwords,
          currentPassword: z.string().min(1).max(256),
        })
        .refine(match, { path: ['confirmPassword'] }),
      req.body,
    )
    const u = await users.findById(actor.id).select('+passwordHash')
    if (!u || !(await verifyPassword(data.currentPassword, u.passwordHash)))
      throw new ApiError(422, 'PASSWORD', 'Check your current password.')
    const updated = await users.updateOne(
      { _id: actor.id, tokenVersion: u.tokenVersion, isActive: true },
      {
        $set: { passwordHash: await hashPassword(data.password) },
        $inc: { tokenVersion: 1 },
        $unset: { recovery: 1 },
        $push: audit('Password changed'),
      },
    )
    if (!updated.modifiedCount) throw invalid()
    send(res, { changed: true })
    await mail.send(
      actor.email,
      'Security update',
      'Your password was changed. All previous sessions have ended.',
    )
  })
  router.patch('/profile', throttle(15), async (req, res) => {
    const actor = await authenticate(req),
      data = parse(z.strictObject({ name }), req.body)
    await users.updateOne(
      { _id: actor.id, isActive: true },
      { $set: data, $push: audit('Name updated') },
    )
    send(res, data)
  })
  router.get('/profile', async (req, res) => {
    const actor = await authenticate(req)
    const user = await users
      .findById(actor.id)
      .select('name email verifiedAt +securityEvents')
    send(res, user)
  })
  return router
}
