import test from 'node:test'
import assert from 'node:assert/strict'
import { validateBlock, validateProject, stringify } from './model.js'
import { resolveVoltages } from './voltageGraph.js'

const pin = (id, direction, spec = {}, protocol = 'POWER') => ({ id, label: id, direction, protocol, ...spec })
const node = (id, ...ports) => ({ id, position: { x: 0, y: 0 }, block: { name: id, function: id, ports } })
const wire = (source, target, sourcePort = 'out', targetPort = 'in') =>
  ({ id: [source, target, sourcePort, targetPort].join('/'), source, target, sourcePort, targetPort })
const source = (id, voltage) => node(id, pin('out', 'out', { voltage }))
const sw = id => node(id, pin('in', 'in'), pin('out', 'out', { voltageFrom: 'in' }))
const gpio = (id, logicVoltageFrom) => pin(id, 'bidirectional', { logicVoltageFrom }, 'GPIO')
const gate = id => node(id, pin('in', 'in', { voltageRange: { min: 0.8, max: 3.6 } }), gpio('y', 'in'))
const read = doc => resolveVoltages(validateProject(stringify(doc)))

test('references must be local, exclusive and compatible with the port', () => {
  const supply = pin('vcc', 'in')
  for (const p of [gpio('a', 'missing'), gpio('a', 'a'), gpio('a', 1), gpio('a', 'data'),
    { ...gpio('a', 'vcc'), logicVoltage: 3.3 }, pin('a', 'in', { voltageFrom: 'vcc' }),
    pin('a', 'out', { voltageFrom: 'vcc', voltage: 1.8 }), pin('a', 'out', { logicVoltageFrom: 'vcc' }),
    pin('a', 'out', { voltageFrom: 'vcc' }, 'GPIO'), pin('a', 'out', { voltageFrom: 'a' })]) {
    assert.throws(() => validateBlock(stringify(node('b', p, supply, pin('data', 'in', {}, 'GPIO')).block)), /[vV]oltageFrom/)
  }
  validateBlock(stringify(node('b', gpio('a', 'vcc'), supply).block))
})

test('branches track edits, duplicates and disconnection without changing YAML', () => {
  const doc = { name: 'power', nodes: [source('src', 3.3), sw('s'), gate('a'), gate('b'), gate('copy')],
    edges: [wire('s', 'a'), wire('s', 'b'), wire('src', 's')] }
  const original = stringify(doc)
  const result = resolveVoltages(doc)
  assert.equal(stringify(doc), original)
  assert.equal(result.port('copy','y').logic.status, 'unknown')
  assert.equal(result.port('a','y').logic.value, 3.3)
  doc.nodes[0] = source('src', 1.8)
  assert.equal(read(doc).port('b','y').logic.value, 1.8)
  doc.nodes[0] = source('src', 5)
  assert.equal(read(doc).port('b','y').logic.status, 'range')
  assert.throws(() => validateProject(stringify(doc), { connecting: doc.edges[1].id }), /fuera de rango/)
  doc.edges.pop()
  assert.equal(read(doc).port('a','y').logic.status, 'unknown')
})

test('dual supply converter keeps each side independent and preserves wires after an indirect mismatch', () => {
  const doc = { name: 'converter', nodes: [source('a', 3.3), source('b', 1.8),
    node('c', pin('va','in'), pin('vb','in'), gpio('left','va'), gpio('right','vb')),
    node('m', pin('in','in',{ logicVoltage: 3.3 },'GPIO'))],
    edges: [wire('a','c','out','va'), wire('b','c','out','vb'), wire('c','m','left')] }
  assert.equal(read(doc).port('c','right').logic.value, 1.8)
  const connecting = doc.edges[2].id
  assert.equal(read(doc).edges.get(connecting).status,'resolved')
  doc.nodes[0] = source('a', 1.8)
  assert.equal(read(doc).edges.get(connecting).status,'mismatch')
  assert.throws(() => validateProject(stringify(doc), { connecting }), /level shifter/)
  assert.equal(validateProject(stringify(doc)).edges.length, 3)
})

test('cycles, converging supplies and deep chains are bounded and independent of node order', () => {
  const doc = { name: 'power', nodes: [sw('s'), sw('t'), gate('g')], edges: [wire('s','t'), wire('t','s'), wire('t','g')] }
  assert.equal(read(doc).port('g','y').logic.status,'cycle')
  doc.nodes.push(source('a',1.8), source('b',3.3))
  doc.edges.splice(1,1,wire('a','s'),wire('b','s'))
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(read(doc).port('g','y').logic, { status: 'conflict' })
    doc.edges.reverse()
    doc.nodes.reverse()
  }
  doc.nodes[4] = source('b',1.8)
  assert.equal(read(doc).port('g','y').logic.value,1.8)
  const nodes = [source('0',3.3)], edges = []
  for (let i = 1; i < 499; i++) {
    nodes.push(sw(String(i)))
    edges.push(wire(String(i-1),String(i)))
  }
  assert.equal(read({ name:'chain', nodes, edges }).port('498','out').power.value,3.3)
})

