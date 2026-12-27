import test from 'node:test'
import assert from 'node:assert/strict'
import { stringify, validateBlock, validateProject } from './model.js'
import { resolveVoltages } from './voltageGraph.js'

const pin = (id, direction, logicVoltage, electrical, protocol = 'GPIO') => ({ id, label:id, protocol, direction, logicVoltage, electrical })
const node = (id, ...ports) => ({ id, block:{ name:id, function:id, ports }, position:{x:0,y:0} })
const edge = (source, target, id = 'wire') => ({ id, source, target, sourcePort:'io', targetPort:'io' })
const output = { drive:'pushPull', vohMin:2.7, volMax:0.2, outputMin:0, outputMax:3.3 }
// TI SN74AUP1G17 SCES579J §§6.3,6.5, VCC = 3 V, -40 to 85 °C.
// https://www.ti.com/lit/ds/symlink/sn74aup1g17.pdf
const schmitt = { inputMin:0, inputMax:3.6, vtPlusMax:2.29, vtMinusMin:0.88, atVoltage:3 }
const pair = (a,b) => ({ name:'Signals', nodes:[node('a',a), node('b',b)], edges:[edge('a','b')] })
const circuit = (out = output, input = schmitt) => pair(pin('io','out',3.3,out),pin('io','in',3,input))
const result = doc => resolveVoltages(validateProject(stringify(doc))).edges.get('wire')
const connect = doc => validateProject(stringify(doc), { connecting:'wire' })

test('Schmitt: guaranteed rise/fall and input limits can justify unlike domains', () => {
  const doc = circuit()
  connect(doc)
  const r = result(doc)
  assert.equal(r.status,'resolved')
  assert.deepEqual(r.electrical.checks.map(c => [c.reason,+c.margin.toFixed(3)]),[['rise',0.41],['fall',0.68],['min',0],['max',0.3]])
  const other = circuit({ ...output, volMax:0.9 })
  assert.equal(result(other).electrical.fault.reason,'fall')
  assert.throws(() => connect(other),/fall/)
  const limited = circuit(output,{ ...schmitt, inputMax:3.1, absoluteMax:4.6 })
  assert.equal(result(limited).electrical.fault.reason,'max')
  assert.throws(() => connect(limited),/max/)
  assert.equal(result(circuit(output,{ ...schmitt, atVoltage:1.65 })).status,'unverified')
})

test('EN: absolute limits do not replace operating limits or prevent nominal fallback', () => {
  // TI TPS61023 SLVSF14B §§7.1,7.5, VIN > 1.8 V or VOUT > 2.2 V
  // https://www.ti.com/lit/ds/symlink/tps61023.pdf
  const en = { vihMin:1.2, vilMax:0.35, absoluteMin:-0.3, absoluteMax:7, conditions:'VIN > 1.8 V or VOUT > 2.2 V' }
  const doc = pair(pin('io','out',1.8,{ ...output, vohMin:1.5, outputMax:1.8 }),pin('io','in',undefined,en,'GPIO'))
  assert.equal(result(doc).status,'incomplete')
  assert.throws(() => connect(doc),/nivel lógico/)
  doc.nodes[1].block.ports[0].logicVoltage = 1.8
  assert.equal(result(doc).status,'resolved')
  assert.equal(result(doc).electrical.pending,true)
  connect(doc)
  en.inputMin = 0
  en.inputMax = 1.8 // Example board constraint, not an absolute rating.
  delete doc.nodes[1].block.ports[0].logicVoltage
  connect(doc)
  assert.equal(result(doc).status,'resolved')
  doc.nodes[0].block.ports[0].electrical.volMax = 0.36
  assert.throws(() => connect(doc), /low/)
})

