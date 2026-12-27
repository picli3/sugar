import test from 'node:test'
import assert from 'node:assert/strict'
import { stringify, validateBlock, validateProject, normalizeColorLiterals } from './model.js'

const controller = { name: 'Controlador', function: 'Procesar', ports: [{ id: 'i2c', label: 'I²C', protocol: 'I2C', direction: 'bidirectional', maxConnections: 2 }] }
const sensor = { name: 'Sensor', function: 'Medir', ports: [{ id: 'i2c', label: 'I²C', protocol: 'I2C', direction: 'bidirectional', maxConnections: 1 }] }
const node = (id, block) => ({ id, position: { x: 0, y: 0 }, block })

test('validates a portable diagram with two I2C endpoints', () => {
  const doc = { name: 'Termómetro', nodes: [node('mcu', controller), node('sensor', sensor)], edges: [{ id: 'e1', source: 'mcu', sourcePort: 'i2c', target: 'sensor', targetPort: 'i2c' }] }
  assert.equal(validateProject(stringify(doc)).edges.length, 1)
})
test('rejects incompatible protocols and excess connections', () => {
  const spi = { ...sensor, ports: [{ ...sensor.ports[0], protocol: 'SPI' }] }
  const doc = { name: 'Test', nodes: [node('mcu', controller), node('sensor', spi)], edges: [{ id: 'e1', source: 'mcu', sourcePort: 'i2c', target: 'sensor', targetPort: 'i2c' }] }
  assert.throws(() => validateProject(stringify(doc)), /Protocolos incompatibles/)
  doc.nodes[1].block = sensor
  doc.edges.push({ id: 'e2', source: 'mcu', sourcePort: 'i2c', target: 'sensor', targetPort: 'i2c' })
  assert.throws(() => validateProject(stringify(doc)), /Límite de conexiones/)
})
test('validates optional RGB hex colors on ports', () => {
  const colored = { ...sensor, ports: [{ ...sensor.ports[0], color: '#FF0000' }] }
  assert.equal(validateBlock(stringify(colored)).ports[0].color, '#FF0000')
  assert.throws(() => validateBlock(stringify({ ...sensor, ports: [{ ...sensor.ports[0], color: '#F00' }] })), /RGB hexadecimal/)
  const unquoted = 'name: Sensor\nfunction: Medir\nports:\n  - id: power\n    label: 3.3V\n    protocol: POWER\n    direction: out\n    color: #FF0000\n'
  assert.equal(validateBlock(unquoted).ports[0].color, '#FF0000')
  assert.match(normalizeColorLiterals(unquoted), /color: "#FF0000"/)
})
test('validates header colors and notes while keeping older blocks usable', () => {
  assert.equal(validateBlock(stringify(sensor)).color, undefined)
  const changed = { ...sensor, color: '#2040A0', properties: { notes: 'Salida de 3.3 V\nRevisar tolerancia' } }
  assert.equal(validateBlock(stringify(changed)).properties.notes, changed.properties.notes)
  assert.equal(validateProject(stringify({ name: 'Copia', nodes: [node('sensor', changed)], edges: [] })).nodes[0].block.color, '#2040A0')
  assert.equal(validateBlock('name: Sensor\nfunction: Medir\ncolor: #FF0000\nports:\n  - id: p\n    label: P\n    protocol: POWER\n    direction: out\n').color, '#FF0000')
  for (const color of ['red', '#F00', '#GG0000', 42]) assert.throws(() => validateBlock(stringify({ ...changed, color })), /color del bloque/)
  for (const notes of [5, { text: 'x' }, ['x']]) assert.throws(() => validateBlock(stringify({ ...changed, properties: { notes } })), /properties.notes/)
})
test('accepts connection route coordinates and rejects invalid ones', () => {
  const doc = { name: 'Rutas', nodes: [node('mcu', controller), node('sensor', sensor)], edges: [{ id: 'e1', source: 'mcu', sourcePort: 'i2c', target: 'sensor', targetPort: 'i2c', route: { x: 180, y: -25 } }] }
  assert.deepEqual(validateProject(stringify(doc)).edges[0].route, { x: 180, y: -25 })
  doc.edges[0].route = { x: '180', y: -25 }
  assert.throws(() => validateProject(stringify(doc)), /posición de la conexión/)
})
test('matches custom protocol text across ports', () => {
  const custom = protocol => ({ ...sensor, ports: [{ ...sensor.ports[0], protocol }] })
  const doc = { name: 'Personalizado', nodes: [node('a', custom('PAC')), node('b', custom('PAC'))], edges: [{ id: 'e1', source: 'a', sourcePort: 'i2c', target: 'b', targetPort: 'i2c' }] }
  assert.equal(validateProject(stringify(doc)).edges.length, 1)
  doc.nodes[1].block = custom(' CSI ')
  assert.throws(() => validateProject(stringify(doc)), /Protocolos incompatibles/)
  doc.nodes[0].block = custom('CSI')
  assert.equal(validateProject(stringify(doc)).edges.length, 1)
  doc.nodes[1].block = custom('csi')
  assert.throws(() => validateProject(stringify(doc)), /Protocolos incompatibles/)
  assert.throws(() => validateBlock(stringify(custom('   '))), /Puerto inválido/)
})
test('rejects malformed blocks and duplicate YAML keys', () => {
  assert.throws(() => validateBlock('name: Test\nname: Again\n'), /name/)
  assert.throws(() => validateBlock(stringify({ name: 'Test', function: 'x', ports: [] })), /puerto/)
})
test('allows legacy project snapshots but validates category slugs in block YAML', () => {
  assert.equal(validateBlock(stringify({ ...sensor, category: 'sensores', subcategory: 'temperatura' })).subcategory, 'temperatura')
  assert.throws(() => validateBlock(stringify({ ...sensor, category: 'Sensores' })), /category/)
  assert.throws(() => validateBlock(stringify({ ...sensor, subcategory: 'temperatura' })), /subcategory requiere category/)
  assert.equal(validateProject(stringify({ name: 'Anterior', nodes: [node('sensor', sensor)], edges: [] })).nodes.length, 1)
})
test('accepts image URLs and rejects embedded or unsafe images', () => {
  const galleryUrl = '/api/images/123e4567-e89b-42d3-a456-426614174000/content'
  assert.equal(validateBlock(stringify({ ...sensor, image: galleryUrl })).image, galleryUrl)
  assert.throws(() => validateBlock(stringify({ ...sensor, image: 'data:image/png;base64,aGVsbG8=' })), /image debe ser/)
  assert.equal(validateBlock(stringify({ ...sensor, image: 'https://example.com/sensor.png' })).image, 'https://example.com/sensor.png')
  assert.throws(() => validateBlock(stringify({ ...sensor, image: 'javascript:alert(1)' })), /image debe ser/)
})
test('accepts datasheet URLs in block properties and rejects unsafe links', () => {
  for (const url of ['https://example.com/datasheet.pdf', 'http://example.com/details']) {
    assert.equal(validateBlock(stringify({ ...sensor, properties: { url, range: '0..100' } })).properties.url, url)
  }
  for (const url of ['javascript:alert(1)', '/local/path', 'not a URL', 42]) {
    assert.throws(() => validateBlock(stringify({ ...sensor, properties: { url } })), /properties.url/)
  }
})
test('accepts multiple named links and rejects malformed link lists', () => {
  const urls = [{ datasheet: 'https://example.com/sensor.html' }, { paper: 'https://example.com/sensor.pdf' }]
  assert.deepEqual(validateBlock(stringify({ ...sensor, properties: { range: '-40..85 °C', urls } })).properties.urls, urls)
  for (const invalid of [
    { datasheet: 'javascript:alert(1)' },
    { datasheet: 'https://example.com', paper: 'https://example.com/paper' },
    { datasheet: 123 },
    {},
  ]) assert.throws(() => validateBlock(stringify({ ...sensor, properties: { urls: [invalid] } })), /properties.urls/)
  assert.throws(() => validateBlock(stringify({ ...sensor, properties: { urls: 'https://example.com' } })), /properties.urls/)
})

