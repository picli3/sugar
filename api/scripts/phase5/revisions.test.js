import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { validateBlock } from '../../src/model.js'
import { resolveVoltages } from '../../src/voltageGraph.js'
import { applyRevisions, revision } from './revisions.js'
import rules from './rules.json' with { type: 'json' }

const yaml = `name: Dispositivo
model: X
function: Prueba
image: https://example.org/image.jpg
properties: {notes: Conservar}
ports:
  - {id: tx, direction: out, protocol: GPIO, label: TX, logicVoltage: 3.3}
`
const row = { id: 'x', latest_version: 4, owner_id: null, yaml }
const rule = {
  id: 'x', version: 4, model: 'X', sha256: createHash('sha256').update(yaml).digest('hex'),
  ports: { tx: { logicVoltageFrom: 'vio' }, vio: { label: 'VIO', protocol: 'POWER', direction: 'in' } }
}

test('migration appends an independent supply without renumbering pins or losing metadata', () => {
  const block = validateBlock(revision(row, rule))
  const original = validateBlock(yaml)
  delete original.ports[0].logicVoltage
  original.ports[0].logicVoltageFrom = 'vio'
  original.ports.push({ id: 'vio', ...rule.ports.vio })
  assert.deepEqual(block, original)
  assert.equal(validateBlock(row.yaml).ports[0].logicVoltage, 3.3)
})

test('reject private, divergent and stale revisions before writing the batch', async () => {
  for (const change of [{ owner_id: 'someone' }, { yaml: yaml + '\n' }, { latest_version: 5 }, { id: 'y' }]) {
    assert.throws(() => revision({ ...row, ...change }, rule), /Revisar/)
  }
  let writes = 0
  const blocks = { get: async () => row, save: async () => writes++ }
  await assert.rejects(applyRevisions(blocks, {}, [rule, { ...rule, version: 5 }]), /Revisar/)
  assert.equal(writes, 0)
  await applyRevisions({ ...blocks, save: async (id, user, input) => assert.equal(input.expectedVersion, 4) }, {}, [rule])
})

test('catalog rails propagate through the switch, VIO stays independent and I2C stays simple', () => {
  assert.equal(new Set(rules.map(r => r.id)).size, rules.length)
  for (const r of rules) {
    assert.match(r.source, /^https:\/\//)
    assert.match(r.sha256, /^[a-f0-9]{64}$/)
    assert.ok(r.note && r.version > 0)
    assert.equal(r.ports.i2c?.electrical, undefined)
  }
  const pins = model => rules.find(r => r.model.includes(model)).ports
  assert.equal(pins('CP2102N').uart.logicVoltageFrom, 'power')
  assert.equal(pins('FT231X').uart.logicVoltageFrom, 'vccio')
  assert.equal(pins('RP2040').gpio.logicVoltageFrom, 'iovdd')
  assert.equal(pins('TPS61023').vout, undefined)
  const nodes = ['LP5907','TPS22917','SN74AUP1G17'].map((model, id) => ({
    id, block: { ports: Object.entries(pins(model)).map(([key, fields]) => ({
      id: key, protocol: ['vin','vout','vcc'].includes(key) ? 'POWER' : 'GPIO', ...fields
    })) }
  }))
  const edges = ['vin','vcc'].map((targetPort, id) => ({ id, source: id, target: id + 1, sourcePort: 'vout', targetPort }))
  assert.equal(resolveVoltages({ nodes, edges }).port(2, 'y').logic.value, 3.3)
  assert.equal(resolveVoltages({ nodes, edges: [] }).port(2, 'y').logic.value, undefined)
})
