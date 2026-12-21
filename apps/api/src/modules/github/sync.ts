import { notify, storeComment } from './operations.ts'
import { deliveries, duplicate, record, signal, rows, policy } from './link.ts'
import { parent, organisations } from '../tenancy.ts'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Connection } from 'mongoose'
import type { Config } from '../../config/env.ts'
import { projects } from '../projects.ts'
import type { IncidentService } from '../incidents/service.ts'
import {
  github,
  RemoteError,
  repos,
  verifyRepo,
  type Repository,
} from './app.ts'
import { ingest } from './issues.ts'

// Bound each serverless invocation. A later request or worker can resume the saved page.
export async function syncBatch(
  c: Connection,
  cfg: Config,
  service: IncidentService,
  target: Pick<Repository, 'id' | 'projectId' | 'generation'>,
) {
  const deadline = Date.now() + 45000
  for (let page = 0; page < 3 && Date.now() < deadline; page++) {
    if (!(await syncPage(c, cfg, service, target))) break
  }
}

// Each repository owns one durable job slot. Commit one page per lease.
export async function syncPage(
  c: Connection,
  cfg: Config,
  service: IncidentService,
  target?: Pick<Repository, 'id' | 'projectId' | 'generation'>,
) {
  const table = repos(c),
    now = new Date(),
    lease = randomUUID()
  const r = await table.findOneAndUpdate(
    {
      ...(target && {
        id: target.id,
        projectId: target.projectId,
        generation: target.generation,
      }),
      $or: [
        {
          status: { $in: ['Queued', 'Completed', 'Partial'] },
          next: { $lte: now },
        },
        { status: 'Synchronizing', until: { $lte: now } },
      ],
    },
    {
      $set: { status: 'Synchronizing', lease, until: new Date(+now + 120000) },
    },
    { sort: { next: 1 }, returnDocument: 'before' },
  )
  if (!r) return false
  const own = {
    id: r.id,
    generation: r.generation,
    lease,
    status: 'Synchronizing',
  }
  const started = r.started ?? now
  const history = c.db!.collection('syncHistory')
  async function commit(fields: Partial<Repository>, done = false) {
    const result = await table.updateOne(own, {
      $set: fields,
      $unset: {
        lease: '',
        until: '',
        ...(done && { started: '', error: '', manual: '', scan: '' }),
      },
    })
    if (result.modifiedCount && fields.status !== 'Queued')
      await history.insertOne({
        at: new Date(),
        name: r!.name,
        organisationId: parent(r!.projectId) ?? 'legacy',
        projectId: r!.projectId,
        status: fields.status,
        count: fields.count ?? r!.count,
        stats: fields.stats,
      })
  }
  try {
    const p = await projects(c).findOne({ slug: r.projectId, archived: false })
    if (
      !p ||
      (parent(r.projectId) &&
        !(await organisations(c).findOne({
          slug: parent(r.projectId),
          archived: false,
        })))
    ) {
      await commit({ status: 'Disconnected' })
      return true
    }
    if (
      !p.preferences.automatic &&
      !p.preferences.metadata &&
      !p.preferences.closure &&
      !r.initial &&
      !r.manual
    ) {
      await commit(
        { status: 'Completed', next: new Date(+now + 3600000) },
        true,
      )
      return true
    }
    const { key, name } = await verifyRepo(cfg, r)
    const params = new URLSearchParams({
      state:
        r.initial && p.preferences.open !== p.preferences.closed
          ? p.preferences.open
            ? 'open'
            : 'closed'
          : 'all',
      sort: 'updated',
      direction: 'asc',
      per_page: '100',
      page: String(r.page),
    })
    if (r.scan) {
      params.set('state', r.scan.state)
      if (r.scan.label) params.set('labels', r.scan.label)
      if (r.scan.since) params.set('since', r.scan.since)
    } else if (r.checkpoint && !r.initial)
      params.set('since', new Date(+r.checkpoint - 60000).toISOString())
    const items =
      r.initial && !p.preferences.open && !p.preferences.closed
        ? []
        : z
            .array(z.unknown())
            .max(100)
            .parse(await github('/repos/' + name + '/issues?' + params, key))
    let count = r.page === 1 ? 0 : r.count
    const stats = (r.page === 1 ? undefined : r.stats) ?? {
      fetched: 0,
      created: 0,
      existing: 0,
      skipped: 0,
    }
    for (const item of items) {
      stats.fetched++
      if (
        r.scan?.until &&
        item &&
        typeof item === 'object' &&
        'updated_at' in item &&
        Date.parse(String(item.updated_at)) > Date.parse(r.scan.until)
      ) {
        stats.skipped++
        continue
      }
      if (!(await table.findOne({ ...own, until: { $gt: new Date() } })))
        return true
      const result = await ingest(
        c,
        service,
        p,
        { ...r, name },
        item,
        randomUUID(),
        r.initial ? 'initial' : r.manual ? 'manual' : 'automatic',
      )
      if (result) count++
      if (result?.created) stats.created++
      else if (result && 'incidentId' in result && result.incidentId)
        stats.existing++
      else stats.skipped++
    }
    if (items.length === 100)
      await commit({
        started,
        name,
        count,
        stats,
        page: r.page + 1,
        status: 'Queued',
        next: new Date(),
        attempt: 0,
      })
    else
      await commit(
        {
          name,
          count,
          stats,
          page: 1,
          initial: false,
          status: 'Completed',
          ...(!r.scan && { checkpoint: started }),
          last: new Date(),
          next: new Date(Date.now() + 3600000),
          attempt: 0,
        },
        true,
      )
  } catch (e) {
    const rate = e instanceof RemoteError && e.limited
    const lost =
      e instanceof RemoteError &&
      !rate &&
      [401, 403, 404, 422].includes(e.status)
    const attempt = r.attempt + 1,
      delay = rate ? e.delay : Math.min(900000, 15000 * 2 ** attempt)
    await commit({
      attempt,
      started,
      status: lost
        ? 'Reconnect'
        : attempt >= 5
          ? 'Failed'
          : r.page > 1
            ? 'Partial'
            : 'Queued',
      error: lost
        ? 'Access unavailable. Reconnect GitHub.'
        : rate
          ? 'GitHub rate limit reached.'
          : 'Sync interrupted. Check permissions and retry.',
      next: new Date(Date.now() + delay),
    })
  }
  return true
}

