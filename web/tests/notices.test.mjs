import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

const id = '0f8fad5b-d9cb-469f-a165-70867728950e'

// Loaded through Vite, so this suite also runs on Node builds without type stripping.
test('project notices and the shared bell', async t => {
  const { load, render } = await componentLoader(t)
  const { appendNotices, badge, bellLabel, initialTab, noticeLabels, noticeText, tabFromKey, takeProjectLink } = await load('notices.ts')

  await t.test('the three events read naturally in both languages, with or without a public name', () => {
    assert.equal(noticeText({ kind: 'granted', role: 'reader', actor: 'Rey' }, 'es'), 'Rey te dio acceso de lectura')
    assert.equal(noticeText({ kind: 'changed', role: 'editor', actor: 'Rey' }, 'en'), 'Rey changed your access. You now have edit access')
    assert.equal(noticeText({ kind: 'revoked', role: null, actor: null }, 'es'), 'Un usuario de Sugar retiró tu acceso')
    assert.equal(noticeText({ kind: 'revoked', role: null, actor: null }, 'en'), 'A Sugar user removed your access')
    assert.deepEqual(Object.keys(noticeLabels.es), Object.keys(noticeLabels.en))
  })

  await t.test('the icon shows the total and opens the tab with pending items', () => {
    assert.equal(badge(3), '3'); assert.equal(badge(99), '99'); assert.equal(badge(100), '99+')
    assert.equal(bellLabel(3, 'es'), 'Avisos · 3 sin leer'); assert.equal(bellLabel(0, 'en'), 'Notifications')
    assert.equal(initialTab({ projects: 2, news: 1 }), 'projects')
    assert.equal(initialTab({ projects: 0, news: 1 }), 'news')
    assert.equal(initialTab({ projects: 0, news: 0 }), 'projects')
  })

  await t.test('tabs move with the arrow, Home and End keys only', () => {
    assert.equal(tabFromKey('projects', 'ArrowRight'), 'news'); assert.equal(tabFromKey('news', 'ArrowRight'), 'projects')
    assert.equal(tabFromKey('projects', 'ArrowLeft'), 'news'); assert.equal(tabFromKey('news', 'Home'), 'projects'); assert.equal(tabFromKey('projects', 'End'), 'news')
    for (const key of ['Tab', 'Enter', 'Escape', 'a']) assert.equal(tabFromKey('projects', key), null)
  })

  await t.test('pages never repeat a notice', () => {
    assert.deepEqual(appendNotices([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]).map(n => n.id), ['a', 'b', 'c'])
  })

  await t.test('an email link is taken once, keeps the history state and accepts only a project ID', () => {
    const calls = [], history = { state: { sugarEditor: 1 }, replaceState: (...args) => calls.push(args) }
    const at = hash => takeProjectLink({ hash, pathname: '/', search: '?x' }, history)
    assert.equal(at('#project=' + id), id)
    assert.deepEqual(calls, [[{ sugarEditor: 1 }, '', '/?x']])
    for (const hash of ['', '#news=' + id, '#project=', '#project=../users', '#project=' + id + '/x', '#project=' + id.toUpperCase()]) assert.equal(at(hash), '')
    assert.equal(calls.length, 1)
  })

  await t.test('the bell renders accessible tabs in both languages', async () => {
    for (const [language, title, projects, news] of [['es', 'Avisos', 'Proyectos', 'Novedades'], ['en', 'Notifications', 'Projects', 'News']]) {
      const html = await render('NewsBell.vue', { language })
      assert.ok(html.includes(`aria-label="${title}"`) && html.includes(projects) && html.includes(news), language)
      assert.equal(html.match(/role="tab"/g).length, 2); assert.equal(html.match(/aria-selected="true"/g).length, 1)
      assert.match(html, /role="tabpanel"[^>]*aria-labelledby="bell-tab-projects"/)
    }
  })
})

test('an external login can resume a notice once, without reviving it on unrelated visits', async t => {
  const { load } = await componentLoader(t)
  const { resumeNoticeLink } = await load('notices.ts')
  let value
  const store = { getItem: () => value, setItem: (_, v) => { value = v }, removeItem: () => { value = null } }
  assert.equal(resumeNoticeLink(id, false, store), id)
  assert.equal(resumeNoticeLink('', true, store), id)
  assert.equal(resumeNoticeLink('', true, store), '')
  resumeNoticeLink(id, false, store)
  assert.equal(resumeNoticeLink('', false, store), '')
  value = 'https://example.invalid'
  assert.equal(resumeNoticeLink('', true, store), '')
})
