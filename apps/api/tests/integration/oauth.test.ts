import { randomUUID } from 'node:crypto'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import pino from 'pino'
import supertest from 'supertest'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { readConfig } from '../../src/config/env.ts'
import { openDatabase } from '../../src/database/mongoose.ts'
import { phase2Routes } from '../../src/modules/phase2.ts'
import { isolatedUri } from '../fixtures/isolated-uri.ts'
import { hashPassword } from '../../src/modules/auth/password.ts'
import { challenge, provider } from '../../src/modules/auth/providers.ts'
const uri = new URL(isolatedUri())
const dbName = 'opsplus_test_oauth_' + randomUUID().replaceAll('-', '')
uri.pathname = '/' + dbName
const origin = 'https://ops.example.test'
const config = readConfig({
  NODE_ENV: 'test',
  MONGODB_URI: uri.href,
  JWT_SECRET: randomUUID(),
  CORS_ORIGIN: origin,
  GOOGLE_CLIENT_ID: 'google-client',
  GOOGLE_CLIENT_SECRET: randomUUID(),
  GOOGLE_CALLBACK_URL: origin + '/api/auth/google/callback',
  GITHUB_OAUTH_CLIENT_ID: 'github-client',
  GITHUB_OAUTH_CLIENT_SECRET: randomUUID(),
  GITHUB_OAUTH_CALLBACK_URL: origin + '/api/auth/github/callback',
})
const connection = openDatabase(uri.href)
let api: ReturnType<typeof supertest>
const password = randomUUID()
const pair = await generateKeyPair('RS256')
const jwk = await exportJWK(pair.publicKey)
beforeAll(async () => {
  await connection.asPromise()
  expect(connection.name).toBe(dbName)
  const modules = await phase2Routes(connection, config)
  api = supertest(
    createApp({
      config,
      modules,
      logger: pino({ level: 'silent' }),
      isReady: () => true,
    }),
  )
  await connection.collection('users').insertOne({
    email: 'original@example.test',
    name: 'Original',
    role: 'VIEWER',
    isActive: true,
    tokenVersion: 0,
    passwordHash: await hashPassword(password),
  })
}, 20000)
beforeEach(async () => {
  if (connection.name === dbName)
    await connection.db!.collection('oauthLimits').deleteMany({})
})
afterAll(async () => {
  try {
    if (connection.name === dbName)
      for (const n of [
        'users',
        'oauthFlows',
        'oauthLimits',
        'projects',
        'organisations',
      ])
        await connection.db!.collection(n).deleteMany({})
  } finally {
    await connection.destroy()
  }
})
const root = '/api/auth/'
const cookies = (r: supertest.Response) =>
  String(r.headers['set-cookie']?.[0]).split(';')[0]!
