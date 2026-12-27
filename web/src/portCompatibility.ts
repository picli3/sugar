import { isDigital, type PortReading } from './voltageGraph.js'
import type { Diagram, Port } from './types'
export { isDigital }

// These are nominal signal levels, independent of the block's supply rails.
export const logicLevels = [1.2, 1.5, 1.8, 2.5, 2.8, 3, 3.3, 5]
export function supportsLogic(port: Port) {
  return isDigital(port.protocol) || !!port.compatibleWith?.some(isDigital)
}

export function withVoltage(port: Port, voltage?: number): Port {
  const updated = { ...port }
  delete updated.logicVoltageFrom
  if (voltage === undefined) delete updated.logicVoltage
  else updated.logicVoltage = voltage
  return updated
}

export function voltageIssue(a: Port, b: Port) {
  if (!isDigital(a.protocol) && !isDigital(b.protocol)) return
  if (a.logicVoltage === undefined && b.logicVoltage === undefined) return 'pendingVoltage'
  if (a.logicVoltage === undefined || b.logicVoltage === undefined) return 'missingVoltage'
  if (a.logicVoltage !== b.logicVoltage) return 'voltageMismatch'
}

export function withProtocols(port: Port, names: string[]): Port {
  const updated = { ...port }
  if (names.length) updated.compatibleWith = names
  else delete updated.compatibleWith
  if (!supportsLogic(updated)) {
    delete updated.logicVoltage
    delete updated.electrical
    delete updated.logicVoltageFrom
  }
  return updated
}

export function powerConflict(source: Port, target: Port) {
  const voltage = source.voltage, range = target.voltageRange
  if (voltage !== undefined && range && (voltage < range.min || voltage > range.max)) {
    return { voltage, ...range, label: target.label }
  }
}

export function portVoltage(port: Port, side: 'in' | 'out', result?: PortReading) {
  const power = port.protocol.trim() === 'POWER'
  const state = power ? result?.power : result?.logic
  if (state?.status === 'cycle') return '↻'
  if (state?.status === 'conflict') return '⇄'
  if (state?.status === 'range') return `⚠ ${state.value} V`
  if (power && side === 'in' && state?.value !== undefined) return `${state.value} V`
  if (power ? side === 'out' && port.voltageFrom : port.logicVoltageFrom) {
    return state?.value === undefined ? '? V' : `${state.value} V`
  }
  if (!power) return supportsLogic(port) ? (port.logicVoltage ? port.logicVoltage + ' V' : '? V') : ''
  if (side === 'out') return port.voltage ? port.voltage + ' V' : '? V'
  const range = port.voltageRange
  return range ? `${range.min}–${range.max} V` : '? V'
}

export function powerEditConflict(doc: Diagram, nodeId: string, port: Port) {
  const nodes = new Map(doc.nodes.map(n => [n.id, n.block.ports]))
  for (const edge of doc.edges) {
    const source = edge.source === nodeId && edge.sourcePort === port.id
    if (!source && !(edge.target === nodeId && edge.targetPort === port.id)) continue
    const other = nodes.get(source ? edge.target : edge.source)?.find(p => p.id === (source ? edge.targetPort : edge.sourcePort))
    if (other) {
      const conflict = source ? powerConflict(port, other) : powerConflict(other, port)
      if (conflict) return conflict
    }
  }
}

// Keep an existing wire valid when removing an exception from a project copy.
export function connectedPorts(doc: Diagram, nodeId: string, port: Port) {
  const nodes = new Map(doc.nodes.map(n => [n.id, n.block.ports]))
  return doc.edges.flatMap(edge => {
    const source = edge.source === nodeId && edge.sourcePort === port.id
    if (!source && !(edge.target === nodeId && edge.targetPort === port.id)) return []
    const other = nodes.get(source ? edge.target : edge.source)?.find(p => p.id === (source ? edge.targetPort : edge.sourcePort))
    return other ? [other] : []
  })
}

export function supportsConnections(doc: Diagram, nodeId: string, port: Port) {
  const allowed = new Set([port.protocol.trim(), ...(port.compatibleWith || []).map(name => name.trim())])
  return connectedPorts(doc, nodeId, port).every(other =>
    allowed.has(other.protocol.trim()) || other.compatibleWith?.some(name => name.trim() === port.protocol.trim()))
}
