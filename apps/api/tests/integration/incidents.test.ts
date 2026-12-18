import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { Types } from 'mongoose'
import pino from 'pino'
import supertest from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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
      for (const name of ['users', 'incidents', 'incidentcounters']) {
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