test('accepts independent target leg coordinates and rejects invalid targetX',()=>{
  const doc={name:'Separate target leg',nodes:[node('mcu',controller),node('sensor',sensor)],edges:[{id:'e1',source:'mcu',target:'sensor',sourcePort:'i2c',targetPort:'i2c',route:{x:800,y:50,targetX:-80}}]}
  assert.equal(validateProject(stringify(doc)).edges[0].route.targetX,-80)
  for(const value of ['80',null,Infinity]) { doc.edges[0].route.targetX=value; assert.throws(()=>validateProject(stringify(doc)),/targetX válida/) }
})

test('connection errors name the block and port and say how to fix them, in both languages', () => {
  const block = (name, ports) => ({ name, function: 'f', ports })
  const project = (edges, source, target) => stringify({ name: 'x', nodes: [{ id: 'a', position: { x: 0, y: 0 }, block: block('MCU', source) }, { id: 'b', position: { x: 1, y: 1 }, block: block('IMU', target) }], edges })
  const edge = { id: 'e', source: 'a', target: 'b', sourcePort: 's', targetPort: 't' }
  assert.throws(() => validateProject(project([edge], [{ id: 's', label: 'SPI', protocol: 'SPI', direction: 'out' }], [{ id: 't', label: 'I2C', protocol: 'I2C', direction: 'in' }])),
    /Protocolos incompatibles: SPI y I2C\. Usa el mismo protocolo o configura compatibleWith \(MCU · SPI → IMU · I2C\) \/ Incompatible protocols/)
  assert.throws(() => validateProject(project([edge], [{ id: 's', label: 'MOSI', protocol: 'SPI', direction: 'in' }], [{ id: 't', label: 'SPI', protocol: 'SPI', direction: 'in' }])),
    /Dirección de puertos incompatible \(MCU · MOSI: in → IMU · SPI: in\)\. Conecta desde una salida .* \/ Incompatible port direction/)
  assert.throws(() => validateProject(project([edge, { ...edge, id: 'f' }], [{ id: 's', label: '5V', protocol: 'POWER', direction: 'out' }], [{ id: 't', label: 'VIN', protocol: 'POWER', direction: 'in', maxConnections: 1 }])),
    /Límite de conexiones excedido: IMU · VIN admite 1\. Quita una conexión .* \/ Connection limit exceeded/)
  assert.throws(() => validateProject(project([{ ...edge, targetPort: 'missing' }], [{ id: 's', label: 'SPI', protocol: 'SPI', direction: 'out' }], [{ id: 't', label: 'SPI', protocol: 'SPI', direction: 'in' }])),
    /puerto inexistente \(IMU · missing\); revisa sourcePort y targetPort/)
})

