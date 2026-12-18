import { z } from 'zod'
import { readConfig } from './config/env.ts'
import { openDatabase } from './database/mongoose.ts'
import { email } from './modules/auth/auth.ts'
import { hashPassword } from './modules/auth/password.ts'
import { userModel } from './modules/auth/user.ts'

async function seed() {
  const config = readConfig(process.env)
  const url = new URL(config.MONGODB_URI)
  if (
    config.NODE_ENV !== 'development' ||
    url.protocol !== 'mongodb:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/opsplus_dev'
  ) {
    console.error(
      'Account bootstrap requires the loopback opsplus_dev database and NODE_ENV=development.',
    )
    process.exitCode = 1
    return
  }
  const role = z.enum(['ADMIN', 'REVIEWER']).parse(process.argv[2] ?? 'ADMIN')
  const input = z
    .object({
      OPSPLUS_SEED_NAME: z.string().trim().min(1).max(100),
      OPSPLUS_SEED_EMAIL: email,
      OPSPLUS_SEED_PASSWORD: z.string().min(14).max(256),
    })
    .safeParse(process.env)
  if (!input.success) {
    console.error(
      'Provide OPSPLUS_SEED_NAME, OPSPLUS_SEED_EMAIL, and OPSPLUS_SEED_PASSWORD (14–256 characters).',
    )
    process.exitCode = 1
    return
  }
  const connection = openDatabase(config.MONGODB_URI)
  try {
    if ((await connection.asPromise()).name !== 'opsplus_dev')
      throw new Error('Administrator bootstrap is restricted to opsplus_dev.')
    const users = userModel(connection)
    await users.init()
    const {
      OPSPLUS_SEED_EMAIL: address,
      OPSPLUS_SEED_NAME: name,
      OPSPLUS_SEED_PASSWORD: password,
    } = input.data
    const now = new Date()
    const result = await users.updateOne(
      { email: address },
      {
        $setOnInsert: {
          name,
          email: address,
          passwordHash: await hashPassword(password),
          role,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, timestamps: false, setDefaultsOnInsert: true },
    )
    if (result.upsertedCount) {
      console.log('Development account created with role ' + role + '.')
    } else {
      console.log(
        'An account already uses that email. The account was preserved.',
      )
    }
  } finally {
    await connection.destroy()
  }
}

seed().catch(() => {
  console.error(
    'Administrator bootstrap failed. Check development database access and bootstrap inputs.',
  )
  process.exitCode = 1
})