async function flow(
  p: string,
  email: string,
  bad = false,
  bearer = '',
  invitation?: string,
  reject: boolean | number = false,
  beforeExchange?: () => void,
) {
  const init = await api
    .post(root + (bearer ? 'accounts/' + p + '/link' : p))
    .set('Authorization', 'Bearer ' + bearer)
    .send({ invitation })
    .expect(200)
  const url = new URL(init.body.data.url),
    params = url.searchParams
  expect(params.get('scope')).toBe(
    p === 'google' ? 'openid email profile' : 'read:user user:email',
  )
  expect(params.get('redirect_uri')).toBe(origin + root + p + '/callback')
  const state = params.get('state')!
  const path = root + p + '/callback?code=fixture&state=' + state
  const google = p === 'google'
  const jwt = await new SignJWT({
    email,
    email_verified: true,
    nonce: bad ? 'mismatch' : params.get('nonce'),
    name: 'Fixture',
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer('https://accounts.google.com')
    .setSubject(email)
    .setAudience('google-client')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(pair.privateKey)
  let exchanged = false
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const endpoint = String(input)
      if (endpoint.includes('certs')) return Response.json({ keys: [jwk] })
      if (endpoint.endsWith('token')) {
        const form = new URLSearchParams(String(init?.body))
        exchanged =
          form.get('redirect_uri') === params.get('redirect_uri') &&
          challenge(form.get('code_verifier')!) === params.get('code_challenge')
        return Response.json(
          google ? { id_token: jwt } : { access_token: 'fixture-access' },
        )
      }
      return Response.json(
        endpoint.endsWith('/emails')
          ? [{ verified: !bad, email, primary: true }]
          : {
              id: email.startsWith('original')
                ? 17
                : email.startsWith('second')
                  ? 19
                  : 18,
              login: 'octo',
            },
      )
    })
  try {
    const callback = await api
      .get(path)
      .set('Cookie', cookies(init))
      .expect(303)
    expect(exchanged).toBe(true)
    const result = new URL(callback.headers.location!, origin)
    if (bad) {
      expect(result.searchParams.get('oauth')).toBe(
        google ? 'invalid' : 'email',
      )
      return
    }
    expect(result.searchParams.get('oauth')).toBe('finish')
    const replay = await api.get(path).set('Cookie', cookies(init)).expect(303)
    expect(replay.headers.location!).toContain('expired')
    const body = { flow: result.searchParams.get('flow') }
    const binding = String(callback.headers['set-cookie']?.[1]).split(';')[0]!
    await api
      .post(root + 'oauth/exchange')
      .send(body)
      .expect(422)
    beforeExchange?.()
    const exchange = await api
      .post(root + 'oauth/exchange')
      .set('Authorization', 'Bearer ' + bearer)
      .set('Cookie', binding)
      .send(body)
      .expect(typeof reject === 'number' ? reject : reject ? 422 : 200)
    await api
      .post(root + 'oauth/exchange')
      .set('Cookie', binding)
      .send(body)
      .expect(422)
    return exchange
  } finally {
    mock.mockRestore()
  }
}
it('validates callback origin and separates App credentials', async () => {
  expect(
    provider({ ...config, GOOGLE_CALLBACK_URL: origin + '/other' }, 'google'),
  ).toBeUndefined()
  expect(
    provider({ ...config, GITHUB_OAUTH_CLIENT_ID: undefined }, 'github'),
  ).toBeUndefined()
  expect((await api.get(root + 'providers')).body.data).toEqual({
    google: true,
    github: true,
    password: true,
  })
})
it('rejects invalid nonce, unverified email and unbound callbacks', async () => {
  await flow('google', 'bad@example.test', true)
  await flow('github', 'bad@example.test', true)
  expect(
    await connection
      .collection('users')
      .countDocuments({ email: 'bad@example.test' }),
  ).toBe(0)
  const r = await api.get(root + 'google').expect(302)
  const state = new URL(r.headers.location!).searchParams.get('state')
  expect(
    (await api.get(root + 'google/callback?state=' + state)).headers.location!,
  ).toContain('expired')
  expect(
    (
      await api
        .get(root + 'google/callback?error=access_denied&state=' + state)
        .set('Cookie', cookies(r))
    ).headers.location!,
  ).toContain('cancelled')
})
it('creates a Google viewer once, restores the session, links GitHub and protects the last method', async () => {
  const email = 'social@example.test'
  const first = (await flow('google', email))!
  const user = first.body.data.user
  expect(user).toMatchObject({ selfService: true, role: 'VIEWER', email })
  const restored = await api
    .post(root + 'session')
    .set('Cookie', String(first.headers['set-cookie']?.[1]).split(';')[0]!)
    .send({ sessionId: first.body.data.sessionId })
    .expect(200)
  expect(restored.body.data.user.id).toBe(user.id)
  const second = (await flow('google', email))!
  expect(second.body.data.user.id).toBe(user.id)
  const bearer = second.body.data.accessToken
  await api
    .post(root + 'accounts/google/unlink')
    .set('Authorization', 'Bearer ' + bearer)
    .send({ confirmed: true })
    .expect(409)
  expect((await flow('github', email, false, bearer))!.body.data.linked).toBe(
    true,
  )
  const accounts = await api
    .get(root + 'connected-accounts')
    .set('Authorization', 'Bearer ' + bearer)
    .expect(200)
  expect(accounts.body.data.github.email).toBe(email)
  expect(accounts.body.data.password).toBe(false)
  expect(JSON.stringify(accounts.body)).not.toContain('fixture-access')
  await api
    .post(root + 'accounts/github/unlink')
    .set('Authorization', 'Bearer ' + bearer)
    .send({ confirmed: true })
    .expect(200)
  await api
    .get(root + 'me')
    .set('Authorization', 'Bearer ' + bearer)
    .expect(401)
}, 20000)
it('requires password ownership and confirmation on collision', async () => {
  const email = 'original@example.test'
  const offer = (await flow('github', email))!
  expect(offer.body.data).toEqual({ linkRequired: true })
  const login = await api
    .post(root + 'login')
    .send({ email, password })
    .expect(200)
  const bearer = login.body.data.accessToken
  await api
    .post(root + 'accounts/confirm')
    .set('Cookie', String(offer.headers['set-cookie']?.[1]).split(';')[0]!)
    .set('Authorization', 'Bearer ' + bearer)
    .send({ provider: 'github' })
    .expect(200)
  expect((await flow('github', email))!.body.data.user.id).toBe(
    login.body.data.user.id,
  )
  expect(await connection.collection('users').countDocuments({ email })).toBe(1)
})

