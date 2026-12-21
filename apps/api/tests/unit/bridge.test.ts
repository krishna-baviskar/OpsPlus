import { it, expect, vi, afterEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import {
  installationToken,
  RemoteError,
  invalidate,
} from '../../src/modules/github/app.ts'
import {
  classify,
  lifecycle,
  desiredLabels,
  snapshot,
} from '../../src/modules/github/operations.ts'
import {
  clean,
  marker,
  policySchema,
  publicText,
  mappedPriority,
} from '../../src/modules/github/link.ts'
import { readConfig } from '../../src/config/env.ts'
const p = policySchema.parse({})
afterEach(() => vi.unstubAllGlobals())
it.each([401, 403, 404, 409, 422, 429, 500, 502, 503])(
  'classifies GitHub status %i',
  (status) => {
    const error = new RemoteError(new Response(null, { status }))
    expect(classify(error, 1).state).toBe(
      status === 403
        ? 'Permission required'
        : status === 404
          ? 'Disconnected'
          : status === 409
            ? 'Conflict'
            : status === 422
              ? 'Failed'
              : 'Retry scheduled',
    )
    expect(classify(error, 6).state).not.toBe('Retry scheduled')
  },
)
it('respects a secondary rate limit', () => {
  const error = new RemoteError(
    new Response(null, { status: 403, headers: { 'Retry-After': '180' } }),
  )
  expect(classify(error, 1).delay).toBeGreaterThanOrEqual(180000)
})
it('restricts automatic closure to authorised terminal transitions', () => {
  expect(lifecycle('NEW', 'RESOLVED', p)).toBeUndefined()
  expect(lifecycle('RESOLVED', 'VERIFIED', p)).toBeUndefined()
  expect(lifecycle('VERIFIED', 'CLOSED', p)).toBe('closed')
  expect(lifecycle('CLOSED', 'IN_PROGRESS', p)).toBe('open')
  expect(lifecycle('NEW', 'CANCELED', p)).toBeUndefined()
  expect(lifecycle('CLOSED', 'CLOSED', p)).toBeUndefined()
})
it('preserves unrelated labels and detects priority ambiguity', () => {
  expect(
    desiredLabels(
      ['custom', 'priority:p1'],
      { ...p, priority: true },
      { status: 'NEW', priority: 'P3' },
    ),
  ).toEqual(['custom', 'priority:p3'])
  expect(mappedPriority(['priority:p1', 'priority:p4'], p)).toBe('Conflict')
  expect(policySchema.safeParse({ auto: true }).success).toBe(false)
  expect(
    policySchema.safeParse({ priorities: ['a', 'A', 'b', 'c'] }).success,
  ).toBe(false)
})
it('protects public text and rejects malformed issue responses', () => {
  const tag = marker(crypto.randomUUID())
  expect(clean('text\n\n' + tag)).toBe('text')
  for (const input of [
    tag,
    'mongodb://example.test',
    'password=test',
    '-----BEGIN PRIVATE KEY-----',
  ])
    expect(publicText.safeParse(input).success).toBe(false)
  expect(() => snapshot({ id: 1 })).toThrow()
})
it('shares in-flight scoped installation credentials, expires and invalidates them', async () => {
  const cfg = {
    ...readConfig({ MONGODB_URI: 'mongodb://localhost/test' }),
    GITHUB_APP_ID: '123',
    GITHUB_APP_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ format: 'pem', type: 'pkcs8' })
      .toString(),
  }
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const input = JSON.parse(String(init.body))
    return Response.json({
      token: 'fixture',
      permissions: input.permissions,
      expires_at: new Date(
        Date.now() + (input.repository_ids[0] === 7 ? 500 : 300000),
      ).toISOString(),
    })
  })
  vi.stubGlobal('fetch', fetch)
  await Promise.all([
    installationToken(cfg, 2, 5),
    installationToken(cfg, 2, 5),
  ])
  expect(fetch).toHaveBeenCalledTimes(1)
  await installationToken(cfg, 2, 5, 'write')
  await installationToken(cfg, 3, 5)
  invalidate(cfg, 2, 5)
  await installationToken(cfg, 2, 5)
  await installationToken(cfg, 2, 7)
  await installationToken(cfg, 2, 7)
  expect(fetch).toHaveBeenCalledTimes(6)
  expect(JSON.parse(String(fetch.mock.calls[1]![1].body))).toEqual({
    repository_ids: [5],
    permissions: { issues: 'write', metadata: 'read' },
  })
})
