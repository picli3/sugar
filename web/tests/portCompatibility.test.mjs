import test from 'node:test'
import assert from 'node:assert/strict'
import { supportsConnections, withProtocols } from '../src/portCompatibility.ts'
import { stringify, validateProject } from '../../api/src/model.js'

const output = { id: 'sw', label: 'VOUT', protocol: 'POWER', direction: 'out' }
const input = { id: 'adc', label: 'ADC', protocol: 'ANALOG', direction: 'in' }
const node = (id, port) => ({ id, position: { x: 0, y: 0 }, block: { name: id, function: id, ports: [port] } })
const edge = { id: 'e', source: 'a', sourcePort: 'sw', target: 'b', targetPort: 'adc' }
test('removing all exceptions restores the original port without changing the library copy', () => {
  const copy = withProtocols(input, ['POWER', 'GPIO'])
  assert.equal(input.compatibleWith, undefined)
  assert.deepEqual(withProtocols(copy, []), input)
  assert.equal(copy.protocol, 'ANALOG')
})
test('project edits protect existing connections and match the API on both sides', () => {
  for (const a of [[], [' ANALOG '], ['GPIO']]) {
    for (const b of [[], ['POWER'], ['GPIO'], ['power']]) {
      const source = withProtocols(output, a), target = withProtocols(input, b)
      const doc = { name: 'Test', nodes: [node('a', source), node('b', target)], edges: [edge] }
      const compatible = a.includes(' ANALOG ') || b.includes('POWER')
      assert.equal(supportsConnections(doc, 'a', source), compatible)
      assert.equal(supportsConnections(doc, 'b', target), compatible)
      if (compatible) validateProject(stringify(doc))
      else assert.throws(() => validateProject(stringify(doc)), /Protocolos incompatibles/)
    }
  }
})

test('logic level options and digital protocols agree with the API', async () => {
  const ui = await import('../src/portCompatibility.ts')
  const api = await import('../../api/src/logicVoltage.js')
  assert.deepEqual(ui.logicLevels, api.logicLevels)
  for (const protocol of ['I²C','I2C','SPI','UART','GPIO','PWM','I2S','1-Wire','SWD','QSPI','USART','JTAG','SPI_MISO','ENABLE','POWER','ANALOG','ETH','POE']) {
    assert.equal(ui.isDigital(protocol), api.isDigital(protocol))
  }
  const a = { ...output, protocol: 'GPIO' }, b = { ...input, protocol: 'GPIO' }
  assert.equal(ui.voltageIssue(a,b), 'missingVoltage')
  assert.equal(ui.voltageIssue(ui.withVoltage(a,3.3),ui.withVoltage(b,1.8)), 'voltageMismatch')
  assert.equal(ui.voltageIssue(ui.withVoltage(a,3.3),ui.withVoltage(b,3.3)), undefined)
  assert.deepEqual(ui.withVoltage(ui.withVoltage(a,5)),a)
  assert.equal(ui.voltageIssue(output,input), undefined)
})
