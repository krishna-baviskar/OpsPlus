import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const dest = process.env.LEGAL_SCREENSHOTS || 'docs/screenshots/legal'
mkdirSync(dest, { recursive: true })

const server = await preview({
  root: 'apps/web',
  preview: { host: '127.0.0.1', port: 5297, strictPort: true },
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
  const apiRequests = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error')
      errors.push('console: ' + msg.text() + ' ' + msg.location().url)
  })
  page.on('request', (r) => {
    if (r.url().includes('/api/')) apiRequests.push(r.url())
  })

  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('opsplus-session', 'stale-offline-session-id')
    } catch {
      /* ignore */
    }
  })

  for (const doc of [
    { path: '/privacy', title: 'Privacy Policy | OpsPlus', heading: 'Privacy Policy', sectionId: 'google-authentication-data', sectionText: 'Google Account Authentication' },
    { path: '/terms', title: 'Terms of Service | OpsPlus', heading: 'Terms of Service', sectionId: 'bidirectional-synchronization', sectionText: 'Bidirectional synchronization' },
  ]) {
    await page.goto('http://127.0.0.1:5297' + doc.path)
    await page.getByRole('heading', { level: 1, name: doc.heading }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.title(), doc.title)

    // Reload works directly without auth or API
    await page.reload()
    await page.getByRole('heading', { level: 1, name: doc.heading }).waitFor()
    await page.evaluate(() => document.fonts.ready)

    // Ensure zero API requests happened even with a stale session
    assert.deepEqual(apiRequests, [], 'Expected zero API calls on ' + doc.path)

    // Desktop light screenshot & axe check
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    await page.screenshot({ path: `${dest}${doc.path}-desktop-light.png` })

    await page.addScriptTag({
      path: createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
    })
    const axeLight = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      })),
    )
    console.log(doc.path, 'axe-light', JSON.stringify(axeLight))
    if (axeLight.length) errors.push('axe-light ' + doc.path + ': ' + JSON.stringify(axeLight))

    // Test section anchor navigation via TOC
    await page
      .locator('.legal-toc-sidebar a[href="#' + doc.sectionId + '"]')
      .click()
    await page.waitForFunction(
      (id) => location.hash === '#' + id,
      doc.sectionId,
    )
    assert.ok(
      await page.locator('#' + doc.sectionId + '-heading').isVisible(),
    )

    // Toggle dark mode and capture screenshot + axe check
    await page.getByRole('button', { name: 'Dark mode' }).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    await page.screenshot({ path: `${dest}${doc.path}-desktop-dark.png` })
    const axeDark = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      })),
    )
    console.log(doc.path, 'axe-dark', JSON.stringify(axeDark))
    if (axeDark.length) errors.push('axe-dark ' + doc.path + ': ' + JSON.stringify(axeDark))

    // Reset to light mode for print & responsive checks
    await page.getByRole('button', { name: 'Light mode' }).click()

    // Responsive overflow sweep across widths
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width >= 768 ? 960 : 844 })
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      console.log(doc.path, width, overflow)
      if (overflow.scrollWidth > width + 1)
        errors.push(`Overflow on ${doc.path} at ${width}: ${overflow.scrollWidth}`)
    }

    // Mobile collapsible TOC check + screenshot
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    const mobileSummary = page.locator('.legal-toc-mobile summary')
    assert.ok(await mobileSummary.isVisible())
    await mobileSummary.scrollIntoViewIfNeeded()
    await mobileSummary.click()
    assert.ok(
      await page
        .locator('.legal-toc-mobile')
        .evaluate((el) => el.hasAttribute('open')),
    )
    await page.waitForTimeout(100)
    await page.screenshot({ path: `${dest}${doc.path}-mobile-toc.png` })
    await mobileSummary.click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    await page.screenshot({ path: `${dest}${doc.path}-mobile-light.png` })

    if (doc.path === '/privacy') {
      await page.setViewportSize({ width: 1440, height: 960 })
      await page
        .locator('#third-party-service-providers')
        .evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await page.waitForTimeout(100)
      await page.screenshot({ path: `${dest}/privacy-providers-table.png` })
    }

    // Print emulation screenshot
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.emulateMedia({ media: 'print' })
    const headerHidden = await page
      .locator('.legal-header')
      .evaluate((el) => getComputedStyle(el).display === 'none')
    assert.equal(headerHidden, true, 'Header should be hidden when printing')
    await page.screenshot({ path: `${dest}${doc.path}-print.png` })
    await page.emulateMedia({ media: 'screen' })
  }

  // Navigate to login and register to verify links visually & no overflow
  const authPage = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  await authPage.route('**/api/auth/providers', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { google: true, github: true } }),
    }),
  )
  await authPage.goto('http://127.0.0.1:5297/login')
  await authPage.getByRole('heading', { name: 'Welcome back' }).waitFor()
  await authPage.evaluate(() => document.fonts.ready)
  await authPage.screenshot({ path: `${dest}/login-links-1440.png` })
  console.log('login bounds', await authPage.locator('form').boundingBox())

  await authPage.goto('http://127.0.0.1:5297/register')
  await authPage.getByRole('heading', { name: 'Create Account' }).waitFor()
  await authPage.evaluate(() => document.fonts.ready)
  await authPage.screenshot({ path: `${dest}/register-links-1440.png` })

  await authPage.setViewportSize({ width: 390, height: 844 })
  const regOverflow = await authPage.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  if (!regOverflow) errors.push('Overflow on /register at 390')
  await authPage.screenshot({ path: `${dest}/register-links-390.png` })

  // Verify landing page footer legal links cleanly without touching tracked screenshots
  await authPage.setViewportSize({ width: 1440, height: 900 })
  await authPage.goto('http://127.0.0.1:5297/')
  await authPage.locator('footer .footer-legal').scrollIntoViewIfNeeded()
  await authPage.waitForTimeout(150)
  await authPage.screenshot({ path: `${dest}/landing-footer-1440.png` })

  assert.deepEqual(errors, [], 'Errors detected: ' + errors.join('; '))
  console.log('Legal pages browser verification passed!')
} finally {
  await browser?.close()
  await server.close()
}
