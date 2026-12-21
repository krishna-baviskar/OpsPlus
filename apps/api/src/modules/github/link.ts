import { randomUUID } from 'node:crypto'
import { Types, type Connection } from 'mongoose'
import { z } from 'zod'
import { ApiError, parse } from '../../middleware/api.ts'
import { missing } from '../projects.ts'
import { parent } from '../tenancy.ts'
import { repos, numeric, type Repository } from './app.ts'

const label = z.string().trim().min(1).max(50)
const names = z.array(label).max(50)
export const policySchema = z
  .strictObject({
    defaultRepo: numeric.nullable().default(null),
    auto: z.boolean().default(false),
    incoming: z
      .enum(['project', 'all', 'manual', 'priority'])
      .default('project'),
    exclude: names.default([]),
    priorities: z
      .array(label)
      .length(4)
      .default(['priority:p1', 'priority:p2', 'priority:p3', 'priority:p4']),
    priority: z.boolean().default(false),
    title: z.boolean().default(true),
    body: z.boolean().default(true),
    comments: z.boolean().default(true),
    close: z.boolean().default(true),
    reopen: z.boolean().default(true),
    cancel: z.boolean().default(false),
    statusLabels: z.boolean().default(false),
  })
  .refine(
    (v) =>
      new Set(v.priorities.map((x) => x.toLowerCase())).size === 4 &&
      (!v.auto || v.defaultRepo !== null),
  )
export type Policy = z.infer<typeof policySchema>
export const settings = (c: Connection) =>
  c.db!.collection<{ _id: string; policy: Policy; revision: number }>(
    'githubPolicies',
  )
export async function policy(c: Connection, id: string) {
  return (
    (await settings(c).findOne({ _id: id }))?.policy ?? policySchema.parse({})
  )
}
export const publicText = z
  .string()
  .max(30000)
  .refine(
    (v) =>
      !/(?:mongodb(?:\+srv)?:\/\/|-----BEGIN [^-]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|Bearer\s+)[\w.-]{8,}|\beyJ[\w-]+\.[\w-]+\.[\w-]+|(?:password|api[_-]?key|secret|access[_-]?token)\s*[:=]\s*\S|<!--\s*opsplus:)/i.test(
        v,
      ),
    'Remove sensitive content or reserved markers.',
  )
export const fields = z.strictObject({
  title: publicText.refine(
    (v) => !!v.trim() && v.length <= 200 && !/[\r\n]/.test(v),
  ),
  body: publicText,
  labels: names,
  assignees: z.array(z.string().regex(/^[a-zA-Z0-9-]{1,39}$/)).max(10),
  milestone: numeric.nullable(),
})
export const publication = z.strictObject({
  repo: numeric,
  fields,
  confirmed: z.literal(true),
})
export type Fields = z.infer<typeof fields>
export type Snapshot = Fields & {
  state: string
  id: number
  number: number
  updated: string
  created: string
  node?: string
  author: string
  milestoneTitle?: string
}
export type Op =
  | 'create'
  | 'link'
  | 'edit'
  | 'comment'
  | 'refresh'
  | 'lifecycle'
  | 'editComment'
  | 'deleteComment'
export type Job = {
  key: string
  repo: number
  installation: number
  op: Op
  actor: string
  created: Date
  next: Date
  attempt: number
  version: number
  state:
    | 'Pending'
    | 'Synchronizing'
    | 'Synchronized'
    | 'Retry scheduled'
    | 'Permission required'
    | 'Conflict'
    | 'Disconnected'
    | 'Failed'
  lease?: string
  until?: Date
  sent?: boolean
  error?: string
  last?: Date
  desired?: Fields
  comment?: string
  commentId?: number
  commentUpdated?: string
  number?: number
  base?: Snapshot
  remote?: Snapshot
  localStatus?: string
  localPriority?: string
  confirmed?: boolean
  review?: string
}
export type Row = {
  projectId: string
  organisationId?: string
  version: number
  incidentNumber: string
  status: string
  priority: string
  source: string
  shortDescription: string
  assignedTo?: Types.ObjectId
  reportedBy?: Types.ObjectId
  updatedAt: Date
  github?: {
    repositoryId: number
    repositoryFullName: string
    issueId: number
    issueNumber: number
    issueUrl: string
    issueAuthor: string
    deliveryId: string
  }
  bridge?: Job
  githubDirty?: boolean
  githubRevision?: number
  githubRequest?: string
  githubLease?: string
  githubUntil?: Date
  githubReservation?: string
  activity: Record<string, unknown>[]
}
export const rows = (c: Connection) => c.db!.collection<Row>('incidents')
export const trail = (c: Connection) => c.db!.collection('githubHistory')
export const comments = (c: Connection) =>
  c.db!.collection<{
    _id: string
    id: number
    projectId: string
    repositoryId: number
    issueId: number
    author: string
    body: string
    created: Date
    updated: Date
    deleted: boolean
    actor?: string
  }>('githubComments')
export const activeStatus = { $nin: ['Disconnected', 'Reconnect'] }
export async function connected(c: Connection, projectId: string, id: number) {
  const r = await repos(c).findOne({ projectId, id, status: activeStatus })
  if (!r) throw missing()
  return r
}
export function job(
  r: Repository,
  actor: string,
  op: Op,
  version: number,
): Job {
  return {
    repo: r.id,
    installation: r.installation,
    key: randomUUID(),
    actor,
    op,
    version,
    attempt: 0,
    created: new Date(),
    next: new Date(),
    state: 'Pending',
  }
}
export const marker = (key: string) => '<!-- opsplus:' + key + ' -->'
export function clean(text: string) {
  return text.replace(/\n*<!-- opsplus:[a-f0-9-]{36} -->/g, '')
}
export function conflict(
  message = 'Synchronization changed. Reload before trying again.',
): never {
  throw new ApiError(409, 'SYNC_CONFLICT', message)
}
export async function prepare(
  c: Connection,
  projectId: string,
  actor: string,
  value: unknown,
) {
  const input = parse(publication, value)
  const r = await connected(c, projectId, input.repo)
  return { ...job(r, actor, 'create', 0), desired: input.fields }
}
export async function record(
  c: Connection,
  projectId: string,
  actor: string,
  action: string,
  info: Record<string, unknown>,
) {
  await trail(c).insertOne({
    projectId,
    organisationId: parent(projectId) ?? 'legacy',
    actor,
    action,
    at: new Date(),
    ...info,
  })
}
export async function signal(
  c: Connection,
  projectId: string,
  repositoryId: number,
  issueId: number,
) {
  await rows(c).updateOne(
    {
      projectId,
      'github.repositoryId': repositoryId,
      'github.issueId': issueId,
    },
    { $set: { githubDirty: true }, $inc: { githubRevision: 1 } },
  )
}
export const duplicate = (e: unknown) =>
  e instanceof Error && 'code' in e && e.code === 11000
export function mappedPriority(labels: string[], p: Policy) {
  const found = p.priorities.flatMap((name, i) =>
    labels.some((l) => l.toLowerCase() === name.toLowerCase())
      ? ['P' + (i + 1)]
      : [],
  )
  return found.length > 1 ? 'Conflict' : found[0]
}
export const deliveries = (c: Connection) =>
  c.db!.collection<{
    _id: string
    at: Date
    projectId: string
    repositoryId: number
    expires: Date
  }>('githubDeliveries')
