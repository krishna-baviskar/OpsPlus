import { generateKeyPairSync } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { readConfig } from '../../src/config/env.ts'
import { verifyRepo } from '../../src/modules/github/app.ts'

const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ format: 'pem', type: 'pkcs8' })
  .toString()
const cfg = {
  ...readConfig({ MONGODB_URI: 'mongodb://localhost/test' }),
  GITHUB_APP_ID: '123',
  GITHUB_APP_PRIVATE_KEY: key,
}
const repo = { id: 42, installation: 7 }
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  'private-key',
  'jwt-sign',
  'installation-token',
  'repository-metadata',
])('safely reports %s failures', async (stage) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const config = { ...cfg }
  if (stage === 'private-key') config.GITHUB_APP_PRIVATE_KEY = 'private-marker'
  if (stage === 'jwt-sign')
    config.GITHUB_APP_PRIVATE_KEY = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    })
      .privateKey.export({ format: 'pem', type: 'pkcs8' })
      .toString()
  if (stage === 'repository-metadata')
    fetch.mockResolvedValueOnce(Response.json({ token: 'private-marker' }))
  fetch.mockResolvedValue(
    Response.json({ message: 'private-marker' }, { status: 403 }),
  )
  await expect(verifyRepo(config, repo)).rejects.toThrow()
  expect(log).toHaveBeenCalledTimes(1)
  const raw = String(log.mock.calls[0]?.[0])
  expect(JSON.parse(raw)).toEqual({
    event: 'github.verification.failure',
    stage,
    reason: expect.any(String),
    durationMs: expect.any(Number),
    ...(fetch.mock.calls.length ? { status: 403 } : {}),
  })
  expect(raw).not.toContain('private-marker')
})

it('keeps successful verification silent', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'private-marker' }))
      .mockResolvedValueOnce(
        Response.json({ id: 42, full_name: 'owner/project' }),
      ),
  )
  expect((await verifyRepo(cfg, repo)).name).toBe('owner/project')
  expect(log).not.toHaveBeenCalled()
})