test('protocol exceptions match a primary protocol on either endpoint and retain direction and connection limits', () => {
  const output = { id: 'sw', label: 'VOUT', direction: 'out', protocol: 'POWER' }
  const input = { id: 'adc', label: 'ADC', direction: 'in', protocol: 'ANALOG', maxConnections: 1 }
  const edge = { id: 'e', source: 'switch', sourcePort: 'sw', target: 'sensor', targetPort: 'adc' }
  const doc = { name: 'Power monitor', nodes: [node('switch', { ...controller, ports: [output] }), node('sensor', { ...sensor, ports: [input] })], edges: [edge] }
  const check = () => validateProject(stringify(doc))
  assert.throws(check, /Protocolos incompatibles/)
  input.compatibleWith = ['GPIO', ' POWER ']
  assert.equal(check().nodes[1].block.ports[0].protocol, 'ANALOG')
  input.compatibleWith = ['GPIO', 'power']
  output.compatibleWith = ['GPIO']
  assert.throws(check, /Protocolos incompatibles/)
  output.compatibleWith = ['ANALOG']
  assert.equal(check().edges.length, 1)
  input.direction = 'out'
  assert.throws(check, /Dirección de puertos incompatible/)
  input.direction = 'bidirectional'
  doc.edges.push({ ...edge, id: 'e2' })
  assert.throws(check, /Límite de conexiones/)
})

test('compatibleWith accepts custom protocols and rejects malformed or redundant entries', () => {
  const check = compatibleWith => validateBlock(stringify({ ...sensor, ports: [{ ...sensor.ports[0], compatibleWith }] }))
  assert.deepEqual(check(['acme bus', 'UART']).ports[0].compatibleWith, ['acme bus', 'UART'])
  assert.deepEqual(check([]).ports[0].compatibleWith, [])
  for (const value of [null, 'POWER', {}, [5], [' '], ['I2C'], ['PWM', ' PWM '], ['á'.repeat(201)]]) {
    assert.throws(() => check(value), /compatibleWith/)
  }
})

test('visible properties belong to each project node and can survive a missing library field', () => {
  const block = { ...sensor, properties: { address: '0x40', voltage: '3.3 V' } }
  const doc = { name: 'Demo', nodes: [node('a', block), node('b', structuredClone(block))], edges: [] }
  doc.nodes[0].visibleProperties = ['address', 'old_field']
  const saved = validateProject(stringify(doc))
  assert.deepEqual(saved.nodes[0].visibleProperties, ['address', 'old_field'])
  assert.equal(saved.nodes[1].visibleProperties, undefined)
  for (const bad of [null, 'address', [true], ['notes'], ['urls'], ['url'], ['address', 'address'], ['x'.repeat(201)]]) {
    doc.nodes[0].visibleProperties = bad
    assert.throws(() => validateProject(stringify(doc)), /visibleProperties/)
  }
})

