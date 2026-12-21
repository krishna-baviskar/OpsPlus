import { mkdirSync } from 'node:fs'
export async function journey({ page, web, root, login, assert }) {
  const folder = root + 'docs/screenshots/oauth/'
  mkdirSync(folder, { recursive: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const shot = async (name) => {
    await page.locator('.op-skip').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: folder + name + '.png', fullPage: true })
  }
  for (const p of ['google', 'github']) {
    await page.route(
      p === 'google'
        ? 'https://accounts.google.com/**'
        : 'https://github.com/**',
      async (route) => {
        const q = new URL(route.request().url()).searchParams
        assert.equal(
          q.get('redirect_uri'),
          web + '/api/auth/' + p + '/callback',
        )
        const callback = new URL(q.get('redirect_uri'))
        callback.searchParams.set('code', q.get('nonce') || 'fixture')
        callback.searchParams.set('state', q.get('state'))
        await route.fulfill({
          status: 302,
          headers: { Location: callback.href },
        })
      },
    )
  }
  for (const path of ['login', 'register']) {
    await page.goto(web + '/' + path)
    await button('Continue with GitHub').waitFor()
    await page.waitForSelector('.social-login button:enabled')
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await shot(path + '-' + width)
      console.log(
        path,
        width,
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ]),
      )
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            document.documentElement.scrollHeight <= innerHeight + 1,
        ),
      )
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(web + '/login')
  await login('admin')
  await page.goto(web + '/settings/profile?tab=connected')
  for (const p of ['GitHub', 'Google']) {
    await button('Connect ' + p).click()
    await button('Disconnect ' + p).waitFor()
  }
  await shot('connected')
  for (const p of ['GitHub', 'Google']) {
    await button('Sign out').last().click()
    await page.goto(web + '/login')
    await button('Continue with ' + p).click()
    await page.getByText('Operations dashboard').first().waitFor()
    await page.reload()
    await page.getByText('Operations dashboard').first().waitFor()
    await page.goto(web + '/settings/profile?tab=connected')
    await button('Disconnect ' + p).waitFor()
  }
  console.log('Both fixture callbacks and reloads passed')
}
