import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { parseEnv } from 'node:util'

const root = new URL('../.env', import.meta.url)
const api = new URL('../apps/api/.env', import.meta.url)
const password = () => randomBytes(24).toString('hex')

if (!existsSync(root)) {
  writeFileSync(
    root,
    `MONGO_ROOT_USERNAME=opsplus_local_admin
MONGO_ROOT_PASSWORD=${password()}
MONGO_DEV_PORT=27018
MONGO_TEST_USERNAME=opsplus_test_admin
MONGO_TEST_PASSWORD=${password()}
MONGO_TEST_PORT=27019
`,
    { flag: 'wx', mode: 0o600 },
  )
}

if (!existsSync(api)) {
  const env = parseEnv(readFileSync(root, 'utf8'))
  const {
    MONGO_ROOT_USERNAME: user,
    MONGO_ROOT_PASSWORD: secret,
    MONGO_DEV_PORT: port = '27018',
  } = env
  if (!user || !secret || secret.startsWith('REPLACE_')) {
    throw new Error(
      'Set local development credentials in .env before creating the API environment.',
    )
  }
  const uri = `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(secret)}@127.0.0.1:${port}/opsplus_dev?authSource=admin`
  const example = readFileSync(
    new URL('../apps/api/.env.example', import.meta.url),
    'utf8',
  )
  writeFileSync(
    api,
    example.replace(/^MONGODB_URI=.*$/m, () => `MONGODB_URI=${uri}`),
    { flag: 'wx', mode: 0o600 },
  )
}

const apiConfig = parseEnv(readFileSync(api, 'utf8'))
if (apiConfig.JWT_SECRET === undefined) {
  appendFileSync(api, '\nJWT_SECRET=' + randomBytes(32).toString('hex') + '\n')
}
