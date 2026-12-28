// External sign-in walkthrough (#72). Needs only the web build: the API and the providers are simulated,
// so no account, provider or secret is used.
//   BASE_URL=http://127.0.0.1:8089 PLAYWRIGHT_MODULE=/path/to/playwright node web/test-support/external-access.cjs
// SCREENSHOT_DIR=/some/dir saves the reviewed sizes and themes.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.BASE_URL || 'http://127.0.0.1:8089'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('BASE_URL must be a local web container')
const state = 's'.repeat(43), proof = 'p'.repeat(43), code = 'synthetic-code'
const user = { id: '22ff1d19-878b-42da-bd27-ac4caaee99bb', role: 'dev', language: 'es', email: 'demo@example.invalid', theme: 'light' }
const project = {
  id: 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82', name: 'Demo', revision: 1, visibility: 'private',
  permissions: { canEdit: true, role: 'owner' }, yaml: JSON.stringify({ name: 'Demo', nodes: [], edges: [] }),
}
const providerPages = { google: 'https://accounts.google.com/synthetic', github: 'https://github.com/synthetic', x: 'https://x.com/synthetic' }

async function scenario(browser, name, options, steps) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const api = { providers: ['google', 'github', 'x'], signedIn: false, result: `code=${code}`, answers: {}, start: null, sent: [], ...options }
  const logs = [], outside = []
  context.on('page', page => {
    page.setDefaultTimeout(5000)
    page.on('console', message => logs.push(message.text()))
    page.on('pageerror', error => logs.push('pageerror ' + error.message))
  })
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin !== new URL(base).origin) {
      const provider = Object.keys(providerPages).find(key => request.url().startsWith(providerPages[key]))
      if (!provider) { if (request.isNavigationRequest()) outside.push(url.origin); return route.abort() }
      // The simulated provider answers at once with the configured result.
      const back = `${base}/auth/external/${provider}?${api.result}&state=${state}&scope=ignored&next=https://evil.invalid/`
      return route.fulfill({ contentType: 'text/html', body: `<script>location.href=${JSON.stringify(back)}</script>` })
    }
    if (!url.pathname.startsWith('/api/')) return route.continue()
    const target = url.pathname.slice(4)
    if (request.method() !== 'GET') api.sent.push([target, request.postDataJSON()])
    if (target.startsWith('/auth/external')) {
      const action = target.slice('/auth/external'.length)
      if (!action) return route.fulfill({ json: { providers: api.providers } })
      if (action === '/start') return route.fulfill({ json: { url: api.start || providerPages[request.postDataJSON().provider] + '?state=' + state } })
      const [status, json, delay] = api.answers[action.slice(1)].shift()
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
      if (status === 200) api.signedIn = true
      return route.fulfill({ status, json })
    }
    if (target === '/registration' || target === '/recovery') return route.fulfill({ json: { enabled: true } })
    if (target === '/login' || target === '/login/mfa') { api.signedIn = true; return route.fulfill({ json: user }) }
    if (target === '/me/avatar') {
      if (request.method() === 'DELETE') api.avatar = null
      return route.fulfill({ json: { avatar: api.avatar ?? null, display_name: api.publicName ?? null } })
    }
    if (target === '/me' && request.method() === 'PATCH') {
      api.publicName = request.postDataJSON().displayName
      return route.fulfill({ json: { ...user, display_name: api.publicName } })
    }
    if (target === '/me') return route.fulfill(api.signedIn ? { json: user } : { status: 401, json: { error: 'session' } })
    if (target === '/projects/browse') return route.fulfill({ json: { items: [project], nextCursor: null } })
    if (target === '/projects/' + project.id) return route.fulfill({ json: project })
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
  const page = await context.newPage()
  const count = action => api.sent.filter(([target]) => target === action).length
  try {
    await steps({ page, context, api, count })
    assert.deepEqual(outside, [], 'no navigation outside the simulated providers')
    assert.ok(!logs.some(line => line.startsWith('pageerror') || line.includes(code) || line.includes(proof)), logs.join('\n'))
    console.log('OK ' + name)
  } finally { await context.close() }
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const heading = (page, name) => page.getByRole('heading', { name, exact: true, level: 1 })
const workspace = page => page.locator('.projects-page').waitFor()
async function openLogin(page) {
  await page.goto(base)
  await page.locator('input[autocomplete="username"]').waitFor()
  await page.locator('.login-actions button').first().waitFor()
}
async function classicLogin(page) {
  await page.locator('input[autocomplete="username"]').fill(user.email)
  await page.locator('input[autocomplete="current-password"]').fill('synthetic-password')
  await page.keyboard.press('Enter')
  await workspace(page)
}
async function assertClean(page) {
  assert.equal(page.url(), new URL('/', base).href)
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]))
  for (const secret of [code, state, proof]) assert.ok(!stored.includes(secret), 'nothing from the return is stored')
}
async function assertFocused(page, name) {
  await heading(page, name).waitFor()
  await page.waitForFunction(text => document.activeElement?.tagName === 'H1' && document.activeElement.textContent === text, name)
}
async function review(page, name) {
  for (const [device, width, height] of [['small', 320, 640], ['mobile', 390, 844], ['tablet', 768, 1024], ['desktop', 1440, 900]]) {
    await page.setViewportSize({ width, height })
    // Before signing in Sugar has no theme choice and is always light. Dark is forced to check the styles.
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => { document.querySelector('.app-shell').className = 'app-shell ' + value }, theme)
      const problems = await page.evaluate(() => {
        const found = [], card = document.querySelector('.login-card').getBoundingClientRect()
        if (document.documentElement.scrollWidth > innerWidth) found.push('page overflow')
        for (const element of document.querySelectorAll('.login-card :is(button:not([role=checkbox]), input:not([type=hidden]):not([aria-hidden]), h1, p)')) {
          const box = element.getBoundingClientRect()
          if (!box.width) continue
          if (box.left < card.left - 1 || box.right > card.right + 1) found.push('outside the card: ' + element.textContent)
          if (element.tagName === 'BUTTON' && box.height < 43.5) found.push('small target: ' + element.textContent)
        }
        return found
      })
      assert.deepEqual(problems, [], `${name} ${device} ${theme}`)
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, `${name}-${device}-${theme}.png`), fullPage: true })
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(() => { document.querySelector('.app-shell').className = 'app-shell light' })
}

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    await scenario(browser, 'provider profile is visible and editable without reloading', {
      signedIn: true, publicName: 'Ana Ruiz',
      avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    }, async ({ page }) => {
      await page.goto(base)
      await workspace(page)
      const sidebar = page.locator('.sidebar-foot')
      await sidebar.getByText('Ana Ruiz').waitFor()
      await sidebar.locator('img').waitFor()
      await page.locator('nav button').filter({ hasText: 'Configuración' }).first().click()
      const field = page.locator('input[autocomplete=nickname]')
      assert.equal(await field.inputValue(), 'Ana Ruiz')
      await field.fill('Ana Vega')
      await field.press('Enter')
      await sidebar.getByText('Ana Vega').waitFor()
      await button(page, 'Quitar foto').click()
      await sidebar.locator('img').waitFor({ state: 'detached' })
      await sidebar.getByText('AV', { exact: true }).waitFor()
    })

    await scenario(browser, 'without providers there are no buttons or gaps and the usual login works', { providers: [] }, async ({ page, count }) => {
      await openLogin(page)
      assert.equal(await page.locator('.external-providers, .external-divider').count(), 0)
      const gap = await page.evaluate(() => document.querySelector('.login-actions').getBoundingClientRect().top - document.querySelector('.login-card form').getBoundingClientRect().bottom)
      assert.ok(gap >= 0 && gap <= 20, 'gap ' + gap)
      await button(page, 'Crear cuenta').click()
      await assertFocused(page, 'Crear cuenta')
      assert.equal(await page.locator('.external-providers').count(), 0)
      await button(page, 'Volver a entrar').click()
      await classicLogin(page)
      assert.equal(count('/auth/external/start'), 0)
    })

    await scenario(browser, 'only enabled providers appear, reachable by keyboard and in both languages', { providers: ['x', 'google', 'evil'] }, async ({ page }) => {
      await openLogin(page)
      const names = () => page.locator('.external-providers button').allInnerTexts()
      assert.deepEqual((await names()).map(text => text.trim()), ['Continuar con Google', 'Continuar con X'])
      await page.locator('.login-card button[type=submit]').focus()
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.dataset.provider), 'google')
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.dataset.provider), 'x')
      await page.getByRole('group', { name: 'Entrar con otra cuenta' }).waitFor()
      await review(page, 'login')
      await button(page, 'English').click()
      await button(page, 'Continue with Google').waitFor()
      await button(page, 'Create account').click()
      await button(page, 'Continue with X').waitFor()
      await review(page, 'registration')
    })

    await scenario(browser, 'new account: language, preferences, privacy page and keyboard confirmation',
      { answers: { callback: [[202, { next: 'confirm' }, 400]], confirm: [[200, { ...user, language: 'en' }]] } }, async ({ page, api, count }) => {
        await openLogin(page)
        await button(page, 'English').click()
        await button(page, 'Continue with Google').focus()
        await page.keyboard.press('Enter')
        await heading(page, 'Checking your sign-in').waitFor()
        await assertClean(page)
        await assertFocused(page, 'Create your account')
        await page.getByRole('combobox', { name: 'Account language' }).waitFor()
        const boxes = page.getByRole('checkbox')
        assert.equal(await boxes.count(), 3)
        for (const box of await boxes.all()) assert.equal(await box.getAttribute('aria-checked'), 'true')
        await review(page, 'confirm')
        await page.getByRole('checkbox', { name: 'Tutorials and recommendations' }).focus()
        await page.keyboard.press('Space')
        await button(page, 'Privacy and help').click()
        await page.locator('.login-card').waitFor({ state: 'detached' })
        await page.goBack()
        await heading(page, 'Create your account').waitFor()
        assert.equal(await page.getByRole('checkbox', { name: 'Tutorials and recommendations' }).getAttribute('aria-checked'), 'false')
        await button(page, 'Create account').focus()
        await page.keyboard.press('Enter')
        await workspace(page)
        assert.deepEqual(api.sent.find(([target]) => target.endsWith('/callback'))[1], { provider: 'google', state, code })
        assert.deepEqual(api.sent.find(([target]) => target.endsWith('/confirm'))[1], { language: 'en', news: { features: true, updates: true, tutorials: false } })
        await page.reload()
        await workspace(page)
        assert.equal(count('/auth/external/callback'), 1)
      })

    await scenario(browser, 'email verification opens in another tab of the same browser',
      { answers: { callback: [[202, { next: 'email' }]], email: [[400, { error: 'Correo inválido / Invalid email' }], [202, { next: 'verify' }]], confirm: [[200, user]] } }, async ({ page, context, api }) => {
        await openLogin(page)
        await button(page, 'Continuar con X').click()
        await assertFocused(page, 'Añade tu correo')
        await review(page, 'email')
        await page.locator('input[autocomplete=email]').fill('demo@example.invalid')
        await page.keyboard.press('Enter')
        await page.getByRole('alert').waitFor()
        await button(page, 'Enviar enlace de verificación').click()
        await assertFocused(page, 'Verifica tu correo')
        await review(page, 'sent')
        const link = await context.newPage()
        await link.goto(base + '/#external-verify=' + proof)
        await assertFocused(link, 'Crea tu cuenta')
        await assertClean(link)
        assert.equal(api.sent.filter(([target]) => target.endsWith('/confirm')).length, 0, 'opening the link must not create the account')
        await button(link, 'Crear cuenta').click()
        await workspace(link)
        assert.equal(api.sent.find(([target]) => target.endsWith('/confirm'))[1].proof, proof)
      })

    await scenario(browser, 'cancelling keeps the usual login', { result: 'error=access_denied', answers: { callback: [[400, { error: 'externalCancelled' }]] } }, async ({ page, count }) => {
      await openLogin(page)
      await button(page, 'Continuar con GitHub').click()
      await assertFocused(page, 'Acceso cancelado')
      await assertClean(page)
      await button(page, 'Continuar con GitHub').waitFor()
      await review(page, 'cancelled')
      await button(page, 'Volver a entrar').click()
      await page.locator('input[autocomplete="username"]').waitFor()
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1')
      await classicLogin(page)
      assert.equal(count('/auth/external/callback'), 1)
    })

    await scenario(browser, 'the open project is restored after the second factor',
      { signedIn: true, answers: { callback: [[202, { mfaRequired: true, challenge: 'c'.repeat(43), expiresAt: new Date(Date.now() + 300000).toISOString() }]] } }, async ({ page, api }) => {
        await page.goto(base)
        await page.locator('.project-card h2 button').click()
        await page.locator('.board-header').waitFor()
        api.signedIn = false
        await page.reload()
        await button(page, 'Continuar con Google').click()
        await page.locator('input[autocomplete="one-time-code"]').fill('123456')
        await assertClean(page)
        await page.keyboard.press('Enter')
        await page.locator('.board-header').waitFor()
      })

    for (const [label, answer, retry] of [
      ['matching account', [409, { error: 'externalSignInToLink' }], false], ['closed registration', [403, { error: 'externalRegistrationClosed' }], false],
      ['expired attempt', [400, { error: 'externalInvalid' }], true], ['temporary error', [503, { error: 'private detail' }], true],
    ]) {
      await scenario(browser, label + (retry ? ' can be retried' : ' leads to the usual login'), { answers: { callback: [answer, [200, user]] } }, async ({ page, count }) => {
        await openLogin(page)
        await button(page, 'Continuar con Google').click()
        await assertFocused(page, 'No se pudo entrar')
        assert.ok(!(await page.getByRole('alert').innerText()).includes('private detail'))
        // No loop: nothing happens until the person decides.
        await page.waitForTimeout(300)
        assert.equal(count('/auth/external/start'), 1)
        assert.equal(count('/auth/external/callback'), 1)
        if (retry) {
          await button(page, 'Continuar con Google').click()
          await workspace(page)
        } else {
          await page.locator('.login-actions').waitFor({ state: 'detached' })
          assert.equal(await page.locator('[data-provider]').count(), 0)
          await button(page, 'Volver a entrar').click()
          await classicLogin(page)
        }
      })
    }

    await scenario(browser, 'an unexpected address is never opened', { start: 'https://evil.invalid/' }, async ({ page }) => {
      await openLogin(page)
      await button(page, 'Continuar con Google').click()
      await page.getByRole('alert').waitFor()
      assert.equal(page.url(), new URL('/', base).href)
      await page.waitForFunction(() => document.activeElement?.dataset.provider === 'google')
    })

    await scenario(browser, 'the repository callback stays separate', {}, async ({ page, count }) => {
      await page.goto(`${base}/oauth/github/callback?code=${code}&state=${state}`)
      await page.locator('input[autocomplete="username"]').waitFor()
      await assertClean(page)
      assert.equal(count('/auth/external/callback'), 0)
    })
  } finally { await browser.close() }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
