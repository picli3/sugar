import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { helpGroups, helpText, helpTopics, helpUrl, settingsHelp } from '../src/helpTopics.ts'
import { settingsGroups } from '../src/settingsSections.ts'
import { editorCommand } from '../src/editorCommands.ts'

const src = new URL('../src/', import.meta.url)
const sources = readdirSync(src).filter(name => /\.(vue|ts|js)$/.test(name))
  .map(name => ({ name, code: readFileSync(new URL(name, src), 'utf8') }))
const source = name => sources.find(file => file.name === name).code

// Published destinations verified for #62.
const published = [
  'home', 'gpio', 'access', 'start', 'projects', 'previews', 'lifecycle', 'canvas', 'selection', 'wiring',
  'properties', 'annotations', 'drafts', 'revisions', 'restore', 'catalog', 'blocks', 'shared-catalog', 'gallery',
  'kicad', 'versions', 'trash', 'roles', 'members', 'visibility', 'sharing', 'viewer', 'export', 'github', 'profile',
  'security', 'privacy', 'data', 'quotas', 'ai', 'analyses', 'news', 'unsubscribe', 'yaml', 'nodes', 'ports', 'edges',
  'power', 'logic', 'converters', 'warnings', 'electrical', 'margins',
]

test('the closed list matches every published page in both languages', () => {
  assert.deepEqual(Object.keys(helpTopics).sort(), [...published].sort())
  assert.equal(helpUrl('home', 'es'), '/docs/')
  assert.equal(helpUrl('home', 'en'), '/docs/en/')
  for (const topic of published.filter(key => key !== 'home')) {
    assert.equal(helpUrl(topic, 'es'), `/docs/${topic}.html`)
    assert.equal(helpUrl(topic, 'en'), `/docs/en/${topic}.html`)
  }
  for (const [topic, title] of Object.entries(helpTopics)) assert.ok(title.es && title.en, topic)
  assert.deepEqual(Object.keys(helpText.es), Object.keys(helpText.en))
})

test('values outside the list never reach the address', () => {
  for (const value of ['../api/me', 'gpio?share=secret', '//example.com', 'toString', '__proto__', '', undefined]) {
    assert.equal(helpUrl(value, 'es'), '/docs/')
    assert.equal(helpUrl(value, 'en'), '/docs/en/')
  }
  assert.equal(helpUrl('ports', 'fr'), '/docs/ports.html')
})

test('the index lists each topic once', () => {
  const listed = helpGroups.flatMap(group => group.topics)
  assert.deepEqual([...listed].sort(), published.filter(key => key !== 'home').sort())
  for (const group of helpGroups) assert.ok(group.title.es && group.title.en, group.id)
})

test('every topic is linked from its context, not only from the index', () => {
  const templates = sources.filter(file => file.name.endsWith('.vue') && file.name !== 'HelpIndex.vue')
  const used = new Set(Object.values(settingsHelp).flat())
  for (const { code } of templates) {
    for (const [tag] of code.matchAll(/<HelpLinks?\s[^>]*>/g)) {
      for (const [, attribute] of tag.matchAll(/\s:?topics?="([^"]*)"/g)) {
        for (const key of attribute.match(/[a-z]+(?:-[a-z]+)*/g) || []) if (published.includes(key)) used.add(key)
      }
    }
  }
  assert.deepEqual(published.filter(key => !used.has(key)), [])
})

test('all settings sections declare their help', () => {
  const groups = settingsGroups(true)
  assert.deepEqual(Object.keys(settingsHelp).sort(), [...groups.personal, ...groups.administration].sort())
})

test('links open in a new tab without exposing the current page', () => {
  const link = source('HelpLink.vue')
  assert.match(link, /:href="helpUrl\(topic, language\)"/)
  assert.match(link, /target="_blank"/)
  assert.match(link, /rel="noopener noreferrer"/)
  assert.match(link, /referrerpolicy="no-referrer"/)
  assert.doesNotMatch(link, /location|localStorage|sessionStorage|project/i)
  // A single place builds these addresses.
  assert.deepEqual(sources.filter(file => /['"`]\/docs\//.test(file.code)).map(file => file.name), ['helpTopics.ts'])
})

test('the question mark still opens the keyboard shortcuts', () => {
  assert.equal(editorCommand({ key: '?', shiftKey: true }), 'help')
  assert.match(source('App.vue'), /command === 'help'\) \{\s+event\.preventDefault\(\)\s+if \(!event\.repeat\) showShortcuts\(\)/)
})