export async function routeEvent(
  c: Connection,
  service: IncidentService,
  event: string,
  data: unknown,
  deliveryId: string,
) {
  const payload = z
    .object({
      installation: z.object({ id: z.number().int().positive() }),
      action: z.string(),
      repository: z.object({ id: z.number().int().positive() }).optional(),
      repositories_removed: z
        .array(z.object({ id: z.number().int().positive() }))
        .optional(),
      issue: z.unknown().optional(),
      comment: z.unknown().optional(),
    })
    .safeParse(data)
  if (!payload.success)
    return typeof data === 'object' && data && 'installation' in data
      ? { outcome: 'ignored' }
      : undefined
  const {
    installation: { id: installation },
    action,
    repository,
    repositories_removed,
    issue,
  } = payload.data
  const table = repos(c)
  if (
    (event === 'installation' && ['deleted', 'suspend'].includes(action)) ||
    (event === 'installation_repositories' && action === 'removed') ||
    (event === 'repository' &&
      ['deleted', 'transferred', 'archived'].includes(action))
  ) {
    const filter =
      event === 'installation'
        ? {}
        : {
            id: {
              $in:
                event === 'repository'
                  ? [repository?.id ?? 0]
                  : (repositories_removed?.map((v) => v.id) ?? []),
            },
          }
    const affected = await table
      .find({
        installation,
        ...filter,
        status: { $nin: ['Disconnected', 'Reconnect'] },
      })
      .toArray()
    await table.updateMany(
      { installation, ...filter, status: { $ne: 'Disconnected' } },
      {
        $set: {
          status: 'Reconnect',
          generation: randomUUID(),
          error: 'Repository access changed. Reconnect GitHub.',
        },
      },
    )
    for (const repo of affected) {
      await record(c, repo.projectId, 'github', 'Access revoked', {
        deliveryId,
        repositoryId: repo.id,
        action,
      })
      await rows(c).updateMany(
        { projectId: repo.projectId, 'bridge.repo': repo.id },
        {
          $set: {
            'bridge.state': 'Disconnected',
            'bridge.error': 'Repository access revoked',
          },
          $unset: { githubLease: '', githubUntil: '' },
        },
      )
    }
    return { outcome: 'revoked' }
  }
  if (!repository) return { outcome: 'ignored' }
  const r = await table.findOne({
    id: repository.id,
    installation,
    status: { $nin: ['Disconnected', 'Reconnect'] },
  })
  if (
    !r ||
    (parent(r.projectId) &&
      !(await organisations(c).findOne({
        slug: parent(r.projectId),
        archived: false,
      })))
  )
    return { outcome: 'ignored' }
  const receipt = deliveries(c)
  if (await receipt.findOne({ _id: deliveryId }))
    return { outcome: 'duplicate' }
  const finish = async () => {
    await record(c, r.projectId, 'github', 'Webhook received', {
      repositoryId: r.id,
      deliveryId,
      event,
      action,
      direction: 'inbound',
    })
    await receipt
      .insertOne({
        _id: deliveryId,
        at: new Date(),
        projectId: r.projectId,
        repositoryId: r.id,
        expires: new Date(Date.now() + 30 * 86400000),
      })
      .catch((e) => {
        if (!duplicate(e)) throw e
      })
  }
  const p = await projects(c).findOne({ slug: r.projectId, archived: false })
  if (!p) return { outcome: 'ignored' }
  if (
    event === 'issue_comment' &&
    ['created', 'edited', 'deleted'].includes(action)
  ) {
    const ref = z
      .object({
        id: z.number().int().positive(),
        pull_request: z.unknown().optional(),
      })
      .safeParse(issue)
    if (
      !ref.success ||
      ref.data.pull_request ||
      !(await policy(c, r.projectId)).comments
    )
      return { outcome: 'ignored' }
    await storeComment(
      c,
      r,
      ref.data.id,
      payload.data.comment,
      action === 'deleted',
    )
    const linked = await rows(c).findOne({
      projectId: r.projectId,
      'github.repositoryId': r.id,
      'github.issueId': ref.data.id,
    })
    if (linked)
      await notify(c, linked, { key: deliveryId }, 'GitHub comment ' + action)
    await finish()
    return { outcome: 'synchronized' }
  }
  if (event === 'issues' && ['deleted', 'transferred'].includes(action)) {
    const ref = z.object({ id: z.number().int().positive() }).parse(issue)
    await rows(c).updateOne(
      {
        projectId: r.projectId,
        'github.repositoryId': r.id,
        'github.issueId': ref.id,
      },
      {
        $set: {
          'bridge.state': 'Disconnected',
          'bridge.error': 'Issue moved or deleted',
        },
        $unset: { 'bridge.lease': '', githubLease: '', githubUntil: '' },
      },
    )
    await finish()
    return { outcome: 'disconnected' }
  }
  if (event === 'repository' && action === 'renamed') {
    await table.updateOne(
      { id: r.id, generation: r.generation, status: 'Completed' },
      { $set: { next: new Date() } },
    )
    return { outcome: 'queued' }
  }
  if (
    event !== 'issues' ||
    ![
      'opened',
      'edited',
      'labeled',
      'unlabeled',
      'closed',
      'reopened',
      'assigned',
      'unassigned',
      'milestoned',
      'demilestoned',
      'locked',
      'unlocked',
    ].includes(action)
  )
    return { outcome: 'ignored' }
  if (
    !p.preferences.automatic &&
    !p.preferences.metadata &&
    !p.preferences.closure
  )
    return { outcome: 'ignored' }
  const result = await ingest(c, service, p, r, issue, deliveryId, 'automatic')
  const incoming = z
    .object({ id: z.number().int().positive() })
    .safeParse(issue)
  if (incoming.success) await signal(c, r.projectId, r.id, incoming.data.id)
  await finish()
  return {
    outcome: result?.created ? 'created' : result ? 'synchronized' : 'ignored',
    incidentId:
      result && 'incidentId' in result ? result.incidentId : undefined,
  }
}
