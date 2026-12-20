import type { Connection } from 'mongoose'
import type { Request } from 'express'
import { z } from 'zod'
import { ApiError, parse } from '../middleware/api.ts'
import type { Actor, auth } from './auth/auth.ts'
import { roles, type Role } from './auth/user.ts'

export const identifier = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/)
export const grants = z
  .array(z.strictObject({ project: identifier, role: z.enum(roles) }))
  .max(100)
  .refine((v) => new Set(v.map((x) => x.project)).size === v.length)
export const delegated = z.enum(['ADMIN', 'MEMBER'])
export type Member = {
  id: string
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  status: 'Active' | 'Suspended' | 'Removed'
  joined: Date
  projects: z.infer<typeof grants>
}
export type Invite = {
  id: string
  email: string
  inviter: string
  name: string
  message: string
  role: 'ADMIN' | 'MEMBER'
  projects: Member['projects']
  hash: string
  created: Date
  expires: Date
  status: 'Pending' | 'Accepted' | 'Revoked' | 'Declined'
  delivery: string
}
export type Organisation = {
  slug: string
  name: string
  description: string
  website: string
  logo: string
  size: string
  version: number
  archived: boolean
  members: Member[]
  invitations: Invite[]
  events: {
    actor: string
    action: string
    at: Date
    project?: string
    target?: string
  }[]
  onboarding: number
}
export const organisations = (c: Connection) =>
  c.db!.collection<Organisation>('organisations')
export const denied = () =>
  new ApiError(403, 'NO_ACCESS', 'Membership or permission required.')
export const conflict = (message = 'Access changed. Refresh and try again.') =>
  new ApiError(409, 'CONFLICT', message)
export const active = (o: Organisation, id: string) =>
  o.members.find((m) => m.id === id && m.status === 'Active')
export const manager = (m: Member) => m.role !== 'MEMBER'
export const roleIn = (m: Member, project: string): Role | undefined =>
  manager(m) ? 'ADMIN' : m.projects.find((g) => g.project === project)?.role
export const local = (key: string) => key.split('~').at(-1)!
export const parent = (key: string) =>
  key.includes('~') ? key.split('~')[0]! : undefined
export const makeKey = (org: string | undefined, id: string) =>
  org ? org + '~' + id : id
export async function initTenancy(c: Connection) {
  const orgs = organisations(c)
  await Promise.all([
    orgs.createIndex({ slug: 1 }, { unique: true }),
    orgs.createIndex({ 'members.id': 1, archived: 1 }),
    orgs.createIndex({ 'invitations.hash': 1 }),
    orgs.createIndex({ 'invitations.email': 1 }),
    c
      .db!.collection('projects')
      .createIndex({ organisationId: 1, archived: 1 }),
    c
      .db!.collection('githubOwners')
      .createIndex({ installation: 1 }, { unique: true }),
    c
      .db!.collection('users')
      .createIndex({ 'verification.hash': 1 }, { sparse: true }),
    c
      .db!.collection('users')
      .createIndex({ 'recovery.hash': 1 }, { sparse: true }),
  ])
}
export function tenantAuth(
  c: Connection,
  authenticate: ReturnType<typeof auth>['authenticate'],
) {
  return async (req: Request): Promise<Actor> => {
    const actor = await authenticate(req)
    const id = req.get('X-Organisation')
    if (!id || id === 'legacy') {
      if (actor.selfService) throw denied()
      return actor
    }
    const org = await organisations(c).findOne({
      slug: parse(identifier, id),
      archived: false,
    })
    const member = org && active(org, actor.id)
    if (!org || !member) throw denied()
    return { ...actor, tenant: org, role: manager(member) ? 'ADMIN' : 'VIEWER' }
  }
}
export const allowedIds = (org: Organisation, project: string) =>
  org.members
    .filter(
      (m) =>
        m.status === 'Active' &&
        ['ADMIN', 'ENGINEER'].includes(roleIn(m, project) ?? ''),
    )
    .map((m) => m.id)
export const workspaceKey = (a: Actor, id: string) =>
  makeKey(a.tenant?.slug, id)
export function projectActor(a: Actor, project: string) {
  if (!a.tenant) return a
  const role = roleIn(active(a.tenant, a.id)!, project)
  if (!role) throw denied()
  return { ...a, role }
}
export function record(
  org: Organisation,
  actor: string,
  action: string,
  target?: string,
  project?: string,
) {
  org.events = [
    { actor, action, at: new Date(), target, project },
    ...org.events,
  ].slice(0, 500)
}
export async function persist(c: Connection, org: Organisation) {
  const version = org.version
  org.version++
  const result = await organisations(c).replaceOne(
    { slug: org.slug, version, archived: false },
    org,
  )
  if (!result.matchedCount) throw conflict()
}
