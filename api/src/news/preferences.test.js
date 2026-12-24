import test from 'node:test'
import assert from 'node:assert/strict'
import { preferences, topics } from './preferences.js'

test('all newsletter choices are optional and independent, with explicit boolean values', () => {
  for (let i = 0; i < 8; i++) {
    const choices = Object.fromEntries(topics.map((key, bit) => [key, Boolean(i & (1 << bit))]))
    assert.deepEqual(preferences(choices), choices)
  }
  for (const invalid of [null, {}, { features: true, tutorials: false, updates: 'false' }]) {
    assert.throws(() => preferences(invalid), { status: 400 })
  }
})
