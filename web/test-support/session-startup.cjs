// Run against the local web container with synthetic API responses.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const base = 'http://localhost:8088'
    const user = { id: '22ff1d19-878b-42da-bd27-ac4caaee99bb', role: 'dev', language: 'es', email: 'demo@example.invalid', theme: 'dark' }
    const requests = []
    let status = 200, projectsStatus = 200, resume
    const pending = new Promise(resolve => { resume = resolve })
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice(4)
      requests.push(path)
      if (path === '/me') {
        await pending
        return route.fulfill({ status, json: status === 200 ? user : { error: 'test' } })
      }
      if (path === '/registration' || path === '/recovery') return route.fulfill({ json: { enabled: true } })
      if (path === '/projects/browse' && projectsStatus !== 200) return route.fulfill({ status: projectsStatus, json: { error: 'test' } })
      return route.fulfill({ json: { items: [], nextCursor: null } })
    })
    // Check every DOM insertion, not just the final page after navigation.
    await page.addInitScript(() => {
      window.loginShown = false
      const selector = 'input[autocomplete="username"]'
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.matches?.(selector) || node.querySelector?.(selector)) window.loginShown = true
        }
      }).observe(document, { childList: true, subtree: true })
    })
    const noLogin = async () => assert.equal(await page.evaluate(() => window.loginShown), false)
    const workspace = page.locator('.projects-page')
    const retry = page.getByRole('button', { name: 'Reintentar' })
    await page.goto(base)
    await page.locator('.startup-indicator').waitFor()
    await noLogin()
    resume()
    await workspace.waitFor()
    await noLogin()
    await page.reload()
    await workspace.waitFor()
    await noLogin()
    assert.equal(requests.filter(path => path === '/me').length, 2)
    assert.ok(!requests.some(path => ['/login', '/registration', '/recovery'].includes(path)))
    status = 503
    await page.reload()
    await retry.waitFor()
    await noLogin()
    status = 200
    await retry.click()
    await workspace.waitFor()
    await noLogin()
    projectsStatus = 503
    await page.reload()
    await retry.waitFor()
    await noLogin()
    projectsStatus = 200
    status = 401
    await page.reload()
    await page.locator('input[autocomplete="username"]').waitFor()
    await page.locator('.login-actions button').first().waitFor()
    for (const action of ['verify-email', 'reset-password']) {
      await page.goto(base + '/?test=' + action + '#' + action + '=' + 'a'.repeat(64))
      await page.locator('input[autocomplete="new-password"]').first().waitFor()
      await noLogin()
    }
    console.log('Slow session, reload, retry, expiry, verification and recovery OK')
  } finally {
    await browser.close()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
