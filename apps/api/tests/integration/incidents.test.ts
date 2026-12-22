import {
  generateKeyPairSync,
  createHmac,
  randomBytes,
  randomUUID,
} from 'node:crypto'
import { SignJWT } from 'jose'
import { Types } from 'mongoose'
import pino from 'pino'
import supertest from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { readConfig } from '../../src/config/env.ts'
import { databaseReady, openDatabase } from '../../src/database/mongoose.ts'
import { tokenPolicy } from '../../src/modules/auth/auth.ts'
import { hashPassword } from '../../src/modules/auth/password.ts'
import { phase2Routes } from '../../src/modules/phase2.ts'
import { isolatedUri } from '../fixtures/isolated-uri.ts'

const jwtSecret = randomBytes(32).toString('hex')
const webhookSecret = randomBytes(32).toString('hex')
const password = randomBytes(16).toString('hex')
const uri = new URL(isolatedUri())
const dbName = 'opsplus_test_' + randomUUID().replace(/-/g, '')
uri.pathname = '/' + dbName
const config = readConfig({
  NODE_ENV: 'test',
  MONGODB_URI: uri.href,
  JWT_SECRET: jwtSecret,
  GITHUB_WEBHOOK_SECRET: webhookSecret,
  GITHUB_REPOSITORY_IDS: '123, 456',
  GITHUB_APP_ID: '888',
  GITHUB_APP_SLUG: 'fixture',
  GITHUB_CLIENT_ID: 'fixture',
  GITHUB_CLIENT_SECRET: randomUUID(),
  GITHUB_APP_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString(),
  GITHUB_CALLBACK_URL:
    'https://ops.example.test/api/integrations/github/callback',
})
const people = {
  admin: {
    _id: new Types.ObjectId(),
    name: 'Admin',
    email: 'admin@example.test',
    role: 'ADMIN',
    isActive: true,
  },
  engineer: {
    _id: new Types.ObjectId(),
    name: 'Engineer',
    email: 'engineer@example.test',
    role: 'ENGINEER',
    isActive: true,
  },
  reviewer: {
    _id: new Types.ObjectId(),
    name: 'Reviewer',
    email: 'reviewer@example.test',
    role: 'REVIEWER',
    isActive: true,
  },
  viewer: {
    _id: new Types.ObjectId(),
    name: 'Viewer',
    email: 'viewer@example.test',
    role: 'VIEWER',
    isActive: true,
  },
  inactive: {
    _id: new Types.ObjectId(),
    name: 'Inactive',
    email: 'inactive@example.test',
    role: 'ENGINEER',
    isActive: false,
  },
}
type Person = keyof typeof people
const tokens = {} as Record<Person, string>
let connection: ReturnType<typeof openDatabase>
let api: ReturnType<typeof supertest>
const title = 'Checkout unavailable'
const manual = {
  shortDescription: title,
  description: 'Customers cannot complete their booking.',
  serviceName: 'Evenity',
  environment: 'Production',
  category: 'Application',
  impact: 1,
  urgency: 1,
}
const evidence = {
  method: 'MANUAL_TEST',
  testPerformed: 'Completed a booking',
  expectedResult: 'Ticket issued',
  actualResult: 'Ticket appeared',
  evidenceReferences: ['test-run/42'],
  passed: true,
}
const resolution = {
  resolutionCode: 'Code Fix',
  resolutionNotes: 'Corrected booking validation.',
}

async function token(user: Person, key = jwtSecret, expiry = '15m') {
  return new SignJWT({ ver: 0 })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer(tokenPolicy.issuer)
    .setAudience(tokenPolicy.audience)
    .setSubject(people[user]._id.toHexString())
    .setExpirationTime(expiry)
    .sign(Buffer.from(key))
}

