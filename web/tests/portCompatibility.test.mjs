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
  assert.equal(ui.voltageIssue(a,b), 'pendingVoltage')
  assert.equal(ui.voltageIssue(ui.withVoltage(a,3.3),b), 'missingVoltage')
  assert.equal(ui.voltageIssue(a,ui.withVoltage(b,3.3)), 'missingVoltage')
  assert.equal(ui.voltageIssue(ui.withVoltage(a,3.3),ui.withVoltage(b,1.8)), 'voltageMismatch')
  assert.equal(ui.voltageIssue(ui.withVoltage(a,3.3),ui.withVoltage(b,3.3)), undefined)
  assert.deepEqual(ui.withVoltage(ui.withVoltage(a,5)),a)
  assert.equal(ui.voltageIssue(output,input), undefined)
})

test('POWER follows wire direction for edits and keeps project instances independent', async () => {
  const { powerConflict, powerEditConflict, portVoltage } = await import('../src/portCompatibility.ts')
  const source = { ...output, voltage: 3.3 }
  const target = { ...input, protocol: 'POWER', voltageRange: { min: 0.8, max: 3.6 } }
  const doc = { name: 'Test', nodes: [node('a', source), node('b', target), node('c', source)], edges: [edge] }
  const changed = { ...source, voltage: 5 }
  assert.equal(powerEditConflict(doc, 'c', changed), undefined)
  assert.equal(powerEditConflict(doc, 'a', changed).voltage, 5)
  assert.equal(powerEditConflict(doc, 'b', { ...target, voltageRange: { min: 4, max: 6 } }).voltage, 3.3)
  assert.equal(portVoltage(source, 'out'), '3.3 V')
  assert.equal(portVoltage(target, 'in'), '0.8–3.6 V')
  assert.equal(portVoltage(output, 'out'), '? V')
  assert.equal(portVoltage(input, 'in'), '')
  for (const voltage of [undefined, 0.5, 0.8, 3.3, 3.6, 5]) {
    const port = voltage ? { ...source, voltage } : output
    const yaml = stringify({ ...doc, nodes: [node('a', port), node('b', target)] })
    if (powerConflict(port, target)) assert.throws(() => validateProject(yaml), /Voltaje fuera de rango/)
    else validateProject(yaml)
  }
})

test('editor and API run identical voltage rules and clear mutually exclusive fields', async () => {
  const { readFile } = await import('node:fs/promises')
  const code = file => readFile(new URL(file, import.meta.url), 'utf8')
  assert.equal(await code('../src/voltageGraph.js'), await code('../../api/src/voltageGraph.js'))
  const { withVoltage, portVoltage } = await import('../src/portCompatibility.ts')
  const p = { ...input, protocol: 'GPIO', logicVoltageFrom: 'vcc' }
  assert.equal(withVoltage(p, 1.8).logicVoltageFrom, undefined)
  assert.equal(portVoltage(p, 'in', { logic: { status: 'resolved', value: 2.7 } }), '2.7 V')
  assert.equal(portVoltage(p, 'in'), '? V')
  assert.equal(portVoltage(p, 'in', { logic: { status: 'cycle' } }), '↻')
})

test('voltage reports distinguish pending wires, mismatches and unconnected cycles, and clear after repair', async () => {
  const { resolveVoltages } = await import('../src/voltageGraph.js')
  const { diagnostics, severity } = await import('../src/voltageDiagnostics.ts')
  const a = { ...output, protocol: 'GPIO', logicVoltage: 3.3 }
  const b = { ...input, protocol: 'GPIO' }
  const doc = { nodes: [node('a', a),node('b', b)], edges: [edge] }
  const issues = id => diagnostics(doc, resolveVoltages(doc), id)
  assert.equal(issues()[0].status, 'incomplete')
  assert.equal(severity(issues()[0].status), 'pending')
  b.logicVoltage = 1.8
  assert.equal(severity(issues()[0].status), 'fault')
  assert.deepEqual(issues()[0].ends.map(p => p.reading.value), [3.3,1.8])
  b.logicVoltage = 3.3
  assert.deepEqual(issues(), [])
  assert.equal(issues('e')[0].status,'resolved')
  const loop = node('loop', { ...output, voltageFrom: 'other' })
  loop.block.ports.push({ ...output, id: 'other', voltageFrom: output.id })
  doc.nodes.push(loop)
  assert.deepEqual(issues().map(i => i.status), ['cycle','cycle'])
})

test('electrical rules match the API and margins are localized', async () => {
  const { readFile } = await import('node:fs/promises')
  const code = file => readFile(new URL(file, import.meta.url), 'utf8')
  assert.equal(await code('../src/electrical.js'),await code('../../api/src/electrical.js'))
  const { severity, checkLabel } = await import('../src/voltageDiagnostics.ts')
  assert.equal(severity('unverified'),'pending')
  assert.equal(severity('electricalFault'),'fault')
  assert.match(checkLabel({reason:'high',margin:-0.200000000000001},'es'), /-0.2 V/)
  assert.match(checkLabel({reason:'pullMissing'},'en'), /pull-up/)
})

test('matching I²C ports do not expose missing optional measurements as warnings', async () => {
  const { resolveVoltages } = await import('../src/voltageGraph.js')
  const { diagnostics } = await import('../src/voltageDiagnostics.ts')
  const bus = port => ({ ...port, protocol:'I2C', direction:'bidirectional', logicVoltage:3.3,
    electrical:{ drive:'openDrain', vihMin:2.31 } })
  const a = bus(output), b = bus(input)
  const doc = { nodes:[node('a',a),node('b',b)], edges:[edge] }
  const graph = resolveVoltages(doc)
  assert.deepEqual(diagnostics(doc,graph),[])
  assert.equal(graph.port('a',a.id).unverified,false)
  assert.equal(diagnostics(doc,graph,edge.id)[0].electrical,undefined)
  a.electrical.pullUp = 1.8
  assert.equal(diagnostics(doc,resolveVoltages(doc))[0].electrical.fault.reason,'high')
})

test('bidirectional POWER displays the incoming rail on both sides and forwards it without a manual value', async () => {
  const { portVoltage } = await import('../src/portCompatibility.ts')
  const { resolveVoltages } = await import('../src/voltageGraph.js')
  const battery = { ...output, direction: 'bidirectional', voltage: 6 }
  const sensor = { ...input, protocol: 'POWER', direction: 'bidirectional' }
  const load = { ...sensor, direction: 'in' }
  const doc = { nodes: [node('a', battery), node('b', sensor), node('c', load)], edges: [
    edge, { ...edge, id: 'next', source: 'b', sourcePort: sensor.id, target: 'c' }
  ] }
  function check(label) {
    const graph = resolveVoltages(doc)
    const reading = graph.port('b', sensor.id)
    assert.equal(portVoltage(sensor, 'in', reading), label)
    assert.equal(portVoltage(sensor, 'out', reading), label)
    assert.equal(portVoltage(load, 'in', graph.port('c', load.id)), label)
    assert.equal(sensor.voltage, undefined)
  }
  check('6 V')
  battery.voltage = 3.3
  check('3.3 V')
  doc.edges.shift()
  check('? V')
})
