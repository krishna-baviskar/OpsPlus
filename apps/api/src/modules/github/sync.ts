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
        ...(done && { started: '', error: '', manual: '' }),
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
    if (r.checkpoint && !r.initial)
      params.set('since', new Date(+r.checkpoint - 60000).toISOString())
    const items =
      r.initial && !p.preferences.open && !p.preferences.closed
        ? []
        : z
            .array(z.unknown())
            .max(100)
            .parse(await github('/repos/' + name + '/issues?' + params, key))
    let count = r.page === 1 ? 0 : r.count
    for (const item of items) {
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
    }
    if (items.length === 100)
      await commit({
        started,
        name,
        count,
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
          page: 1,
          initial: false,
          status: 'Completed',
          checkpoint: started,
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
    (event === 'repository' && ['deleted', 'transferred'].includes(action))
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
    ].includes(action)
  )
    return { outcome: 'ignored' }
  const p = await projects(c).findOne({ slug: r.projectId, archived: false })
  if (
    !p ||
    (!p.preferences.automatic &&
      !p.preferences.metadata &&
      !p.preferences.closure)
  )
    return { outcome: 'ignored' }
  const result = await ingest(c, service, p, r, issue, deliveryId, 'automatic')
  return {
    outcome: result?.created ? 'created' : result ? 'synchronized' : 'ignored',
    incidentId:
      result && 'incidentId' in result ? result.incidentId : undefined,
  }
}
