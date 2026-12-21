import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
export async function journey({ page, root, field, click, link, db }) {
  const folder = root + 'docs/screenshots/github-bridge/'
  mkdirSync(folder, { recursive: true })
  await db
    .collection('repositories')
    .insertOne({
      id: 910,
      name: 'fixtures/ultron',
      installation: 77,
      projectId: 'default',
      organisationId: 'legacy',
      generation: randomUUID(),
      status: 'Completed',
      next: new Date(Date.now() + 3600000),
    })
  await link('Create incident')
  await field('Short description').fill('Checkout receipts delayed')
  await field('Detailed description').fill(
    'Investigation details stay in OpsPlus.',
  )
  await field('Affected service').fill('Checkout API')
  await field('Also create an issue on GitHub').check()
  await field('Public issue description').fill(
    'Some receipt emails are delayed. We are investigating delivery times.',
  )
  await page.getByText('Labels, assignees and milestone').click()
  await field('bug').check()
  await field('GitHub assignees').selectOption('fixture')
  await page.getByText('Labels, assignees and milestone').click()
  await page.getByLabel('Approve publication', { exact: false }).check()
  for (const width of [390, 768, 1024, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(320)
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      'overflow ' + width,
    )
    await page
      .locator('.gh-bridge')
      .screenshot({ path: folder + 'preview-' + width + '.png' })
  }
  await click('Create incident')
  await page
    .locator('.gh-bridge')
    .getByText('fixtures/ultron #17')
    .waitFor({ timeout: 35000 })
  const row = await db
    .collection('incidents')
    .findOne({ 'github.issueId': 22001 })
  assert.equal(row.bridge.state, 'Synchronized')
  assert(!row.bridge.base.body.includes('Investigation details'))
  await page.locator('.gh-bridge').screenshot({ path: folder + 'linked.png' })
  console.log('Isolated GitHub fixture publication passed')
}
