import { z } from 'zod'

const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    JWT_SECRET: z.string().min(32).max(512).optional(),
    GITHUB_WEBHOOK_SECRET: z.string().min(32).max(512).optional(),
    GITHUB_REPOSITORY_IDS: z
      .string()
      .regex(/^\d+(?:\s*,\s*\d+)*$/)
      .transform((value) => [...new Set(value.split(',').map(Number))])
      .pipe(
        z
          .array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER))
          .max(100),
      )
      .default([]),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
      .default('info'),
    CORS_ORIGIN: z
      .url()
      .refine((value) => {
        const url = new URL(value)
        return (
          ['http:', 'https:'].includes(url.protocol) && url.origin === value
        )
      })
      .default('http://localhost:5173'),
    MONGODB_URI: z.string().refine((value) => {
      try {
        const uri = new URL(value)
        return (
          ['mongodb:', 'mongodb+srv:'].includes(uri.protocol) && !!uri.hostname
        )
      } catch {
        return false
      }
    }),
  })
  .refine(
    (config) =>
      Boolean(config.GITHUB_WEBHOOK_SECRET) ===
      config.GITHUB_REPOSITORY_IDS.length > 0,
    {
      path: ['GITHUB_WEBHOOK_SECRET and GITHUB_REPOSITORY_IDS'],
    },
  )

  .superRefine((config, ctx) => {
    if (config.NODE_ENV !== 'production') return
    function reject(field: string) {
      ctx.addIssue({
        code: 'custom',
        path: [field],
        message: 'Production configuration required',
      })
    }
    if (
      !config.JWT_SECRET ||
      new Set(config.JWT_SECRET).size < 12 ||
      /example|changeme|placeholder/i.test(config.JWT_SECRET)
    )
      reject('JWT_SECRET')
    if (
      config.GITHUB_WEBHOOK_SECRET &&
      (config.GITHUB_WEBHOOK_SECRET === config.JWT_SECRET ||
        new Set(config.GITHUB_WEBHOOK_SECRET).size < 12)
    )
      reject('GITHUB_WEBHOOK_SECRET')
    if (!config.CORS_ORIGIN.startsWith('https://')) reject('CORS_ORIGIN')
    if (config.LOG_LEVEL === 'trace' || config.LOG_LEVEL === 'debug')
      reject('LOG_LEVEL')
    if (URL.canParse(config.MONGODB_URI)) {
      const uri = new URL(config.MONGODB_URI)
      if (
        !uri.pathname.slice(1) ||
        /_(dev|test)$/i.test(uri.pathname) ||
        uri.searchParams.get('tls') === 'false' ||
        (uri.protocol === 'mongodb:' && uri.searchParams.get('tls') !== 'true')
      )
        reject('MONGODB_URI')
    }
  })

export type Config = z.infer<typeof schema>

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env)
  if (!result.success) {
    throw new Error(
      `Invalid environment variables: ${result.error.issues.map(({ path }) => path.join('.')).join(', ')}`,
    )
  }
  return result.data
}