it('validates invitation email, accepts a scoped project once and lets a social user set a password', async () => {
  const owner = (await flow('google', 'owner@example.test'))!
  const auth = 'Bearer ' + owner.body.data.accessToken
  await api
    .post('/api/organisations')
    .set('Authorization', auth)
    .send({ name: 'Example', slug: 'example' })
    .expect(201)
  const headers = { Authorization: auth, 'X-Organisation': 'example' }
  await api
    .post('/api/projects')
    .set(headers)
    .send({ slug: 'sample', name: 'Sample' })
    .expect(201)
  const email = 'guest@example.test'
  const invitation = (
    await api
      .post('/api/organisations/example/invitations')
      .set(headers)
      .send({
        email,
        role: 'MEMBER',
        projects: [{ project: 'sample', role: 'VIEWER' }],
      })
      .expect(201)
  ).body.data.invitationToken
  await flow('google', 'wrong@example.test', false, '', invitation, true)
  expect(
    await connection
      .collection('users')
      .countDocuments({ email: 'wrong@example.test' }),
  ).toBe(0)
  const guest = (await flow('github', email, false, '', invitation))!
  const bearer = 'Bearer ' + guest.body.data.accessToken
  const join = () =>
    api
      .post('/api/invitations/accept')
      .set('Authorization', bearer)
      .send({ token: invitation })
  const result = await join().expect(200)
  expect(result.body.data.projects).toEqual([
    { project: 'sample', role: 'VIEWER' },
  ])
  expect((await join()).status).toBeGreaterThanOrEqual(400)
  await api
    .post(root + 'login')
    .send({ email, password })
    .expect(401)
  await api
    .post(root + 'accounts/password')
    .set('Authorization', bearer)
    .send({ password })
    .expect(200)
  await api
    .post(root + 'login')
    .send({ email, password })
    .expect(200)
}, 20000)

