import { z } from 'zod'
import { requiresVerifiedMongoTls } from '../database/tls.ts'

const schema = z
  .object({
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CALLBACK_URL: z.string().optional(),
    GITHUB_OAUTH_CLIENT_ID: z.string().optional(),
    GITHUB_OAUTH_CLIENT_SECRET: z.string().optional(),
    GITHUB_OAUTH_CALLBACK_URL: z.string().optional(),
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    JWT_SECRET: z.string().min(32).max(512).optional(),
    MAIL_PROVIDER: z
      .enum(['disabled', 'capture', 'resend'])
      .default('disabled'),
    MAIL_CAPTURE_PORT: z.coerce
      .number()
      .int()
      .min(1024)
      .max(65535)
      .default(8025),
    MAIL_FROM: z.email().optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    VERIFY_MINUTES: z.coerce.number().int().min(5).max(2880).default(60),
    RESET_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
    INVITATION_MINUTES: z.coerce
      .number()
      .int()
      .min(10)
      .max(43200)
      .default(10080),
    GITHUB_APP_ID: z.string().regex(/^\d+$/).optional(),
    GITHUB_APP_SLUG: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    GITHUB_CLIENT_ID: z
      .string()
      .regex(/^[a-zA-Z0-9._-]+$/)
      .optional(),
    GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
    GITHUB_APP_PRIVATE_KEY: z.string().min(64).optional(),
    GITHUB_CALLBACK_URL: z
      .url()
      .refine(
        (v) =>
          v.startsWith('https://') &&
          new URL(v).pathname === '/api/integrations/github/callback',
      )
      .optional(),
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
      (config.GITHUB_REPOSITORY_IDS.length > 0 ||
        Boolean(config.GITHUB_APP_ID)),
    {
      path: ['GITHUB_WEBHOOK_SECRET and GITHUB_REPOSITORY_IDS'],
    },
  )

  .superRefine((config, ctx) => {
    const app = [
      'GITHUB_APP_ID',
      'GITHUB_APP_SLUG',
      'GITHUB_CLIENT_ID',
      'GITHUB_CLIENT_SECRET',
      'GITHUB_APP_PRIVATE_KEY',
      'GITHUB_CALLBACK_URL',
    ] as const
    if (app.some((field) => config[field])) {
      for (const field of app) {
        if (!config[field])
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: 'Incomplete App configuration',
          })
      }
    }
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
        !requiresVerifiedMongoTls(config.MONGODB_URI)
      )
        reject('MONGODB_URI')
    }
  })

export type Config = z.infer<typeof schema>

export class ConfigurationError extends Error {
  readonly fields: string[]
  constructor(fields: string[]) {
    super(`Invalid environment variables: ${fields.join(', ')}`)
    this.name = 'ConfigurationError'
    this.fields = fields
  }
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env)
  if (!result.success) {
    throw new ConfigurationError([
      ...new Set(
        result.error.issues.flatMap(({ path }) =>
          path.join('.').split(' and '),
        ),
      ),
    ])
  }
  return result.data
}
