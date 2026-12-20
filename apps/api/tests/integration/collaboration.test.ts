import { randomUUID, createHmac, generateKeyPairSync } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import supertest from 'supertest'
import pino from 'pino'
import { isolatedUri } from '../fixtures/isolated-uri.ts'
import { openDatabase } from '../../src/database/mongoose.ts'
import { migrateOrganisations } from '../../src/migrate-organisations.ts'
import { createApp } from '../../src/app.ts'
import { readConfig } from '../../src/config/env.ts'
import { phase2Routes } from '../../src/modules/phase2.ts'
import type { Message } from '../../src/modules/auth/mail.ts'
const url = new URL(isolatedUri()),
  name = 'opsplus_test_team_' + randomUUID().replaceAll('-', '')
url.pathname = '/' + name
const cfg = readConfig({
  NODE_ENV: 'test',
  MONGODB_URI: url.href,
  JWT_SECRET: randomUUID(),
  GITHUB_WEBHOOK_SECRET: randomUUID(),
  GITHUB_REPOSITORY_IDS: '123',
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
const c = openDatabase(url.href)
const messages: Message[] = []
let api: ReturnType<typeof supertest>
beforeAll(async () => {
  await c.asPromise()
  expect(c.name).toBe(name)
  const modules = await phase2Routes(c, cfg, (m) => messages.push(m))
  api = supertest(
    createApp({
      config: cfg,
      logger: pino({ level: 'silent' }),
      modules,
      isReady: () => true,
    }),
  )
})
afterAll(async () => {
  if (c.name === name && c.db) await c.dropDatabase()
  await c.destroy()
})
it('previews, tags and reverses only synthetic legacy records', async () => {
  const owner = 'legacy@example.test'
  const users = c.db!.collection('users')
  await users.insertOne({
    name: 'Legacy',
    email: owner,
    role: 'ADMIN',
    passwordHash: 'fixture',
    isActive: true,
  })
  const id = (
    await c
      .db!.collection('notifications')
      .insertOne({ user: 'legacy', key: 'first', read: true })
  ).insertedId
  await expect(
    migrateOrganisations(c, 'apply', 'wrong@example.test'),
  ).rejects.toThrow()
  expect((await migrateOrganisations(c, 'preview', owner))[0]?.eligible).toBe(1)
  await migrateOrganisations(c, 'apply', owner)
  expect(
    (await migrateOrganisations(c, 'apply', owner)).every(
      (row) => !row.eligible,
    ),
  ).toBe(true)
  expect(await users.findOne({ email: owner })).toMatchObject({
    passwordHash: 'fixture',
    organisationId: 'legacy',
  })
  await migrateOrganisations(c, 'rollback', owner)
  expect(await c.db!.collection('notifications').findOne({ _id: id })).toEqual({
    _id: id,
    user: 'legacy',
    key: 'first',
    read: true,
  })
  expect(messages).toHaveLength(0)
  await api.get('/api/projects').expect(401)
})

const secret = randomUUID()
const credentials = (email: string) => ({
  email,
  name: 'Test person',
  question: 'Which secret phrase?',
  answer: 'private phrase',
  password: secret,
  confirmPassword: secret,
})
const lastToken = (email: string, part: string) =>
  messages
    .findLast((m) => m.to === email && m.subject.includes(part))
    ?.text.split('#token=')[1]
    ?.split('\n')[0] ?? ''
const post = (route: string, body: object, auth = '') =>
  api
    .post('/api/' + route)
    .set('Authorization', 'Bearer ' + auth)
    .send(body)
async function login(email: string, password = secret) {
  const r = await post('auth/login', { email, password }).expect(200)
  return String(r.body.data.accessToken)
}
async function register(email: string, invitation?: string) {
  await post('auth/register', { ...credentials(email), invitation }).expect(201)
  return login(email)
}
const a = 'owner@example.test'
let ownerToken = ''
it('registers a restricted identity, checks question rotation, recovery and session invalidation', async () => {
  const data = credentials(a)
  await post('auth/register', { ...data, role: 'ADMIN' }).expect(400)
  await post('auth/register', { ...data, confirmPassword: 'mismatch' }).expect(
    400,
  )
  const created = await post('auth/register', data).expect(201)
  await post('auth/register', {
    ...data,
    email: ' OWNER@example.test ',
  }).expect(409)
  expect(await c.db!.collection('users').countDocuments({ email: a })).toBe(1)
  const u = await c.db!.collection('users').findOne({ email: a })
  expect(u?.role).toBe('VIEWER')
  expect(u?.passwordHash).toMatch(/^scrypt-v1:/)
  expect(messages).toHaveLength(0)
  expect(u?.verifiedAt).toBeUndefined()
  expect(JSON.stringify(u)).not.toContain(created.body.data.recoveryKey)
  expect(u?.answerHash).toMatch(/^scrypt-v1:/)
  const original = await login(a)
  await api
    .get('/api/projects')
    .set('Authorization', 'Bearer ' + original)
    .expect(403)
  const first = { email: a, recoveryKey: created.body.data.recoveryKey }
  await post('auth/forgot-password', first).expect(200)
  const security = {
    question: 'What phrase is secret?',
    answer: 'Another phrase',
    currentPassword: secret,
  }
  await post(
    'auth/security-question',
    { ...security, currentPassword: 'wrong' },
    original,
  ).expect(422)
  const rotated = await post(
    'auth/security-question',
    security,
    original,
  ).expect(200)
  await post('auth/forgot-password', first).expect(400)
  const proof = { email: a, recoveryKey: rotated.body.data.recoveryKey }
  expect((await post('auth/forgot-password', proof)).body.data.question).toBe(
    security.question,
  )
  const fresh = randomUUID()
  const change = {
    ...proof,
    answer: ' another   PHRASE ',
    password: fresh,
    confirmPassword: fresh,
  }
  await post('auth/recover', { ...change, answer: 'wrong' }).expect(400)
  const recovered = await post('auth/recover', change).expect(200)
  await post('auth/recover', change).expect(400)
  await post('auth/forgot-password', {
    email: a,
    recoveryKey: recovered.body.data.recoveryKey,
  }).expect(200)
  await api
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + original)
    .expect(401)
  ownerToken = await login(a, fresh)
  expect(ownerToken).toBeTruthy()
}, 15000)

const headers = (jwt: string, org: string, project = 'all') => ({
  Authorization: 'Bearer ' + jwt,
  'X-Organisation': org,
  'X-Project': project,
})
const orgA = () => headers(ownerToken, 'alpha')
const orgB = () => headers(bToken, 'beta')
let bToken = ''
const incident = {
  shortDescription: 'Search error',
  description: 'No results',
  category: 'Application',
  serviceName: 'Search',
  environment: 'Production',
  impact: 1,
  urgency: 1,
}
it('creates independent owners, supports duplicate local project names and isolates lists and detail', async () => {
  bToken = await register('b@example.test')
  for (const [slug, jwt] of [
    ['alpha', ownerToken],
    ['beta', bToken],
  ] as const) {
    const r = await post('organisations', { slug, name: slug }, jwt).expect(201)
    expect(r.body.data.role).toBe('OWNER')
    for (const project of ['ultron', 'evenity'])
      await api
        .post('/api/projects')
        .set(headers(jwt, slug))
        .send({ slug: project, name: project })
        .expect(201)
  }
  const id = (
    await api
      .post('/api/incidents')
      .set(headers(ownerToken, 'alpha', 'ultron'))
      .send(incident)
      .expect(201)
  ).body.data._id
  await api
    .get('/api/incidents/' + id)
    .set(orgB())
    .expect(404)
  expect(
    (await api.get('/api/incidents/stats').set(orgB())).body.data.total,
  ).toBe(0)
  expect(
    (await api.get('/api/incidents/stats').set(orgA())).body.data.total,
  ).toBe(1)
  await api.get('/api/organisations/beta').set(orgA()).expect(403)
  await api.get('/api/projects').set(headers(ownerToken, 'beta')).expect(403)
  await api.get('/api/projects').set(headers(ownerToken, 'legacy')).expect(403)
})

const invite = (
  address: string,
  project: string,
  role: string,
  actor = orgA(),
) =>
  api
    .post('/api/organisations/' + actor['X-Organisation'] + '/invitations')
    .set(actor)
    .send({ email: address, role: 'MEMBER', projects: [{ project, role }] })
const person = 'dev@example.test'
let dev = ''
it('requires password login and atomic, email-bound acceptance for new and existing collaborators', async () => {
  const created = await invite(person, 'ultron', 'ENGINEER').expect(201)
  const token = lastToken(person, 'Invitation')
  expect(JSON.stringify(created.body)).not.toContain(token)
  expect(created.body.data.delivery).toBe('Captured')
  await invite(person, 'ultron', 'ENGINEER').expect(409)
  await post('invitations/preview', { token }).expect(200)
  await post('invitations/accept', { token }).expect(401)
  await post('invitations/accept', { token }, bToken).expect(409)
  await post('auth/register', {
    ...credentials('wrong@example.test'),
    invitation: token,
  }).expect(410)
  dev = await register(person, token)
  const inbox = await api
    .get('/api/organisations')
    .set(headers(dev, 'alpha'))
    .expect(200)
  expect(inbox.body.data.invitations).toEqual([])
  await api.get('/api/projects').set(headers(dev, 'alpha')).expect(403)
  const responses = await Promise.all(
    [1, 2].map(() => post('invitations/accept', { token }, dev)),
  )
  expect(responses.filter((r) => r.status === 200)).toHaveLength(1)
  await post('invitations/accept', { token }, dev).expect(410)
  const list = await api
    .get('/api/projects')
    .set(headers(dev, 'alpha'))
    .expect(200)
  expect(list.body.data.map((p: { slug: string }) => p.slug)).toEqual([
    'ultron',
  ])
  await api.get('/api/projects/evenity').set(headers(dev, 'alpha')).expect(404)
  await invite(person, 'evenity', 'REVIEWER', orgB()).expect(201)
  await post(
    'invitations/accept',
    { token: lastToken(person, 'Invitation') },
    dev,
  ).expect(200)
  expect(
    await c.db!.collection('users').countDocuments({ email: person }),
  ).toBe(1)
  const returning = await login(person)
  expect(
    (await api.get('/api/organisations').set(headers(returning, 'alpha'))).body
      .data.available,
  ).toHaveLength(2)
  await api
    .post('/api/incidents')
    .set(headers(returning, 'beta', 'evenity'))
    .send(incident)
    .expect(403)
  await api
    .post('/api/incidents')
    .set(headers(returning, 'alpha', 'ultron'))
    .send(incident)
    .expect(201)
  await api
    .post('/api/projects')
    .set(headers(returning, 'alpha'))
    .send({ name: 'Bad', slug: 'bad' })
    .expect(403)
}, 15000)
it('rotates, expires and revokes invitations and protects owner membership', async () => {
  const email = 'third@example.test'
  const { body } = await invite(email, 'ultron', 'VIEWER').expect(201)
  const path = '/api/organisations/alpha/invitations/' + body.data.id
  const token = lastToken(email, 'Invitation')
  await c
    .db!.collection('organisations')
    .updateOne(
      { slug: 'alpha', 'invitations.id': body.data.id },
      { $set: { 'invitations.$.expires': new Date(0) } },
    )
  await post('invitations/preview', { token }).expect(410)
  await api
    .post(path + '/resend')
    .set(orgA())
    .send({})
    .expect(200)
  await post('invitations/preview', { token }).expect(410)
  await api
    .post(path + '/revoke')
    .set(orgA())
    .send({})
    .expect(200)
  await post('invitations/preview', {
    token: lastToken(email, 'Invitation'),
  }).expect(410)
  const data = (await api.get('/api/organisations/alpha').set(orgA())).body.data
  const remove = (id: string) =>
    api
      .patch('/api/organisations/alpha/members/' + id)
      .set(orgA())
      .send({
        version: data.version,
        status: 'Removed',
        role: 'MEMBER',
        projects: [],
      })
  await remove(data.members[0].id).expect(403)
  await remove(data.members[1].id).expect(200)
  await api.get('/api/projects').set(headers(dev, 'alpha')).expect(403)
  await api.get('/api/projects').set(headers(dev, 'beta')).expect(200)
  const b = (await api.get('/api/organisations/beta').set(orgB())).body.data
  await api
    .post('/api/organisations/beta/transfer')
    .set(orgB())
    .send({ id: b.members[1].id, password: secret, version: b.version })
    .expect(200)
  expect(
    (await api.get('/api/organisations/beta').set(headers(dev, 'beta'))).body
      .data.role,
  ).toBe('OWNER')
})

it('keeps synthetic GitHub incidents, assignments, independent review and notifications scoped to an organisation', async () => {
  const { engine } = await import('../../src/modules/monitoring/engine.ts')
  const models = {
    incidents: c.model('Incident'),
    counters: c.model('IncidentCounter'),
  } as import('../../src/modules/incidents/model.ts').IncidentModels
  const jobs = engine(c, models, c.model('User'))
  const as = (token: string) => headers(token, 'alpha', 'ultron')
  const address = 'reviewer@example.test'
  const reviewer = await register(address)
  for (const [email, role, account] of [
    [person, 'ENGINEER', dev],
    [address, 'REVIEWER', reviewer],
  ] as const) {
    await invite(email, 'ultron', role).expect(201)
    await post(
      'invitations/accept',
      { token: lastToken(email, 'Invitation') },
      account,
    ).expect(200)
  }
  const ticket = (
    await api
      .post('/api/integrations/github/start')
      .set(orgA())
      .send({ projectId: 'ultron', existing: true })
      .expect(200)
  ).body.data.ticket
  await api
    .post('/api/integrations/github/choices')
    .set(orgB())
    .send({ projectId: 'ultron', ticket })
    .expect(404)
  await api
    .post('/api/integrations/github/start')
    .set(as(dev))
    .send({ projectId: 'ultron', existing: true })
    .expect(403)
  await c.db!.collection('repositories').insertOne({
    id: 1888,
    installation: 170,
    organisationId: 'alpha',
    projectId: 'alpha~ultron',
    name: 'synthetic/ultron',
    status: 'Completed',
  })
  const payload = JSON.stringify({
    action: 'opened',
    installation: { id: 170 },
    repository: { id: 1888 },
    issue: {
      id: 9200,
      number: 12,
      title: 'Index unavailable',
      labels: [{ name: 'bug' }],
      user: { login: 'fixture' },
      state: 'open',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  })
  const result = await api
    .post('/api/webhooks/github')
    .set({
      'Content-Type': 'application/json',
      'X-GitHub-Event': 'issues',
      'X-GitHub-Delivery': randomUUID(),
      'X-Hub-Signature-256':
        'sha256=' +
        createHmac('sha256', cfg.GITHUB_WEBHOOK_SECRET!)
          .update(payload)
          .digest('hex'),
    })
    .send(payload)
    .expect(201)
  const id = result.body.data.incidentId
  const path = '/api/incidents/' + id
  await api.get(path).set(orgB()).expect(404)
  expect(
    (await api.get('/api/projects/ultron/github/issues').set(orgB())).body.data
      .total,
  ).toBe(0)
  const user = async (email: string) =>
    String((await c.db!.collection('users').findOne({ email }))!._id)
  await api
    .patch(path + '/assignment')
    .set(as(ownerToken))
    .send({ assignedTo: await user('b@example.test'), expectedVersion: 0 })
    .expect(422)
  await api
    .patch(path + '/assignment')
    .set(as(ownerToken))
    .send({ assignedTo: await user(person), expectedVersion: 0 })
    .expect(200)
  await jobs.reconcile()
  const notified = async (jwt: string, org: string) =>
    (
      await api
        .get('/api/notifications')
        .set(headers(jwt, org, 'ultron'))
        .expect(200)
    ).body.data.some((n: { incidentId: string }) => n.incidentId === id)
  expect(await notified(dev, 'alpha')).toBe(true)
  expect(await notified(dev, 'beta')).toBe(false)
  const move = (
    who: string,
    toStatus: string,
    expectedVersion: number,
    details = {},
  ) =>
    api
      .post(path + '/transitions')
      .set(as(who))
      .send({ expectedVersion, toStatus, ...details })
  await move(dev, 'IN_PROGRESS', 1).expect(200)
  await api
    .post(path + '/notes')
    .set(as(dev))
    .send({ text: 'Restored index', expectedVersion: 2 })
    .expect(200)
  await move(dev, 'RESOLVED', 3, {
    resolutionCode: 'Code Fix',
    resolutionNotes: 'Rebuilt and checked index.',
  }).expect(200)
  await jobs.reconcile()
  expect(await notified(reviewer, 'alpha')).toBe(true)
  await api
    .post(path + '/verification')
    .set(as(reviewer))
    .send({
      expectedVersion: 4,
      passed: true,
      testPerformed: 'Searched',
      actualResult: 'Available',
      expectedResult: 'Available',
      method: 'MANUAL_TEST',
    })
    .expect(200)
  await move(reviewer, 'CLOSED', 5).expect(200)
  expect(
    (
      await api
        .get(path + '/activity')
        .set(as(reviewer))
        .expect(200)
    ).body.data,
  ).toHaveLength(7)
  const o = (await api.get('/api/organisations/alpha').set(orgA())).body.data
  const member = '/api/organisations/alpha/members/' + (await user(person))
  const body = {
    status: 'Active',
    role: 'MEMBER',
    projects: [],
    version: o.version,
  }
  await api.patch(member).set(orgA()).send(body).expect(200)
  await api.patch(member).set(orgA()).send(body).expect(409)
  await api.get(path).set(as(dev)).expect(404)
  expect(
    (await api.get(path + '/activity').set(as(reviewer))).body.data,
  ).toHaveLength(7)
}, 20000)

it('supports signup, account settings, recovery and private invitations without mail', async () => {
  const db = openDatabase(url.href)
  try {
    await db.asPromise()
    const modules = await phase2Routes(db, cfg)
    const client = supertest(
      createApp({
        config: cfg,
        logger: pino({ level: 'silent' }),
        modules,
        isReady: () => true,
      }),
    )
    const registerLocal = async (email: string) => {
      const signup = await client
        .post('/api/auth/register')
        .send(credentials(email))
        .expect(201)
      const logged = await client
        .post('/api/auth/login')
        .send({ email, password: secret })
        .expect(200)
      return {
        jwt: String(logged.body.data.accessToken),
        key: String(signup.body.data.recoveryKey),
      }
    }
    const email = 'local-owner@example.test'
    const owner = await registerLocal(email)
    const org = 'offline'
    await client
      .post('/api/organisations')
      .set('Authorization', 'Bearer ' + owner.jwt)
      .send({ slug: org, name: 'Offline' })
      .expect(201)
    await client
      .post('/api/projects')
      .set(headers(owner.jwt, org))
      .send({ slug: 'local', name: 'Local' })
      .expect(201)
    const guestEmail = 'offline-member@example.test'
    const issued = await client
      .post('/api/organisations/offline/invitations')
      .set(headers(owner.jwt, org))
      .send({
        email: guestEmail,
        role: 'MEMBER',
        projects: [{ project: 'local', role: 'VIEWER' }],
      })
      .expect(201)
    expect(issued.body.data.invitationToken).toMatch(/^[a-f0-9]{64}$/)
    const guest = await registerLocal(guestEmail)
    await client
      .post('/api/invitations/accept')
      .set('Authorization', 'Bearer ' + guest.jwt)
      .send({ token: issued.body.data.invitationToken })
      .expect(200)
    const pass = randomUUID()
    await client
      .post('/api/auth/change-password')
      .set('Authorization', 'Bearer ' + owner.jwt)
      .send({ currentPassword: secret, password: pass, confirmPassword: pass })
      .expect(200)
    await client
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + owner.jwt)
      .expect(401)
    await client
      .post('/api/auth/login')
      .send({ email, password: pass })
      .expect(200)
    const proof = { email, recoveryKey: owner.key }
    await client.post('/api/auth/forgot-password').send(proof).expect(200)
    const next = randomUUID()
    await client
      .post('/api/auth/recover')
      .send({
        ...proof,
        answer: credentials(email).answer,
        password: next,
        confirmPassword: next,
      })
      .expect(200)
    await client
      .post('/api/auth/login')
      .send({ email, password: next })
      .expect(200)
  } finally {
    await db.destroy()
  }
}, 20000)
