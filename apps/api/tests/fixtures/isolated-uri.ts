import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

export function isolatedUri() {
  const file = new URL('../../../../.env', import.meta.url)
  const env = {
    ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}),
    ...process.env,
  }
  const {
    MONGO_TEST_USERNAME: user,
    MONGO_TEST_PASSWORD: password,
    MONGO_TEST_PORT: port = '27019',
  } = env
  if (
    !user ||
    !password ||
    !/^\d+$/.test(port) ||
    [27017, 27018, Number(env.MONGO_DEV_PORT)].includes(Number(port))
  ) {
    throw new Error(
      'Configure isolated test credentials and a separate localhost test port.',
    )
  }
  return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/opsplus_test?authSource=admin`
}
