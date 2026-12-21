import { projectActor, workspaceKey, parent } from '../tenancy.ts'
import { randomBytes, createPrivateKey } from 'node:crypto'
import { SignJWT } from 'jose'
import { Router } from 'express'
import type { Connection } from 'mongoose'
import { z } from 'zod'
import { ApiError, parse, send } from '../../middleware/api.ts'
import type { Config } from '../../config/env.ts'
import { permit, type auth } from '../auth/auth.ts'
import { projects, slug, missing } from '../projects.ts'

export const numeric = z.number().int().positive()
export const fullName = z
  .string()
  .regex(/^[a-zA-Z0-9-]{1,100}\/[a-zA-Z0-9_.-]{1,150}$/)
  .refine((n) => !['.', '..'].includes(n.split('/')[1]!))
export const repoUrl = z
  .string()
  .trim()
  .regex(/^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9._-]+\/?$/i)
  .transform((v) =>
    v
      .slice(19)
      .replace(/\/$/, '')
      .replace(/\.git$/i, '')
      .toLowerCase(),
  )
  .pipe(fullName)
export const repoInfo = z.object({
  id: numeric,
  full_name: fullName,
  archived: z.boolean().optional(),
  private: z.boolean().optional(),
  has_issues: z.boolean().optional(),
})
const token = z.object({
  token: z.string().min(1),
  expires_at: z.string().optional(),
  permissions: z.object({ issues: z.string().optional() }).optional(),
})
const nonce = () => randomBytes(32).toString('hex')
export class RemoteError extends Error {
  status: number
  delay: number
  limited: boolean
  constructor(r: Response) {
    super('GitHub request failed')
    this.status = r.status
    this.limited =
      r.status === 429 ||
      (r.status === 403 &&
        (r.headers.has('retry-after') ||
          r.headers.get('x-ratelimit-remaining') === '0'))
    this.delay = Math.max(
      Number(r.headers.get('retry-after')) * 1000 || 0,
      Number(r.headers.get('x-ratelimit-reset')) * 1000 - Date.now() || 0,
      60000,
    )
  }
}
async function call(
  url: string,
  credential?: string,
  body?: object,
  method = body ? 'POST' : 'GET',
) {
  const r = await fetch(url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Accept: 'application/json',
      ...(credential && { Authorization: 'Bearer ' + credential }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new RemoteError(r)
  if (r.status === 204) return null
  return r.json() as Promise<unknown>
}
export const github = (
  path: string,
  key: string,
  body?: object,
  method?: string,
) => call('https://api.github.com' + path, key, body, method)
type VerificationStage =
  'private-key' | 'jwt-sign' | 'installation-token' | 'repository-metadata'

async function verifyStep<T>(
  stage: VerificationStage,
  run: () => T | Promise<T>,
): Promise<T> {
  const started = performance.now()
  try {
    return await run()
  } catch (error) {
    // Never log raw crypto errors, credentials, repository names or GitHub payloads.
    const remote = error instanceof RemoteError ? error : undefined
    const reason = remote
      ? remote.limited
        ? 'rate-limited'
        : 'github-rejected'
      : stage === 'private-key'
        ? 'key-parse-failed'
        : stage === 'jwt-sign'
          ? 'signing-failed'
          : error instanceof z.ZodError || error instanceof SyntaxError
            ? 'invalid-response'
            : error instanceof ApiError
              ? 'repository-id-mismatch'
              : error instanceof Error && error.name === 'TimeoutError'
                ? 'timeout'
                : 'request-failed'
    console.error(
      JSON.stringify({
        event: 'github.verification.failure',
        stage,
        reason,
        status: remote?.status,
        durationMs: Math.round(performance.now() - started),
      }),
    )
    throw error
  }
}

type Access = 'read' | 'write'
const tokens = new WeakMap<
  Config,
  Map<string, Promise<{ value: string; until: number }>>
>()
export function invalidate(cfg: Config, installation: number, id: number) {
  for (const mode of ['read', 'write'])
    tokens.get(cfg)?.delete([installation, id, mode].join(':'))
}
export async function installationToken(
  cfg: Config,
  installation: number,
  id: number,
  access: Access = 'read',
): Promise<string> {
  let cache = tokens.get(cfg)
  if (!cache) {
    cache = new Map()
    tokens.set(cfg, cache)
  }
  const key = [installation, id, access].join(':')
  const prior = cache.get(key)
  if (prior) {
    const t = await prior
    if (t.until > Date.now() + 60000) return t.value
    if (cache.get(key) !== prior)
      return installationToken(cfg, installation, id, access)
  }
  if (cache.size >= 256) cache.delete(cache.keys().next().value!)
  const pending = mint(cfg, installation, id, access)
  cache.set(key, pending)
  try {
    const result = await pending
    if (!result.until && cache.get(key) === pending) cache.delete(key)
    return result.value
  } catch (e) {
    if (cache.get(key) === pending) cache.delete(key)
    throw e
  }
}
async function mint(
  cfg: Config,
  installation: number,
  id: number,
  access: Access,
) {
  const now = Math.floor(Date.now() / 1000)
  const key = await verifyStep('private-key', () =>
    createPrivateKey(cfg.GITHUB_APP_PRIVATE_KEY!.replaceAll('\\n', '\n')),
  )
  const jwt = await verifyStep('jwt-sign', () =>
    new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(cfg.GITHUB_APP_ID!)
      .setIssuedAt(now - 60)
      .setExpirationTime(now + 480)
      .sign(key),
  )
  const result = await verifyStep('installation-token', async () =>
    token.parse(
      await github(
        '/app/installations/' + installation + '/access_tokens',
        jwt,
        {
          repository_ids: [id],
          permissions: { issues: access, metadata: 'read' },
        },
      ),
    ),
  )
  if (access === 'write' && result.permissions?.issues !== 'write')
    throw new RemoteError(new Response(null, { status: 403 }))
  return {
    value: result.token,
    until: Date.parse(result.expires_at ?? '') || 0,
  }
}
export async function verifyRepo(
  cfg: Config,
  r: { installation: number; id: number; name?: string },
) {
  const key = await installationToken(cfg, r.installation, r.id)
  return verifyStep('repository-metadata', async () => {
    const info = repoInfo.parse(
      await github('/repositories/' + r.id, key).catch((e) => {
        if (e instanceof RemoteError && e.status === 401)
          invalidate(cfg, r.installation, r.id)
        throw e
      }),
    )
    if (
      info.id !== r.id ||
      info.archived ||
      info.has_issues === false ||
      (r.name &&
        info.full_name.split('/')[0]!.toLowerCase() !==
          r.name.split('/')[0]!.toLowerCase())
    )
      throw missing()
    return { key, name: info.full_name }
  })
}
type Choice = { id: number; name: string; installation: number }
type Grant = {
  organisationId?: string
  state: string
  ticket: string
  projectId: string
  user: string
  expires: Date
  status: string
  choices: Choice[]
}
export type Repository = Choice & {
  organisationId?: string
  projectId: string
  status: string
  next: Date
  last?: Date
  checkpoint?: Date
  page: number
  count: number
  attempt: number
  lease?: string
  until?: Date
  started?: Date
  error?: string
  generation: string
  initial: boolean
  manual?: boolean
  scan?: {
    state: 'open' | 'closed' | 'all'
    since?: string
    until?: string
    label?: string
  }
  stats?: {
    fetched: number
    created: number
    existing: number
    skipped: number
  }
}
export const repos = (c: Connection) =>
  c.db!.collection<Repository>('repositories')
export async function initGithub(c: Connection) {
  await Promise.all([
    repos(c).createIndex({ id: 1 }, { unique: true }),
    repos(c).createIndex({ status: 1, next: 1 }),
    c
      .db!.collection('githubGrants')
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    c
      .db!.collection('githubGrants')
      .createIndex({ state: 1 }, { unique: true }),
    c
      .db!.collection('githubIssues')
      .createIndex({ repositoryId: 1, id: 1 }, { unique: true }),
    c
      .db!.collection('githubIssues')
      .createIndex({ projectId: 1, updated_at: -1 }),
    c
      .db!.collection('githubDeliveries')
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    c
      .db!.collection('githubComments')
      .createIndex({ projectId: 1, repositoryId: 1, issueId: 1, created: 1 }),
    c
      .db!.collection('githubHistory')
      .createIndex({ projectId: 1, incidentId: 1, at: -1 }),
    c.db!.collection('repositories').createIndex({ projectId: 1, status: 1 }),
    c
      .db!.collection('githubIssues')
      .createIndex({ projectId: 1, synced: -1, id: -1 }),
    c.db!.collection('syncHistory').createIndex({ projectId: 1, at: -1 }),
  ])
}
export function githubApp(
  c: Connection,
  cfg: Config,
  authenticate: ReturnType<typeof auth>['authenticate'],
) {
  const db = c.db!,
    grants = db.collection<Grant>('githubGrants'),
    router = Router()
  const base = '/integrations/github'
  router.post(base + '/start', async (req, res) => {
    const actor = await authenticate(req)
    const { projectId: inputId, existing } = parse(
      z.strictObject({ projectId: slug, existing: z.boolean() }),
      req.body,
    )
    permit(projectActor(actor, inputId), 'ADMIN')
    const projectId = workspaceKey(actor, inputId)
    if (!cfg.GITHUB_APP_ID)
      throw new ApiError(
        409,
        'APP',
        'Ask the operator to configure the GitHub App on the API and worker.',
      )
    if (
      (await grants.countDocuments({
        user: actor.id,
        expires: { $gt: new Date() },
      })) >= 20
    )
      throw new ApiError(429, 'LIMIT', 'Too many attempts.')
    const state = nonce(),
      ticket = nonce()
    await grants.insertOne({
      state,
      ticket,
      organisationId: actor.tenant?.slug ?? 'legacy',
      projectId,
      user: actor.id,
      status: 'Waiting',
      choices: [],
      expires: new Date(Date.now() + 600000),
    })
    const url = existing
      ? 'https://github.com/login/oauth/authorize?client_id=' +
        cfg.GITHUB_CLIENT_ID +
        '&redirect_uri=' +
        encodeURIComponent(cfg.GITHUB_CALLBACK_URL!) +
        '&state=' +
        state
      : 'https://github.com/apps/' +
        cfg.GITHUB_APP_SLUG +
        '/installations/new?state=' +
        state
    send(res, { ticket, url })
  })
  router.get(base + '/callback', async (req, res) => {
    const state = parse(z.string().regex(/^[0-9a-f]{64}$/), req.query.state)
    const g = await grants.findOneAndUpdate(
      { state, status: 'Waiting', expires: { $gt: new Date() } },
      { $set: { status: 'Checking' } },
    )
    if (!g) throw missing()
    try {
      const code = z.string().min(1).max(512).parse(req.query.code)
      const result = await call(
        'https://github.com/login/oauth/access_token',
        undefined,
        {
          client_id: cfg.GITHUB_CLIENT_ID,
          client_secret: cfg.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: cfg.GITHUB_CALLBACK_URL,
        },
      )
      const key = z
        .object({ access_token: z.string().min(1) })
        .parse(result).access_token
      const choices: Choice[] = []
      const wanted =
        req.query.installation_id === undefined
          ? undefined
          : z.coerce.number().int().positive().parse(req.query.installation_id)
      const list = z
        .object({
          installations: z.array(z.object({ id: numeric, app_id: numeric })),
        })
        .parse(await github('/user/installations?per_page=100', key))
      for (const item of list.installations) {
        if (
          item.app_id !== Number(cfg.GITHUB_APP_ID) ||
          (wanted && item.id !== wanted)
        )
          continue
        for (let page = 1; page <= 10; page++) {
          const data = z
            .object({
              repositories: z.array(
                repoInfo.extend({
                  permissions: z.object({ admin: z.boolean() }).optional(),
                }),
              ),
            })
            .parse(
              await github(
                '/user/installations/' +
                  item.id +
                  '/repositories?per_page=100&page=' +
                  page,
                key,
              ),
            )
          for (const repo of data.repositories)
            if (repo.permissions?.admin)
              choices.push({
                id: repo.id,
                name: repo.full_name,
                installation: item.id,
              })
          if (data.repositories.length < 100) break
        }
      }
      if (!choices.length) throw missing()
      await grants.updateOne(
        { _id: g._id },
        { $set: { choices, status: 'Ready' } },
      )
      res
        .type('text')
        .send(
          'GitHub access verified. Close this tab and select repositories in OpsPlus.',
        )
    } catch {
      await grants.updateOne({ _id: g._id }, { $set: { status: 'Denied' } })
      res
        .status(400)
        .type('text')
        .send(
          'Access denied or incomplete. Return to OpsPlus and authorise an installation you administer.',
        )
    }
  })
  router.post(base + '/choices', async (req, res) => {
    const a = await authenticate(req)
    const query = parse(
      z.strictObject({ ticket: z.string().length(64), projectId: slug }),
      req.body,
    )
    permit(projectActor(a, query.projectId), 'ADMIN')
    const grant = await grants.findOne({
      ...query,
      projectId: workspaceKey(a, query.projectId),
      user: a.id,
      expires: { $gt: new Date() },
    })
    if (!grant) throw missing()
    send(res, {
      status: grant.status,
      choices: grant.choices.map((x) => x.name),
    })
  })
  return router
}
export function repositoryRoutes(
  c: Connection,
  cfg: Config,
  schedule: (
    target: Pick<Repository, 'id' | 'projectId' | 'generation'>,
  ) => void,
) {
  const router = Router({ mergeParams: true }),
    db = c.db!,
    connections = repos(c)
  router.post('/repositories', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const projectId: string = res.locals.project.slug
    const { url, ticket } = parse(
      z.strictObject({ url: repoUrl, ticket: z.string().length(64) }),
      req.body,
    )
    const grant = await db.collection<Grant>('githubGrants').findOne({
      user: res.locals.actor.id,
      projectId,
      ticket,
      status: 'Ready',
      expires: { $gt: new Date() },
    })
    const choice = grant?.choices.find((x) => x.name.toLowerCase() === url)
    if (!choice)
      throw new ApiError(403, 'GRANT', 'Authorise this repository first.')
    const { id } = choice
    if (
      cfg.GITHUB_REPOSITORY_IDS.includes(id) ||
      (await db
        .collection('incidents')
        .findOne({ 'github.repositoryId': id, projectId: { $ne: projectId } }))
    )
      throw new ApiError(409, 'LEGACY', 'Repository already reserved.')
    const { name } = await verifyRepo(cfg, choice).catch(() => {
      throw new ApiError(
        422,
        'ACCESS',
        'GitHub access check failed. Reconnect and retry.',
      )
    })
    if (!(await projects(c).findOne({ slug: projectId, archived: false })))
      throw missing()
    const organisationId = parent(projectId) ?? 'legacy'
    if (
      organisationId !== 'legacy' &&
      (await connections.findOne({
        installation: choice.installation,
        organisationId: { $ne: organisationId },
      }))
    )
      throw new ApiError(409, 'INSTALLATION', 'Installation reserved.')
    try {
      await db.collection('githubOwners').updateOne(
        { installation: choice.installation, organisationId },
        {
          $setOnInsert: { installation: choice.installation, organisationId },
        },
        { upsert: true },
      )
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        throw new ApiError(
          409,
          'INSTALLATION',
          'This installation is reserved to another organisation.',
        )
      throw e
    }
    const doc = {
      ...choice,
      organisationId,
      projectId,
      name,
      generation: nonce(),
      status: 'Queued',
      next: new Date(),
      count: 0,
      page: 1,
      attempt: 0,
      initial: true,
    }
    try {
      await connections.replaceOne(
        { id, projectId, status: { $in: ['Disconnected', 'Reconnect'] } },
        doc,
        { upsert: true },
      )
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 11000)
        throw new ApiError(
          409,
          'TAKEN',
          'Repository already connected or reserved.',
        )
      throw e
    }
    schedule(doc)
    send(res, { id, name, status: doc.status }, 202)
  })
  router.post('/repositories/:id/:action', async (req, res) => {
    permit(res.locals.actor, 'ADMIN')
    const id = parse(z.coerce.number().int().positive(), req.params.id)
    const action = parse(
      z.enum(['sync', 'disconnect', 'refresh', 'resume']),
      req.params.action,
    )
    const filter = { id, projectId: String(res.locals.project.slug) }
    const r = await connections.findOne(filter)
    if (!r) throw missing()
    const match = { ...filter, generation: r.generation }
    // Resume without resetting the checkpoint, lease, pagination or retry delay.
    if (
      action === 'resume' ||
      (action === 'sync' &&
        ['Queued', 'Synchronizing', 'Partial'].includes(r.status))
    ) {
      if (
        ['Queued', 'Synchronizing', 'Partial', 'Completed'].includes(r.status)
      )
        schedule(match)
      send(res, { ok: true }, 202)
      return
    }
    if (action === 'disconnect')
      await connections.updateOne(match, {
        $set: { status: 'Disconnected', generation: nonce() },
        $unset: { lease: '', until: '' },
      })
    else if (action === 'refresh') {
      const info = await verifyRepo(cfg, r).catch(() => {
        throw new ApiError(
          422,
          'ACCESS',
          'Reconnect to refresh GitHub metadata.',
        )
      })
      await connections.updateOne(match, { $set: { name: info.name } })
    } else {
      const result = await connections.updateOne(
        { ...match, status: { $in: ['Completed', 'Failed'] } },
        {
          $set: {
            status: 'Queued',
            manual: true,
            next: new Date(),
            attempt: 0,
            count: 0,
            page: 1,
          },
          $unset: { started: '', error: '' },
        },
      )
      if (!result.matchedCount)
        throw new ApiError(
          409,
          'BUSY',
          'Already queued or reconnection required.',
        )
      schedule(match)
    }
    send(res, { ok: true })
  })
  router.get('/sync-jobs', async (_, res) =>
    send(
      res,
      await db
        .collection('syncHistory')
        .find({ projectId: res.locals.project.slug })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
    ),
  )
  return router
}
