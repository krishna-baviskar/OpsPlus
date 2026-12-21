import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import {
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  createHmac,
} from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { isolatedUri } from '../../api/tests/fixtures/isolated-uri.ts'
import { hashPassword } from '../../api/src/modules/auth/password.ts'
const root = fileURLToPath(new URL('../../../', import.meta.url))
const dest =
  root +
  (process.argv.includes('--capture')
    ? 'docs/screenshots/phase-06/'
    : '.npm-cache/browser/')
mkdirSync(dest, { recursive: true })
const uri = new URL(isolatedUri())
const database = 'opsplus_test_ui_' + randomUUID().replaceAll('-', '')
uri.pathname = '/' + database
const password = randomBytes(24).toString('hex')
const secret = randomBytes(32).toString('hex')
const db = mongoose.createConnection(uri.href)
const api = 'http://127.0.0.1:4098/api'
const web = 'http://localhost:5198'
const oauthTest=process.argv.includes('--oauth')
const bridgeTest = process.argv.includes('--bridge')
const projectTest = bridgeTest || process.argv.includes('--projects')
const serverlessSync = projectTest && process.argv.includes('--serverless-sync')
const fixture = oauthTest?['--import','./apps/web/e2e/fixture-oauth.mjs']:projectTest
  ? ['--import', './apps/web/e2e/fixture-github.mjs']
  : []
const options = {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'test',
    ...(oauthTest&&{CORS_ORIGIN:web,GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:randomUUID(),GOOGLE_CALLBACK_URL:web+'/api/auth/google/callback',GITHUB_OAUTH_CLIENT_ID:'fixture-github',GITHUB_OAUTH_CLIENT_SECRET:randomUUID(),GITHUB_OAUTH_CALLBACK_URL:web+'/api/auth/github/callback'}),
    ...(serverlessSync && { VERCEL: '1' }),
    MONITOR_URLS: 'https://ops.example.com/health',
    PORT: '4098',
    LOG_LEVEL: 'silent',
    JWT_SECRET: randomBytes(32).toString('hex'),
    MONGODB_URI: uri.href,
    GITHUB_REPOSITORY_IDS: '123',
    GITHUB_WEBHOOK_SECRET: secret,
    ...(projectTest && {
      GITHUB_APP_ID: '888',
      GITHUB_APP_SLUG: 'fixture',
      GITHUB_CLIENT_ID: 'fixture',
      GITHUB_CLIENT_SECRET: randomUUID(),
      GITHUB_APP_PRIVATE_KEY: generateKeyPairSync('rsa', {
        modulusLength: 2048,
      })
        .privateKey.export({ type: 'pkcs8', format: 'pem' })
        .toString(),
      GITHUB_CALLBACK_URL:
        'https://ops.example.test/api/integrations/github/callback',
    }),
  },
}
const server = spawn(
  process.execPath,
  [...fixture, 'apps/api/src/server.ts'],
  options,
)
server.stderr.pipe(process.stderr)
let testWorker
let browser,
  vite,
  stopped = false