beforeAll(async () => {
  connection = openDatabase(uri.href)
  await connection.asPromise()
  expect(connection.name).toBe(dbName)
  const modules = await phase2Routes(connection, config)
  const passwordHash = await hashPassword(password)
  await connection.collection('users').insertMany(
    Object.values(people).map((user) => ({
      ...user,
      passwordHash,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  )
  for (const person of Object.keys(people) as Person[])
    tokens[person] = await token(person)
  api = supertest(
    createApp({
      config,
      logger: pino({ level: 'silent' }),
      modules,
      isReady: () => databaseReady(connection),
    }),
  )
}, 15_000)

afterAll(async () => {
  if (!connection) return
  try {
    if (connection.db?.databaseName === dbName) {
      for (const name of [
        'users',
        'incidents',
        'incidentcounters',
        'githubIssues',
        'githubGrants',
        'githubComments',
        'githubHistory',
        'githubDeliveries',
        'githubLocks',
        'githubPolicies',
        'repositories',
        'projects',
        'monitors',
        'notifications',
        'checks',
        'syncHistory',
      ]) {
        const existing = await connection.db.listCollections({ name }).hasNext()
        if (existing) await connection.db.dropCollection(name)
      }
    }
  } finally {
    await connection.destroy()
  }
})

const incidents = '/api/incidents'
const bearer = (person: Person) => 'Bearer ' + tokens[person]
const create = (input = {}, person: Person = 'engineer') =>
  api
    .post(incidents)
    .set('Authorization', bearer(person))
    .send({ ...manual, ...input })
const get = (path: string, person: Person = 'admin') =>
  api.get(path).set('Authorization', bearer(person))
const mutate = (
  id: string,
  method: 'post' | 'patch',
  path: string,
  body: object,
  person: Person = 'engineer',
) =>
  api[method](incidents + '/' + id + '/' + path)
    .set('Authorization', bearer(person))
    .send(body)
const move = (
  id: string,
  toStatus: string,
  expectedVersion: number,
  options = {},
  actor?: Person,
) =>
  mutate(
    id,
    'post',
    'transitions',
    { expectedVersion, toStatus, ...options },
    actor,
  )
async function setupResolved() {
  const {
    body: {
      data: { _id: id },
    },
  } = await create().expect(201)
  await move(id, 'IN_PROGRESS', 0).expect(200)
  await move(id, 'RESOLVED', 1, resolution).expect(200)
  return id as string
}

describe('authentication and manual incidents', () => {
  it('authenticates normalized email, returns the current role and excludes password material', async () => {
    const { body } = await api
      .post('/api/auth/login')
      .send({ email: ' ENGINEER@example.test ', password })
      .expect(200)
    const me = await api
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + body.data.accessToken)
      .expect(200)
    expect(me.body.data).toEqual({
      id: people.engineer._id.toHexString(),
      name: 'Engineer',
      email: 'engineer@example.test',
      role: 'ENGINEER',
      isActive: true,
    })
    expect(body.data.user).toEqual(me.body.data)
    expect(me.body.requestId).toBe(me.headers['x-request-id'])
    await api
      .post('/api/auth/login')
      .send({ email: 'engineer@example.test', password: 'wrong' })
      .expect(401)
    await api
      .post('/api/auth/login')
      .send({ email: 'inactive@example.test', password })
      .expect(401)
  })

  it('restores only the matching browser session and keeps the original token lifetime', async () => {
    const path = '/api/auth/session'
    const login = await api
      .post('/api/auth/login')
      .set('X-OpsPlus-Session', 'tab')
      .send({ email: 'engineer@example.test', password })
      .expect(200)
    const { sessionId, accessToken, user } = login.body.data
    const cookie = login.headers['set-cookie']![0]!
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/api/auth/session')
    const pair = cookie.split(';')[0]!
    await api.post(path).send({ sessionId }).expect(401)
    await api.get('/api/auth/me').set('Cookie', pair).expect(401)
    const restored = await api
      .post(path)
      .set('Cookie', pair)
      .send({ sessionId })
      .expect(200)
    expect(login.body.data.directory).toMatchObject({
      legacy: true,
      available: [],
    })
    expect(restored.body.data.directory).toEqual(login.body.data.directory)
    expect(restored.body.data.user).toEqual(user)
    expect(restored.body.data.accessToken === accessToken).toBe(true)
    expect(restored.body.data.expiresIn).toBeLessThanOrEqual(900)
    expect(restored.headers['set-cookie']).toBeUndefined()
    const other = '33eef2fc-a0e2-42af-b01e-aea20473645d'
    await api
      .post(path)
      .set('Cookie', pair.replace(sessionId, other))
      .send({ sessionId: other })
      .expect(401)
    const out = await api
      .post(path)
      .set('Cookie', pair)
      .send({ sessionId, logout: true })
      .expect(200)
    expect(out.headers['set-cookie']![0]).toContain('Expires=Thu, 01 Jan 1970')
  })

  it('denies missing, expired, invalid, inactive and revoked bearer tokens', async () => {
    await api.get(incidents).expect(401)
    const invalid = [
      await token('admin', jwtSecret, '0s'),
      await token('admin', randomBytes(32).toString('hex')),
      tokens.inactive,
    ]
    for (const value of invalid) {
      await api
        .get(incidents)
        .set('Authorization', 'Bearer ' + value)
        .expect(401)
    }
    await connection
      .collection('users')
      .updateOne({ _id: people.viewer._id }, { $inc: { tokenVersion: 1 } })
    try {
      await get(incidents, 'viewer').expect(401)
    } finally {
      await connection
        .collection('users')
        .updateOne({ _id: people.viewer._id }, { $set: { tokenVersion: 0 } })
    }
  })

  it('rejects a viewer and concurrent manual submissions receive unique incident numbers', async () => {
    await create({}, 'viewer').expect(403)
    const results = await Promise.all(
      Array.from({ length: 8 }, () => create().expect(201)),
    )
    expect(
      new Set(results.map((result) => result.body.data.incidentNumber)).size,
    ).toBe(8)
    for (const result of results) {
      expect(result.body.data).toMatchObject({
        source: 'MANUAL',
        status: 'NEW',
        version: 0,
        priority: 'P1',
        createdBy: people.engineer._id.toHexString(),
      })
      expect(result.body.data).not.toHaveProperty('activity')
    }
  })

  it.each([
    { shortDescription: '' },
    { description: 'x'.repeat(10001) },
    { category: 'Forbidden' },
    { impact: 0 },
    { urgency: 4 },
    { priority: 'P4' },
    { status: 'CLOSED' },
    { createdBy: 'attacker' },
    { assignedTo: 'invalid-id' },
  ])('rejects invalid or server-owned creation fields', async (input) => {
    await create(input).expect(400)
  })

  it('enforces assignment roles and active engineer references', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create().expect(201)
    await create(
      { assignedTo: people.viewer._id.toHexString() },
      'admin',
    ).expect(422)
    await create(
      { assignedTo: people.inactive._id.toHexString() },
      'admin',
    ).expect(422)
    await mutate(id, 'patch', 'assignment', {
      expectedVersion: 0,
      assignedTo: people.admin._id.toHexString(),
    }).expect(403)
    const result = await mutate(
      id,
      'patch',
      'assignment',
      {
        expectedVersion: 0,
        assignedTo: people.engineer._id.toHexString(),
        assignmentGroup: 'platform',
      },
      'admin',
    ).expect(200)
    expect(result.body.data).toMatchObject({
      assignedTo: people.engineer._id.toHexString(),
      assignmentGroup: 'platform',
      version: 1,
    })
    await mutate(id, 'patch', 'assignment', {
      expectedVersion: 1,
      assignedTo: null,
    }).expect(200)
    await mutate(id, 'post', 'notes', {
      expectedVersion: 2,
      text: '  Checked the service logs.  ',
    }).expect(200)
    await get(incidents + '/' + id + '/activity', 'viewer').expect(403)
    const { body } = await get(incidents + '/' + id + '/activity').expect(200)
    expect(body.data.map((entry: { action: string }) => entry.action)).toEqual([
      'MANUAL_CREATED',
      'ASSIGNED',
      'REASSIGNED',
      'WORK_NOTE_ADDED',
    ])
    expect(body.data.at(-1)).toMatchObject({
      actorId: people.engineer._id.toHexString(),
      details: { text: 'Checked the service logs.' },
    })
    const viewer = await get(incidents + '/' + id, 'viewer').expect(200)
    expect(viewer.body.data).not.toHaveProperty('activity')
    expect(viewer.text).not.toContain('Checked the service logs.')
  })

  it('keeps one assignment and one audit entry when administrators submit conflicting assignments', async () => {
    const { body } = await create().expect(201)
    const id = body.data._id
    const collection = connection.model('Incident').collection
    const find = collection.findOne.bind(collection)
    const versions: unknown[] = []
    let release = () => {}
    let timedOut = false
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const timer = setTimeout(() => {
      timedOut = true
      release()
    }, 2000)
    const reads = vi
      .spyOn(collection, 'findOne')
      .mockImplementation(async (...args) => {
        const row = await find(...args)
        if (String(args[0]?._id) === id && versions.length < 2) {
          versions.push(row?.version)
          if (versions.length === 2) release()
          await gate
        }
        return row
      })
    const results = await Promise.all(
      ['platform', 'support'].map((assignmentGroup) =>
        mutate(
          id,
          'patch',
          'assignment',
          { expectedVersion: 0, assignmentGroup },
          'admin',
        ),
      ),
    ).finally(() => {
      clearTimeout(timer)
      reads.mockRestore()
    })
    expect(timedOut).toBe(false)
    expect(versions).toEqual([0, 0])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const winner = results.find((r) => r.status === 200)!.body.data
    const persisted = await get(incidents + '/' + id).expect(200)
    expect(persisted.body.data).toMatchObject({
      version: 1,
      assignmentGroup: winner.assignmentGroup,
    })
    const activity = await get(incidents + '/' + id + '/activity').expect(200)
    expect(
      activity.body.data.map((entry: { action: string }) => entry.action),
    ).toEqual(['MANUAL_CREATED', 'ASSIGNED'])
    expect(activity.body.data[1].details.assignmentGroup).toBe(
      winner.assignmentGroup,
    )
  })
})

const webhook = '/api/webhooks/github'
function issue(
  id: number,
  repositoryId = 123,
  action = 'opened',
  labelName = 'BuG',
) {
  return {
    action,
    repository: { id: repositoryId, full_name: 'example/project' },
    label: { name: labelName },
    issue: {
      id,
      number: id,
      title: 'GitHub checkout regression',
      body: 'A report with Unicode ✓',
      html_url: 'https://github.com/example/project/issues/' + id,
      user: { login: 'reporter' },
      labels: [{ name: labelName }],
    },
  }
}
function sign(body: string, secret = webhookSecret) {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
}
function delivery(
  body: string,
  options: {
    signature?: string | null
    event?: string
    media?: string
    id?: string
  } = {},
) {
  const req = api
    .post(webhook)
    .set('Content-Type', options.media ?? 'application/json')
    .set('X-GitHub-Event', options.event ?? 'issues')
    .set('X-GitHub-Delivery', options.id ?? randomUUID())
  if (options.signature !== null)
    req.set('X-Hub-Signature-256', options.signature ?? sign(body))
  return req.send(body)
}

describe('GitHub ingestion', () => {
  it('checks signature, content type, size, encoding and validation before writing', async () => {
    const original = JSON.stringify(issue(90))
    const originalCount = await connection
      .collection('incidents')
      .countDocuments({ source: 'GITHUB' })
    await delivery(original, { signature: null }).expect(401)
    await delivery(original, { signature: 'sha256=bad' }).expect(401)
    await delivery(original, {
      signature: sign(original, 'wrong secret'),
    }).expect(401)
    await delivery(original + ' ', { signature: sign(original) }).expect(401)
    await delivery(original, { media: 'text/plain' }).expect(415)
    await delivery('{"broken":').expect(400)
    await delivery(JSON.stringify({ action: 'opened' })).expect(400)
    await delivery(JSON.stringify(issue(90, 999))).expect(403)
    await delivery(JSON.stringify({ text: 'x'.repeat(270000) })).expect(413)
    expect(
      await connection
        .collection('incidents')
        .countDocuments({ source: 'GITHUB' }),
    ).toBe(originalCount)
  })

  it('handles ping and ignores unrelated actions, labels and pull requests', async () => {
    const ping = await delivery('{}', { event: 'ping' }).expect(200)
    expect(ping.body.data.outcome).toBe('pong')
    const payloads = [
      [issue(91), 'push'],
      [issue(91, 123, 'closed'), 'issues'],
      [issue(91, 123, 'opened', 'debugger'), 'issues'],
      [
        { ...issue(91, 123, 'labeled'), label: { name: 'unrelated' } },
        'issues',
      ],
      [
        { ...issue(91), issue: { ...issue(91).issue, pull_request: {} } },
        'issues',
      ],
    ] as const
    for (const [payload, event] of payloads) {
      const response = await delivery(JSON.stringify(payload), {
        event,
      }).expect(200)
      expect(response.body.data.outcome).toBe('ignored')
    }
  })

  it('creates a single canonical incident under concurrent delivery and preserves state and notes on replay', async () => {
    const payload = JSON.stringify(issue(100))
    const id = randomUUID()
    const responses = await Promise.all(
      Array.from({ length: 12 }, () => delivery(payload, { id })),
    )
    expect(
      responses.filter((response) => response.status === 201),
    ).toHaveLength(1)
    expect(
      responses.filter((response) => response.status === 200),
    ).toHaveLength(11)
    const ids = new Set(
      responses.map((response) => response.body.data.incidentId),
    )
    expect(ids.size).toBe(1)
    const incidentId = responses[0]?.body.data.incidentId as string
    const {
      body: { data: original },
    } = await get(incidents + '/' + incidentId).expect(200)
    expect(original).toMatchObject({
      source: 'GITHUB',
      priority: 'P3',
      github: { issueId: 100, repositoryId: 123, deliveryId: id },
    })
    await move(incidentId, 'IN_PROGRESS', 0).expect(200)
    await mutate(incidentId, 'post', 'notes', {
      expectedVersion: 1,
      text: 'Investigating webhook issue.',
    }).expect(200)
    await delivery(payload, { id }).expect(200)
    await delivery(JSON.stringify(issue(100, 123, 'closed'))).expect(200)
    const result = await get(incidents + '/' + incidentId).expect(200)
    expect(result.body.data).toMatchObject({
      status: 'IN_PROGRESS',
      version: 2,
      createdAt: original.createdAt,
    })
    const history = await get(
      incidents + '/' + incidentId + '/activity',
    ).expect(200)
    expect(
      history.body.data.map((entry: { action: string }) => entry.action),
    ).toEqual(['GITHUB_CREATED', 'STATUS_CHANGED', 'WORK_NOTE_ADDED'])
    expect(
      await connection
        .collection('incidents')
        .countDocuments({ 'github.issueId': 100 }),
    ).toBe(1)
  })

  it('creates later-labeled issues and permits the same fixture ID in a different repository', async () => {
    await delivery(JSON.stringify(issue(101, 123, 'labeled'))).expect(201)
    await delivery(JSON.stringify(issue(101, 456))).expect(201)
    await delivery(JSON.stringify(issue(102, 123))).expect(201)
    const indexes = await connection.collection('incidents').indexes()
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'github_issue_identity',
          unique: true,
          partialFilterExpression: {
            'github.repositoryId': { $type: 'number' },
            'github.issueId': { $type: 'number' },
          },
        }),
        expect.objectContaining({ name: 'incidentNumber_1', unique: true }),
      ]),
    )
    const collection = connection.collection('incidents')
    const canonical = await collection.findOne({
      'github.repositoryId': 123,
      'github.issueId': 101,
    })
    expect(canonical).toBeTruthy()
    await expect(
      collection.insertOne({
        github: canonical?.github,
        incidentNumber: 'INDEX-PROBE',
      }),
    ).rejects.toMatchObject({ code: 11000 })
  })
})