test('annotations persist without hardware ports and reference gallery images', async () => {
  const { imageIds } = await import('./images/references.js')
  const id = 'db814890-6c82-4cc0-aab0-5dac48bf9e94'
  const block = { name: 'Nota', function: 'annotation', ports: [] }
  const text = { kind: 'text', text: 'SCL\n400 kHz', fontSize: 20, fontWeight: 600, italic: false, align: 'center', color: '#ef1234', width: 150, height: 80 }
  const picture = { ...node('img', { ...block, image: '/api/images/' + id + '/content' }), annotation: { kind: 'image', width: 240, height: 90 } }
  const note = { ...node('text', block), annotation: text }
  const yaml = (...nodes) => stringify({ name: 'Demo', nodes, edges: [] })
  assert.deepEqual(validateProject(yaml(note, picture)).nodes, [note, picture])
  assert.deepEqual(imageIds(yaml(note, picture), 'project'), [id])
  assert.throws(() => validateBlock(stringify(block)))
  assert.throws(() => validateProject(yaml(node('hardware', block))))
  for (const patch of [{ kind: 'other' }, { width: -1 }, { height: 4097 }, { fontSize: 200 }, { color: 'red' }, { align: 'bad' }]) {
    assert.throws(() => validateProject(yaml({ ...note, annotation: { ...text, ...patch } })))
  }
  assert.throws(() => validateProject(yaml({ ...note, block: controller })))
  assert.throws(() => validateProject(yaml({ ...picture, block: { ...block, image: 'https://example.com/a.png' } })))
})

test('digital signal levels must match, even across compatible protocols', () => {
  const port = (protocol, voltage) => ({ id: 'pin', label: 'Pin', protocol, direction: 'bidirectional', logicVoltage: voltage })
  const wire = { id: 'wire', source: 'a', target: 'b', sourcePort: 'pin', targetPort: 'pin' }
  const yaml = (a,b) => stringify({ name: 'Logic', nodes: [node('a',{ ...controller, ports: [a] }), node('b',{ ...sensor, ports: [b] })], edges: [wire] })
  for (const protocol of ['I2C', 'I²C', 'SPI', 'UART', 'GPIO', 'PWM', 'I2S', '1-Wire', 'SWD', 'JTAG', 'QSPI', 'SPI_MOSI']) {
    const a = port(protocol, 3.3)
    assert.doesNotThrow(() => validateProject(yaml(a,a)))
    assert.throws(() => validateProject(yaml(a, port(protocol, 1.8))), /3.3 V.*1.8 V.*level shifter/)
    assert.doesNotThrow(() => validateProject(yaml(a, port(protocol, undefined))))
  }
  const gpio = { ...port('GPIO', 3.3), compatibleWith: ['PWM'] }
  assert.throws(() => validateProject(yaml(gpio, port('PWM', 5))), /level shifter/)
  assert.doesNotThrow(() => validateProject(yaml(gpio, port('PWM', 3.3))))
  for (const invalid of ['3.3 V', 0, -1, null, 999, true]) {
    assert.throws(() => validateBlock(stringify({ ...sensor, ports: [port('I2C', invalid)] })), /logicVoltage/)
  }
  assert.throws(() => validateBlock(stringify({ ...sensor, ports: [port('POWER', 5)] })), /logicVoltage/)
})

test('unrated signals can be connected, saved, assigned and cleared', () => {
  const edge = { id: 'e', source: 'mcu', sourcePort: 'i2c', target: 'sensor', targetPort: 'i2c' }
  const doc = { name: 'Legacy', nodes: [node('mcu', controller), node('sensor', sensor)], edges: [edge] }
  const legacy = stringify(doc)
  assert.doesNotThrow(() => validateProject(legacy))
  assert.doesNotThrow(() => validateProject(legacy, { connecting: edge.id }))
  assert.doesNotThrow(() => validateProject(stringify({ ...doc, edges: [{ ...edge, id: 'new' }] })))
  const rated = validateProject(legacy)
  for (const n of rated.nodes) n.block.ports[0].logicVoltage = 1.8
  assert.doesNotThrow(() => validateProject(stringify(rated)))
  delete rated.nodes[0].block.ports[0].logicVoltage
  assert.doesNotThrow(() => validateProject(stringify(rated)))
})

