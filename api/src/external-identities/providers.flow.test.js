import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, names, person, simulatedProviders } from '../../test-support/external-providers.js'
import { enabledProviders } from './provider.js'
import { createExternalService } from './service.js'

// The three real adapters together (#77). Accounts live in memory; providers.integration.test.js
// repeats the independence checks over PostgreSQL and the HTTP API.
const origin = 'https://sugar.invalid', invalid = { status: 400, message: 'externalInvalid' }
function setup() {
  const providers = simulatedProviders(), accounts = names.map(provider => ({ id: 'user-' + provider, provider, ...person(provider) }))
  const open = enabled => createExternalService({
    providers: enabledProviders(environment(enabled), origin, providers.adapters(environment(enabled))),
    registration: { enabled: false },
    login: async ({ provider, subject }) => accounts.find(a => a.provider === provider && a.subject === subject)?.id,
  })
  async function enter(service, name, who = accounts.find(a => a.provider === name)) {
    const { url, cookie } = await service.start({ provider: name })
    return service.callback(cookie, { provider: name, ...providers.accept(url, who) })
  }
  return { providers, accounts, open, enter }
}

test('an outage or the removal of one provider leaves the other two working', async () => {
  const { providers, open, enter } = setup(), all = open(names)
  for (const failed of names) {
    const rest = names.filter(name => name !== failed)
    providers.down.add(failed)
    await assert.rejects(enter(all, failed), invalid)
    for (const name of rest) assert.equal(await enter(all, name), 'user-' + name)
    providers.down.delete(failed)
    assert.equal(await enter(all, failed), 'user-' + failed)

    const partial = open(rest)
    assert.deepEqual(partial.providers, rest)
    await assert.rejects(partial.start({ provider: failed }), { status: 404, message: 'externalUnavailable' })
    for (const name of rest) assert.equal(await enter(partial, name), 'user-' + name)
  }
  assert.deepEqual(open([]).providers, [])
})

test('the same number in two providers is two different people, also with simultaneous returns', async () => {
  const { accounts, open, enter } = setup(), service = open(names)
  for (const account of accounts) account.subject = accounts[0].subject
  assert.deepEqual(await Promise.all(names.map(name => enter(service, name))), names.map(name => 'user-' + name))
  accounts.splice(1)
  await assert.rejects(enter(service, 'x', accounts[0]), { status: 403, message: 'externalRegistrationClosed' })
})

test('X is read once per completed return, even with registration closed, and never when cancelled', async () => {
  const { providers, open, enter } = setup(), service = open(names)
  const reads = () => providers.requests.filter(url => url === 'https://api.x.com/2/users/me').length
  const { url, cookie } = await service.start({ provider: 'x' })
  const state = new URL(url).searchParams.get('state')
  await assert.rejects(service.callback(cookie, { provider: 'x', state, error: 'access_denied' }), { message: 'externalCancelled' })
  await enter(service, 'google')
  await enter(service, 'github')
  assert.equal(reads(), 0)
  await enter(service, 'x')
  assert.equal(reads(), 1)
  // Someone without an account also causes a read that X may charge.
  await assert.rejects(enter(service, 'x', person('stranger')), { status: 403 })
  assert.equal(reads(), 2)
})