describe('lifecycle and verification', () => {
  it('advertises the resolving administrator’s return action while blocking self-verification', async () => {
    const { body } = await create().expect(201)
    const id = body.data._id
    await move(id, 'IN_PROGRESS', 0, {}, 'admin').expect(200)
    await move(id, 'RESOLVED', 1, resolution, 'admin').expect(200)
    const detail = await get(incidents + '/' + id, 'admin').expect(200)
    expect(detail.body.data.allowedActions).toHaveProperty(
      'Return to investigation',
      'IN_PROGRESS',
    )
    expect(detail.body.data.allowedActions).not.toHaveProperty(
      'Review resolution',
    )
    const viewer = await get(incidents + '/' + id, 'viewer').expect(200)
    expect(viewer.body.data.allowedActions).toEqual({})
    await mutate(
      id,
      'post',
      'verification',
      { ...evidence, expectedVersion: 2 },
      'admin',
    ).expect(403)
    await move(id, 'IN_PROGRESS', 2, {}, 'admin').expect(422)
    await move(
      id,
      'IN_PROGRESS',
      2,
      { reason: 'Recheck the resolution' },
      'admin',
    ).expect(200)
  })
  it('requires investigation, hold notes, resolution details and independent evidence before closure', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create().expect(201)
    await move(id, 'CLOSED', 0, {}, 'admin').expect(409)
    await move(id, 'IN_PROGRESS', 0, {}, 'viewer').expect(403)
    const progressed = await move(id, 'IN_PROGRESS', 0).expect(200)
    expect(progressed.body.data.firstResponseAt).toBeTruthy()
    await move(id, 'ON_HOLD', 1).expect(422)
    await move(id, 'ON_HOLD', 1, { reason: 'Awaiting deployment' }).expect(200)
    await move(id, 'IN_PROGRESS', 2).expect(200)
    await move(id, 'RESOLVED', 3).expect(422)
    await move(id, 'RESOLVED', 3, resolution).expect(200)
    await move(id, 'VERIFIED', 4, {}, 'admin').expect(409)
    await move(id, 'CLOSED', 4, {}, 'reviewer').expect(409)
    await mutate(
      id,
      'post',
      'verification',
      { expectedVersion: 4 },
      'reviewer',
    ).expect(400)
    const before = await get(incidents + '/' + id).expect(200)
    expect(before.body.data).toMatchObject({ version: 4, status: 'RESOLVED' })
    const verified = await mutate(
      id,
      'post',
      'verification',
      { ...evidence, expectedVersion: 4 },
      'reviewer',
    ).expect(200)
    expect(verified.body.data).toMatchObject({
      status: 'VERIFIED',
      verificationStatus: 'PASSED',
      verifiedBy: people.reviewer._id.toHexString(),
    })
    expect(Date.parse(verified.body.data.verifiedAt)).toBeGreaterThan(0)
    await mutate(
      id,
      'post',
      'verification',
      { ...evidence, expectedVersion: 4 },
      'reviewer',
    ).expect(409)
    await move(id, 'CLOSED', 5, {}, 'reviewer').expect(200)
    await move(id, 'IN_PROGRESS', 6, {}, 'admin').expect(422)
    await move(
      id,
      'IN_PROGRESS',
      6,
      { reason: 'The problem recurred.' },
      'admin',
    ).expect(200)
    const result = await get(incidents + '/' + id + '/activity').expect(200)
    const history = result.body.data as {
      action: string
      timestamp: string
      details?: object
    }[]
    const reopenedSla = await get(incidents + '/' + id + '/sla').expect(200)
    expect(reopenedSla.body.data[0].clocks[1]).toMatchObject({
      finished: true,
      state: 'MET',
    })
    await move(id, 'RESOLVED', 7, {
      ...resolution,
      resolutionNotes: 'Fixed recurrence.',
    }).expect(200)
    const resolvedAgain = await get(incidents + '/' + id + '/activity').expect(
      200,
    )
    const resolutions = resolvedAgain.body.data.filter(
      (entry: { action: string }) => entry.action === 'RESOLVED',
    )
    expect(resolutions).toHaveLength(2)
    expect(resolutions[0]).toEqual(
      history.find((entry) => entry.action === 'RESOLVED'),
    )
    expect(history.map((entry) => entry.timestamp)).toEqual(
      history.map((entry) => entry.timestamp).sort(),
    )
    expect(history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'RESOLVED', details: resolution }),
        expect.objectContaining({
          action: 'VERIFICATION_PASSED',
          details: expect.objectContaining({
            actualResult: evidence.actualResult,
          }),
        }),
        expect.objectContaining({ action: 'REOPENED' }),
      ]),
    )
  })

  it('records failed evidence and returns the incident to investigation', async () => {
    const id = await setupResolved()
    const { body } = await mutate(
      id,
      'post',
      'verification',
      {
        ...evidence,
        passed: false,
        actualResult: 'Checkout still failed.',
        expectedVersion: 2,
      },
      'reviewer',
    ).expect(200)
    expect(body.data).toMatchObject({
      status: 'IN_PROGRESS',
      verificationStatus: 'FAILED',
      actualResult: 'Checkout still failed.',
    })
    await move(id, 'RESOLVED', 3, resolution).expect(200)
    const activity = await get(incidents + '/' + id + '/activity').expect(200)
    expect(activity.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'VERIFICATION_REJECTED',
          details: expect.objectContaining({
            actualResult: 'Checkout still failed.',
          }),
        }),
      ]),
    )
  })

  it('requires a rejection reason and blocks self-verification by administrator resolvers', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create({}, 'admin').expect(201)
    await move(id, 'IN_PROGRESS', 0, {}, 'admin').expect(200)
    await move(id, 'RESOLVED', 1, resolution, 'admin').expect(200)
    await mutate(
      id,
      'post',
      'verification',
      { ...evidence, expectedVersion: 2 },
      'admin',
    ).expect(403)
    await move(id, 'IN_PROGRESS', 2, {}, 'reviewer').expect(422)
    await move(
      id,
      'IN_PROGRESS',
      2,
      { reason: 'Fix failed pre-review.' },
      'reviewer',
    ).expect(200)
  })

  it('allows authorised cancellation and rejects subsequent lifecycle changes', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create().expect(201)
    await move(id, 'CANCELED', 0, { reason: 'Duplicate report.' }).expect(403)
    await move(
      id,
      'CANCELED',
      0,
      { reason: 'Duplicate report.' },
      'admin',
    ).expect(200)
    await move(id, 'IN_PROGRESS', 1, {}, 'admin').expect(409)
  })

  it('permits one concurrent change with the same version', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create().expect(201)
    const results = await Promise.all(
      Array.from({ length: 8 }, () => move(id, 'IN_PROGRESS', 0)),
    )
    expect(results.map((response) => response.status).sort()).toEqual([
      200,
      ...Array<number>(7).fill(409),
    ])
    const activity = await get(incidents + '/' + id + '/activity').expect(200)
    expect(activity.body.data).toHaveLength(2)
  })
})

