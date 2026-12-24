import test from 'node:test'
import assert from 'node:assert/strict'
import { settingsGroups } from '../src/settingsSections.ts'

test('personal settings include storage usage without exposing administration', () => {
  const groups = settingsGroups(false)
  assert.deepEqual(groups.personal, ['profile', 'security', 'github', 'privacy', 'notifications', 'storage'])
  assert.deepEqual(groups.administration, [])
})

test('administrators see storage once and retain personal and system settings', () => {
  const groups = settingsGroups(true)
  assert.deepEqual(groups.personal, ['profile', 'security', 'github', 'privacy', 'notifications'])
  assert.deepEqual(groups.administration, ['mail', 'ai', 'storage', 'audit', 'news'])
})