// TI INA219 SBOS448, digital input thresholds at VS = 3.3 V. Driver
// bounds below are synthetic. https://www.ti.com/lit/ds/symlink/ina219.pdf
const drain = { drive:'openDrain', outputMin:0, volMax:0.4, inputMin:0, inputMax:6, vihMin:2.31, vilMax:0.99 }
const i2c = extra => pin('io','bidirectional',3.3,{ ...drain, ...extra },'I2C')
test('I²C checks both directions and a pull-up supplied anywhere on the bus', () => {
  const doc = pair(i2c(),i2c())
  assert.equal(result(doc).status,'resolved')
  assert.equal(result(doc).electrical.pending,true)
  connect(doc)
  assert.equal(result(doc).electrical.checks[0].reason,'pullMissing')
  doc.nodes.push(node('c',i2c({ pullUpFrom:'vcc' }),{id:'vcc',label:'VCC',direction:'out',protocol:'POWER',voltage:3.3}))
  doc.edges.push(edge('b','c','branch'))
  assert.equal(result(doc).electrical.pull,3.3)
  assert.equal(result(doc).status,'resolved')
  doc.nodes[1].block.ports[0].electrical.volMax = 1
  assert.equal(result(doc).electrical.fault.reverse,true)
  assert.throws(() => connect(doc),/low/)
  doc.nodes[1].block.ports[0].electrical.volMax = 0.4
  doc.nodes[2].block.ports[1].voltage = 1.8
  assert.throws(() => connect(doc),/high/)
  doc.nodes[0].block.ports[0].electrical.pullUp = 3.3
  assert.throws(() => connect(doc),/pullConflict/)
})

test('electrical rules validate references, field names and input/output roles', () => {
  for (const e of [{}, { VIH:1 }, { vihMin:'2' }, { vihMin:1, vilMax:2 }, { vihMin:2, vtPlusMax:2 },
    { pullUpFrom:'io' }, { pullUp:0 }, { drive:'other' }, { inputMax:5, absoluteMax:3.6 }, { conditions:1 }]) {
    assert.throws(() => validateBlock(stringify(node('a',pin('io','bidirectional',3.3,e)).block)),/electrical/)
  }
  assert.throws(() => validateBlock(stringify(node('a',pin('io','out',3.3,schmitt)).block)),/electrical/)
  assert.throws(() => connect(circuit({ drive:'pushPull' })),/garantías/)
  assert.equal(result(pair(i2c({ pullUp:3.3 }), i2c({ drive:'pushPull' }))).status,'electricalFault')
})

test('a remote I²C driver can violate the low threshold on a different branch', () => {
  const doc = pair(i2c({ pullUp:3.3, vilMax:0.5 }), i2c())
  doc.nodes.push(node('c',i2c({volMax:0.65})))
  doc.edges.push(edge('b','c','branch'))
  assert.equal(result(doc).electrical.fault.reason, 'busLow')
  doc.nodes[2].block.ports[0].electrical.volMax = 0.45
  assert.equal(result(doc).status,'resolved')
})

test('a declared tolerance cannot bypass an unpowered logicVoltageFrom reference', () => {
  const doc = circuit()
  const p = doc.nodes[0].block.ports[0]
  delete p.logicVoltage
  p.logicVoltageFrom = 'vcc'
  doc.nodes[0].block.ports.push({id:'vcc', label:'VCC', direction:'in', protocol:'POWER'})
  assert.equal(result(doc).status,'incomplete')
  assert.throws(() => connect(doc), /alimentación/)
})

test('matching I²C levels need no advanced fields, including mixed and inherited ports', () => {
  const simple = () => pin('io','bidirectional',3.3,undefined,'I2C')
  for (const doc of [pair(simple(),simple()),pair(simple(),i2c()),pair(i2c(),i2c()),pair(i2c(),simple())]) {
    connect(doc)
    assert.equal(result(doc).status,'resolved')
    const b = doc.nodes[1].block.ports[0]
    delete b.logicVoltage
    b.logicVoltageFrom = 'vcc'
    doc.nodes[1].block.ports.push({ id:'vcc', label:'VCC', protocol:'POWER', direction:'in' })
    assert.throws(() => connect(doc),/alimentación/)
    doc.nodes.push(node('supply',{id:'io',label:'VOUT',protocol:'POWER',direction:'out',voltage:3.3}))
    doc.edges.push({ ...edge('supply','b','power'), targetPort:'vcc' })
    connect(doc)
    assert.equal(result(doc).status,'resolved')
    doc.nodes[2].block.ports[0].voltage = 1.8
    assert.throws(() => connect(doc), /garantías|level shifter/)
  }
})

test('partial advanced data still blocks explicit violations at equal nominal levels', () => {
  const doc = pair(i2c({volMax:1.1}),i2c())
  assert.equal(result(doc).status,'electricalFault')
  assert.throws(() => connect(doc),/low/)
  assert.throws(() => connect(pair(i2c({pullUp:1.8}),i2c())),/high/)
  assert.throws(() => connect(pair(i2c({pullUp:3.3}),i2c({pullUp:1.8}))),/pullConflict/)
})
