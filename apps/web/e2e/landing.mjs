import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const dest = process.env.LANDING_SCREENSHOTS || 'docs/screenshots/landing'
mkdirSync(dest, { recursive: true })
const server = await preview({
  root: 'apps/web',
  preview: { host: '127.0.0.1', port: 5296, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error')
      errors.push(msg.text() + ' ' + msg.location().url)
  })
  page.on('request', (r) => {
    if (r.url().includes('/api/') || r.method() !== 'GET') errors.push(r.url())
  })
  await page.addInitScript(() => {
    window.measurements = { lcp: 0, shifts: 0 }
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        window.measurements.lcp = entry.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (!entry.hadRecentInput) window.measurements.shifts += entry.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('http://127.0.0.1:5296/')
  await page.locator('#quality').waitFor()
  await page.evaluate(() => document.fonts.ready)
  console.log(
    await page.evaluate(() => ({
      ...window.measurements,
      load: performance.getEntriesByType('navigation')[0].loadEventEnd,
      resources: performance.getEntriesByType('resource').length,
      broken: [...document.links]
        .filter((a) => a.hash && !document.getElementById(a.hash.slice(1)))
        .map((a) => a.hash),
    })),
  )
  assert.equal(
    await page
      .locator('.trace')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  assert.equal(
    await page.evaluate(
      () =>
        [...document.links].filter(
          (a) => a.hash && !document.getElementById(a.hash.slice(1)),
        ).length,
    ),
    0,
  )
  await page.addScriptTag({
    path: createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  })
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width >= 768 ? 960 : 844 })
    const overflow = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      ...Array.from(document.querySelectorAll('main *'))
        .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 4)
        .map((el) => el.tagName + '.' + el.className),
    ])
    console.log(width, overflow)
    if (overflow[0] > width) errors.push('Overflow at ' + width)
    if ([1440, 390].includes(width)) {
      await page.screenshot({ path: dest + '/hero-' + width + '.png' })
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run(document, {
            runOnly: {
              type: 'tag',
              values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
            },
          })
        ).violations.map((v) => [
          v.id,
          v.nodes.length,
          v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary]),
        ]),
      )
      console.log('axe', JSON.stringify(issues))
      if (issues.length) errors.push('axe ' + width)
    }
  }
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.keyboard.press('Escape')
  assert.equal(
    await page.locator('.menuToggle').getAttribute('aria-expanded'),
    'false',
  )
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.setViewportSize({ width: 1440, height: 1600 })
  for (const id of [
    'lifecycle',
    'github',
    'monitor',
    'sla',
    'verification',
    'architecture',
    'showcase',
    'final',
  ]) {
    const section = page.locator('#' + id)
    if (id === 'architecture')
      await section.getByText('Monitor failure', { exact: true }).click()
    if (id === 'github') {
      await section.getByText('Send simulated event').click()
      await section.getByText('Send Again').click()
      await section.getByText('Duplicate recognized').waitFor()
    }
    if (id === 'monitor')
      await section.getByText('Sustained outage', { exact: true }).click()
    if (id === 'sla') await section.getByText('Jump to risk window').click()
    if (id === 'verification') {
      await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await section.screenshot({ path: dest + '/investigation.png' })
      for (const name of [
        'Assign to Maya',
        'Begin investigation',
        'Add note',
        'Submit fix',
      ])
        await section.getByText(name, { exact: true }).click()
    }
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await section.screenshot({ path: dest + '/' + id + '.png' })
  }
  for (const id of [
    'features',
    'integrations',
    'priority',
    'worker',
    'roles',
    'concurrency',
    'notifications',
    'safeguards',
    'scenarios',
    'quality',
    'docs',
  ]) {
    const section = page.locator('#' + id)
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    assert.ok(await section.getByRole('heading', { level: 2 }).isVisible())
    if (id === 'worker') {
      await section.getByText('Interrupt after persistence').click()
      await section.getByText('Start replacement').click()
    }
    if (id === 'notifications') {
      await section.getByText(/Inbox .* unread/).click()
      await section.getByText('Mark all read').click()
    }
    if (id === 'concurrency') {
      await section.getByText('Preserve a draft').click()
      await section.getByText('Simulate conflict and failed refresh').click()
      await section.getByText('Retry refresh').click()
      await section.getByText('Accept latest version').click()
      await section.getByText('Resubmit draft').click()
    }
  }
  await page.locator('#faq summary').first().press('Enter')
  assert.ok(
    await page
      .locator('#faq details')
      .first()
      .evaluate((e) => e.open),
  )
  await page.locator('#recording summary').click()
  for (const option of await page.locator('#recording details button').all()) {
    await option.click()
    await page.locator('#recording img').evaluate((el) => el.decode())
  }
  await page.locator('video').evaluate(async (v) => {
    v.muted = true
    await v.play()
    v.pause()
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('.mast a[href="#integrations"]').click()
  await page.waitForFunction(
    () =>
      Math.abs(
        document.getElementById('integrations').getBoundingClientRect().top -
          90,
      ) < 4,
  )
  await page.locator('.mast .navActions a[href="/login"]').click()
  await page.getByLabel('Email address').waitFor()
  await page.goto('http://127.0.0.1:5296/dashboard')
  await page.getByLabel('Email address').waitFor()
  assert.deepEqual(errors, [])
  console.log('Public journey passed')
} finally {
  await browser?.close()
  await server.close()
}
