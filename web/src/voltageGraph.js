import { busIndex, electricalCheck } from './electrical.js'

export function isDigital(protocol) {
  return /^(?:I2C|SPI|QSPI|UART|USART|GPIO|PWM|I2S|DIGITAL|1WIRE|ONEWIRE|SWD|JTAG|ENABLE|RESET|INTERRUPT|IRQ)\d*(?:[ ._:/-].+)?$/.test(
    protocol.trim().toUpperCase().replaceAll('²', '2').replace(/^1-WIRE/, '1WIRE'))
}

// A POWER output drives its actual rail even when the receiver calls it GPIO.
// Preserve legacy signal-only definitions until an output supply is specified.
export function usesOutputRail(port) {
  return port.protocol.trim() === 'POWER' && port.direction !== 'in' &&
    (port.voltage !== undefined || !!port.voltageFrom || (port.logicVoltage === undefined && !port.logicVoltageFrom))
}

// Kept identical in web/src and api/src (separate Docker contexts). See parity test.
// All results belong to a diagram snapshot, never to the block definitions.
export function resolveVoltages(doc) {
  const nodes = new Map(), queue = [], edges = new Map()
  function depend(parent, child) {
    if (!parent || !child) return
    child.parents.push(parent)
    parent.children.push(child)
    child.pending++
  }
  for (const node of doc.nodes) {
    const ports = new Map()
    nodes.set(node.id, ports)
    for (const port of node.block.ports) {
      const entry = { node, port, parents: [], children: [], pending: 0, value: port.voltage }
      ports.set(port.id, entry)
    }
    for (const entry of ports.values()) {
      if (entry.port.voltageFrom) depend(ports.get(entry.port.voltageFrom), entry)
    }
  }
  const get = (node, port) => nodes.get(node)?.get(port)
  for (const edge of doc.edges) {
    const a = get(edge.source, edge.sourcePort), b = get(edge.target, edge.targetPort)
    if (a?.port.protocol.trim() === 'POWER' && b?.port.protocol.trim() === 'POWER') depend(a, b)
  }

  // Topological traversal avoids recursive calls and exponential work on branching rails.
  for (const ports of nodes.values()) {
    for (const entry of ports.values()) if (!entry.pending) queue.push(entry)
  }
  for (const entry of queue) {
    const { value, port, children } = entry
    const range = port.voltageRange
    if (entry.conflict) entry.status = 'conflict'
    else if (entry.rangeError || (range && (value < range.min || value > range.max))) entry.status = 'range'
    else if (value === undefined || entry.unknown) entry.status = 'unknown'
    else entry.status = 'resolved'
    for (const child of children) {
      if (entry.status === 'conflict') child.conflict = true
      if (entry.status === 'range') child.rangeError = true
      if (entry.status === 'unknown') child.unknown = true
      if (value !== undefined) {
        if (child.value === undefined) child.value = value
        else if (child.value !== value) child.conflict = true
      }
      if (!--child.pending) queue.push(child)
    }
  }
  function reading(entry) {
    // Remaining entries form a cycle or depend on one.
    if (entry.pending) return { status: 'cycle' }
    if (entry.status === 'resolved' || entry.status === 'range') return { status: entry.status, value: entry.value }
    return { status: entry.status }
  }
  for (const ports of nodes.values()) {
    for (const entry of ports.values()) {
      const { port } = entry
      const ref = ports.get(port.logicVoltageFrom)
      entry.power = reading(entry)
      entry.logic = usesOutputRail(port) ? entry.power : ref ? reading(ref) : port.logicVoltage === undefined ? { status: 'unknown' } : { status: 'resolved', value: port.logicVoltage }
    }
  }
  const buses = busIndex(doc, get)
  for (const edge of doc.edges) {
    const a = get(edge.source, edge.sourcePort), b = get(edge.target, edge.targetPort)
    if (!a || !b) continue
    const power = a.port.protocol.trim() === 'POWER' && b.port.protocol.trim() === 'POWER'
    if (!power && !isDigital(a.port.protocol) && !isDigital(b.port.protocol)) continue
    const from = power ? a.power : a.logic, to = power ? b.power : b.logic
    const missing = from.value === undefined || to.value === undefined
    const incomplete = !power && missing && (from.value !== to.value || usesOutputRail(a.port))
    const upstream = [to, from].find(r => r.status !== 'resolved' && r.status !== 'unknown')?.status
    const nominal = incomplete ? 'incomplete' : missing ? 'unknown' : from.value === to.value ? 'resolved' : 'mismatch'
    const unpowered = [a,b].some(p => p.port.logicVoltageFrom && p.logic.status !== 'resolved')
    const electrical = !power && !unpowered && !upstream ? electricalCheck(a, b, buses.get(a) || buses.get(b)) : undefined
    let status = upstream || nominal
    if (electrical) {
      if (electrical.fault) status = 'electricalFault'
      else if (!electrical.pending) status = 'resolved'
      // Incomplete optional data cannot disprove matching nominal levels or
      // justify different ones. Keep unknown and unpowered pins distinct.
      else if (nominal === 'mismatch') status = 'unverified'
    }
    edges.set(edge.id, { status, from, to, digital: !power, electrical, nominal })
    if (status === 'electricalFault') a.fault = b.fault = true
    if (status === 'unverified') a.unverified = b.unverified = true
    if (status === 'incomplete') a.incomplete = b.incomplete = true
    if (status === 'mismatch') a.mismatch = b.mismatch = true
  }
  return {
    edges,
    // Resolve a trace only for an open inspector. Visit each upstream port once
    // even when rails split, rejoin or form cycles. Keep branch links explicit.
    trace(node, id, logic = false) {
      const start = get(node, id)
      if (!start) return []
      const steps = [], seen = new Set()
      const stack = [{ entry: start, logic: logic && !usesOutputRail(start.port) }]
      while (stack.length) {
        const { entry, logic, feeds } = stack.pop()
        const { port, node } = entry
        const key = logic ? entry.logic : entry
        const repeated = seen.has(key)
        steps.push({
          node: node.id, name: node.block.name, id: port.id, label: port.label,
          reading: logic ? entry.logic : entry.power, fixed: logic ? port.logicVoltage : port.voltage,
          range: logic ? undefined : port.voltageRange, feeds, repeated,
        })
        if (repeated) continue
        seen.add(key)
        const ref = logic && get(node.id, port.logicVoltageFrom)
        const parents = logic ? (ref ? [ref] : []) : entry.parents
        for (let i = parents.length - 1; i >= 0; i--) {
          stack.push({ entry: parents[i], logic: false, feeds: steps.length - 1 })
        }
      }
      return steps
    },
    port(node, id) {
      const entry = get(node, id)
      if (entry) return { power: entry.power, logic: entry.logic, fault: !!entry.fault, unverified: !!entry.unverified, mismatch: !!entry.mismatch, incomplete: !!entry.incomplete }
    },
  }
}
