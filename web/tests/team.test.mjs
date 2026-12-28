import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

const person = (id, role = 'reader', online = false, name = id) => ({ id, role, online, name, avatar: null })

// Loaded through Vite, so this suite also runs on Node builds without type stripping.
test('project team', async t => {
  const { load, render } = await componentLoader(t)
  const { applyStatus, memberDetails, memberName, teamLabels, teamSlots } = await load('team.ts')

  await t.test('every person has a name, role and state in both languages', () => {
    assert.equal(memberName(person('ana', 'editor', true, 'Ana'), 'rey', 'es'), 'Ana'); assert.equal(memberDetails(person('ana', 'editor', true), 'es'), 'Editor · Conectado')
    assert.equal(memberName(person('ana', 'editor', true, null), 'ana', 'en'), 'Sugar user (you)'); assert.equal(memberDetails(person('ana', 'owner'), 'en'), 'Owner · Offline')
    assert.deepEqual(Object.keys(teamLabels.es), Object.keys(teamLabels.en))
  })

  await t.test('avatars that do not fit are grouped, with connected people first', () => {
    const people = ['a', 'b', 'c', 'd', 'e'].map(id => person(id, 'reader', id === 'd'))
    assert.deepEqual(teamSlots(people.slice(0, 4), 4), { sorted: [people[3], people[0], people[1], people[2]], shown: [people[3], people[0], people[1], people[2]], rest: 0 })
    const { shown, rest, sorted } = teamSlots(people, 4)
    assert.deepEqual(shown.map(p => p.id), ['d', 'a', 'b']); assert.equal(rest, 2); assert.equal(sorted.length, 5)
    assert.equal(people[0].id, 'a', 'the source order is kept')
    assert.equal(teamSlots(Array.from({ length: 200 }, (_, i) => person(String(i))), 3).rest, 198)
    assert.deepEqual(teamSlots([], 4).shown, [])
  })

  await t.test('a status update changes states, and asks for the team when people or roles changed', () => {
    const team = [person('rey', 'owner', true), person('ana', 'editor')]
    const status = (...rows) => rows.map(([id, role, online]) => ({ id, role, online }))
    assert.deepEqual(applyStatus(team, status(['rey', 'owner', false], ['ana', 'editor', true])), [person('rey', 'owner', false), person('ana', 'editor', true)])
    assert.equal(applyStatus(team, status(['rey', 'owner', true])), null, 'removed')
    assert.equal(applyStatus(team, status(['rey', 'owner', true], ['ana', 'reader', true])), null, 'role changed')
    assert.equal(applyStatus(team, status(['rey', 'owner', true], ['luis', 'editor', true])), null, 'replaced')
    assert.equal(applyStatus(team, status(['rey', 'owner', true], ['ana', 'editor', true], ['luis', 'reader', true])), null, 'added')
  })

  await t.test('nothing is drawn until the team of this project arrives', async () => {
    const html = await render('ProjectTeam.vue', { projectId: 'p', me: 'rey', language: 'es', limit: 4 })
    assert.doesNotMatch(html, /project-team|<button|<dialog/)
  })
})
