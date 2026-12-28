import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { componentLoader } from '../test-support/components.mjs'

const { load, render } = await componentLoader({ after })
const { publicAuthor, revisionLabels, revisionPollMs, revisionText, startRevisionSync, withoutAuthorLines } = await load('revisionSync.ts')

const settle = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

// An editor on v10 against a server where someone else already saved v11.
function editor(t, overrides = {}) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const host = new EventTarget(), page = Object.assign(new EventTarget(), { hidden: false })
  const seen = { state: 'clean', revision: 10, server: 11, latest: 0, load: 0, applied: [], announced: [], denied: 0, signals: [] }
  const stop = startRevisionSync({
    host, page,
    latest: async signal => { seen.latest++; seen.signals.push(signal); return { revision: seen.server, author: 'Ana' } },
    load: async signal => { seen.load++; seen.signals.push(signal); return { revision: seen.server } },
    base: () => seen.revision, state: () => seen.state,
    apply: document => { seen.applied.push(document.revision); seen.revision = document.revision },
    announce: remote => seen.announced.push(remote), denied: () => { seen.denied++ },
    ...overrides(seen),
  })
  t.after(stop)
  const poll = async () => { t.mock.timers.tick(revisionPollMs); await settle() }
  return { seen, host, page, stop, poll }
}
const plain = () => ({})

test('a clean board adopts a newer revision once, without downloading unchanged projects', async t => {
  const { seen, poll } = editor(t, plain)
  seen.server = 10
  await poll(); await poll()
  assert.deepEqual([seen.latest, seen.load, seen.applied.length], [2, 0, 0], 'only metadata is polled')
  seen.server = 11
  await poll()
  assert.deepEqual(seen.applied, [11])
  assert.equal(seen.announced.at(-1), null)
  await poll()
  assert.deepEqual([seen.load, seen.applied], [1, [11]])
})

test('own changes are kept and announced, and undoing them lets the board update', async t => {
  const { seen, poll } = editor(t, plain)
  seen.state = 'edited'
  await poll()
  assert.deepEqual([seen.load, seen.applied, seen.announced], [0, [], [{ revision: 11, author: 'Ana' }]])
  seen.server = 12
  await poll()
  assert.equal(seen.announced.at(-1).revision, 12, 'a third revision updates the same notice')
  seen.state = 'clean'
  await poll()
  assert.deepEqual(seen.applied, [12])
})

test('a save in progress is neither interrupted nor announced as someone else’s', async t => {
  const { seen, poll } = editor(t, plain)
  seen.state = 'busy'
  await poll()
  assert.deepEqual([seen.load, seen.applied, seen.announced], [0, [], []])
  seen.revision = 11; seen.state = 'clean'
  await poll()
  assert.deepEqual([seen.load, seen.announced], [0, [null]])
})

test('changes made during the download win', async t => {
  const document = deferred()
  const { seen, poll } = editor(t, () => ({ load: () => document.promise }))
  await poll()
  seen.state = 'edited'
  document.resolve({ revision: 12 }); await settle()
  assert.deepEqual(seen.applied, [])
  assert.deepEqual(seen.announced, [{ revision: 12, author: null }], 'the author of v11 is not credited with v12')
})

test('a save or reload that finishes during the download is not rolled back', async t => {
  const document = deferred()
  const { seen, poll } = editor(t, () => ({ load: () => document.promise }))
  await poll()
  seen.revision = 12
  document.resolve({ revision: 11 }); await settle()
  assert.deepEqual([seen.applied, seen.announced], [[], []])
})

test('requests never overlap, even when the network and the tab return together', async t => {
  const reply = deferred()
  let sent = 0
  const { host, page, poll } = editor(t, () => ({ latest: () => { sent++; return reply.promise } }))
  host.dispatchEvent(new Event('online')); host.dispatchEvent(new Event('pageshow'))
  page.dispatchEvent(new Event('visibilitychange'))
  await poll()
  assert.equal(sent, 1)
})

test('a hidden tab waits and checks as soon as it returns', async t => {
  const { seen, page, poll } = editor(t, plain)
  page.hidden = true
  await poll(); page.dispatchEvent(new Event('visibilitychange')); await settle()
  assert.equal(seen.latest, 0)
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); await settle()
  assert.deepEqual(seen.applied, [11])
})

