import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

test('the presence signal follows the page, not the activity', async t => {
  const { startPresence, presenceIntervalMs } = await (await componentLoader(t)).load('presence.ts')
  t.mock.timers.enable({ apis: ['setInterval'] })
  let clock = 0, sent = 0, fail = false
  const host = new EventTarget(), page = Object.assign(new EventTarget(), { hidden: false })
  const wait = ms => { clock += ms; t.mock.timers.tick(ms) }
  const stop = startPresence({ host, page, now: () => clock, send: async (...args) => { assert.equal(args.length, 0); sent++; if (fail) throw Error('offline') } })

  assert.equal(sent, 1, 'signals on start')
  wait(presenceIntervalMs); wait(presenceIntervalMs); assert.equal(sent, 3, 'continues without any interaction')
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); assert.equal(sent, 3, 'hiding the tab sends nothing extra')
  wait(presenceIntervalMs); assert.equal(sent, 4, 'a background tab keeps signalling')
  clock += 10000; page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); assert.equal(sent, 5, 'returning renews at once')
  host.dispatchEvent(new Event('online')); host.dispatchEvent(new Event('pageshow')); assert.equal(sent, 5, 'simultaneous events are grouped')

  clock += 10000; fail = true; host.dispatchEvent(new Event('online')); assert.equal(sent, 6)
  await new Promise(resolve => setImmediate(resolve))
  fail = false; host.dispatchEvent(new Event('online')); assert.equal(sent, 7, 'a failed signal is retried when the network returns')

  stop(); clock += 60000; t.mock.timers.tick(60000)
  for (const type of ['online', 'pageshow']) host.dispatchEvent(new Event(type))
  page.dispatchEvent(new Event('visibilitychange')); assert.equal(sent, 7, 'nothing is sent after signing out')
})
