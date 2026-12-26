import test from 'node:test'
import assert from 'node:assert/strict'
import { propertyUrl, visibleProperties, blockProperties, formatProperty } from '../src/propertyDisplay.ts'

test('named property links preserve absolute web destinations and query parameters', () => {
  const url = 'https://example.invalid/datasheet.pdf?part=NCP1117&download=1'
  assert.equal(propertyUrl(url), url)
  assert.equal(propertyUrl('http://example.invalid/part'), 'http://example.invalid/part')
})

test('project values cannot become script, data, file or relative navigation links', () => {
  for (const value of [null, {}, [], 42, 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', '//example.invalid', '/api/me', 'LCSC', 'https://example.invalid/' + 'a'.repeat(2048)]) {
    assert.equal(propertyUrl(value), '', String(value))
  }
})

test('only selected technical properties appear in block order, with current values', () => {
  const properties = { notes: 'demo', address: '0x40', url: 'https://example.org', urls: [], voltage: '3.3 V', enabled: false, offset: 0 }
  assert.deepEqual(blockProperties(properties).map(([key]) => key), ['address', 'voltage', 'enabled', 'offset'])
  assert.deepEqual(visibleProperties(properties), [])
  const keys = ['offset', 'address', 'enabled', 'notes', 'url', 'urls', 'missing']
  assert.deepEqual(visibleProperties(properties, keys), [['address', '0x40'], ['enabled', false], ['offset', 0]])
  properties.address = '0x41'
  assert.deepEqual(visibleProperties(properties, keys).map(([, v]) => formatProperty(v)), ['0x41', 'false', '0'])
  assert.deepEqual(visibleProperties(undefined, keys), [])
})
