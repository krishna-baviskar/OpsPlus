import { randomUUID } from 'node:crypto'
import { Types, type Connection } from 'mongoose'
import { z } from 'zod'
import type { Config } from '../../config/env.ts'
import { projects, missing } from '../projects.ts'
import { organisations, parent, active, roleIn, local } from '../tenancy.ts'
import {
  RemoteError,
  github,
  installationToken,
  invalidate,
  repoInfo,
  repos,
  type Repository,
} from './app.ts'
import { issues, external } from './issues.ts'
import {
  rows,
  connected,
  job,
  record,
  comments,
  policy,
  marker,
  clean,
  mappedPriority,
  fields,
  type Job,
  type Row,
  type Snapshot,
  type Policy,
} from './link.ts'

class Stop extends Error {
  readonly state: Job['state']
  readonly remote?: Snapshot
  constructor(state: Job['state'], message: string, remote?: Snapshot) {
    super(message)
    this.state = state
    this.remote = remote
  }
}
function stop(reason: string): never {
  throw new Stop('Disconnected', reason)
}
export function snapshot(value: unknown): Snapshot {
  const data = external.parse(value)
  if (value && typeof value === 'object' && 'pull_request' in value)
    stop('Pull request')
  return {
    id: data.id,
    number: data.number,
    node: data.node_id,
    author: data.user,
    created: data.created_at.toISOString(),
    updated: data.updated_at.toISOString(),
    title: data.title,
    body: clean(data.body),
    labels: data.labels,
    assignees: data.assignees,
    milestone: data.milestone?.number ?? null,
    milestoneTitle: data.milestone?.title,
    state: data.state,
  }
}
export const commentSchema = z.object({
  id: z.number().int().positive(),
  body: z.string().max(100000).nullable(),
  user: z.object({ login: z.string() }).nullable(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
})
export async function storeComment(
  c: Connection,
  r: Repository,
  issueId: number,
  value: unknown,
  deleted = false,
  actor?: string,
) {
  const v = commentSchema.parse(value)
  const _id = [r.id, issueId, v.id].join(':')
  const table = comments(c)
  const doc = {
    id: v.id,
    projectId: r.projectId,
    repositoryId: r.id,
    issueId,
    author: v.user?.login ?? 'deleted',
    created: new Date(v.created_at),
    updated: new Date(v.updated_at),
    body: deleted ? '' : clean(v.body ?? ''),
    deleted,
    ...(actor && { actor }),
  }
  await table.updateOne({ _id }, { $setOnInsert: doc }, { upsert: true })
  await table.updateOne(
    {
      _id,
      projectId: r.projectId,
      deleted: false,
      ...(!deleted && { updated: { $lte: doc.updated } }),
    },
    { $set: doc },
  )
}
export async function access(cfg: Config, r: Repository, write = false) {
  const key = await installationToken(
    cfg,
    r.installation,
    r.id,
    write ? 'write' : 'read',
  )
  const info = repoInfo.parse(await github('/repositories/' + r.id, key))
  if (
    info.id !== r.id ||
    info.archived ||
    info.has_issues === false ||
    info.full_name.split('/')[0]!.toLowerCase() !==
      r.name.split('/')[0]!.toLowerCase()
  )
    stop('Repository unavailable or transferred')
  return { info, key, path: '/repos/' + info.full_name }
}
async function authorize(c: Connection, item: Row, j: Job) {
  const p = await projects(c).findOne({ slug: item.projectId, archived: false })
  if (!p) stop('Project unavailable')
  const org = parent(p.slug)
  const tenant = org
    ? await organisations(c).findOne({ slug: org, archived: false })
    : null
  if (org && !tenant) stop('Organisation unavailable')
  if (j.actor !== 'system') {
    const user = await c
      .db!.collection('users')
      .findOne(
        { _id: new Types.ObjectId(j.actor), isActive: true },
        { projection: { role: 1, selfService: 1 } },
      )
    if (!user || (!tenant && user.selfService)) stop('Membership unavailable')
    const member = tenant && active(tenant, j.actor)
    const role = tenant
      ? member && roleIn(member, local(p.slug))
      : p.slug === 'default' || user.role === 'ADMIN'
        ? user.role
        : p.members.find((m) => m.id === j.actor && m.role === user.role)?.role
    if (!['ADMIN', 'ENGINEER'].includes(role))
      stop('Project permission changed')
    if (
      role !== 'ADMIN' &&
      item.assignedTo &&
      String(item.assignedTo) !== j.actor &&
      j.op !== 'comment'
    )
      stop('Assignment changed')
  }
  const r = await connected(c, p.slug, j.repo).catch((e) => {
    if (e instanceof Error && 'status' in e) stop('Repository disconnected')
    throw e
  })
  if (r.installation !== j.installation) stop('Installation changed')
  return r
}
export function desiredLabels(
  input: string[],
  rules: Policy,
  item: Pick<Row, 'status' | 'priority'>,
) {
  let labels = [...input]
  if (rules.priority) {
    labels = labels.filter(
      (l) => !rules.priorities.some((p) => p.toLowerCase() === l.toLowerCase()),
    )
    labels.push(rules.priorities[Number(item.priority.slice(1)) - 1]!)
  }
  if (rules.statusLabels) {
    labels = labels.filter(
      (l) =>
        !/^opsplus:(new|in_progress|on_hold|pending-verification|verified|closed|canceled)$/i.test(
          l,
        ),
    )
    labels.push(
      'opsplus:' +
        (item.status === 'RESOLVED'
          ? 'pending-verification'
          : item.status.toLowerCase()),
    )
  }
  return [...new Set(labels)]
}
export function lifecycle(
  before: string | undefined,
  status: string,
  p: Policy,
) {
  if (before === status) return
  if ((status === 'CLOSED' && p.close) || (status === 'CANCELED' && p.cancel))
    return 'closed'
  if (before === 'CLOSED' && status === 'IN_PROGRESS' && p.reopen) return 'open'
}
function matchesAuthor(user: string, cfg: Config) {
  return (
    !!cfg.GITHUB_APP_SLUG &&
    user.toLowerCase() === cfg.GITHUB_APP_SLUG.toLowerCase() + '[bot]'
  )
}
export function classify(
  error: unknown,
  attempt: number,
): { state: Job['state']; reason: string; delay: number } {
  const delay =
    Math.min(900000, 5000 * 2 ** attempt) + Math.floor(Math.random() * 3000)
  if (error instanceof Stop)
    return { state: error.state, reason: error.message, delay }
  if (error instanceof RemoteError) {
    if (error.limited)
      return {
        state: attempt >= 6 ? 'Failed' : 'Retry scheduled',
        reason: 'Rate limited',
        delay: Math.max(delay, error.delay),
      }
    if ([403, 422].includes(error.status))
      return {
        state: error.status === 403 ? 'Permission required' : 'Failed',
        reason:
          error.status === 403
            ? 'Approve GitHub Issues write access'
            : 'GitHub rejected fields or permissions',
        delay,
      }
    if (error.status === 401 && attempt >= 2)
      return {
        state: 'Permission required',
        reason: 'Installation authentication rejected',
        delay,
      }
    if (error.status === 404)
      return { state: 'Disconnected', reason: 'Resource unavailable', delay }
    if (error.status === 409)
      return { state: 'Conflict', reason: 'GitHub conflict', delay }
  }
  return {
    state: attempt >= 6 ? 'Failed' : 'Retry scheduled',
    reason: 'GitHub operation interrupted',
    delay,
  }
}
const locks = (c: Connection) =>
  c.db!.collection<{ _id: number; until: Date; lease: string }>('githubLocks')
export async function processLink(
  c: Connection,
  cfg: Config,
  target?: { projectId: string; id: string; key: string },
) {
  const table = rows(c),
    now = new Date(),
    lease = randomUUID()
  const row = await table.findOneAndUpdate(
    {
      ...(target && {
        projectId: target.projectId,
        _id: new Types.ObjectId(target.id),
        'bridge.key': target.key,
        'bridge.state': {
          $in: ['Pending', 'Retry scheduled', 'Synchronizing'],
        },
      }),
      $and: [
        {
          $or: [
            { githubUntil: { $exists: false } },
            { githubUntil: { $lte: now } },
          ],
        },
      ],
      $or: [
        {
          'bridge.state': { $in: ['Pending', 'Retry scheduled'] },
          'bridge.next': { $lte: now },
        },
        { 'bridge.state': 'Synchronizing', 'bridge.until': { $lte: now } },
        {
          githubDirty: true,
          'github.issueId': { $exists: true },
          $or: [
            { 'bridge.state': 'Synchronized' },
            { bridge: { $exists: false } },
          ],
        },
      ],
    },
    {
      $set: {
        githubLease: lease,
        githubUntil: new Date(+now + 120000),
      },
    },
    { returnDocument: 'before', projection: { activity: 0, description: 0 } },
  )
  if (!row) return false
  const own = { _id: row._id, projectId: row.projectId, githubLease: lease }
  const release = { githubLease: '', githubUntil: '' } as const
  const prev = row.bridge
  const repoId = prev?.repo ?? row.github!.repositoryId
  const pid = row.projectId
  const prior = prev?.state === 'Synchronized' || !prev
  const fresh = prior
    ? await repos(c).findOne({ projectId: pid, id: repoId })
    : null
  const j: Job = prior
    ? {
        ...prev,
        ...job(
          fresh ?? ({ id: repoId, installation: 0 } as Repository),
          'system',
          'refresh',
          row.version,
        ),
        sent: false,
      }
    : prev
  j.attempt++
  const identity = { projectId: pid, repositoryId: j.repo }
  const ref = {
    incidentId: String(row._id),
    repositoryId: j.repo,
    correlation: j.key,
    operation: j.op,
    attempt: j.attempt,
  }
  const log = (state: string) =>
    console.info(JSON.stringify({ event: 'github.operation', ...ref, state }))
  let cooldown = 0
  let held = false
  try {
    const gate = await locks(c)
      .findOneAndUpdate(
        { _id: j.installation, until: { $lte: now } },
        { $set: { lease, until: new Date(+now + 120000) } },
        { upsert: true, returnDocument: 'after' },
      )
      .catch((e) => {
        if (e?.code === 11000) return null
        throw e
      })
    if (!gate) {
      const lock = await locks(c).findOne({ _id: j.installation })
      await table.updateOne(own, {
        $unset: release,
        $set: {
          bridge: {
            ...j,
            state: 'Retry scheduled',
            attempt: j.attempt - 1,
            next: new Date(
              Math.max(
                Date.now() + 2000,
                Math.min(+lock!.until, Date.now() + 30000),
              ),
            ),
          },
        },
      })
      return true
    }
    held = true
    const claim = {
      ...j,
      lease,
      until: new Date(+now + 120000),
      state: 'Synchronizing' as const,
    }
    if (!(await table.updateOne(own, { $set: { bridge: claim } })).matchedCount)
      return true
    log('Synchronizing')
    const r = await authorize(c, row, j)
    const rules = await policy(c, pid)
    const state = lifecycle(j.localStatus, row.status, rules)
    const write =
      (j.op !== 'refresh' && j.op !== 'link') ||
      !!state ||
      (rules.statusLabels && j.localStatus !== row.status)
    const { info, path, key } = await access(cfg, r, write)
    const read = (suffix: string) => github(path + suffix, key)
    const mutate = async (
      suffix: string,
      data: object | undefined,
      method = 'POST',
    ) => {
      await authorize(c, row, j)
      if (
        !(
          await table.updateOne(
            {
              ...own,
              'bridge.until': { $gt: new Date() },
              ...(!j.sent && { version: row.version }),
            },
            { $set: { 'bridge.sent': true } },
          )
        ).matchedCount
      )
        throw new Stop('Conflict', 'Incident or lease changed')
      j.sent = true
      try {
        return await github(path + suffix, key, data, method)
      } catch (e) {
        if (e instanceof RemoteError && e.status < 500 && e.status !== 408)
          j.sent = false
        throw e
      }
    }
    let raw: unknown
    const tag = marker(j.key)
    const ambiguous = () => {
      throw new Stop(
        'Conflict',
        'Unconfirmed publication. Reconcile before retrying.',
      )
    }
    const check = async (v: ReturnType<typeof fields.parse>) => {
      if (v.labels.length) {
        const labels = z
          .array(z.object({ name: z.string() }))
          .parse(await read('/labels?per_page=100'))
        if (
          v.labels.some(
            (l) =>
              !labels.some((x) => x.name.toLowerCase() === l.toLowerCase()),
          )
        )
          throw new Stop('Failed', 'Use existing repository labels')
      }
      if (v.assignees.length) {
        const users = z
          .array(z.object({ login: z.string() }))
          .parse(await read('/assignees?per_page=100'))
        if (v.assignees.some((l) => !users.some((x) => x.login === l)))
          throw new Stop('Failed', 'Invalid GitHub assignee')
      }
      if (v.milestone !== null) await read('/milestones/' + v.milestone)
    }
    if (j.op === 'create') {
      if (j.sent) {
        const recent = z
          .array(z.unknown())
          .parse(
            await read(
              '/issues?state=all&sort=created&direction=desc&per_page=100',
            ),
          )
        const found = recent.filter((v) => {
          const parsed = external.safeParse(v)
          return (
            parsed.success &&
            parsed.data.body.includes(tag) &&
            matchesAuthor(parsed.data.user, cfg) &&
            !(v && typeof v === 'object' && 'pull_request' in v)
          )
        })
        if (found.length !== 1) ambiguous()
        raw = found[0]
      } else {
        const v = fields.parse(j.desired)
        v.labels = desiredLabels(v.labels, rules, row)
        await check(v)
        raw = await mutate('/issues', { ...v, body: v.body + '\n\n' + tag })
      }
    } else {
      const number = row.github?.issueNumber ?? j.number
      if (!number) throw missing()
      const target = '/issues/' + number
      raw = await read(target)
      const remote = snapshot(raw)
      if (j.base && Date.parse(remote.updated) < Date.parse(j.base.updated))
        throw new Error('Stale issue read')
      if (
        remote.number !== number ||
        (row.github && remote.id !== row.github.issueId)
      )
        stop('Issue moved')
      if (j.op === 'link' && (!j.base || j.base.id !== remote.id))
        stop('Issue changed')
      if (j.op === 'edit') {
        const v = fields.parse(j.desired)
        const base = j.base!
        const patch: Record<string, unknown> = {}
        for (const field of [
          'title',
          'body',
          'labels',
          'assignees',
          'milestone',
        ] as const) {
          const same = (a: unknown, b: unknown) =>
            JSON.stringify(a) === JSON.stringify(b)
          if (same(v[field], base[field]) || same(v[field], remote[field]))
            continue
          if (
            !same(remote[field], base[field]) ||
            (field === 'title' && !rules.title) ||
            (field === 'body' && !rules.body)
          )
            throw new Stop('Conflict', 'Shared fields changed', remote)
          patch[field] = v[field]
        }
        if ('body' in patch) {
          const original = external.parse(raw).body
          const origin = original.match(/<!-- opsplus:[a-f0-9-]{36} -->/)?.[0]
          if (origin) patch.body += '\n\n' + origin
        }
        if (Object.keys(patch).length) {
          await check(v)
          raw = await mutate(target, patch, 'PATCH')
        }
      }
      if (['comment', 'editComment', 'deleteComment'].includes(j.op)) {
        if (!rules.comments)
          throw new Stop('Permission required', 'Comment publication disabled')
        if (j.op === 'comment') {
          if (j.sent) {
            const recent = z
              .array(commentSchema)
              .parse(await read(target + '/comments?per_page=100'))
            const match = recent.filter(
              (v) =>
                v.body?.includes(tag) &&
                matchesAuthor(v.user?.login ?? '', cfg),
            )
            if (match.length !== 1) ambiguous()
            await storeComment(c, r, remote.id, match[0], false, j.actor)
          } else
            await storeComment(
              c,
              r,
              remote.id,
              await mutate(target + '/comments', {
                body: j.comment + '\n\n' + tag,
              }),
              false,
              j.actor,
            )
        } else {
          const url = '/issues/comments/' + j.commentId
          const existing = commentSchema.parse(await read(url))
          if (
            !matchesAuthor(existing.user?.login ?? '', cfg) ||
            existing.updated_at !== j.commentUpdated
          )
            throw new Stop('Conflict', 'Comment changed')
          if (j.op === 'deleteComment') {
            await mutate(url, undefined, 'DELETE')
            await storeComment(c, r, remote.id, existing, true, j.actor)
          } else
            await storeComment(
              c,
              r,
              remote.id,
              await mutate(url, { body: j.comment }, 'PATCH'),
              false,
              j.actor,
            )
        }
      }
      if (j.op === 'refresh' && write) {
        const patch: Record<string, unknown> = {}
        if (state && state !== remote.state) patch.state = state
        if (rules.statusLabels) {
          const labels = desiredLabels(
            remote.labels,
            { ...rules, priority: false },
            row,
          )
          if (labels.join() !== remote.labels.join()) {
            await check({ ...remote, labels })
            patch.labels = labels
          }
        }
        if (Object.keys(patch).length)
          raw = await mutate(target, patch, 'PATCH')
      }
    }
    const snap = snapshot(raw)
    if (
      j.op === 'create' &&
      cfg.GITHUB_APP_SLUG &&
      !matchesAuthor(snap.author, cfg)
    )
      throw new Stop('Conflict', 'Cannot verify GitHub App author')
    const incomplete =
      j.op === 'create' &&
      j.desired &&
      (!desiredLabels(j.desired.labels, rules, row).every((l) =>
        snap.labels.includes(l.toLowerCase()),
      ) ||
        !j.desired.assignees.every((a) => snap.assignees.includes(a)) ||
        snap.milestone !== j.desired.milestone)
    if (row.github && row.github.issueId !== snap.id)
      stop('Issue identity changed')
    const url =
      'https://github.com/' + info.full_name + '/issues/' + snap.number
    const link = {
      repositoryId: r.id,
      repositoryFullName: info.full_name,
      issueId: snap.id,
      issueNumber: snap.number,
      issueUrl: url,
      issueAuthor: snap.author,
      deliveryId: row.github?.deliveryId ?? j.key,
    }
    const priority = rules.priority
      ? mappedPriority(snap.labels, rules)
      : undefined
    if (priority === 'Conflict' && row.github)
      throw new Stop('Conflict', 'Multiple priority labels', snap)
    const review =
      snap.state === 'closed' && row.status !== 'CLOSED'
        ? 'External closure needs review'
        : snap.state === 'open' && row.status === 'CLOSED'
          ? 'External reopening needs review'
          : undefined
    const complete: Job = {
      ...job(r, j.actor, j.op, row.version),
      key: j.key,
      created: j.created,
      state: incomplete ? 'Conflict' : 'Synchronized',
      ...(incomplete && {
        remote: snap,
        desired: j.desired,
        error: 'GitHub omitted requested metadata. Compare and resolve.',
      }),
      attempt: j.attempt,
      base: snap,
      localStatus:
        j.op !== 'refresh' && state ? (j.localStatus ?? 'NEW') : row.status,
      localPriority: row.priority,
      last: new Date(),
      review,
    }
    const set: Record<string, unknown> = {
      github: link,
      bridge: complete,
      updatedAt: row.updatedAt,
    }
    if (
      rules.title &&
      snap.title.length <= 200 &&
      (j.op === 'edit' || (j.base && j.base.title !== snap.title))
    )
      set.shortDescription = snap.title
    if (priority && priority !== 'Conflict') set.priority = priority

    const dirty = row.githubRevision ?? 0
    const changed =
      !row.github ||
      !j.base ||
      j.base.updated !== snap.updated ||
      j.op !== 'refresh' ||
      j.localStatus !== row.status
    // A background observation must not invalidate an open resolution or
    // verification form. The separate bridge key protects issue-only edits.
    const incidentChanged =
      !row.github ||
      row.github.issueUrl !== link.issueUrl ||
      (set.shortDescription !== undefined &&
        set.shortDescription !== row.shortDescription) ||
      (set.priority !== undefined && set.priority !== row.priority)
    const result = await table.updateOne(
      {
        ...own,
        version: row.version,
        $or: [
          { githubRevision: dirty },
          { githubRevision: { $exists: false } },
        ],
      },
      {
        $unset: release,
        $set: {
          ...set,
          githubDirty: !incomplete,
          githubReservation: r.id + ':' + snap.id,
          ...(incidentChanged && { updatedAt: new Date() }),
        },
        ...(incidentChanged && { $inc: { version: 1 } }),
      },
    )
    if (!result.matchedCount) throw new Error('Concurrent change')
    const doc = external.parse(raw)
    await issues(c).updateOne(
      { ...identity, id: snap.id },
      {
        $set: {
          ...doc,
          ...identity,
          name: info.full_name,
          url,
          synced: new Date(),
          incidentId: String(row._id),
          incidentNumber: row.incidentNumber,
        },
      },
      { upsert: true },
    )
    if (changed)
      await notify(
        c,
        row,
        j,
        incomplete
          ? 'GitHub conflict'
          : (review ?? 'GitHub ' + j.op + ' synchronized'),
      )
    await record(c, pid, j.actor, complete.state, {
      ...ref,
      issueId: snap.id,
      direction: write ? 'outbound' : 'inbound',
    })
    if (complete.localStatus === row.status)
      await table.updateOne(
        {
          _id: row._id,
          projectId: pid,
          'bridge.key': j.key,
          'bridge.state': 'Synchronized',
          $or: [
            { githubRevision: dirty },
            { githubRevision: { $exists: false } },
          ],
        },
        { $set: { githubDirty: false } },
      )
    log(complete.state)
  } catch (error) {
    if (error instanceof RemoteError) {
      if (error.status === 401) invalidate(cfg, j.installation, j.repo)
      if (error.limited) cooldown = error.delay
    }
    const outcome = classify(error, j.attempt)
    const failed: Job = {
      ...j,
      state: outcome.state,
      error: outcome.reason,
      next: new Date(Date.now() + outcome.delay),
    }
    if (error instanceof Stop && error.remote) failed.remote = error.remote
    delete failed.lease
    delete failed.until
    if (
      (
        await table.updateOne(own, {
          $unset: release,
          $set: { bridge: failed },
        })
      ).matchedCount
    ) {
      await record(c, pid, j.actor, outcome.state, {
        ...ref,
        reason: outcome.reason,
      })
      if (outcome.state !== 'Retry scheduled')
        await notify(c, row, j, 'GitHub ' + outcome.state)
      log(outcome.state)
    }
  } finally {
    if (held)
      await locks(c).updateOne(
        { _id: j.installation, lease },
        { $set: { until: new Date(Date.now() + cooldown) } },
      )
  }
  return true
}

export async function notify(
  c: Connection,
  row: Row & { _id: Types.ObjectId },
  j: Pick<Job, 'key'>,
  title: string,
) {
  const projectId = row.projectId
  const org = parent(projectId)
  const p = await projects(c).findOne({ slug: projectId, archived: false })
  if (!p) return
  const tenant = org
    ? await organisations(c).findOne({ slug: org, archived: false })
    : null
  if (org && !tenant) return
  const owners = [row.assignedTo, row.reportedBy].filter(Boolean).map(String)
  const users = tenant
    ? tenant.members
        .filter((m) => {
          const role = roleIn(m, local(projectId))
          return (
            m.status === 'Active' &&
            role &&
            (owners.includes(m.id) || ['ADMIN', 'REVIEWER'].includes(role))
          )
        })
        .map((m) => m.id)
    : (
        await c
          .db!.collection('users')
          .find(
            {
              isActive: true,
              selfService: { $ne: true },
              $or: [
                { role: 'ADMIN' },
                {
                  _id: {
                    $in: owners
                      .filter(
                        (id) =>
                          projectId === 'default' ||
                          p.members.some((m) => m.id === id),
                      )
                      .map((id) => new Types.ObjectId(id)),
                  },
                },
              ],
            },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((u) => String(u._id))
  const key = 'github-' + j.key + '-' + title
  if (users.length)
    await c.db!.collection('notifications').bulkWrite(
      users.map((user) => ({
        updateOne: {
          filter: { user, key },
          update: {
            $setOnInsert: {
              user,
              key,
              title: row.incidentNumber + ' · ' + title,
              projectId,
              organisationId: org ?? 'legacy',
              incidentId: String(row._id),
              at: new Date(),
              read: false,
            },
          },
          upsert: true,
        },
      })),
    )
}
