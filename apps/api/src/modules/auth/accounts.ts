import { randomBytes } from 'node:crypto'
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
const security = {
  question: z.string().trim().min(8).max(160),
  answer: z
    .string()
    .max(256)
    .transform((v) =>
      v.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' '),
    )
    .pipe(z.string().min(4).max(256)),
}
const recoveryKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{32}$/)
const newKey = () => randomBytes(16).toString('hex')
const rejected = () =>
  new ApiError(400, 'RECOVERY', 'Check your recovery details and try again.')
const signup = z
  .strictObject({
    email,
    name,
    ...passwords,
    ...security,
    invitation: token.optional(),
  })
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
  router.get('/recovery-options', (_, res) =>
    send(res, { email: mail.enabled }),
  )
  const enabled = () => {
    if (!mail.enabled)
      throw new ApiError(
        409,
        'EMAIL_DISABLED',
        'Email recovery is unavailable. Use your saved recovery key.',
      )
  }
  const generic = { requested: true }
  router.post('/register', throttle(10), async (req, res) => {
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
    const key = newKey()
    const passwordHash = await hashPassword(data.password)
    try {
      await users.create({
        email: data.email,
        name: data.name,
        passwordHash,
        selfService: true,
        role: 'VIEWER',
        securityQuestion: data.question,
        answerHash: await hashPassword(data.answer),
        recoveryKeyHash: digest(key),
        securityEvents: [{ action: 'Registered', at: new Date() }],
      })
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        throw new ApiError(
          409,
          'REGISTER',
          'Unable to create this account. Try signing in or resetting your password.',
        )
      throw e
    }
    send(res, { recoveryKey: key }, 201)
  })
  router.post('/security-question', throttle(8), async (req, res) => {
    const actor = await authenticate(req)
    const data = parse(
      z.strictObject({
        ...security,
        currentPassword: z.string().min(1).max(256),
      }),
      req.body,
    )
    const user = await users.findById(actor.id).select('+passwordHash')
    if (
      !user ||
      !(await verifyPassword(data.currentPassword, user.passwordHash))
    )
      throw new ApiError(422, 'PASSWORD', 'Check your current password.')
    const key = newKey()
    const updated = await users.updateOne(
      {
        _id: actor.id,
        isActive: true,
        tokenVersion: user.tokenVersion,
        passwordHash: user.passwordHash,
      },
      {
        $set: {
          securityQuestion: data.question,
          answerHash: await hashPassword(data.answer),
          recoveryKeyHash: digest(key),
        },
        $unset: { recovery: 1 },
        $push: audit('Security question and recovery key updated'),
      },
    )
    if (!updated.modifiedCount) throw rejected()
    send(res, { recoveryKey: key })
  })
  router.post('/forgot-password', throttle(10), async (req, res) => {
    const data = parse(z.strictObject({ email, recoveryKey }), req.body)
    const u = await users
      .findOne({
        email: data.email,
        isActive: true,
        recoveryKeyHash: digest(data.recoveryKey),
      })
      .select('+securityQuestion')
    if (!u?.securityQuestion) throw rejected()
    send(res, { question: u.securityQuestion })
  })
  router.post('/recover', throttle(8), async (req, res) => {
    const data = parse(
      z
        .strictObject({
          email,
          recoveryKey,
          answer: security.answer,
          ...passwords,
        })
        .refine(match, { path: ['confirmPassword'] }),
      req.body,
    )
    const filter = {
      email: data.email,
      isActive: true,
      recoveryKeyHash: digest(data.recoveryKey),
    }
    const u = await users.findOne(filter).select('+answerHash')
    if (!u?.answerHash || !(await verifyPassword(data.answer, u.answerHash)))
      throw rejected()
    const key = newKey()
    const updated = await users.updateOne(
      { ...filter, _id: u._id, tokenVersion: u.tokenVersion },
      {
        $set: {
          passwordHash: await hashPassword(data.password),
          recoveryKeyHash: digest(key),
        },
        $inc: { tokenVersion: 1 },
        $unset: { recovery: 1 },
        $push: audit('Password reset with recovery key'),
      },
    )
    if (!updated.modifiedCount) throw rejected()
    send(res, { changed: true, recoveryKey: key })
  })
  // Retain optional email recovery for previously verified and legacy accounts.
  router.post('/request-reset-email', throttle(8), async (req, res) => {
    enabled()
    const input = parse(z.strictObject({ email }), req.body)
    const t = newToken(cfg.RESET_MINUTES)
    const result = await users.updateOne(
      {
        email: input.email,
        isActive: true,
        $or: [
          { verifiedAt: { $type: 'date' } },
          { selfService: { $ne: true } },
        ],
      },
      {
        $set: { recovery: { hash: t.hash, expires: t.expires } },
        $push: audit('Recovery requested'),
      },
    )
    send(res, generic, 202)
    if (result.modifiedCount)
      await mail.send(
        input.email,
        'Reset your password',
        'Choose a new password to invalidate all existing sessions.',
        'reset-password',
        t.token,
        t.expires,
      )
  })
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
        $unset: {
          recovery: 1,
          recoveryKeyHash: 1,
          answerHash: 1,
          securityQuestion: 1,
        },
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
      .select('name email verifiedAt +securityQuestion +securityEvents')
    send(res, user)
  })
  return router
}
