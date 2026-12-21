import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { localTeam } from '../../../scripts/team-preview.mjs'
const app = await localTeam(true)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const password = randomUUID(),
  admin = 'maya@example.test',
  dev = 'kai@example.test'
const folder =
  process.env.COLLABORATION_SCREENSHOTS || 'docs/screenshots/collaboration/'
mkdirSync(folder, { recursive: true })
const errors = []
async function pageFor() {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.name))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(m.text().slice(0, 80))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname)
  })
  return page
}
const p = await pageFor()
const field = (p, name) => p.getByLabel(name, { exact: true }).first()
const button = (p, name) =>
  p.getByRole('button', { name, exact: true }).first().click()
const link = (p, name) =>
  p.getByRole('link', { name, exact: true }).first().click()
const text = (p, v) => p.getByText(v, { exact: true }).first().waitFor()
async function shot(page, name) {
  await page.waitForTimeout(300)
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    'Overflow on ' + name,
  )
  await page.screenshot({ path: folder + name + '.png', fullPage: true })
  console.log(name)
}
async function check(page) {
  if (!(await page.evaluate(() => Boolean(window.axe))))
    await page.addScriptTag({
      path: createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
    })
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  )
  console.log('Accessibility', JSON.stringify(violations))
  assert.deepEqual(violations, [])
}
async function mail(to, subject) {
  for (let i = 0; i < 35; i++) {
    const rows = await (await fetch(app.inbox)).json()
    const message = rows.find((x) => x.to === to && x.subject.includes(subject))
    if (message)
      return message.text.split('\n').find((v) => v.startsWith(app.web + '/'))
    await p.waitForTimeout(150)
  }
  throw Error('Missing captured message')
}
async function login(page, email, pass = password) {
  await field(page, 'Email address').fill(email)
  await field(page, 'Password').fill(pass)
  await button(page, 'Sign in')
}
async function signup(page, name, email) {
  await field(page, 'Full name').fill(name)
  if (!(await field(page, 'Email address').isEditable()))
    assert.equal(await field(page, 'Email address').inputValue(), email)
  else await field(page, 'Email address').fill(email)
  await field(page, 'Password').fill(password)
  await field(page, 'Confirm password').fill(password)
  await field(page, 'Security question').fill('What is my secret phrase?')
  await field(page, 'Security answer').fill('Synthetic answer')
  await button(page, 'Create Account')
  await text(page, 'Account created')
  assert.match(
    await page.locator('.recovery-key code').innerText(),
    /^[a-f0-9]{32}$/,
  )
  await link(page, 'Sign In')
  await login(page, email)
}
try {
  await p.goto(app.web + '/login')
  await text(p, 'Welcome back')
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 })
    await shot(p, 'after-' + width)
    console.log('Login bounds', await p.locator('form').boundingBox())
  }
  await link(p, 'Create Account')
  await field(p, 'Full name').waitFor()
  for (const width of [320, 390, 768, 1024, 1440, 1680]) {
    await p.setViewportSize({ width, height: width < 500 ? 844 : 960 })
    await shot(p, 'register-' + width)
  }
  await check(p)
  await p.setViewportSize({ width: 1440, height: 960 })
  await signup(p, 'Maya Chen', admin)
  await text(p, 'Welcome to OpsPlus')
  await button(p, 'Continue')
  await field(p, 'Organisation name').fill('Atlas Operations')
  await shot(p, 'onboarding')
  await button(p, 'Create organisation')
  await field(p, 'Project name').fill('ULTRON')
  await button(p, 'Create first project')
  await button(p, 'Skip GitHub')
  await button(p, 'Finish setup')
  await text(p, 'Workspace ready')
  await button(p, 'Open Workspace')
  await text(p, 'Operations dashboard')
  await link(p, 'Projects')
  await link(p, 'New Project')
  await field(p, 'Project name').fill('Evenity')
  for (let i = 0; i < 4; i++) await button(p, 'Continue')
  await button(p, 'Create Project')
  await p
    .getByRole('heading', { name: 'Project settings', exact: true })
    .waitFor()
  await field(p, 'Project name').fill('Evenity draft')
  await button(p, 'Synchronization')
  await button(p, 'General')
  assert.equal(await field(p, 'Project name').inputValue(), 'Evenity draft')
  await link(p, 'Team')
  await field(p, 'Project filter').selectOption('ultron')
  await shot(p, 'project-members')
  await button(p, 'Invite Member')
  await field(p, 'Email address').fill(dev)
  await field(p, 'ULTRON').selectOption('ENGINEER')
  await shot(p, 'invite')
  await button(p, 'Review access')
  await button(p, 'Send invitation')
  await text(p, dev)
  await shot(p, 'invitations')
  const guest = await pageFor()
  await guest.goto(await mail(dev, 'Invitation'))
  await text(guest, 'Your invitation')
  await guest.getByRole('link', { name: 'Create Account' }).waitFor()
  await shot(guest, 'invitation')
  await link(guest, 'Create Account')
  await signup(guest, 'Kai Roy', dev)
  await guest.getByRole('button', { name: 'Accept invitation' }).waitFor()
  await shot(guest, 'accept')
  await button(guest, 'Accept invitation')
  await text(guest, 'Operations dashboard')
  await link(guest, 'Projects')
  await guest
    .getByRole('article')
    .filter({ hasText: 'ULTRON' })
    .first()
    .waitFor()
  assert.equal(await guest.getByText('Evenity').count(), 0)
  await button(guest, 'Sign out')
  await login(guest, dev)
  await text(guest, 'Operations dashboard')
  await link(p, 'Dashboard')
  await link(p, 'Team')
  await button(p, 'Members')
  await p
    .getByRole('article')
    .filter({ hasText: 'Kai Roy' })
    .first()
    .waitFor({ timeout: 18000 })
  await shot(p, 'team')
  await check(p)
  await button(p, 'Manage access')
  await shot(p, 'roles')
  await p.keyboard.press('Escape')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: width < 500 ? 844 : 960 })
    await shot(p, 'team-' + width)
  }
  await link(p, 'Dashboard')
  await p.locator('.project-nav summary').first().click()
  await link(p, 'All Projects')
  await text(p, 'Operations dashboard')
  await shot(p, 'organisation')
  await link(p, 'Create organisation')
  await text(p, 'Welcome to OpsPlus')
  await button(p, 'Continue')
  await field(p, 'Organisation name').fill('Beacon')
  await button(p, 'Create organisation')
  await field(p, 'Project name').fill('Beacon API')
  await button(p, 'Create first project')
  await button(p, 'Skip GitHub')
  await field(p, 'Email address').fill(dev)
  await p.locator('form select').selectOption('REVIEWER')
  await button(p, 'Send invitation')
  await p.getByText(/kai@example.test .*Captured/).waitFor()
  await button(p, 'Finish setup')
  await button(p, 'Open Workspace')
  await text(p, 'Operations dashboard')
  await field(p, 'Organisation').selectOption('atlas-operations')
  await text(p, 'Atlas Operations')
  await shot(p, 'switcher')
  await button(guest, 'Sign out')
  await guest.goto(await mail(dev, 'Invitation'))
  await link(guest, 'Sign In')
  await login(guest, dev)
  await button(guest, 'Accept invitation')
  await text(guest, 'Operations dashboard')
  await field(guest, 'Organisation').selectOption('atlas-operations')
  await guest.getByText('GitHub activity').first().waitFor()
  await link(guest, 'Projects')
  await guest.getByRole('article').filter({ hasText: 'ULTRON' }).waitFor()
  assert.equal(await guest.getByText('Beacon API').count(), 0)
  const pageUrl = guest.url()
  await guest.reload()
  await guest.getByRole('article').filter({ hasText: 'ULTRON' }).waitFor()
  assert.equal(guest.url(), pageUrl)
  assert.equal(
    await field(guest, 'Organisation').inputValue(),
    'atlas-operations',
  )
  assert.equal(await guest.getByText('Beacon API').count(), 0)
  await shot(guest, 'switched')

  await link(p, 'My profile')
  await button(p, 'Password')
  await text(p, 'Account security')
  await button(p, 'Recovery')
  await shot(p, 'account')
  await field(p, 'Confirm current password').fill(password)
  await field(p, 'Security question').fill('What was the next secret phrase?')
  await field(p, 'Security answer').fill('New synthetic answer')
  await button(p, 'Save security question')
  const key = await p.locator('.recovery-key code').innerText()
  await button(p, "I've saved my key")
  await button(p, 'Sign out')
  await field(p, 'Email address').waitFor()
  await p.reload()
  await field(p, 'Email address').waitFor()
  await link(p, 'Forgot Password')
  await text(p, 'Forgot password')
  await field(p, 'Email address').fill(admin)
  await shot(p, 'recovery')
  await field(p, 'Recovery key').fill(key)
  await button(p, 'Continue')
  await text(p, 'What was the next secret phrase?')
  await field(p, 'Security answer').fill('New synthetic answer')
  await field(p, 'New password').waitFor()
  await shot(p, 'reset')
  const fresh = randomUUID()
  await field(p, 'New password').fill(fresh)
  await field(p, 'Confirm password').fill(fresh)
  await button(p, 'Reset password')
  await text(p, 'Password reset')
  await link(p, 'Sign In')
  await login(p, admin, fresh)
  await text(p, 'Choose organisation')
  await shot(p, 'chooser')
  await button(p, 'Atlas Operations / OWNER')
  await text(p, 'Operations dashboard')
  assert.deepEqual(errors, [])
  console.log('Collaboration journey passed')
} catch (e) {
  for (const page of browser.contexts().flatMap((x) => x.pages()))
    console.log(
      new URL(page.url()).pathname,
      (await page.locator('body').innerText())
        .replace(/[a-f0-9]{32,}/g, '[redacted]')
        .slice(-550),
    )
  throw e
} finally {
  await browser.close()
  await app.stop()
}