describe('retrieval and service health', () => {
  it('rejects changes at the audit limit without altering version or history', async () => {
    const {
      body: {
        data: { _id: id },
      },
    } = await create().expect(201)
    const collection = connection.collection('incidents')
    const identity = { _id: new Types.ObjectId(id) }
    const original = await collection.findOne(identity)
    await collection.updateOne(identity, {
      $set: {
        activity: Array.from({ length: 200 }, () => ({
          ...original?.activity[0],
          eventId: randomUUID(),
        })),
      },
    })
    const { body } = await move(id, 'IN_PROGRESS', 0).expect(409)
    expect(body.error.code).toBe('ACTIVITY_LIMIT')
    const current = await collection.findOne(identity)
    expect(current).toMatchObject({ version: 0, status: 'NEW' })
    expect(current?.activity).toHaveLength(200)
  })

  it('supports filters, pagination, title search and database statistics', async () => {
    const filters =
      '?page=1&pageSize=2&source=MANUAL&priority=P1&status=NEW&search=Checkout'
    const { body } = await get(incidents + filters, 'viewer').expect(200)
    expect(body.data.pagination).toMatchObject({ page: 1, pageSize: 2 })
    expect(body.data.items).toHaveLength(2)
    expect(
      body.data.items.every(
        (record: { source: string }) => record.source === 'MANUAL',
      ),
    ).toBe(true)
    const record = body.data.items[0]
    const result = await get(
      incidents + '?search=' + record.incidentNumber,
    ).expect(200)
    expect(result.body.data.items).toHaveLength(1)
    await get(incidents + '?pageSize=0').expect(400)
    await get(incidents + '?status[$ne]=NEW').expect(400)
    await get(incidents + '/invalid').expect(400)
    await get(incidents + '/' + new Types.ObjectId().toHexString()).expect(404)
    const stats = (await get(incidents + '/stats', 'viewer').expect(200)).body
      .data
    expect(stats.total).toBe(
      await connection.collection('incidents').countDocuments(),
    )
    expect(stats.bySource.GITHUB).toBe(
      await connection
        .collection('incidents')
        .countDocuments({ source: 'GITHUB' }),
    )
    expect(
      Object.values(stats.byStatus).reduce<number>(
        (sum, count) => sum + Number(count),
        0,
      ),
    ).toBe(stats.total)
  })

  it('rate limits login attempts and keeps liveness/readiness available', async () => {
    let latest: Awaited<ReturnType<typeof api.post>> | undefined
    for (let i = 0; i < 11; i++) {
      latest = await api
        .post('/api/auth/login')
        .send({ email: 'unknown@example.test', password: 'invalid' })
    }
    expect(latest?.status).toBe(429)
    await api.get('/api/health').expect(200)
    await api.get('/api/ready').expect(200)
  })

  it('reports a disconnected database without exposing driver errors', async () => {
    const isolatedConnection = openDatabase(uri.href)
    try {
      await isolatedConnection.asPromise()
      const modules = await phase2Routes(isolatedConnection, config)
      const app = supertest(
        createApp({
          config,
          modules,
          logger: pino({ level: 'silent' }),
          isReady: () => databaseReady(isolatedConnection),
        }),
      )
      await isolatedConnection.close()
      await app.get('/api/health').expect(200)
      await app.get('/api/ready').expect(503)
      const unavailable = await app
        .post(incidents)
        .set('Authorization', bearer('engineer'))
        .send(manual)
        .expect(503)
      expect(unavailable.body.error.code).toBe('DATABASE_UNAVAILABLE')
    } finally {
      await isolatedConnection.destroy()
    }
  })
})
it('isolates project incidents, monitoring and notifications and safely migrates legacy rows', async () => {
  const admin = { Authorization: bearer('admin') },
    engineer = { Authorization: bearer('engineer') }
  for (const slug of ['ultron', 'evenity']) {
    const data = {
      slug,
      name: slug,
      members:
        slug === 'ultron'
          ? [{ id: String(people.engineer._id), role: 'ENGINEER' }]
          : [],
    }
    await api.post('/api/projects').set(engineer).send(data).expect(403)
    await api.post('/api/projects').set(admin).send(data).expect(201)
    await api.post('/api/projects').set(admin).send(data).expect(409)
  }
  const u = { ...engineer, 'X-Project': 'ultron' }
  const id = (await api.post(incidents).set(u).send(manual).expect(201)).body
    .data._id
  await api
    .get(incidents + '/' + id)
    .set({ ...admin, 'X-Project': 'evenity' })
    .expect(404)
  await api
    .get(incidents)
    .set({ ...engineer, 'X-Project': 'evenity' })
    .expect(404)
  expect((await api.get(incidents + '/stats').set(u)).body.data.total).toBe(1)
  const summary = (
    await api
      .get(incidents + '/dashboard')
      .set(u)
      .expect(200)
  ).body.data
  expect(summary.items.map((row: { _id: string }) => row._id)).toEqual([id])
  expect(summary.history).toHaveLength(1)
  expect(summary.history[0]).not.toHaveProperty('shortDescription')
  expect(summary.items[0]).not.toHaveProperty('description')
  await api
    .get(incidents + '/dashboard')
    .set({ ...engineer, 'X-Project': 'evenity' })
    .expect(404)
  const db = connection.db!
  const monitor = await db
    .collection('monitors')
    .insertOne({ projectId: 'evenity', health: 'DOWN' })
  await api
    .get('/api/monitoring/services/' + monitor.insertedId + '/history')
    .set(u)
    .expect(404)
  await db.collection('notifications').insertOne({
    projectId: 'evenity',
    key: 'notice',
    user: String(people.engineer._id),
    read: false,
  })
  expect((await api.get('/api/notifications').set(engineer)).body.data).toEqual(
    [],
  )
  const { migrate } = await import('../../src/migrate-projects.ts')
  const legacy = { key: 'legacy', user: 'fixture', read: false }
  await db.collection('notifications').insertOne({ ...legacy })
  expect((await migrate(connection))[2]!.before).toBe(1)
  await migrate(connection, 'apply')
  expect((await migrate(connection, 'apply'))[2]!.before).toBe(0)
  await migrate(connection, 'rollback')
  expect(
    await db.collection('notifications').findOne(legacy),
  ).not.toHaveProperty('projectId')
  await api.post('/api/projects/ultron/archive').set(admin).expect(200)
  await api.get(incidents).set(u).expect(404)
})

