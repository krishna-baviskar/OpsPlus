import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { preview } from 'vite'
import { isolatedUri } from '../apps/api/tests/fixtures/isolated-uri.ts'
import { pathToFileURL } from 'node:url'
export async function localTeam(test = false) {
  const uri = new URL(isolatedUri())
  uri.pathname =
    '/opsplus_test_' +
    (test ? 'team_browser_' + randomUUID().replaceAll('-', '') : 'team_preview')
  const web = 'http://127.0.0.1:' + (test ? 5298 : 5280)
  const port = test ? 4198 : 4180,
    mail = test ? 8125 : 8025
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(port),
    HOST: '127.0.0.1',
    MONGODB_URI: uri.href,
    CORS_ORIGIN: web,
    LOG_LEVEL: 'silent',
    MAIL_PROVIDER: 'capture',
    MAIL_CAPTURE_PORT: String(mail),
    JWT_SECRET: randomUUID(),
  }
  for (const k of Object.keys(env))
    if (k.startsWith('GITHUB_') || k.startsWith('RESEND_')) delete env[k]
  const subs = [
    'scripts/mail-capture.mjs',
    'apps/api/src/server.ts',
    'apps/api/src/workers/monitoring.worker.ts',
  ].map((file) =>
    spawn(process.execPath, [file], {
      env,
      windowsHide: true,
      stdio: 'inherit',
    }),
  )
  let vite
  const stop = async () => {
    for (const s of subs) s.kill()
    await vite?.close()
  }
  try {
    const inbox = 'http://127.0.0.1:' + mail + '/'
    const target = 'http://127.0.0.1:' + port
    for (let i = 0; i < 60; i++) {
      if (subs.some((s) => s.exitCode !== null))
        throw Error('Local preview service unavailable')
      if (
        (await fetch(target + '/api/ready')
          .then((r) => r.ok)
          .catch(() => false)) &&
        (await fetch(inbox)
          .then((r) => r.ok)
          .catch(() => false))
      )
        break
      if (i === 59) throw Error('Startup timed out')
      await delay(250)
    }
    vite = await preview({
      root: 'apps/web',
      preview: {
        host: '127.0.0.1',
        port: Number(new URL(web).port),
        strictPort: true,
        proxy: { '/api': { target } },
      },
    })
    return { web, inbox, stop }
  } catch (e) {
    await stop()
    throw e
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await localTeam()
  console.log('OpsPlus preview ' + app.web + '/login')
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => app.stop())
}
