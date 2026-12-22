import { Router } from 'express'
import { Types, type Connection } from 'mongoose'
import { z } from 'zod'
import type { Config } from '../../config/env.ts'
import { ApiError, parse, send } from '../../middleware/api.ts'
import { permit, objectId, type Actor } from '../auth/auth.ts'
import { missing, type Project } from '../projects.ts'
import { numeric, github, repos, RemoteError } from './app.ts'
import { issues } from './issues.ts'
import { access } from './operations.ts'
import {
  settings,
  policySchema,
  policy,
  comments,
  deliveries,
  record,
  rows,
  activeStatus,
  trail,
  fields,
  job,
  conflict,
  connected,
  publicText,
  duplicate,
  type Job,
} from './link.ts'
function delayed(job?: Job) {
  if (!job) return false
  if (job.state === 'Synchronizing')
    return !!job.until && +job.until <= Date.now()
  return (
    (job.state === 'Pending' || job.state === 'Retry scheduled') &&
    +job.next <= Date.now() - 60000
  )
}
const command = z.strictObject({
  version: z.number().int().nonnegative(),
  key: z.uuid().optional(),
  confirmed: z.literal(true),
  action: z.enum([
    'create',
    'link',
    'refresh',
    'edit',
    'retry',
    'resume',
    'unlink',
    'comment',
    'editComment',
    'deleteComment',
    'remote',
    'merge',
  ]),
  repo: numeric.optional(),
  number: numeric.optional(),
  fields: fields.optional(),
  comment: publicText.optional(),
  commentId: numeric.optional(),
  updated: z.iso.datetime().optional(),
})
export function bridgeRoutes(
  c: Connection,
  cfg: Config,
  dispatch: (
    project: string,
    id: string,
    key: string,
    manual?: boolean,
  ) => void,
) {
  const router = Router({ mergeParams: true })
  const table = rows(c)
  router.get('/github/bridge', async (_, res) => {
    const p: Project = res.locals.project
    if (p.archived) throw missing()
    const [list, configuration] = await Promise.all([
      repos(c)
        .find(
          { projectId: p.slug, status: activeStatus },
          {
            projection: {
              _id: 0,
              id: 1,
              name: 1,
              status: 1,
              last: 1,
              stats: 1,
            },
          },
        )
        .toArray(),
      settings(c).findOne({ _id: p.slug }),
    ])
    send(res, {
      repos: list,
      policy: configuration?.policy ?? policySchema.parse({}),
      revision: configuration?.revision ?? 0,
    })
  })
  router.get('/github/bridge/options/:repo', async (req, res) => {
    permit(res.locals.actor, 'ADMIN', 'ENGINEER')
    const p: Project = res.locals.project
    if (p.archived) throw missing()
    const r = await connected(
      c,
      p.slug,
      parse(z.coerce.number().int().positive(), req.params.repo),
    )
    try {
      const { key, path, info } = await access(cfg, r, true)
      const get = (suffix: string) =>
        github(path + '/' + suffix + '?per_page=100', key)
      const [labels, assignees, milestones] = await Promise.all([
        get('labels'),
        get('assignees'),
        get('milestones'),
      ])
      send(res, {
        name: info.full_name,
        public: info.private !== true,
        labels: z
          .array(
            z.object({
              name: z.string(),
              color: z.string().regex(/^[a-fA-F0-9]{6}$/),
            }),
          )
          .parse(labels),
        assignees: z.array(z.object({ login: z.string() })).parse(assignees),
        milestones: z
          .array(
            z.object({ number: numeric, title: z.string(), state: z.string() }),
          )
          .parse(milestones),
      })
    } catch (error) {
      if (
        error instanceof RemoteError &&
        [403, 422].includes(error.status) &&
        !error.limited
      )
        throw new ApiError(
          409,
          'PERMISSIONS',
          'Approve Issues read and write on the GitHub installation.',
        )
      throw new ApiError(502, 'OPTIONS', 'Could not verify repository access.')
    }
  })
  router.post('/github/bridge/settings', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const projectId: string = res.locals.project.slug
    const input = parse(
      z.strictObject({
        revision: z.number().int().nonnegative(),
        policy: policySchema,
      }),
      req.body,
    )
    if (input.policy.defaultRepo)
      await connected(c, projectId, input.policy.defaultRepo)
    const result = await settings(c)
      .updateOne(
        { _id: projectId, revision: input.revision },
        { $set: { policy: input.policy }, $inc: { revision: 1 } },
        { upsert: input.revision === 0 },
      )
      .catch((e) => {
        if (duplicate(e)) conflict()
        throw e
      })
    if (!result.modifiedCount && !result.upsertedCount) conflict()
    await record(c, projectId, res.locals.actor.id, 'Policy changed', {
      revision: input.revision + 1,
      policy: input.policy,
    })
    send(res, { saved: true })
  })
  router.post('/github/bridge/import', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const projectId: string = res.locals.project.slug
    const { repo, ...scan } = parse(
      z
        .strictObject({
          repo: numeric,
          state: z.enum(['open', 'closed', 'all']),
          since: z.iso.datetime().optional(),
          until: z.iso.datetime().optional(),
          label: z.string().trim().min(1).max(50).optional(),
        })
        .refine(
          (v) =>
            !v.since || !v.until || Date.parse(v.since) <= Date.parse(v.until),
        ),
      req.body,
    )
    const result = await repos(c).updateOne(
      { projectId, id: repo, status: { $in: ['Completed', 'Failed'] } },
      {
        $set: {
          scan,
          page: 1,
          count: 0,
          status: 'Queued',
          attempt: 0,
          next: new Date(),
          manual: true,
          initial: false,
        },
        $unset: { stats: '', started: '', error: '' },
      },
    )
    if (!result.matchedCount)
      conflict('Repository unavailable or already queued.')
    await record(
      c,
      projectId,
      res.locals.actor.id,
      'Historical import queued',
      { repositoryId: repo },
    )
    send(res, { queued: true }, 202)
  })
  router.get('/github/bridge/health', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const projectId: string = res.locals.project.slug
    const repo = parse(
      z.coerce.number().int().positive().optional(),
      req.query.repo,
    )
    const scope = { projectId, ...(repo && { repositoryId: repo }) }
    const filter = { projectId, ...(repo && { 'bridge.repo': repo }) }
    const [counts, linked, last, webhook, worker, recent] = await Promise.all([
      table
        .aggregate([
          { $match: { ...filter, 'bridge.state': { $exists: true } } },
          { $group: { _id: '$bridge.state', count: { $sum: 1 } } },
        ])
        .toArray(),
      table.countDocuments({ ...filter, 'github.issueId': { $exists: true } }),
      trail(c).findOne(
        { ...scope, action: 'Synchronized' },
        { sort: { at: -1 }, projection: { at: 1 } },
      ),
      deliveries(c).findOne(scope, { sort: { at: -1 }, projection: { at: 1 } }),
      c
        .db!.collection('heartbeats')
        .findOne({}, { sort: { at: -1 }, projection: { at: 1 } }),
      trail(c)
        .find(scope, {
          projection: {
            action: 1,
            at: 1,
            incidentId: 1,
            repositoryId: 1,
            operation: 1,
            reason: 1,
          },
        })
        .sort({ at: -1 })
        .limit(25)
        .toArray(),
    ])
    send(res, {
      counts,
      linked,
      last: last?.at,
      webhook: webhook?.at,
      worker: worker?.at,
      recent,
    })
  })
  router.get('/github/bridge/:id', async (req, res) => {
    const pid: string = res.locals.project.slug
    const id = parse(objectId, req.params.id)
    const row = await table.findOne(
      { projectId: pid, _id: new Types.ObjectId(id) },
      { projection: { bridge: 1, github: 1, version: 1, githubDirty: 1 } },
    )
    if (!row) throw missing()
    const admin = res.locals.actor.role === 'ADMIN'
    const [history, discussion] = await Promise.all([
      trail(c)
        .find({ projectId: pid, incidentId: id })
        .sort({ at: -1 })
        .limit(30)
        .toArray(),
      row.github
        ? comments(c)
            .find({
              projectId: pid,
              repositoryId: row.github.repositoryId,
              issueId: row.github.issueId,
            })
            .sort({ created: -1 })
            .limit(50)
            .toArray()
        : [],
    ])
    const j = row.bridge
    send(res, {
      version: row.version,
      link: row.github,
      state: j?.state ?? (row.github ? 'Linked' : 'Not linked'),
      key: j?.key,
      operation: j?.op,
      error: j?.error,
      last: j?.last,
      delayed: delayed(j),
      review: j?.review,
      base: j?.base,
      dirty: row.githubDirty,
      ...(admin && { desired: j?.desired, remote: j?.remote }),
      history,
      comments: discussion,
    })
  })
  router.post('/github/bridge/:id', async (req, res) => {
    const actor: Actor = res.locals.actor
    permit(actor, 'ADMIN', 'ENGINEER')
    const pid: string = res.locals.project.slug
    const id = parse(objectId, req.params.id)
    const input = parse(command, req.body)
    const where = { projectId: pid, _id: new Types.ObjectId(id) }
    const row = await table.findOne(where)
    if (!row) throw missing()
    const old = row.bridge
    if (row.version !== input.version || input.key !== old?.key) conflict()
    if (
      row.assignedTo &&
      String(row.assignedTo) !== actor.id &&
      input.action !== 'comment'
    )
      permit(actor, 'ADMIN')
    if (input.action === 'resume') {
      if (!cfg.GITHUB_APP_ID) conflict('GitHub App is not configured.')
      if (!old || !delayed(old))
        return conflict('Check synchronization status again.')
      dispatch(pid, id, old.key, true)
      return send(res, { state: old.state, key: old.key }, 202)
    }
    if (
      ['Pending', 'Synchronizing', 'Retry scheduled'].includes(old?.state ?? '')
    )
      conflict('Synchronization is in progress.')
    const filter = {
      ...where,
      githubLease: { $exists: false },
      version: row.version,
      'bridge.key': old?.key ?? { $exists: false },
      'bridge.state': old?.state ?? { $exists: false },
    }
    const op = input.action
    if (op === 'unlink') {
      permit(actor, 'ADMIN')
      if (!row.github) conflict()
      if (
        !(
          await table.updateOne(filter, {
            $unset: {
              bridge: '',
              github: '',
              githubDirty: '',
              githubReservation: '',
            },
            $inc: { version: 1 },
          })
        ).matchedCount
      )
        conflict()
      await issues(c).updateOne(
        {
          projectId: pid,
          id: row.github.issueId,
          repositoryId: row.github.repositoryId,
        },
        {
          $unset: { incidentId: '', incidentNumber: '' },
          $set: { detached: true },
        },
      )
      await record(c, pid, actor.id, 'Unlinked', {
        incidentId: id,
        issueId: row.github.issueId,
        repositoryId: row.github.repositoryId,
      })
      return send(res, { unlinked: true })
    }
    const repo = row.github?.repositoryId ?? old?.repo ?? input.repo
    if (!repo) throw missing()
    const r = await connected(c, pid, repo)
    if (input.repo && repo !== input.repo) throw missing()
    const rules = await policy(c, pid)
    let next: Job
    if (op === 'retry') {
      if (
        !old ||
        old.state === 'Synchronized' ||
        (old.state === 'Conflict' && old.remote)
      )
        conflict()
      if (old.actor !== actor.id) permit(actor, 'ADMIN')
      if (old.installation !== r.installation) conflict('Installation changed.')
      next = { ...old, attempt: 0, next: new Date(), state: 'Pending' }
      if (
        next.state === 'Pending' &&
        old.state === 'Disconnected' &&
        row.github &&
        !old.desired &&
        !old.comment
      )
        next = {
          ...job(r, actor.id, 'refresh', row.version),
          base: old.base,
          localStatus: old.localStatus,
        }
      delete next.error
    } else if (op === 'create' || op === 'link') {
      if (row.github || old) conflict('An issue is linked or reserved.')
      next = job(r, actor.id, op, row.version)
      if (op === 'create') {
        if (!input.fields) conflict('Confirm the public issue preview.')
        next.desired = input.fields
      } else {
        const issue = await issues(c).findOne({
          projectId: pid,
          repositoryId: r.id,
          number: input.number,
          incidentId: { $exists: false },
        })
        if (!issue || !input.number || issue.body.includes('<!-- opsplus:'))
          throw missing()
        next.number = issue.number
        next.base = {
          ...issue,
          updated: issue.updated_at.toISOString(),
          created: issue.created_at.toISOString(),
          author: issue.user,
          milestone: issue.milestone?.number ?? null,
        }
      }
    } else {
      if (!row.github) conflict()
      if (
        old &&
        old.state !== 'Synchronized' &&
        !['remote', 'merge'].includes(op)
      )
        conflict('Resolve or retry the pending operation first.')
      next = {
        ...job(
          r,
          actor.id,
          op === 'merge' ? 'edit' : op === 'remote' ? 'refresh' : op,
          row.version,
        ),
        base: old?.base,
        localStatus: old?.localStatus,
        localPriority: old?.localPriority,
        last: old?.last,
      }
      if (op === 'merge' || op === 'remote') {
        permit(actor, 'ADMIN')
        if (!old?.remote) conflict()
        if (op === 'merge') next.base = old.remote
      }
      if (next.op === 'edit') {
        if (!input.fields || !next.base) conflict()
        next.desired = input.fields
      }
      if (['comment', 'editComment', 'deleteComment'].includes(op)) {
        if (!rules.comments) conflict('Public comments disabled.')
        if (op !== 'deleteComment') {
          if (!input.comment?.trim()) conflict('Enter a public comment.')
          next.comment = input.comment
        }
        if (op !== 'comment') {
          const comment = await comments(c).findOne({
            projectId: pid,
            repositoryId: r.id,
            issueId: row.github.issueId,
            id: input.commentId,
            deleted: false,
            actor: actor.id,
          })
          if (
            !comment ||
            !input.commentId ||
            comment.updated.toISOString() !== input.updated
          )
            conflict('Comment has changed.')
          next.commentId = input.commentId
          next.commentUpdated = input.updated.replace('.000Z', 'Z')
        }
      }
    }
    const changed = await table
      .updateOne(filter, {
        $set: {
          bridge: next,
          ...(next.op === 'link' &&
            next.base && { githubReservation: r.id + ':' + next.base.id }),
        },
        $inc: { version: 1 },
      })
      .catch((e) => {
        if (duplicate(e)) conflict('This issue is already linked.')
        throw e
      })
    if (!changed.matchedCount) conflict()
    await record(c, pid, actor.id, 'Queued', {
      incidentId: id,
      repositoryId: r.id,
      correlation: next.key,
      operation: op,
    })
    dispatch(pid, id, next.key)
    send(res, { state: 'Pending', key: next.key }, 202)
  })
  return router
}
