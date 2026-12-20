import { it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import { readConfig } from '../../src/config/env.ts'
import { openDatabase } from '../../src/database/mongoose.ts'
const config = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db.example.org/opsplus?tls=true',
  CORS_ORIGIN: 'https://ops.example.org',
  JWT_SECRET: randomBytes(48).toString('hex'),
}
it('accepts explicit production settings', () =>
  expect(readConfig(config).NODE_ENV).toBe('production'))

it.each([
  'tls=true&tlsAllowInvalidCertificates=true',
  'tls=true&TLSAllowInvalidHostnames=true',
  'tls=true&tlsInsecure=true',
  'tls=true&%74lsInsecure=true',
  'tls=true&tlsAllowInvalidCertificates=false&tlsAllowInvalidCertificates=true',
  'tls=true&ssl=false',
  'tls=true&TLS=false',
])('rejects unsafe MongoDB options (%s)', (options) => {
  const MONGODB_URI = 'mongodb://db.example.org/opsplus?' + options
  expect(() => readConfig({ ...config, MONGODB_URI })).toThrow(
    'Invalid environment variables: MONGODB_URI',
  )
  expect(() => openDatabase(MONGODB_URI, true)).toThrow(
    'Production MongoDB requires verified TLS.',
  )
})

it('rejects an explicit TLS disable on an SRV URI', () => {
  expect(() =>
    readConfig({
      ...config,
      MONGODB_URI: 'mongodb+srv://db.example.org/opsplus?SSL=false',
    }),
  ).toThrow('Invalid environment variables: MONGODB_URI')
})

it.each([
  'mongodb+srv://db.example.org/opsplus',
  'mongodb://db.example.org/opsplus?ssl=true',
  'mongodb://db.example.org/opsplus?tls=true&tlsCAFile=%2Fcerts%2Fprivate-ca.pem',
  'mongodb://db.example.org/opsplus?tls=true&tlsAllowInvalidHostnames=false',
])('accepts verified TLS configuration (%s)', (MONGODB_URI) => {
  expect(readConfig({ ...config, MONGODB_URI }).MONGODB_URI).toBe(MONGODB_URI)
})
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

it('identifies missing app fields without exposing configured values', () => {
  expect(() =>
    readConfig({ ...config, GITHUB_APP_SLUG: 'private-marker' }),
  ).toThrow(
    'Invalid environment variables: GITHUB_APP_ID, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_APP_PRIVATE_KEY, GITHUB_CALLBACK_URL',
  )
})