test('an interrupted or stalled network is retried in silence', async t => {
  let mode = 'offline'
  const { seen, host, poll } = editor(t, () => ({ latest: signal => {
    if (mode === 'offline') return Promise.reject(new TypeError('Failed to fetch'))
    if (mode === 'stalled') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    return Promise.resolve({ revision: 11, author: null })
  } }))
  await poll()
  mode = 'stalled'; await poll()
  t.mock.timers.tick(10_000); await settle()
  assert.deepEqual([seen.denied, seen.announced], [0, []])
  mode = 'online'; host.dispatchEvent(new Event('online')); await settle()
  assert.deepEqual(seen.applied, [11])
})

test('leaving the project or the account cancels and ignores late responses', async t => {
  for (const late of ['latest', 'load']) await t.test(late, async t => {
    const reply = deferred()
    let signal
    const { seen, host, stop, poll } = editor(t, () => ({ [late]: given => { signal = given; return reply.promise } }))
    await poll()
    stop()
    assert.equal(signal.aborted, true)
    reply.resolve({ revision: 11, author: 'Ana' }); await settle()
    host.dispatchEvent(new Event('online')); await poll()
    assert.deepEqual([seen.applied, seen.announced, seen.denied], [[], [], 0])
  })
})

test('a refusal is reported only while the project is open', async t => {
  for (const status of [403, 404]) await t.test(String(status), async t => {
    const reply = deferred()
    const { seen, stop, poll } = editor(t, () => ({ latest: () => reply.promise }))
    await poll()
    if (status === 404) stop()
    reply.reject(Object.assign(Error('refused'), { status })); await settle()
    assert.deepEqual([seen.denied, seen.applied], [status === 404 ? 0 : 1, []])
  })
})

test('notices never show an email and downloads carry no author IDs', () => {
  assert.equal(publicAuthor('ana@example.invalid'), null)
  assert.equal(publicAuthor('Ana Ruiz'), 'Ana Ruiz')
  assert.equal(revisionText({ revision: 11, author: 'ana@example.invalid' }, 'es'), 'Nueva versión v11')
  assert.equal(revisionText({ revision: 11, author: '$& Ana' }, 'en'), 'New version v11 by $& Ana')
  assert.deepEqual(Object.keys(revisionLabels.es), Object.keys(revisionLabels.en))
  const id = 'aaaaaaaa-0000-0000-0000-000000000001'
  assert.equal(withoutAuthorLines(`a: 1\n    author: ${id}\n    text: "author: ${id}"\nbad: [`), `a: 1\n    text: "author: ${id}"\nbad: [`)
})

test('the notice and the decision are explicit in both languages', async () => {
  const notice = { language: 'es', remote: null, denied: false, updated: null, busy: false }
  assert.doesNotMatch(await render('RevisionNotice.vue', notice), /<button/)
  const shown = await render('RevisionNotice.vue', { ...notice, remote: { revision: 11, author: 'Ana' } })
  assert.match(shown, /role="status"[^>]*>Nueva versión v11 de Ana</)
  assert.match(shown, /aria-label="Nueva versión v11 de Ana · Sincronizar"/)
  assert.match(await render('RevisionNotice.vue', { ...notice, updated: 11, language: 'en' }), /Board updated to v11/)
  assert.match(await render('RevisionNotice.vue', { ...notice, denied: true, language: 'en' }), /Download my copy/)

  const decision = { language: 'es', draft: null, revision: 10, conflict: { revision: 11, optional: true }, busy: false, unapplied: true }
  const asked = await render('DraftNotices.vue', decision)
  assert.match(asked, /descarta tus cambios/); assert.match(asked, /Seguir editando/)
  assert.match(asked, /<button class="primary"[^>]*disabled/, 'unapplied YAML can’t be saved as is')
  const conflict = await render('DraftNotices.vue', { ...decision, conflict: { revision: 11 }, unapplied: false })
  assert.doesNotMatch(conflict, /Seguir editando/, 'a rejected save still needs a decision')
})

// App.vue has no unit harness: these guard the order that protects local work.
test('the editor discards nothing before the server version arrives', async () => {
  const app = await readFile(new URL('../src/App.vue', import.meta.url), 'utf8')
  const part = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)))
  const remote = part('async function loadRemote(', 'async function syncRevision(')
  assert.ok(remote.indexOf("await api('/projects/'") < remote.indexOf('applyRevision(detail, discard)'))
  assert.doesNotMatch(remote, /discardDraft/)
  const apply = part('function applyRevision(', 'async function loadRemote(')
  assert.ok(apply.indexOf('parseHardwareYaml') < apply.indexOf('discardDraft()'))
  assert.match(apply, /graphFromDiagram\(false/, 'the viewport is kept')
  assert.doesNotMatch(part('async function saveProjectSettings(', 'const shareReady'), /project\.value = await api/)
})
