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
  const [health, ready] = await Promise.all([
    api.get('/api/health').expect(200),
    api.get('/api/ready').expect(200),
  ])
  assert.equal(health.body.status, 'ok')
  assert.equal(ready.body.database, 'connected')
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
