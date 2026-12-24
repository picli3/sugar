import test from 'node:test'
import assert from 'node:assert/strict'
import { formatQuota, quotaUsage } from '../src/quota.ts'

test('compact units match decimal limits for bytes, requests and tokens', () => {
  assert.equal(formatQuota('999', 'en', true), '999 B')
  assert.equal(formatQuota(1000, 'es'), '1 K')
  assert.equal(formatQuota(1250000, 'es', true), '1,25 MB')
  assert.equal(formatQuota(3500000000, 'en'), '3.5 G')
  assert.equal(formatQuota('2000000000', 'es', true), '2 GB')
  assert.equal(formatQuota(12345, 'en', true, true), '12,345 B')
  assert.equal(formatQuota(undefined, 'es'), '—')
})

test('usage and availability use unrounded server values', () => {
  assert.deepEqual(quotaUsage('350', 1000), { used: 350, available: 650, total: 1000, percent: 35, label: '35%' })
  assert.equal(quotaUsage(1, 10000).label, '<1%')
  assert.equal(quotaUsage(9999, 10000).label, '>99%')
  assert.equal(quotaUsage('0', 10).label, '0%')
  assert.equal(quotaUsage(10, 10).label, '100%')
})

test('zero, missing and lowered limits never imply spare capacity', () => {
  assert.equal(quotaUsage(0, 0).label, 'none')
  assert.equal(quotaUsage(1, 0).label, 'over')
  assert.deepEqual(quotaUsage(101, 100), { used: 101, available: 0, total: 100, percent: 100, label: 'over' })
  assert.equal(quotaUsage(7, undefined), null)
  assert.equal(quotaUsage('', 50), null)
})
