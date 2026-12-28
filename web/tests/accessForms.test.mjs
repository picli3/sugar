import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { componentLoader } from '../test-support/components.mjs'

const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
const inputs = html => html.match(/<input[^>]*>/g) || []
const attribute = (tag, name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]

// Every visible input needs a label that points to it.
function assertLabelled(html) {
  const targets = new Set([...html.matchAll(/<label[^>]* for="([^"]+)"/g)].map(match => match[1]))
  for (const tag of inputs(html)) assert.ok(targets.has(attribute(tag, 'id')), tag)
  for (const [tag] of html.matchAll(/<button[^>]*role="checkbox"[^>]*>/g)) assert.ok(targets.has(attribute(tag, 'id')), tag)
}

test('access forms keep labels, autofill hints, limits and a submit button in both languages', async t => {
  const { render } = await componentLoader(t)
  const token = 'a'.repeat(64)
  const forms = [
    ['RegistrationForm.vue', { token: '', enabled: true }, [['email', '254', undefined]]],
    ['RegistrationForm.vue', { token, enabled: true }, [['new-password', '72', '12'], ['new-password', '72', '12']]],
    ['AccountRecoveryForm.vue', { kind: 'request', token: '', enabled: true }, [['email', '254', undefined]]],
    ['AccountRecoveryForm.vue', { kind: 'reset', token, enabled: true }, [['new-password', '72', '12'], ['new-password', '72', '12']]],
    ['AccountRecoveryForm.vue', { kind: 'email_change', token, enabled: true }, [['current-password', '1024', '1']]],
    ['MfaLoginForm.vue', { challenge: { challenge: token, expiresAt: '2030-01-01T00:00:00Z' } }, [['one-time-code', '6', undefined]]],
  ]
  for (const language of ['es', 'en']) for (const [name, props, expected] of forms) {
    const html = await render(name, { language, ...props })
    const found = inputs(html)
    assert.deepEqual(found.map(tag => ['autocomplete', 'maxlength', 'minlength'].map(key => attribute(tag, key))), expected, name)
    for (const tag of found) assert.match(tag, / required/)
    assertLabelled(html)
    assert.equal(html.match(/type="submit"/g)?.length, 1, name)
    assert.ok(!html.includes(token), 'tokens must not reach the page')
  }
  const mfa = await render('MfaLoginForm.vue', { language: 'es', ...forms[5][1] })
  assert.match(inputs(mfa)[0], /inputmode="numeric"/)
  assert.match(inputs(mfa)[0], /pattern="\[0-9\]\{6\}"/)
})

test('disabled registration and recovery show no form but still allow going back', async t => {
  const { render } = await componentLoader(t)
  for (const [name, props] of [['RegistrationForm.vue', {}], ['AccountRecoveryForm.vue', { kind: 'request' }]]) {
    const html = await render(name, { language: 'es', token: '', enabled: false, ...props })
    assert.doesNotMatch(html, /<form|<input/)
    assert.match(html, /role="status"/)
    assert.match(html, /<button[^>]*type="button"/)
  }
})

test('help text is announced with its field', async t => {
  const { render } = await componentLoader(t)
  const html = await render('AccountRecoveryForm.vue', { language: 'es', kind: 'reset', token: 'x', enabled: true })
  const description = attribute(inputs(html)[0], 'aria-describedby')
  assert.ok(description && html.includes(`id="${description}"`))
})

test('settings panels render labelled controls before their data arrives', async t => {
  const { render } = await componentLoader(t)
  const user = { id: '1', email: 'demo@example.invalid', role: 'Admin', theme: 'dark', display_name: null }
  for (const language of ['es', 'en']) {
    const page = await render('SettingsPage.vue', { user: { ...user, language }, busy: false, callback: null, sessionEpoch: 0 })
    assert.match(page, /autocomplete="nickname"/)
    for (const name of ['AuditPanel.vue', 'MailSettings.vue', 'AiSettings.vue']) {
      const html = await render(name, { language })
      assertLabelled(html)
      assert.match(html, /role="combobox"/, name)
    }
    const news = await render('NewsPreferences.vue', { language, registration: true })
    assertLabelled(news)
    assert.match(news, /role="checkbox"/)
    assertLabelled(await render('AccountDataSettings.vue', { language, email: user.email, admin: true }))
  }
})

test('every migrated form has an explicit submit button', () => {
  // UButton defaults to type="button", which would silently stop Enter and clicks from submitting.
  for (const name of ['AccessMethods.vue', 'ExternalAccess.vue', 'RegistrationForm.vue', 'AccountRecoveryForm.vue', 'MfaLoginForm.vue', 'MfaSettings.vue', 'AccountDataSettings.vue',
    'AccountEmailSettings.vue', 'PublicProfileSettings.vue', 'SettingsPage.vue', 'AiSettings.vue', 'AiQuotaSettings.vue', 'GithubSettings.vue',
    'MailSettings.vue', 'ImageStoragePanel.vue', 'DocumentStoragePanel.vue', 'TotalStoragePanel.vue', 'AuditPanel.vue']) {
    const forms = source(name).match(/<form[\s\S]*?<\/form>/g)
    assert.ok(forms, name)
    for (const form of forms) assert.match(form, /<UButton[^>]*type="submit"/, name)
  }
  // The checkbox has no native validation, so the button enforces the explicit confirmation.
  assert.match(source('MfaSettings.vue'), /:disabled="action==='disable' && !confirmed"/)
})

test('sign-in stays behind the session check after a reload (#39)', () => {
  const app = source('App.vue')
  const startup = app.indexOf(`v-else-if="startup !== 'ready'"`), login = app.indexOf('v-else-if="!user" class="login-screen"')
  assert.ok(startup > 0 && login > startup)
  assert.match(app, /const startup = ref<[^>]*>\('checking'\)/)
})