test('losing VCC marks an existing GPIO wire but prevents a new or rewired connection', () => {
  const doc = { name: 'Gate', nodes: [source('src', 3.3), gate('gate'),
    node('fixed', pin('in', 'in', { logicVoltage: 3.3 }, 'GPIO'))],
    edges: [wire('gate','fixed','y'), wire('src','gate')] }
  const connecting = doc.edges[0].id
  const previousYaml = stringify(doc)
  validateProject(previousYaml, { connecting })
  const supply = doc.edges.pop()
  const yaml = stringify(doc)
  const graph = resolveVoltages(validateProject(yaml, { previousYaml }))
  assert.equal(graph.edges.get(connecting).status, 'incomplete')
  assert.equal(graph.port('gate','y').incomplete, true)
  assert.equal(graph.port('fixed','in').incomplete, true)
  assert.throws(() => validateProject(yaml, { connecting, previousYaml }), /gate · y: define la alimentación de in/)
  assert.throws(() => validateProject(yaml, { previousYaml: null }), /alimentación/)
  doc.edges[0].id = 'replacement'
  assert.throws(() => validateProject(stringify(doc), { previousYaml }), /alimentación/)
  doc.edges.push(supply)
  assert.equal(read(doc).edges.get('replacement').status, 'resolved')
  assert.equal(read(doc).port('gate','y').incomplete, false)
})

test('unknown digital levels must be paired, regardless of direction or compatible protocols', () => {
  const pinA = pin('out','out',{ compatibleWith: ['PWM'] },'GPIO')
  const pinB = pin('in','in',{},'PWM')
  const doc = { name:'GPIO', nodes:[node('a',pinA),node('b',pinB)], edges:[wire('a','b')] }
  const connecting = doc.edges[0].id
  validateProject(stringify(doc), { connecting })
  assert.equal(read(doc).edges.get(connecting).status,'unknown')
  for (const port of [pinA,pinB]) {
    port.logicVoltage = 3.3
    assert.throws(() => validateProject(stringify(doc), { connecting }), /define el nivel lógico/)
    delete port.logicVoltage
  }
  const power = { name:'POWER', nodes:[source('a',3.3),sw('b')], edges:[wire('a','b')] }
  validateProject(stringify(power), { connecting })
})

test('a trace follows local references and wires, distinguishing fixed values and limits', () => {
  const doc = { name:'trace', nodes:[source('source',3.3),sw('switch'),gate('buffer')],
    edges:[wire('source','switch'),wire('switch','buffer')] }
  const result = read(doc)
  const trace = result.trace('buffer','y',true)
  assert.deepEqual(trace.map(s => [s.node,s.id,s.feeds]), [
    ['buffer','y',undefined], ['buffer','in',0], ['switch','out',1], ['switch','in',2], ['source','out',3],
  ])
  assert.deepEqual(trace[1].range,{ min:0.8, max:3.6 })
  assert.equal(trace[0].fixed,undefined)
  assert.equal(trace[4].fixed,3.3)
  assert.ok(trace.every(s => s.reading.value === 3.3))
  doc.edges.pop()
  assert.equal(read(doc).trace('buffer','y',true).at(-1).reading.status,'unknown')
})

test('a trace lists each conflicting source and stops on a cycle', () => {
  const doc = { name:'trace', nodes:[source('hi',3.3),source('lo',1.8),sw('rail')],
    edges:[wire('hi','rail'),wire('lo','rail')] }
  const steps = read(doc).trace('rail','out')
  assert.equal(steps[0].reading.status,'conflict')
  assert.deepEqual(steps.slice(2).map(s => [s.fixed,s.feeds]),[[3.3,1],[1.8,1]])
  doc.edges = [wire('hi','rail')]
  assert.equal(read(doc).trace('rail','out')[0].reading.status,'resolved')
  doc.nodes.push(sw('loop'))
  doc.edges = [wire('rail','loop'),wire('loop','rail')]
  const cycle = read(doc).trace('loop','out')
  assert.equal(cycle.length,5)
  assert.equal(cycle.at(-1).repeated,true)
  assert.equal(cycle.at(-1).reading.status,'cycle')
})