it('binds verified GitHub choices to the actor and project with one-time state', async () => {
  const admin = { Authorization: bearer('admin') }
  const base = '/api/integrations/github',
    projectId = 'evenity'
  const start = await api
    .post(base + '/start')
    .set(admin)
    .send({ projectId, existing: false })
    .expect(200)
  const { url, ticket } = start.body.data,
    state = new URL(url).searchParams.get('state')
  const callback = base + '/callback?code=fixture&installation_id=77&state='
  await api.get(callback + '0'.repeat(64)).expect(404)
  const choices = [
    { id: 910, full_name: 'org/web', permissions: { admin: true } },
    { id: 911, full_name: 'org/api', permissions: { admin: true } },
    { id: 912, full_name: 'org/other', permissions: { admin: false } },
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/login/oauth/access_token'))
        return Response.json({ access_token: 'fixture' })
      if (url.includes('/user/installations?'))
        return Response.json({ installations: [{ id: 77, app_id: 888 }] })
      if (url.includes('/user/installations/77/repositories'))
        return Response.json({ repositories: choices })
      if (url.includes('/access_tokens'))
        return Response.json({ token: 'fixture' })
      const repo = choices.find((r) => url.endsWith('/repositories/' + r.id))
      if (!repo) throw Error('Unexpected request')
      return Response.json(repo)
    }),
  )
  try {
    await api.get(callback + state).expect(200)
    await api.get(callback + state).expect(404)
    expect(
      (
        await api
          .post(base + '/choices')
          .set(admin)
          .send({ projectId, ticket })
          .expect(200)
      ).body.data.choices,
    ).toEqual(['org/web', 'org/api'])
    await api
      .post(base + '/choices')
      .set(admin)
      .send({ projectId: 'default', ticket })
      .expect(404)
    await api
      .post(base + '/choices')
      .set({ Authorization: bearer('engineer') })
      .send({ projectId, ticket })
      .expect(403)
    const path = '/api/projects/evenity/repositories'
    for (const url of [
      'http://github.com/org/api',
      'https://github.com/org/api/issues',
      'https://github.com/../..',
      'https://localhost/org/api',
    ])
      await api.post(path).set(admin).send({ ticket, url }).expect(400)
    for (const name of ['web', 'api'])
      await api
        .post(path)
        .set(admin)
        .send({ ticket, url: 'https://github.com/Org/' + name + '.git' })
        .expect(202)
    await api
      .post(path)
      .set(admin)
      .send({ ticket, url: 'https://github.com/org/api' })
      .expect(409)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('imports paginated issues, excludes pull requests and recovers an expired lease', async () => {
  const { syncPage } = await import('../../src/modules/github/sync.ts')
  const { incidentService } =
    await import('../../src/modules/incidents/service.ts')
  const { repos } = await import('../../src/modules/github/app.ts')
  const models = {
    incidents: connection.model('Incident'),
    counters: connection.model('IncidentCounter'),
  } as import('../../src/modules/incidents/model.ts').IncidentModels
  const service = incidentService(models, connection.model('User'))
  const table = repos(connection)
  await table.updateOne(
    { id: 911 },
    { $set: { next: new Date(Date.now() + 86400000) } },
  )
  await table.updateOne(
    { id: 910 },
    {
      $set: { status: 'Synchronizing', lease: 'abandoned', until: new Date(0) },
    },
  )
  const item = {
    id: 2300,
    number: 10,
    title: 'Issue <script>',
    body: 'Details',
    labels: [{ name: 'bug' }],
    user: { login: 'author' },
    state: 'open',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/access_tokens'))
        return Response.json({ token: 'fixture' })
      if (url.endsWith('/repositories/910'))
        return Response.json({ id: 910, full_name: 'org/renamed' })
      if (url.includes('/repos/org/renamed/issues?'))
        return Response.json(
          url.includes('&page=1')
            ? [item, ...Array(99).fill({ pull_request: {} })]
            : [{ ...item, id: 2301, number: 11, labels: [] }],
        )
      throw Error('Unexpected call')
    }),
  )
  try {
    expect(
      await syncPage(connection, config, service, {
        id: 910,
        projectId: 'unrelated',
        generation: (await table.findOne({ id: 910 }))!.generation,
      }),
    ).toBe(false)
    await syncPage(connection, config, service)
    expect((await table.findOne({ id: 910 }))?.page).toBe(2)
    vi.stubEnv('VERCEL', '1')
    try {
      const headers = { Authorization: bearer('admin') }
      const projects = await api.get('/api/projects').set(headers).expect(200)
      expect(projects.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            slug: 'evenity',
            repos: expect.arrayContaining([
              expect.objectContaining({ id: 910, resumeDue: true }),
            ]),
          }),
        ]),
      )
      const path = '/api/projects/evenity/repositories/910/'
      await api
        .post(path + 'resume')
        .set({ Authorization: bearer('engineer') })
        .send({})
        .expect(404)
      await api
        .post(path + 'sync')
        .set(headers)
        .send({})
        .expect(202)
      await vi.waitFor(
        async () =>
          expect((await table.findOne({ id: 910 }))?.status).toBe('Completed'),
        { timeout: 5000 },
      )
    } finally {
      vi.unstubAllEnvs()
    }
    expect(await table.findOne({ id: 910 })).toMatchObject({
      status: 'Completed',
      count: 2,
    })
    const admin = { Authorization: bearer('admin') }
    const activityPath = '/api/projects/evenity/github/activity'
    const feed = (await api.get(activityPath).set(admin).expect(200)).body.data
    expect(feed.items).toHaveLength(2)
    expect(feed.items[0]).not.toHaveProperty('body')
    await api
      .get(activityPath)
      .set({ Authorization: bearer('engineer') })
      .expect(404)
    const path = '/api/projects/evenity/github/issues'
    expect((await api.get(path).set(admin).expect(200)).body.data.total).toBe(2)
    expect(
      (
        await api
          .get(path + '?linked=yes&label=bug')
          .set(admin)
          .expect(200)
      ).body.data.total,
    ).toBe(1)
    await api
      .get(path)
      .set({ Authorization: bearer('engineer') })
      .expect(404)
    const results = await Promise.all(
      [1, 2].map(() =>
        api
          .post(path + '/2301/convert')
          .set(admin)
          .expect(200),
      ),
    )
    expect(results[0]!.body.data.incidentId).toBe(
      results[1]!.body.data.incidentId,
    )
    expect(
      await models.incidents.countDocuments({ projectId: 'evenity' }),
    ).toBe(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('routes a signed event once, preserves incident lifecycle and stops on revocation', async () => {
  const payload = {
    installation: { id: 77 },
    repository: { id: 911 },
    action: 'opened',
    issue: {
      id: 6000,
      number: 6,
      title: 'New bug',
      body: null,
      user: { login: 'reporter' },
      labels: [{ name: 'bug' }],
      state: 'open',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  }
  const body = JSON.stringify(payload)
  await delivery(body, { signature: null }).expect(401)
  await delivery(
    JSON.stringify({ ...payload, installation: { id: 99 } }),
  ).expect(200)
  const results = await Promise.all([delivery(body), delivery(body)])
  expect(results.map((x) => x.status).sort()).toEqual([200, 201])
  const incidents = connection.collection('incidents')
  expect(await incidents.countDocuments({ 'github.issueId': 6000 })).toBe(1)
  await delivery(
    JSON.stringify({
      ...payload,
      action: 'closed',
      issue: {
        ...payload.issue,
        state: 'closed',
        updated_at: '2026-01-02T00:00:00Z',
      },
    }),
  ).expect(200)
  await delivery(body).expect(200)
  expect(
    await connection.collection('githubIssues').findOne({ id: 6000 }),
  ).toMatchObject({ state: 'closed' })
  expect(await incidents.findOne({ 'github.issueId': 6000 })).toMatchObject({
    projectId: 'evenity',
    status: 'NEW',
  })
  await delivery(
    JSON.stringify({
      installation: { id: 77 },
      action: 'removed',
      repositories_removed: [{ id: 911 }],
    }),
    { event: 'installation_repositories' },
  ).expect(200)
  expect(
    await connection.collection('repositories').findOne({ id: 911 }),
  ).toMatchObject({ status: 'Reconnect' })
  await delivery(
    JSON.stringify({ ...payload, issue: { ...payload.issue, id: 6001 } }),
  ).expect(200)
  expect(await incidents.countDocuments({ 'github.issueId': 6001 })).toBe(0)
})
it('backs off after GitHub rate limits', async () => {
  const { syncPage } = await import('../../src/modules/github/sync.ts')
  const { incidentService } =
    await import('../../src/modules/incidents/service.ts')
  const table = connection.collection('repositories')
  await table.updateOne({ id: 910 }, { $set: { next: new Date(0) } })
  const models = {
    incidents: connection.model('Incident'),
    counters: connection.model('IncidentCounter'),
  } as import('../../src/modules/incidents/model.ts').IncidentModels
  const service = incidentService(models, connection.model('User'))
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(null, { status: 429, headers: { 'retry-after': '180' } }),
    ),
  )
  const now = Date.now()
  try {
    await syncPage(connection, config, service)
    expect(+(await table.findOne({ id: 910 }))!.next).toBeGreaterThanOrEqual(
      now + 180000,
    )
    expect(await syncPage(connection, config, service)).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('scopes approved monitors, outages, SLA and recipient notifications and honours a read-only membership', async () => {
  const { engine } = await import('../../src/modules/monitoring/engine.ts')
  const models = {
    incidents: connection.model('Incident'),
    counters: connection.model('IncidentCounter'),
  } as import('../../src/modules/incidents/model.ts').IncidentModels
  const jobs = engine(connection, models, connection.model('User'))
  const slug = 'service',
    admin = { Authorization: bearer('admin'), 'X-Project': slug }
  await api
    .post('/api/projects')
    .set(admin)
    .send({
      name: 'Service',
      slug,
      members: [{ id: String(people.engineer._id), role: 'VIEWER' }],
    })
    .expect(201)
  const url = 'https://ops.example.com/status'
  vi.stubEnv('MONITOR_URLS', url)
  try {
    const payload = {
      name: 'Service health',
      endpointUrl: url,
      environment: 'Production',
      failureThreshold: 1,
    }
    await api
      .post('/api/monitoring/services')
      .set(admin)
      .send({ ...payload, endpointUrl: 'https://blocked.example.com/' })
      .expect(400)
    await api
      .post('/api/monitoring/services')
      .set(admin)
      .send(payload)
      .expect(201)
    await jobs.check(async () => ({
      kind: 'TIMEOUT',
      latencyMs: 100,
      ok: false,
      statusCode: undefined,
    }))
    await jobs.drain()
    const incident = await models.incidents
      .findOne({ projectId: slug })
      .orFail()
    await jobs.reconcile()
    const other = { ...admin, 'X-Project': 'evenity' }
    await api
      .get(incidents + '/' + incident.id + '/sla')
      .set(other)
      .expect(404)
    await api
      .get(incidents + '/' + incident.id + '/sla')
      .set(admin)
      .expect(200)
    expect(
      (await api.get('/api/notifications').set(admin)).body.data.some(
        (x: { incidentId: string }) => x.incidentId === incident.id,
      ),
    ).toBe(true)
    expect(
      (await api.get('/api/notifications').set(other)).body.data.some(
        (x: { incidentId: string }) => x.incidentId === incident.id,
      ),
    ).toBe(false)
    await mutate(incident.id, 'post', 'notes', {
      expectedVersion: 0,
      text: 'denied',
    }).expect(403)
    await api
      .post(incidents)
      .set({ ...admin, Authorization: bearer('engineer') })
      .send(manual)
      .expect(403)
  } finally {
    vi.unstubAllEnvs()
  }
})

it('queues atomically, reconciles a lost creation response, and keeps verification independent', async () => {
  const { processLink } = await import('../../src/modules/github/operations.ts')
  const { rows } = await import('../../src/modules/github/link.ts')
  const table = rows(connection)
  const repo = 8501
  const r = {
    projectId: 'default',
    id: repo,
    name: 'sample/desk',
    installation: 811,
    status: 'Completed',
    generation: randomUUID(),
  }
  await connection.collection('repositories').insertOne(r)
  const submission = randomUUID()
  const fields = {
    title: 'Public summary',
    body: 'Customer impact',
    labels: [],
    assignees: [],
    milestone: null,
  }
  const input = {
    submission,
    githubPublication: { repo, confirmed: true, fields },
    description: 'Private diagnosis',
  }
  await create({
    ...input,
    githubPublication: { ...input.githubPublication, repo: 999999 },
  }).expect(404)
  await create(input, 'viewer').expect(403)
  const [one, two] = await Promise.all([
    create(input).expect(201),
    create(input).expect(201),
  ])
  const id = one.body.data._id
  expect(two.body.data._id).toBe(id)
  expect(one.body.data.synchronization).toBe('Pending')
  const where = { _id: new Types.ObjectId(id) }
  const path = '/api/projects/default/github/bridge/' + id
  await api
    .post(path)
    .set('Authorization', bearer('viewer'))
    .send({})
    .expect(403)
  const now = new Date().toISOString()
  let issue = {
    ...fields,
    user: { login: 'fixture[bot]' },
    id: 94568,
    number: 44,
    state: 'open',
    created_at: now,
    updated_at: now,
    node_id: 'node',
  }
  let posts = 0
  const requests: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const u = new URL(url)
      if (u.pathname === '/app/installations/811/access_tokens')
        return Response.json({
          token: 'fixture',
          permissions: { issues: 'write' },
          expires_at: new Date(Date.now() + 3600000).toISOString(),
        })
      if (u.pathname === '/repositories/8501')
        return Response.json({ id: repo, full_name: r.name, private: false })
      if (typeof init.body === 'string') requests.push(init.body)
      if (
        u.pathname === '/repos/sample/desk/issues' &&
        init.method === 'POST'
      ) {
        posts++
        issue = { ...issue, ...JSON.parse(String(init.body)) }
        throw new TypeError('response lost')
      }
      if (u.pathname === '/repos/sample/desk/issues')
        return Response.json([issue])
      if (u.pathname.endsWith('/issues/44/comments'))
        return Response.json({
          id: 411,
          created_at: now,
          updated_at: now,
          user: issue.user,
          body: JSON.parse(String(init.body)).body,
        })
      if (u.pathname.endsWith('/issues/44')) {
        if (init.method === 'PATCH')
          issue = { ...issue, ...JSON.parse(String(init.body)) }
        return Response.json(issue)
      }
      throw Error('Unexpected GitHub call')
    }),
  )
  try {
    const drain = async () => {
      for (let i = 0; i < 12; i++)
        if (!(await processLink(connection, config))) break
    }
    const queued = await table.findOne(where)
    const target = { projectId: 'default', id, key: queued!.bridge!.key }
    expect(
      await processLink(connection, config, { ...target, key: randomUUID() }),
    ).toBe(false)
    const resume = () =>
      api
        .post(path)
        .set('Authorization', bearer('engineer'))
        .send({
          action: 'resume',
          confirmed: true,
          version: queued!.version,
          key: target.key,
        })
    await resume().expect(409)
    await table.updateOne(where, { $set: { 'bridge.next': new Date(0) } })
    await resume().expect(202)
    await Promise.all([drain(), drain()])
    await vi.waitFor(async () =>
      expect((await table.findOne(where))?.bridge?.state).toBe(
        'Retry scheduled',
      ),
    )
    const pending = await table.findOne(where)
    expect(pending?.bridge?.state).toBe('Retry scheduled')
    expect(pending?.bridge?.sent).toBe(true)
    expect(posts).toBe(1)
    // Simulate process death after the send fence was persisted.
    await table.updateOne(where, {
      $set: {
        'bridge.state': 'Synchronizing',
        'bridge.until': new Date(0),
        githubUntil: new Date(0),
        githubLease: 'expired',
      },
    })
    await drain()
    const linked = await table.findOne(where)
    expect(linked?.github?.issueId).toBe(issue.id)
    expect(linked?.bridge?.state).toBe('Synchronized')
    expect(posts).toBe(1)
    const submit = async (action: string, extra: object) => {
      const b = (await get(path).expect(200)).body.data
      await api
        .post(path)
        .set('Authorization', bearer('admin'))
        .send({
          action,
          confirmed: true,
          key: b.key,
          version: b.version,
          ...extra,
        })
        .expect(202)
      await drain()
    }
    await submit('comment', { comment: 'Public update' })
    expect((await get(path)).body.data.comments[0].body).toBe('Public update')
    await submit('edit', { fields: { ...fields, title: 'Changed' } })
    expect(issue.title).toBe('Changed')
    expect(requests.join()).not.toContain('Private diagnosis')
    issue = {
      ...issue,
      state: 'closed',
      title: 'External edit',
      updated_at: new Date(Date.now() + 5000).toISOString(),
    }
    const payload = {
      action: 'closed',
      installation: { id: 811 },
      repository: { id: repo },
      issue,
    }
    const deliveryId = randomUUID()
    await delivery(JSON.stringify(payload), { id: deliveryId }).expect(200)
    expect(
      (await delivery(JSON.stringify(payload), { id: deliveryId })).body.data
        .outcome,
    ).toBe('duplicate')
    await drain()
    const updated = await table.findOne(where)
    expect(updated?.status).toBe('NEW')
    expect(updated?.shortDescription).toBe('External edit')
    expect(updated?.bridge?.review).toMatch(/review/)
    expect(await table.countDocuments({ 'github.issueId': issue.id })).toBe(1)
    issue = { ...issue, title: 'Concurrent' }
    await submit('edit', { fields: { ...fields, title: 'Conflicting' } })
    expect((await table.findOne(where))?.bridge?.state).toBe('Conflict')
    expect(issue.title).toBe('Concurrent')
    await submit('remote', {})
    issue = {
      ...issue,
      state: 'open',
      updated_at: new Date(Date.now() + 6000).toISOString(),
    }
    await submit('refresh', {})
    const start = (await table.findOne(where))!.version
    await move(id, 'IN_PROGRESS', start).expect(200)
    await drain()
    expect((await table.findOne(where))!.version).toBe(start + 1)
    await move(id, 'RESOLVED', start + 1, resolution).expect(200)
    await drain()
    expect(issue.state).toBe('open')
    await move(id, 'CLOSED', start + 2, {}, 'admin').expect(409)
    await mutate(
      id,
      'post',
      'verification',
      { ...evidence, expectedVersion: start + 2 },
      'reviewer',
    ).expect(200)
    await drain()
    expect(issue.state).toBe('open')
    await move(id, 'CLOSED', start + 3, {}, 'reviewer').expect(200)
    await drain()
    expect(issue.state).toBe('closed')
    await move(
      id,
      'IN_PROGRESS',
      start + 4,
      { reason: 'Issue recurred.' },
      'admin',
    ).expect(200)
    await drain()
    expect(issue.state).toBe('open')
    expect(requests.join()).not.toContain(resolution.resolutionNotes)
    const comment = {
      id: 515,
      body: 'External note',
      user: { login: 'visitor' },
      created_at: now,
      updated_at: now,
    }
    for (const action of ['created', 'edited', 'deleted', 'created']) {
      await delivery(JSON.stringify({ ...payload, action, comment }), {
        event: 'issue_comment',
      }).expect(200)
    }
    const discussion = (await get(path)).body.data.comments
    expect(discussion.filter((v: { id: number }) => v.id === 515)).toEqual([
      expect.objectContaining({ deleted: true, body: '' }),
    ])
  } finally {
    vi.unstubAllGlobals()
  }
}, 30000)

