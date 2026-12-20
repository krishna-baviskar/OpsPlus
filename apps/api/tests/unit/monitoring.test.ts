import { it, expect } from 'vitest'
import {
  approved,
  publicAddress,
  sla,
  classify,
} from '../../src/modules/monitoring/policy.ts'
import { advance } from '../../src/modules/monitoring/engine.ts'
it.each([
  'http://ops.example.com/',
  'https://127.0.0.1/',
  'https://[::1]/',
  'https://localhost/',
  'https://a.local/',
  'https://a.internal/',
  'https://ops.example.com:8080/',
  'https://u:p@ops.example.com/',
  'https://example.com/?token=x',
  'file:///tmp/',
  'https://2130706433/',
  'https://0x7f000001/',
])('rejects %s even if listed', (value) =>
  expect(approved(value, value)).toBe(false),
)
it.each([
  '127.0.0.1',
  '10.1.2.3',
  '169.254.169.254',
  '172.31.1.1',
  '192.168.1.1',
  '0.0.0.0',
  '100.64.0.1',
  '::1',
  '224.0.0.1',
  '168.63.129.16',
])('rejects %s', (ip) => expect(publicAddress(ip)).toBe(false))
it('requires exact consent', () => {
  const url = 'https://ops.example.com/health'
  expect(approved(url, url)).toBe(true)
  expect(approved(url + 'z', url)).toBe(false)
  expect(publicAddress('93.184.216.34')).toBe(true)
})

it('evaluates response deadlines as absolute instants at the exact boundary', () => {
  const createdAt = new Date('2026-12-19T09:00:00+05:30')
  const due = Date.parse('2026-12-19T03:35:00Z')
  const item = { priority: 'P1', status: 'NEW', createdAt } as const
  expect(sla(item, due)[0]).toMatchObject({ due, state: 'AT_RISK' })
  expect(sla(item, due + 1)[0]?.state).toBe('BREACHED')
  expect(
    sla({ ...item, firstResponseAt: new Date(due) }, due + 1)[0]?.state,
  ).toBe('MET')
})

it('preserves the first human resolution when reopened and ignores service recovery', () => {
  const createdAt = new Date('2026-12-19T00:00:00Z')
  const timestamp = new Date('2026-12-19T00:05:00Z')
  const now = Date.parse('2026-12-19T02:00:00Z')
  const item = { priority: 'P1', status: 'IN_PROGRESS', createdAt } as const
  const recovered = { action: 'SERVICE_RECOVERED', timestamp }
  expect(sla({ ...item, activity: [recovered] }, now)[1]).toMatchObject({
    state: 'BREACHED',
    finished: false,
  })
  expect(
    sla(
      { ...item, activity: [recovered, { action: 'RESOLVED', timestamp }] },
      now,
    )[1],
  ).toMatchObject({ state: 'MET', finished: true })
})
it('requires consecutive failures and successes', () => {
  let state = { health: 'UNKNOWN', failures: 0, successes: 0 }
  const states = [
    false,
    true,
    false,
    false,
    false,
    true,
    false,
    true,
    true,
  ].map((ok) => {
    state = advance({ ...state, failureThreshold: 3, recoveryThreshold: 2 }, ok)
    return state.health
  })
  expect(states).toEqual([
    'DEGRADED',
    'HEALTHY',
    'DEGRADED',
    'DEGRADED',
    'DOWN',
    'DOWN',
    'DOWN',
    'DOWN',
    'HEALTHY',
  ])
})
it.each([
  ['Production', true, 'P1', 5, 60],
  ['Production', false, 'P2', 15, 240],
  ['Staging', true, 'P3', 60, 1440],
  ['Development', false, 'P4', 240, 4320],
] as const)(
  'classifies %s and applies deadlines',
  (environment, critical, expected, response, resolution) => {
    const { priority } = classify({ environment, critical })
    expect(priority).toBe(expected)
    const item = { priority, status: 'NEW', createdAt: new Date(0) }
    expect(sla(item, 0).map((c) => c.due)).toEqual([
      response * 60000,
      resolution * 60000,
    ])
    expect(sla(item, response * 48000)[0]?.state).toBe('AT_RISK')
    expect(sla(item, response * 60000 + 1)[0]?.state).toBe('BREACHED')
    expect(
      sla({ ...item, firstResponseAt: new Date(100) }, response * 60000 + 1)[0]
        ?.state,
    ).toBe('MET')
  },
)
