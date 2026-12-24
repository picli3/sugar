import test from 'node:test'
import assert from 'node:assert/strict'
import { accountAction } from '../src/userAccess.ts'

test('administrators cannot change their own access, and inactive accounts can be reactivated', () => {
  const member = { id: 'a', active: true }
  assert.equal(accountAction(member, 'a'), null)
  assert.equal(accountAction(member, 'b'), 'deleteUser')
  assert.equal(accountAction({ ...member, active: false }, 'b'), 'reactivateUser')
})

test('closure cannot be bypassed by reactivation at or after the 30-day deadline', () => {
  const member = { id: 'a', active: false, closed_at: '2026-04-01T12:00:00Z' }
  const end = Date.parse('2026-05-01T12:00:00Z')
  assert.equal(accountAction(member, 'b', end - 1), 'reopenAccount')
  assert.equal(accountAction(member, 'b', end), null)
  assert.equal(accountAction({ ...member, closed_at: 'invalid' }, 'b'), null)
})