it('supports additive dry-run migration and preserves existing links on replay', async () => {
  const { migrateGithub } = await import('../../src/migrate-github.ts')
  const { rows } = await import('../../src/modules/github/link.ts')
  const table = rows(connection)
  const r = {
    projectId: 'default',
    id: 8807,
    name: 'demo/legacy',
    installation: 9911,
    status: 'Completed',
    generation: randomUUID(),
  }
  await connection.collection('repositories').insertOne(r)
  const id = (await create().expect(201)).body.data._id
  const where = { _id: new Types.ObjectId(id) }
  const github = {
    repositoryId: r.id,
    repositoryFullName: r.name,
    issueId: 8811,
    issueNumber: 1,
    issueAuthor: 'sample',
    issueUrl: 'https://github.com/demo/legacy/issues/1',
    deliveryId: randomUUID(),
  }
  await table.updateOne(where, { $set: { github } })
  expect((await migrateGithub(connection)).eligible).toBeGreaterThan(0)
  expect((await table.findOne(where))?.githubReservation).toBeUndefined()
  expect((await migrateGithub(connection, true)).updated).toBeGreaterThan(0)
  expect((await migrateGithub(connection, true)).updated).toBe(0)
  expect((await table.findOne(where))?.github).toEqual(github)
}, 30000)
it('restricts settings to admins and supports a private-by-default automation template and opt-out', async () => {
  await connection.collection('repositories').updateOne(
    { id: 8807 },
    {
      $setOnInsert: {
        projectId: 'default',
        id: 8807,
        name: 'demo/legacy',
        installation: 9911,
        status: 'Completed',
        generation: randomUUID(),
      },
    },
    { upsert: true },
  )
  const path = '/api/projects/default/github/bridge/settings'
  const body = { revision: 0, policy: { auto: true, defaultRepo: 8807 } }
  await api
    .post(path)
    .set('Authorization', bearer('engineer'))
    .send(body)
    .expect(403)
  await api
    .post(path)
    .set('Authorization', bearer('admin'))
    .send(body)
    .expect(200)
  await api
    .post(path)
    .set('Authorization', bearer('admin'))
    .send(body)
    .expect(409)
  const { rows } = await import('../../src/modules/github/link.ts')
  for (const githubOptOut of [true, false]) {
    const id = (
      await create({
        submission: randomUUID(),
        githubOptOut,
        shortDescription: 'Never share this title',
      }).expect(201)
    ).body.data._id
    const row = await rows(connection).findOne({ _id: new Types.ObjectId(id) })
    if (githubOptOut) expect(row?.bridge).toBeUndefined()
    else
      expect(row?.bridge?.desired?.title).toBe(
        'OpsPlus incident ' + row?.incidentNumber,
      )
  }
})
