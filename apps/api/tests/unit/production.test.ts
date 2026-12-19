import { it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import { readConfig } from '../../src/config/env.ts'
const config = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db.example.org/opsplus?tls=true',
  CORS_ORIGIN: 'https://ops.example.org',
  JWT_SECRET: randomBytes(48).toString('hex'),
}
it('accepts explicit production settings', () =>
  expect(readConfig(config).NODE_ENV).toBe('production'))
it.each([
  { JWT_SECRET: undefined },
  { JWT_SECRET: 'x'.repeat(64) },
  { CORS_ORIGIN: 'http://localhost:5173' },
  { MONGODB_URI: 'mongodb://localhost/opsplus_dev' },
  { LOG_LEVEL: 'trace' },
  { GITHUB_WEBHOOK_SECRET: config.JWT_SECRET, GITHUB_REPOSITORY_IDS: '1' },
])('requires independent production configuration %#', (changes) => {
  expect(() => readConfig({ ...config, ...changes })).toThrow(
    /Invalid environment variables/,
  )
})