it.each(['google', 'github'])(
  'binds independent %s tabs and consumes concurrent callbacks once',
  async (p) => {
    const start = () =>
      api.get(root + p + '?returnTo=https://outside.example').expect(302)
    const [a, b] = await Promise.all([start(), start()])
    const cancel = (r: supertest.Response, c: supertest.Response) =>
      api
        .get(
          root +
            p +
            '/callback?error=access_denied&state=' +
            new URL(r.headers.location!).searchParams.get('state'),
        )
        .set('Cookie', cookies(c))
        .expect(303)
    expect((await cancel(a, b)).headers.location).toBe('/login?oauth=expired')
    const results = await Promise.all([cancel(a, a), cancel(a, a)])
    expect(results.map((r) => r.headers.location).sort()).toEqual([
      '/login?oauth=cancelled',
      '/login?oauth=expired',
    ])
    expect((await cancel(b, b)).headers.location).toBe('/login?oauth=cancelled')
    const expired = await start()
    await connection
      .db!.collection('oauthFlows')
      .updateMany({ step: 'authorize' }, { $set: { expires: new Date(0) } })
    expect((await cancel(expired, expired)).headers.location).toBe(
      '/login?oauth=expired',
    )
    expect((await api.get(root + p + '/callback')).headers.location).toBe(
      '/login?oauth=invalid',
    )
  },
)
it('blocks a disabled linked account', async () => {
  const email = 'disabled@example.test'
  await flow('google', email)
  await connection
    .collection('users')
    .updateOne({ email }, { $set: { isActive: false } })
  const result = await flow('google', email, false, '', undefined, true)
  expect(result!.body.error.code).toBe('DISABLED')
})
it('rejects identity reassignment and expired or revoked invitations', async () => {
  const email = 'second@example.test'
  const second = (await flow('google', email))!
  await connection.collection('users').insertOne({
    email: 'claimed@example.test',
    github: { subject: '19' },
    isActive: true,
  })
  const result = await flow(
    'github',
    email,
    false,
    second.body.data.accessToken,
    undefined,
    409,
  )
  expect(result!.body.error.code).toBe('LINK')
  for (const status of ['Pending', 'Revoked']) {
    const token = 'a'.repeat(64)
    const { digest } = await import('../../src/modules/auth/mail.ts')
    await connection.collection('organisations').insertOne({
      slug: status.toLowerCase(),
      archived: false,
      invitations: [
        {
          email,
          hash: digest(token),
          expires:
            status === 'Pending' ? new Date(0) : new Date(Date.now() + 60000),
          status,
        },
      ],
    })
    const denied = await flow('google', email, false, '', token, true)
    expect(denied!.body.error.code).toBe('INVITATION')
  }
})

it.each(['lookup', 'insert', 'sign'])(
  'does not issue a session after failed %s, then recovers',
  async (fault) => {
    const email = fault + '@example.test'
    const u = connection.model('User')
    try {
      const result = await flow(
        'google',
        email,
        false,
        '',
        undefined,
        fault === 'sign' ? 500 : 503,
        () => {
          const error = Object.assign(new Error('fixture-private-detail'), {
            name: 'MongoNetworkError',
          })
          if (fault === 'sign')
            vi.spyOn(SignJWT.prototype, 'sign').mockRejectedValueOnce(
              new Error('fixture-private-detail'),
            )
          else if (fault === 'insert')
            vi.spyOn(u, 'create').mockRejectedValueOnce(error)
          else
            vi.spyOn(u, 'findOne').mockImplementationOnce(() => {
              throw error
            })
        },
      )
      expect(result!.body.data).toBeUndefined()
      expect(result!.text).not.toContain('fixture-private-detail')
      expect(result!.headers['set-cookie']).toHaveLength(1)
      const existing = await connection.collection('users').findOne({ email })
      expect(existing?.google?.lastLogin).toBeUndefined()
      expect(!!existing).toBe(fault === 'sign')
    } finally {
      vi.restoreAllMocks()
    }
    await flow('google', email)
    expect(await connection.collection('users').countDocuments({ email })).toBe(
      1,
    )
  },
)
it('consumes state on another instance after startup with the same database', async () => {
  const first = await api.get(root + 'github').expect(302)
  const state = new URL(first.headers.location!).searchParams.get('state')
  const next = openDatabase(uri.href)
  try {
    await next.asPromise()
    const modules = await phase2Routes(next, config)
    const other = supertest(
      createApp({
        config,
        modules,
        logger: pino({ level: 'silent' }),
        isReady: () => true,
      }),
    )
    const callback = await other
      .get(root + 'github/callback?state=' + state + '&error=access_denied')
      .set('Cookie', cookies(first))
      .expect(303)
    expect(callback.headers.location).toBe('/login?oauth=cancelled')
  } finally {
    await next.destroy()
  }
}, 20000)
