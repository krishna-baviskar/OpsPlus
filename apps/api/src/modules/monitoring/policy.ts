import { z } from 'zod'
import { isIPv4 } from 'node:net'
import { Resolver } from 'node:dns/promises'
import { request } from 'node:https'
import { priority } from '../incidents/policy.ts'

export function approved(value: string, list = process.env.MONITOR_URLS ?? '') {
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[a-zA-Z0-9/_-]*$/.test(value))
    return false
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return (
    url.href === value &&
    !/\.(localhost|local|internal|home|lan|invalid|test)$/.test(url.hostname) &&
    list.split(',').includes(value)
  )
}
export const settings = z.strictObject({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(500).default(''),
  endpointUrl: z
    .string()
    .max(400)
    .refine((v) => approved(v)),
  environment: z.enum(['Production', 'Staging', 'Development']),
  serviceType: z.enum(['API', 'WEBSITE']).default('API'),
  critical: z.boolean().default(false),
  ownerGroup: z.string().trim().min(2).max(80).optional(),
  intervalSeconds: z.int().min(30).max(3600).default(60),
  timeoutMs: z.int().min(500).max(10000).default(5000),
  failureThreshold: z.int().min(1).max(10).default(3),
  recoveryThreshold: z.int().min(1).max(10).default(2),
  expectedStatusCodes: z
    .array(z.int().min(200).max(299))
    .min(1)
    .max(10)
    .default([200]),
})
export type Settings = z.infer<typeof settings>
export function classify(s: Pick<Settings, 'environment' | 'critical'>) {
  const impact =
    s.environment === 'Production' ? 1 : s.environment === 'Staging' ? 2 : 3
  const urgency = impact === 1 && s.critical ? 1 : 2
  return { impact, urgency, priority: priority(impact, urgency) }
}
export function publicAddress(ip: string) {
  if (!isIPv4(ip)) return false
  const [a, b = 0] = ip.split('.').map(Number)
  return (
    !!a &&
    a < 224 &&
    ![10, 127].includes(a) &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && [0, 88, 168].includes(b)) &&
    !(a === 198 && [18, 19, 51].includes(b)) &&
    !(a === 203 && b === 0) &&
    ip !== '168.63.129.16'
  )
}
export async function probe(s: Settings) {
  const start = performance.now()
  const result = (kind: string, statusCode?: number) => ({
    kind,
    statusCode,
    latencyMs: Math.round(performance.now() - start),
    ok: kind === 'SUCCESS',
  })
  if (!approved(s.endpointUrl)) return result('BLOCKED')
  const { hostname, pathname } = new URL(s.endpointUrl)
  const resolver = new Resolver({ timeout: s.timeoutMs, tries: 1 })
  const signal = AbortSignal.timeout(s.timeoutMs)
  signal.addEventListener('abort', () => resolver.cancel(), { once: true })
  try {
    const addresses = await resolver.resolve4(hostname)
    if (!addresses.length || !addresses.every(publicAddress))
      return result('BLOCKED')
    return await new Promise<ReturnType<typeof result>>((resolve) => {
      const req = request(
        {
          hostname: addresses[0],
          servername: hostname,
          rejectUnauthorized: true,
          minVersion: 'TLSv1.2',
          headers: { Host: hostname },
          path: pathname,
          agent: false,
          signal,
          maxHeaderSize: 8192,
        },
        (res) => {
          const code = res.statusCode ?? 0
          resolve(
            result(
              s.expectedStatusCodes.includes(code) ? 'SUCCESS' : 'HTTP_ERROR',
              code,
            ),
          )
          res.destroy()
        },
      )
      req.on('error', (e: NodeJS.ErrnoException) =>
        resolve(
          result(
            signal.aborted
              ? 'TIMEOUT'
              : /TLS|CERT|SSL/.test(e.code ?? '')
                ? 'TLS_ERROR'
                : 'NETWORK_ERROR',
          ),
        ),
      )
      req.end()
    })
  } catch {
    return result(signal.aborted ? 'TIMEOUT' : 'DNS_ERROR')
  }
}
export const targets = {
  P1: [5, 60],
  P2: [15, 240],
  P3: [60, 1440],
  P4: [240, 4320],
} as const
export function sla(
  i: {
    priority: keyof typeof targets
    createdAt: Date
    status: string
    firstResponseAt?: Date | null
    resolvedAt?: Date | null
    activity?: ReadonlyArray<{ action: string; timestamp: Date }>
  },
  now = Date.now(),
) {
  return targets[i.priority].map((minutes, index) => {
    const end = index
      ? (i.activity?.find((a) => a.action === 'RESOLVED')?.timestamp ??
        (['RESOLVED', 'VERIFIED', 'CLOSED'].includes(i.status)
          ? i.resolvedAt
          : null))
      : i.firstResponseAt
    const duration = minutes * 60000
    const due = i.createdAt.getTime() + duration
    const remaining = due - (end?.getTime() ?? now)
    const state =
      i.status === 'CANCELED'
        ? 'CANCELED'
        : remaining < 0
          ? 'BREACHED'
          : end
            ? 'MET'
            : remaining <= duration * 0.2
              ? 'AT_RISK'
              : 'ON_TRACK'
    return {
      target: index ? 'Resolution' : 'Response',
      due,
      state,
      finished: !!end,
    }
  })
}
