import { mkdirSync } from 'node:fs'
import { createHmac, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
export async function journey({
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
}) {
  const folder =
    process.env.PROJECT_SCREENSHOTS || root + 'docs/screenshots/projects/'
  mkdirSync(folder, { recursive: true })
  const shot = async (name) => {
    await page.waitForTimeout(420)
    await page.screenshot({ path: folder + name + '.png', fullPage: true })
    console.log(name)
  }
  await page
    .context()
    .route('https://github.com/**', (route) =>
      route.fulfill({ body: 'Local installation fixture' }),
    )
  try {
    for (const name of ['ULTRON', 'Evenity']) {
      const slug = name.toLowerCase()
      await link('Projects')
      await link('New Project')
      await field('Project name').fill(name)
      await field('Description').fill(
        name === 'ULTRON'
          ? 'Search and indexing services'
          : 'Event booking and payments',
      )
      await field('Icon').fill(name.slice(0, 2).toUpperCase())
      await click('Continue')
      await page.locator('textarea').fill('https://github.com/fixtures/' + slug)
      const ready = page.waitForResponse((r) =>
        r.url().endsWith('/github/start'),
      )
      await click('Connect GitHub')
      const { data } = await (await ready).json()
      const state = new URL(data.url).searchParams.get('state')
      assert.equal(
        (
          await fetch(
            api +
              '/integrations/github/callback?state=' +
              state +
              '&installation_id=77&code=fixture',
          )
        ).status,
        200,
      )
      await page
        .getByText('Access verified.', { exact: false })
        .first()
        .waitFor()
      if (name === 'ULTRON') await shot('connect')
      await click('Continue')
      await click('Continue')
      await page.getByLabel('Kam Patel').selectOption('ENGINEER')
      await page.getByLabel('Jon Bell').selectOption('REVIEWER')
      await click('Continue')
      await click('Create Project')
      await page.getByRole('heading', { name: 'fixtures/' + slug }).waitFor()
      await page
        .getByText('Completed', { exact: true })
        .first()
        .waitFor({ timeout: 35000 })
      if (name === 'ULTRON') {
        await page
          .getByRole('button', { name: 'Add another repository' })
          .waitFor()
        assert.equal(
          await page
            .getByRole('button', { name: 'Add repositories', exact: true })
            .count(),
          0,
        )
        await shot('repository')
        await click('Add another repository')
        const picker = page.getByRole('dialog')
        await picker.waitFor()
        const started = page.waitForResponse((r) =>
          r.url().endsWith('/github/start'),
        )
        await picker.getByRole('button', { name: 'Connect GitHub' }).click()
        const grant = (await (await started).json()).data
        const nonce = new URL(grant.url).searchParams.get('state')
        assert.equal(
          (
            await fetch(
              api +
                '/integrations/github/callback?state=' +
                nonce +
                '&installation_id=77&code=fixture',
            )
          ).status,
          200,
        )
        await picker.getByText('fixtures/ultron (connected)').waitFor()
        await picker.getByLabel('fixtures/evenity').check()
        await picker.getByRole('searchbox').fill('ultron')
        await picker.getByText('1 selected').waitFor()
        assert.equal(await picker.getByRole('checkbox').count(), 0)
        await picker.getByRole('searchbox').clear()
        await shot('picker')
        await picker
          .getByRole('button', { name: 'Cancel', exact: true })
          .click()
        await page.getByRole('link', { name: /View GitHub issues/ }).click()
        await page
          .getByText(/Search results missing/)
          .first()
          .waitFor()
        await shot('issues')
        await link('OPS-000001')
        await click('Edit assignment')
        await page
          .locator('[name=assignedTo]')
          .selectOption({ label: 'Kam Patel' })
        await click('Save changes')
        await page.locator('dialog').waitFor({ state: 'hidden' })
        await logout()
        await login('engineer')
        await link('All incidents')
        await link('OPS-000001')
        await click('Start investigation')
        await click('Save changes')
        await click('Resolve incident')
        await page.locator('[name=resolutionCode]').selectOption('Code Fix')
        await field('Resolution notes').fill(
          'Restored the search index and tested refresh.',
        )
        await click('Save changes')
        await page.locator('dialog').waitFor({ state: 'hidden' })
        await logout()
        await login('reviewer')
        await link('Verification centre')
        await link('OPS-000001')
        await click('Review resolution')
        await field('Test performed').fill('Repeat search and refresh')
        await field('Expected result').fill('Results stay visible')
        await field('Actual result').fill('Results stayed visible')
        await field('Passed').check()
        await click('Save changes')
        await click('Close incident')
        await click('Save changes')
        await page.locator('.actions .badge.CLOSED').waitFor()
        await logout()
        await login('admin')
      }
    }
    const emit = async (event, data) => {
      const body = JSON.stringify({
        installation: { id: 77 },
        repository: { id: 911 },
        ...data,
      })
      return fetch(api + '/webhooks/github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': event,
          'X-GitHub-Delivery': randomUUID(),
          'X-Hub-Signature-256':
            'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
        },
        body,
      })
    }
    const issue = {
      id: 22222,
      number: 35,
      title: 'Booking confirmation delayed',
      body: 'Email delay',
      labels: [{ name: 'bug' }],
      user: { login: 'fixture' },
      state: 'open',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }
    assert.equal(
      (await emit('issues', { action: 'opened', issue })).status,
      201,
    )
    assert.equal(
      (await emit('issues', { action: 'opened', issue })).status,
      200,
    )
    await emit('issues', {
      action: 'closed',
      issue: { ...issue, state: 'closed', updated_at: '2026-01-02T00:00:00Z' },
    })
    assert.equal(
      await db
        .collection('incidents')
        .countDocuments({ projectId: 'evenity', status: 'NEW' }),
      1,
    )
    assert.equal(
      (await db.collection('githubIssues').findOne({ id: 22222 })).state,
      'closed',
    )
    await link('All incidents')
    await page.getByText(issue.title).first().waitFor()
    await link('Projects')
    await page.getByText('Event booking and payments').waitFor()
    await shot('projects')
    await page
      .locator('article')
      .filter({ hasText: 'ULTRON' })
      .getByText('Open project')
      .click()
    await page.getByText('Operations dashboard').first().waitFor()
    await page.getByText('GitHub activity').waitFor()
    await page.getByText(/fixtures\/ultron #12/).waitFor()
    assert.equal(
      await page.getByText(/Booking confirmation delayed/).count(),
      0,
    )
    await shot('dashboard')
    await link('All incidents')
    await page.getByRole('link', { name: 'OPS-000001' }).first().waitFor()
    assert.equal(await page.getByText(issue.title).count(), 0)
    await link('OPS-000001')
    await emit('installation_repositories', {
      action: 'removed',
      repositories_removed: [{ id: 911 }],
    })
    assert.equal(
      (await db.collection('repositories').findOne({ id: 911 })).status,
      'Reconnect',
    )
    await link('Projects')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('mobile')
  } catch (e) {
    console.log((await page.locator('body').innerText()).slice(-850))
    throw e
  }
}
