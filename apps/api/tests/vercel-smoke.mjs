import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  copyFile,
  mkdtemp,
  readdir,
  unlink,
  rmdir,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import mongoose from 'mongoose'
import request from 'supertest'
import { isolatedUri } from './fixtures/isolated-uri.ts'

const uri = new URL(isolatedUri())
uri.pathname = '/opsplus_test_vercel'
Object.assign(process.env, {
  NODE_ENV: 'test',
  VERCEL: '1',
  MONGODB_URI: uri.href,
  JWT_SECRET: randomUUID(),
  CORS_ORIGIN: 'http://localhost:3000',
  MAIL_PROVIDER: 'disabled',
  LOG_LEVEL: 'silent',
})
for (const key of Object.keys(process.env)) {
  if (key.startsWith('GITHUB_') || key.startsWith('RESEND_'))
    delete process.env[key]
}

assert.deepEqual(await readdir('dist/vercel'), ['index.mjs'])
// Reproduce a function directory without the workspace's ESM package scope.
const directory = await mkdtemp('dist/smoke-')
const manifest = join(directory, 'package.json')
const entry = join(directory, 'index.mjs')
try {
  await writeFile(manifest, '{"type":"commonjs"}')
  await copyFile('dist/vercel/index.mjs', entry)
  const { default: handler } = await import(pathToFileURL(entry).href)
  assert.equal(typeof handler, 'function')
  const api = request(handler)
  const original = console.error
  const logs = []
  const before = mongoose.connections.length
  try {
    console.error = (entry) => logs.push(JSON.parse(entry))
    delete process.env.MONGODB_URI
    await api.get('/api/health').expect(200)
    assert.equal(logs.length, 0)
    assert.equal(mongoose.connections.length, before)
    await api.get('/api/ready').expect(503, { error: 'API unavailable' })
    const missing = logs.pop()
    assert.equal(missing.stage, 'configuration')
    assert.deepEqual(missing.fields, ['MONGODB_URI'])
    assert.equal(missing.presence.MONGODB_URI, false)
    assert.equal(missing.state, 'unopened')
    process.env.MONGODB_URI = 'invalid-private-marker'
    await api.get('/api/ready').expect(503, { error: 'API unavailable' })
    assert.equal(logs[0].presence.MONGODB_URI, true)
    assert.equal(JSON.stringify(logs).includes('marker'), false)
    logs.length = 0
    const invalid = new URL(uri)
    invalid.password = randomUUID()
    process.env.MONGODB_URI = invalid.href
    await api.get('/api/ready').expect(503, { error: 'API unavailable' })
    assert.equal(logs.length, 1)
    assert.equal(logs[0].code, 18)
    assert.equal(logs[0].message, 'authentication')
    assert.equal(JSON.stringify(logs).includes(invalid.password), false)
    logs.length = 0
    process.env.MONGODB_URI =
      'mongodb://marker:private-marker@127.0.0.1:1/opsplus_test'
    await Promise.all(
      Array.from({ length: 4 }, () =>
        api.get('/api/ready').expect(503, { error: 'API unavailable' }),
      ),
    )
    assert.equal(logs.length, 1)
    assert.equal(logs[0].stage, 'mongodb-connect')
    assert.ok(logs[0].durationMs >= 3500)
    assert.equal(JSON.stringify(logs).includes('marker'), false)
    assert.equal(mongoose.connections.length, before)
  } finally {
    console.error = original
    process.env.MONGODB_URI = uri.href
  }
  const [health, ready] = await Promise.all([
    api.get('/api/health').expect(200),
    api.get('/api/ready').expect(200),
    ...Array.from({ length: 3 }, () =>
      api
        .post('/api/auth/login')
        .send({ email: 'missing@example.test', password: 'invalid' })
        .expect(401),
    ),
  ])
  assert.equal(mongoose.connections.length, before + 1)
  assert.equal(health.body.status, 'ok')
  assert.equal(ready.body.database, 'connected')
  const pool = mongoose.connections.at(-1)
  await api.get('/api/ready').expect(200)
  assert.equal(mongoose.connections.at(-1), pool)
  assert.equal(mongoose.connections.length, before + 1)
  await api.get('/api/auth/me').expect(401)
  await api.get('/api/missing').expect(404)
  console.log(
    process.version,
    'ESM handler, health, readiness and access checks passed',
  )
} finally {
  await mongoose.disconnect()
  await unlink(entry)
  await unlink(manifest)
  await rmdir(directory)
}
