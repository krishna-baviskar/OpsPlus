import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
    .default('info'),
  CORS_ORIGIN: z
    .url()
    .refine((value) => {
      const url = new URL(value)
      return ['http:', 'https:'].includes(url.protocol) && url.origin === value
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
