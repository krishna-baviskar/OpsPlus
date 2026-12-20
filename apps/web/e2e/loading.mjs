import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const dest = 'docs/screenshots/loading'
mkdirSync(dest, { recursive: true })
const base = 'http://127.0.0.1:5398'
const vite = await preview({
  root: 'apps/web',
  preview: { host: '127.0.0.1', port: 5398, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    ...(process.env.RECORD_SPLASH
      ? {
          recordVideo: {
            dir: '.local/loading-video',
            size: { width: 1280, height: 800 },
          },
        }
      : {}),
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.route('**/Landing-*.js', async (route) => {
    await delay(2000)
    await route.continue()
  })
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' })
  const splash = page.locator('.op-boot')
  await page.locator('.op-rig').waitFor()
  await page.mouse.move(850, 430)
  await page.waitForTimeout(610)
  await page.screenshot({ path: dest + '/startup.png' })
  await splash.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.op-rig').count(), 0)
  await page.goto(base + '/login')
  await splash.waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Create Account' }).click()
  await page.getByLabel('Full name').waitFor()
  assert.equal(await splash.count(), 0)
  await page.goBack()
  await page.getByText('Welcome back').waitFor()
  await page.waitForTimeout(340)
  const video = page.video()
  await page.close()
  if (video) await video.saveAs(dest + '/startup.webm')

  const test = await browser.newPage()
  test.setDefaultTimeout(10000)
  test.on('pageerror', (e) => errors.push(e.name))
  await test.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type.startsWith('webgl')) return null
      return original.call(this, type, ...args)
    }
  })
  let release
  const stalled = new Promise((resolve) => {
    release = resolve
  })
  await test.route('**/Landing-*.js', async (route) => {
    await stalled
    await route.continue()
  })
  await test.goto(base + '/', { waitUntil: 'domcontentloaded' })
  await test.locator('.op-rig').waitFor()
  await test.waitForTimeout(760)
  for (const width of [320, 390, 768, 1024, 1440, 1680]) {
    await test.setViewportSize({ width, height: width < 700 ? 760 : 920 })
    await test.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
    )
    assert.equal(
      await test.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    if (width === 390 || width === 1440)
      await test.screenshot({ path: dest + '/core-' + width + '.png' })
  }
  await test.getByRole('button', { name: 'Skip animation' }).click()
  await test.locator('.op-hero').waitFor()
  await test.screenshot({ path: dest + '/slow-route.png' })
  release()
  await test.locator('.op-hero').waitFor({ state: 'detached' })
  await test.unroute('**/Landing-*.js')
  await test.setViewportSize({ width: 1280, height: 800 })
  await test.goto(base + '/login')
  await test.locator('.op-boot').waitFor({ state: 'detached' })
  await test.screenshot({ path: dest + '/login.png' })
  await test.route('**/api/auth/login', async (r) => {
    await delay(600)
    await r.fulfill({ status: 500, json: {} })
  })
  await test.getByLabel('Email address').fill('test@example.test')
  await test.getByLabel('Password', { exact: true }).fill('synthetic-only')
  await test.getByRole('button', { name: 'Sign in', exact: true }).click()
  await test.getByText(/Signing in/).waitFor()
  await test.getByText(/could not complete/).waitFor()
  assert.equal(
    await test.getByLabel('Email address').inputValue(),
    'test@example.test',
  )
  await test.context().setOffline(true)
  await test.getByText(/Offline\. Waiting/).waitFor()
  await test.context().setOffline(false)
  await test.getByText('Network restored').waitFor()
  await test.unroute('**/api/auth/login')
  let respond
  const hold = new Promise((resolve) => {
    respond = resolve
  })
  await test.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.includes('/incidents')) await hold
    const data =
      path === '/api/auth/login'
        ? { accessToken: 'fixture', expiresIn: 900 }
        : path === '/api/auth/me'
          ? {
              id: 'synthetic',
              name: 'Maya Chen',
              role: 'ADMIN',
              email: 'test@example.test',
              isActive: true,
            }
          : path === '/api/organisations'
            ? { legacy: true, available: [], invitations: [] }
            : path.endsWith('/stats')
              ? { total: 0, byStatus: {}, byPriority: {}, bySource: {} }
              : path.endsWith('/incidents')
                ? {
                    items: [],
                    pagination: { page: 1, total: 0, totalPages: 0 },
                  }
                : path.endsWith('/unread-count')
                  ? { count: 0 }
                  : []
    await route.fulfill({ json: { success: true, data } })
  })
  await test.getByRole('button', { name: 'Sign in', exact: true }).click()
  await test.locator('.op-metrics').waitFor()
  await test.waitForTimeout(260)
  await test.screenshot({ path: dest + '/dashboard-loading.png' })
  respond()
  await test.locator('.metrics strong').first().waitFor()
  await test.locator('.op-metrics').waitFor({ state: 'detached' })
  await test.emulateMedia({ reducedMotion: 'reduce' })
  await test.goto(base + '/register')
  await test.getByLabel('Full name').waitFor()
  assert.equal(await test.locator('.op-rig').count(), 0)
  await test.unrouteAll({ behavior: 'wait' })
  await test.emulateMedia({ reducedMotion: 'no-preference' })
  await test.route('**/api/auth/recovery-options', (r) =>
    r.fulfill({ json: { success: true, data: { email: false } } }),
  )
  await test.route('**/OperationalCore-*.js', (r) => r.abort())
  await test.goto(base + '/forgot-password')
  await test.locator('.op-boot').waitFor({ state: 'detached' })
  await test.getByRole('heading', { name: 'Forgot password' }).waitFor()
  assert.equal(new URL(test.url()).pathname, '/forgot-password')
  assert.deepEqual(errors, [])
  await test.close()
  const perf = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  await perf.addInitScript(() => {
    const samples = []
    window.timing = new Promise((resolve) => {
      let start = 0
      function frame(now) {
        if (document.querySelector('.op-boot')) {
          if (!start) start = now
          samples.push(now)
        } else if (start) {
          const gaps = samples
            .slice(1)
            .map((v, i) => v - samples[i])
            .sort((a, b) => a - b)
          resolve({
            frames: samples.length,
            visibleMs: Math.round(now - start),
            medianFrameMs: Math.round(gaps[Math.floor(gaps.length / 2)] || 0),
            endMs: Math.round(now),
          })
          return
        }
        if (now > 10000) {
          resolve(null)
          return
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
  })
  for (const path of ['/login', '/']) {
    await perf.goto(base + path)
    console.log(
      'Headless Chrome',
      path,
      await perf.evaluate(() => window.timing),
    )
  }
  console.log('Loading browser checks passed')
} finally {
  await browser?.close()
  await vite.close()
}
