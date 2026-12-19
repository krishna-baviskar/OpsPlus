import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { isolatedUri } from '../apps/api/tests/fixtures/isolated-uri.ts'
import { openDatabase } from '../apps/api/src/database/mongoose.ts'
import { hashPassword } from '../apps/api/src/modules/auth/password.ts'
import { userModel } from '../apps/api/src/modules/auth/user.ts'
import { incidentModels } from '../apps/api/src/modules/incidents/model.ts'
import {
  event,
  repository,
} from '../apps/api/src/modules/incidents/repository.ts'
import { priority } from '../apps/api/src/modules/incidents/policy.ts'
import { roles } from '../apps/api/src/modules/auth/user.ts'

const name = 'opsplus_demo'
const secret = process.env.OPSPLUS_DEMO_PASSWORD
const role = process.env.OPSPLUS_DEMO_ROLE ?? 'VIEWER'
if (
  process.env.NODE_ENV === 'production' ||
  process.argv.filter((a) => a === '--database=opsplus_demo').length !== 1 ||
  !roles.includes(role) ||
  !secret ||
  secret.length < 16 ||
  secret.length > 128
) {
  console.error(
    'Use --database=opsplus_demo with a private OPSPLUS_DEMO_PASSWORD of 16–128 characters and an existing role in a local environment.',
  )
  process.exit(1)
}
const url = new URL(isolatedUri())
url.pathname = '/' + name
if (url.hostname !== '127.0.0.1' || url.port !== '27019')
  throw Error('Use the isolated local test engine on port 27019.')
const address = role.toLowerCase() + '@demo.example.test'
async function seed() {
  const connection = openDatabase(url.href)
  try {
    await connection.asPromise()
    if (connection.name !== name) throw Error('Unexpected demo database.')
    const users = userModel(connection)
    const models = incidentModels(connection)
    await Promise.all([
      users.init(),
      models.incidents.init(),
      models.counters.init(),
    ])
    const account = await users.findOneAndUpdate(
      { email: address },
      {
        $setOnInsert: {
          name: 'Demo ' + role,
          email: address,
          passwordHash: await hashPassword(secret),
          role,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: 'after', timestamps: false },
    )
    if (!account || account.role !== role)
      throw Error('Conflicting demo identity.')
    await models.counters.updateOne(
      { _id: 'incidents' },
      { $setOnInsert: { sequence: 0 } },
      { upsert: true },
    )
    for (const [index, title] of [
      'Checkout confirmation delayed',
      'Report export unavailable',
      'Staging search slow',
    ].entries()) {
      const signalId = 'demo-v1-' + index
      if (await models.incidents.exists({ signalId })) continue
      const impact = index + 1
      await models.incidents.updateOne(
        { signalId },
        {
          $setOnInsert: {
            signalId,
            incidentNumber: await repository(models).nextNumber(),
            source: 'MANUAL',
            shortDescription: '[Demo] ' + title,
            description:
              'Synthetic assessment record. Investigate this simulated symptom.',
            category: 'Application',
            serviceName: ['Checkout', 'Reporting', 'Search'][index],
            environment: 'Staging',
            status: 'NEW',
            impact,
            urgency: 2,
            priority: priority(impact, 2),
            tags: ['synthetic'],
            createdAt: new Date(),
            updatedAt: new Date(),
            activity: [event('DEMO_SEEDED', 'automation', { toStatus: 'NEW' })],
          },
        },
        { upsert: true, runValidators: true, timestamps: false },
      )
    }
    console.log(
      'Synthetic local demo',
      address,
      await models.incidents.countDocuments({ tags: 'synthetic' }),
      'sample incidents. Existing accounts keep their original password.',
    )
  } finally {
    await connection.destroy()
  }
}
async function start() {
  await seed()
  if (process.argv.includes('--seed-only')) return
  const target = 'http://127.0.0.1:4097'
  const vite = await createServer({
    root: 'apps/web',
    server: {
      host: '127.0.0.1',
      port: 5197,
      strictPort: true,
      proxy: { '/api': { target } },
    },
  })
  const api = spawn(process.execPath, ['apps/api/src/server.ts'], {
    stdio: 'inherit',
    env: {
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: '4097',
      CORS_ORIGIN: 'http://127.0.0.1:5197',
      MONGODB_URI: url.href,
      JWT_SECRET: randomBytes(48).toString('hex'),
      MONITOR_URLS: '',
      LOG_LEVEL: 'warn',
    },
  })
  api.once('exit', async (code) => {
    await vite.close()
    process.exitCode = code ?? 0
  })
  try {
    await vite.listen()
    console.log('Local demo at http://127.0.0.1:5197/login')
  } catch (error) {
    api.kill()
    throw error
  }
}
start().catch(() => {
  console.error(
    'Demo startup failed. Check Docker test readiness, account settings and ports 4097 and 5197.',
  )
  process.exitCode = 1
})