test('a level shifter bridges two separate voltage domains through distinct pins', () => {
  const pin = (id, logicVoltage) => ({ ...controller.ports[0], id, logicVoltage })
  const block = (id,...ports) => node(id,{ ...controller, name: id, ports })
  const doc = { name: 'I2C', nodes: [block('cpu',pin('bus',3.3)),block('shifter',pin('high',3.3),pin('low',1.8)),block('sensor',pin('bus',1.8))],
    edges: [{ id: 'a', source: 'cpu', sourcePort: 'bus', target: 'shifter', targetPort: 'high' },
      { id: 'b', source: 'shifter', sourcePort: 'low', target: 'sensor', targetPort: 'bus' }] }
  assert.doesNotThrow(() => validateProject(stringify(doc)))
})

test('POWER ratings are optional, directional and finite, with inclusive bounds', () => {
  const block = p => ({ name: 'Fuente', function: 'Alimentar', ports: [{ id: 'v', label: 'V', protocol: 'POWER', direction: 'out', ...p }] })
  const check = p => validateBlock(stringify(block(p)))
  const voltageRange = { min: 0, max: 3.6 }
  check({ voltage: 12.75 })
  check({ direction: 'bidirectional', voltage: 5, voltageRange })
  for (const voltage of [0, -1, Infinity, NaN, '3.3', null, true]) assert.throws(() => check({ voltage }), /Voltaje inválido/)
  for (const range of [null, [], {}, { min: 1 }, { min: '0', max: 1 }, { min: 1, max: 0.5 },
    { min: -1, max: 2 }, { min: 0, max: 0 }, { min: 0, max: Infinity }, { ...voltageRange, units: 'V' }]) {
    assert.throws(() => check({ direction: 'in', voltageRange: range }), /Rango inválido/)
  }
  for (const port of [{ direction: 'in', voltage: 5 }, { voltageRange }, { protocol: 'GPIO', compatibleWith: ['POWER'], voltage: 5 },
    { protocol: 'ANALOG', direction: 'in', voltageRange }]) assert.throws(() => check(port), /Voltaje inválido|Rango inválido/)
  const wire = (source, target) => validateProject(stringify({
    name: 'POWER', nodes: [node('a', block(source)), node('b', block({ direction: 'in', ...target }))],
    edges: [{ id: 'w', source: 'a', target: 'b', sourcePort: 'v', targetPort: 'v' }],
  }))
  wire({}, { voltageRange })
  wire({ voltage: 5 }, {})
  wire({ voltage: 3.6 }, { voltageRange })
  wire({ voltage: 1.8 }, { voltageRange: { min: 1.8, max: 1.8 } })
  for (const voltage of [0.7,5]) assert.throws(() => wire({ voltage }, { voltageRange: { min: 0.8, max: 3.6 } }), /Voltaje fuera de rango/)
})

test('POWER driving GPIO follows the output rail, including legacy conflicting signal metadata', () => {
  const vin = { id: 'vin', label: 'VIN', protocol: 'POWER', direction: 'in' }
  const out = { id: 'out', label: 'VOUT', protocol: 'POWER', direction: 'out', compatibleWith: ['GPIO'], voltageFrom: 'vin' }
  const rail = { id: 'v', label: 'V', protocol: 'POWER', direction: 'out', voltage: 3.3 }
  const a = { id: 'a', label: 'A', protocol: 'GPIO', direction: 'in', logicVoltageFrom: 'vin' }
  const doc = { name: 'TPS22917', nodes: [
    node('source', { ...controller, ports: [rail] }),
    node('switch', { ...controller, ports: [vin, out] }),
    node('gate', { ...sensor, ports: [vin, a] })
  ], edges: [
    { id: 's', source: 'source', sourcePort: 'v', target: 'switch', targetPort: 'vin' },
    { id: 'g', source: 'source', sourcePort: 'v', target: 'gate', targetPort: 'vin' },
    { id: 'signal', source: 'switch', sourcePort: 'out', target: 'gate', targetPort: 'a' }
  ] }
  const check = () => validateProject(stringify(doc), { connecting: 'signal' })
  assert.doesNotThrow(check)
  out.logicVoltage = 5
  assert.doesNotThrow(check)
  delete a.logicVoltageFrom
  a.logicVoltage = 5
  assert.throws(check, /3.3 V.*5 V/)
  doc.edges.shift()
  assert.throws(check, /alimentación de VIN/)
  delete out.voltageFrom
  out.voltage = 3.3
  assert.throws(check, /3.3 V.*5 V/)
  a.logicVoltage = 3.3
  assert.doesNotThrow(check)
})