function compose(...args) {
  execFileSync('docker', ['compose', '--profile', 'test', ...args], {
    cwd: root,
    stdio: 'inherit',
  })
}
async function ready() {
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(api + '/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      return
    await wait(300)
  }
  throw Error('Startup failed')
}
const errors = []
try {
  await db.asPromise()
  await ready()
  const passwordHash = await hashPassword(password)
  await db.collection('users').insertMany(
    ['ADMIN', 'REVIEWER', 'VIEWER', 'ENGINEER'].map((role, index) => ({
      role,
      email: role.toLowerCase() + '@example.test',
      name: ['Maya Chen', 'Jon Bell', 'Ari Reed', 'Kam Patel'][index],
      passwordHash,
      isActive: true,
      tokenVersion: 0,
    })),
  )
  process.env.API_PROXY_TARGET = 'http://127.0.0.1:4098'
  if (process.argv.includes('--release')) {
    vite = await preview({
      root: root + 'apps/web',
      preview: {
        host: 'localhost',
        port: 5198,
        strictPort: true,
        proxy: { '/api': { target: process.env.API_PROXY_TARGET } },
      },
    })
  } else {
    vite = await createServer({
      root: root + 'apps/web',
      server: { port: 5198, open: false },
    })
    await vite.listen()
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(15000)
  const capture = process.argv.includes('--capture')
  let chapter = ''
  if (capture) {
    const session = await page.context().newCDPSession(page)
    const { writeFileSync } = await import('node:fs')
    let sequence = 0
    session.on('Page.screencastFrame', ({ sessionId, data }) => {
      session.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      if (chapter)
        writeFileSync(
          root +
            '.npm-cache/frames/' +
            chapter +
            '-' +
            String(sequence++).padStart(6, '0') +
            '.jpg',
          Buffer.from(data, 'base64'),
        )
    })
    mkdirSync(root + '.npm-cache/frames', { recursive: true })
    await session.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 90,
      everyNthFrame: 2,
      maxWidth: 1440,
      maxHeight: 960,
    })
  }
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      console.log(m.text().slice(0, 250))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname)
  })
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).first().click()
  const link = (name) =>
    page.getByRole('link', { name, exact: true }).first().click()
  const field = (name) => page.getByLabel(name, { exact: true }).first()
  const shot = async (name) => {
    await wait(420)
    const toast = page.locator('.toast')
    if ((await toast.isVisible()) && !(await page.locator('dialog').count()))
      await toast.click().catch(() => {})
    await page.screenshot({ path: dest + name + '.png', fullPage: true })
    console.log(name, await page.title())
  }
  const login = async (role) => {
    await field('Email address').fill(role + '@example.test')
    await field('Password').fill(password)
    await page.keyboard.press('Enter')
    await page
      .getByText('Operations dashboard')
      .first()
      .waitFor()
      .catch(async (error) => {
        console.log(
          page.url(),
          (await page.locator('body').innerText()).slice(0, 400),
        )
        throw error
      })
  }
  const logout = async () => {
    chapter = ''
    await click('Sign out')
    await field('Email address').waitFor()
  }
  await page.addInitScript(() => {
    window.metrics = { lcp: 0, cls: 0, longestInteraction: 0 }
    let start = 0,
      previous = 0,
      score = 0
    for (const type of ['largest-contentful-paint', 'layout-shift', 'event']) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (type === 'largest-contentful-paint')
            window.metrics.lcp = entry.startTime
          if (type === 'layout-shift' && !entry.hadRecentInput) {
            if (
              !score ||
              entry.startTime - previous >= 1000 ||
              entry.startTime - start >= 5000
            ) {
              start = entry.startTime
              score = 0
            }
            previous = entry.startTime
            score += entry.value
            window.metrics.cls = Math.max(window.metrics.cls, score)
          }
          if (type === 'event' && entry.interactionId)
            window.metrics.longestInteraction = Math.max(
              window.metrics.longestInteraction,
              entry.duration,
            )
        }
      }).observe({ type, buffered: true, durationThreshold: 16 })
    }
  })
  await page.goto(web + '/login')
  await page.getByText('Welcome back').waitFor()
  await shot('login')
  if(oauthTest){
    const {journey}=await import('./oauth.mjs')
    await journey({page,web,root,login,assert})
  }else{
  await login('admin')
  await page.getByText('No incidents to show').first().waitFor()
  if (projectTest) {
    if (!serverlessSync)
      testWorker = spawn(
        process.execPath,
        [...fixture, 'apps/api/src/workers/monitoring.worker.ts'],
        options,
      )
    const { journey } = bridgeTest
      ? await import('./bridge.mjs')
      : await import('./projects.mjs')
    await journey({
      page,
      root,
      link,
      click,
      field,
      api,
      secret,
      login,
      logout,
      db,
    })
    assert.deepEqual(errors, [])
  } else {
    await shot('empty')
    chapter = 'report'
    await link('Create incident')
    await field('Short description').fill(
      'Checkout requests time out after payment',
    )
    await field('Detailed description').fill(
      'Payment completes but customers see a timeout before the receipt appears.',
    )
    await field('Affected service').fill('Checkout API')
    await page.locator('[name=impact]').selectOption('1')
    await shot('creation')
    chapter = 'assign'
    await click('Create incident')
    await click('Start investigation')
    await click('Save changes')
    await click('Add work note')
    await field('Private work note').fill(
      'Confirmed elevated latency in the receipt worker.',
    )
    await click('Save changes')
    await click('Edit assignment')
    await page.locator('[name=assignedTo]').selectOption({ label: 'Maya Chen' })
    await click('Save changes')
    await page
      .getByText('Reassigned', { exact: true })
      .or(page.getByText('Assigned', { exact: true }))
      .first()
      .waitFor()
    await shot('investigation')
    chapter = ''
    const other = await browser.newPage()
    await other.goto(page.url())
    await other.getByLabel('Email address').fill('admin@example.test')
    await other.getByLabel('Password', { exact: true }).fill(password)
    await other.getByRole('button', { name: 'Sign in' }).click()
    await other.getByRole('button', { name: 'Add work note' }).click()
    await other
      .getByLabel('Private work note')
      .fill('Concurrent update confirmed')
    await click('Add work note')
    await field('Private work note').fill('Draft survives conflict')
    await other.getByRole('button', { name: 'Save changes' }).click()
    await other.getByText(/Concurrent update confirmed/).waitFor()
    await click('Save changes')
    await click('Use latest version')
    assert.equal(
      await field('Private work note').inputValue(),
      'Draft survives conflict',
    )
    await click('Save changes')
    await page.getByText(/Draft survives conflict/).waitFor()
    await other.close()
    console.log('Stale version rejected and draft retained')
    async function resolve() {
      await click('Resolve incident')
      await click('Save changes')
      assert.equal((await page.locator('dialog :invalid').count()) > 0, true)
      await page.locator('[name=resolutionCode]').selectOption('Code Fix')
      await field('Resolution notes').fill(
        'Restored the receipt worker and validated request latency.',
      )
      await click('Save changes')
      await page
        .getByText('A different reviewer must verify your resolution.')
        .waitFor()
    }
    await resolve()
    await shot('detail')
    chapter = 'import'
    const body = JSON.stringify({
      action: 'opened',
      repository: { id: 123, full_name: 'example/platform' },
      issue: {
        id: 77,
        number: 77,
        title: 'Deploy job fails on a clean runner',
        body: 'The release workflow cannot find its build artifact.',
        html_url: 'https://github.com/example/platform/issues/77',
        user: { login: 'reporter' },
        labels: [{ name: 'bug' }],
      },
    })
    const webhook = await fetch(api + '/webhooks/github', {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Delivery': randomUUID(),
        'X-GitHub-Event': 'issues',
        'X-Hub-Signature-256':
          'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
      },
    })
    assert.equal(webhook.status, 201)
    await link('GitHub integration')
    await page.getByText('Deploy job fails on a clean runner').waitFor()
    await shot('github')
    chapter = ''
    await link('OPS-000002')
    await page.getByText('Issue #77').waitFor()
    await click('Start investigation')
    await click('Save changes')
    await resolve()
    await link('All incidents')
    await page.getByText('Checkout requests time out after payment').waitFor()
    await click('Filters')
    await shot('explorer')
    await link('Dashboard')
    await click('Refresh')
    await page.getByText('Deploy job fails on a clean runner').waitFor()
    await shot('dashboard')
    await page.addScriptTag({ path: root + 'node_modules/axe-core/axe.min.js' })
    console.log(
      'Dashboard automated audit',
      await page.evaluate(async () =>
        (await window.axe.run()).violations.map((v) => [
          v.id,
          v.impact,
          v.nodes[0].html.slice(0, 130),
        ]),
      ),
    )
    await click('Search incidents')
    await page.keyboard.press('Escape')
    await wait(200)
    await page
      .getByRole('button', { name: 'Search incidents' })
      .evaluate((node) => {
        if (document.activeElement !== node)
          throw Error('Focus was not restored')
      })
    await link('My work')
    await shot('my-work')
    await link('My profile')
    await shot('profile')
    await logout()
    await login('reviewer')
    await link('Verification centre')
    await page.getByText('Checkout requests time out after payment').waitFor()
    await shot('verification')
    chapter = 'reject'
    await link('OPS-000001')
    await click('Review resolution')
    await field('Test performed').fill('Retried the original checkout.')
    await field('Expected result').fill('A receipt appears.')
    await field('Actual result').fill('No receipt appeared on retry.')
    await field('Failed').check()
    await shot('rejected')
    await click('Save changes')
    await page.locator('.actions .badge.IN_PROGRESS').waitFor()
    await logout()
    await login('admin')
    await link('All incidents')
    await link('OPS-000001')
    await resolve()
    await logout()
    await login('reviewer')
    await link('Verification centre')
    for (const number of ['OPS-000001', 'OPS-000002']) {
      await link(number)
      await click('Review resolution')
      await click('Save changes')
      assert.ok(await page.locator('dialog :invalid').count())
      await field('Test performed').fill(
        'Repeated the reported workflow in staging.',
      )
      await field('Expected result').fill(
        'Operation completes without an error.',
      )
      await field('Actual result').fill(
        'Completed successfully in three trials.',
      )
      await field('Passed').check()
      await page.locator('dialog').evaluate((d) => (d.scrollTop = 0))
      await shot('review')
      await click('Save changes')
      await click('Close incident')
      await click('Save changes')
      await page.locator('.actions .badge.CLOSED').waitFor()
      await link('Verification centre')
    }
    assert.equal(
      await db.collection('incidents').countDocuments({ status: 'CLOSED' }),
      2,
    )
    await link('Infrastructure status')
    await page.getByText('Database connected').waitFor()
    await shot('status')
    if (process.argv.includes('--outage')) {
      testWorker = spawn(
        process.execPath,
        ['apps/api/src/workers/monitoring.worker.ts'],
        {
          cwd: root,
          env: {
            ...process.env,
            NODE_ENV: 'test',
            MONGODB_URI: uri.href,
            MONITOR_URLS: '',
          },
        },
      )
      const heartbeats = db.collection('heartbeats')
      for (let i = 0; i < 50 && !(await heartbeats.findOne()); i++)
        await wait(200)
      assert.ok(await heartbeats.findOne())
      compose('stop', 'mongodb-test')
      stopped = true
      await click('Refresh status')
      await page.getByText('Database unavailable').waitFor()
      await shot('outage')
      await link('All incidents')
      await click('Refresh')
      await page.getByRole('alert').first().waitFor()
      compose('up', '-d', '--wait', 'mongodb-test')
      stopped = false
      const restored = new Date()
      for (
        let i = 0;
        i < 60 && !(await heartbeats.findOne({ at: { $gte: restored } }));
        i++
      )
        await wait(200)
      assert.ok(await heartbeats.findOne({ at: { $gte: restored } }))
      testWorker.kill()
      await ready()
      await click('Refresh')
      await link('OPS-000001')
      await page.locator('.actions .badge.CLOSED').waitFor()
    }
    await link('Dashboard')
    await page.getByText('Recent incidents').waitFor()
    for (const width of [1440, 1024, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 900 })
      await wait(350)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      )
      if (width === 390) await shot('mobile')
    }
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await click('Open navigation')
    await page.keyboard.press('Escape')
    await click('Search incidents')
    await page.keyboard.press('Escape')
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await click('Open navigation')
    await page.keyboard.press('Escape')
    await click('Open navigation')
    await page.keyboard.press('Escape')
    await click('Search incidents')
    await page
      .getByRole('combobox', { name: 'Incident search' })
      .fill('OPS-000001')
    await page.getByRole('option').first().waitFor()
    await page.keyboard.press('Enter')
    await page.locator('.actions .badge.CLOSED').waitFor()
    await shot('mobile-closed')
    await page
      .getByRole('heading', {
        name: 'Checkout requests time out after payment',
      })
      .waitFor()
    await shot('mobile-detail')
    await click('Open navigation')
    await link('All incidents')
    await page.getByText('Deploy job fails on a clean runner').waitFor()
    await click('Filters')
    await shot('mobile-explorer')
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      360,
    )
    await page.setViewportSize({ width: 1440, height: 960 })
    await logout()
    await login('admin')
    await link('Monitoring')
    chapter = 'register'
    await click('Register service')
    await field('Service name').fill('Checkout API')
    await field('Approved HTTPS endpoint').fill(
      'https://ops.example.com/health',
    )
    await click('Save')
    await link('Checkout API')
    chapter = ''
    const { engine } =
      await import('../../api/src/modules/monitoring/engine.ts')
    const { incidentModels } =
      await import('../../api/src/modules/incidents/model.ts')
    const { userModel } = await import('../../api/src/modules/auth/user.ts')
    const jobs = engine(db, incidentModels(db), userModel(db))
    async function sample(ok) {
      await jobs.services.updateOne({}, { $set: { next: new Date() } })
      assert.equal(
        await jobs.check(async () => ({
          ok,
          kind: ok ? 'SUCCESS' : 'HTTP_ERROR',
          statusCode: ok ? 200 : 503,
          latencyMs: 24,
        })),
        true,
      )
      await jobs.drain()
    }
    for (let i = 0; i < 4; i++) await sample(false)
    assert.equal(
      await jobs.incidents.countDocuments({ source: 'MONITORING' }),
      1,
    )
    await jobs.reconcile()
    await page
      .getByText('Down', { exact: true })
      .first()
      .waitFor({ timeout: 22000 })
    await shot('monitoring')
    await page.setViewportSize({ width: 360, height: 820 })
    await shot('mobile-monitoring')
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      360,
    )
    await page.setViewportSize({ width: 1440, height: 960 })
    await link('Service levels')
    await page.getByText('OPS-000003').first().waitFor()
    await shot('slas')
    await sample(true)
    await sample(true)
    await jobs.reconcile()
    await page
      .getByRole('link', { name: /Notifications/ })
      .first()
      .click()
    await page
      .getByText(/SERVICE RECOVERED/)
      .first()
      .waitFor()
    await shot('notifications')
    await click('Mark all read')
    await page
      .getByRole('button', { name: 'Mark read', exact: true })
      .first()
      .waitFor({ state: 'hidden' })
    await link('Monitoring')
    await page
      .getByText('Healthy', { exact: true })
      .first()
      .waitFor({ timeout: 22000 })
    await shot('recovery')
    await link('All incidents')
    await link('OPS-000003')
    chapter = 'resolve'
    await click('Start investigation')
    await click('Save changes')
    await resolve()
    await logout()
    await login('reviewer')
    await link('Verification centre')
    await link('OPS-000003')
    await click('Review resolution')
    chapter = 'verify'
    await field('Test performed').fill('Repeated checkout after recovery')
    await field('Expected result').fill('Checkout returns a confirmation')
    await field('Actual result').fill('Confirmation received')
    await field('Passed').check()
    await click('Save changes')
    await click('Close incident')
    await click('Save changes')
    await page.locator('.actions .badge.CLOSED').waitFor()
    await shot('closed')
    chapter = ''
    for (let i = 0; i < 3; i++) await sample(false)
    assert.equal(
      await jobs.incidents.countDocuments({
        source: 'MONITORING',
        status: 'CLOSED',
      }),
      1,
    )
    assert.equal(
      await jobs.incidents.countDocuments({
        source: 'MONITORING',
        status: 'NEW',
      }),
      1,
    )
    assert.deepEqual(errors, [])
    console.log(
      'Local Chrome metrics',
      await page.evaluate(() => window.metrics),
    )
    if (process.argv.includes('--release')) {
      const { benchmark, verifyRestore } = await import('./release.mjs')
      await benchmark({
        db,
        api,
        password,
        body,
        signature:
          'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
      })
      await verifyRestore(db)
    }
  }
  }
  console.log('Browser journey passed')
} finally {
  if (stopped) compose('up', '-d', '--wait', 'mongodb-test')
  await browser?.close()
  await vite?.close()
  testWorker?.kill()
  server.kill()
  if (db.name === database && db.db)
    for (const name of [
      'incidents',
      'users',
      'oauthFlows','oauthLimits',
      'incidentcounters',
      'projects',
      'githubGrants',
      'repositories',
      'githubIssues',
      'githubHistory',
      'githubComments',
      'githubLocks',
      'githubPolicies',
      'githubDeliveries',
      'syncHistory',
      'checks',
      'monitors',
      'heartbeats',
      'notifications',
    ])
      if (await db.db.listCollections({ name }).hasNext())
        await db.db.dropCollection(name)
  await db.destroy()
}
