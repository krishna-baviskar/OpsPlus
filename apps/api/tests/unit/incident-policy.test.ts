import { expect, it } from 'vitest'
import { readConfig } from '../../src/config/env.ts'
import { githubSeverity, priority } from '../../src/modules/incidents/policy.ts'
import { verifySignature } from '../../src/modules/github/routes.ts'
import {
  hashPassword,
  verifyPassword,
} from '../../src/modules/auth/password.ts'

it('requires both a webhook secret and safe numeric repository IDs together', () => {
  const base = { MONGODB_URI: 'mongodb://127.0.0.1/opsplus_dev' }
  expect(() => readConfig({ ...base, GITHUB_REPOSITORY_IDS: '123' })).toThrow(
    'GITHUB_WEBHOOK_SECRET',
  )
  expect(() =>
    readConfig({
      ...base,
      GITHUB_WEBHOOK_SECRET: 'x'.repeat(32),
      GITHUB_REPOSITORY_IDS: '0',
    }),
  ).toThrow('GITHUB_REPOSITORY_IDS')
  expect(() => readConfig({ ...base, JWT_SECRET: 'short' })).toThrow(
    'JWT_SECRET',
  )
  expect(
    readConfig({
      ...base,
      GITHUB_WEBHOOK_SECRET: 'x'.repeat(32),
      GITHUB_REPOSITORY_IDS: '12, 12, 34',
    }).GITHUB_REPOSITORY_IDS,
  ).toEqual([12, 34])
})

it.each([
  [1, 1, 'P1'],
  [1, 2, 'P2'],
  [1, 3, 'P3'],
  [2, 1, 'P2'],
  [2, 2, 'P3'],
  [2, 3, 'P4'],
  [3, 1, 'P3'],
  [3, 2, 'P4'],
  [3, 3, 'P4'],
] as const)(
  'classifies impact %s, urgency %s as %s',
  (impact, urgency, expected) => {
    expect(priority(impact, urgency)).toBe(expected)
  },
)

it('rejects unsupported impact and urgency', () => {
  expect(() => priority(0, 2)).toThrow()
  expect(() => priority(2, 4)).toThrow()
})

it('uses a documented safe default for unknown and conflicting GitHub severity labels', () => {
  expect(githubSeverity(['P1', 'critical-failure'])).toBe(2)
  expect(githubSeverity(['Critical', 'low-priority'])).toBe(2)
  expect(githubSeverity(['high-priority', 'critical'])).toBe(1)
  expect(githubSeverity(['medium-priority'])).toBe(2)
  expect(githubSeverity(['low-priority'])).toBe(3)
})

it('validates the published GitHub signing fixture as raw bytes', () => {
  const signature =
    'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17'
  expect(
    verifySignature(
      Buffer.from('Hello, World!'),
      signature,
      "It's a Secret to Everybody",
    ),
  ).toBe(true)
  expect(
    verifySignature(
      Buffer.from('Hello, World!\n'),
      signature,
      "It's a Secret to Everybody",
    ),
  ).toBe(false)
})

it('uses a fresh salt and accepts only the matching password', async () => {
  const one = await hashPassword('example password')
  const two = await hashPassword('example password')
  expect(one).not.toBe(two)
  expect(await verifyPassword('example password', one)).toBe(true)
  expect(await verifyPassword('wrong', one)).toBe(false)
  expect(await verifyPassword('wrong', 'invalid')).toBe(false)
})
