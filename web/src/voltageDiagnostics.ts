import type { Diagram, Port } from './types'
import type { VoltageGraph, VoltageReading, VoltageStatus } from './voltageGraph.js'

export const voltageText = {
  es: {
    title: 'Voltajes', trace: 'Recorrido hasta la fuente', fixed: 'Fijo', inherited: 'Heredado', unknown: 'Sin definir',
    resolved: 'Niveles compatibles', mismatch: 'Niveles incompatibles', incomplete: 'Falta un nivel', cycle: 'Ciclo de alimentación',
    conflict: 'Fuentes contradictorias', range: 'Fuera de rango', faults: 'Errores', pending: 'Pendientes',
    clear: 'Sin problemas en las conexiones evaluadas', go: 'Abrir puerto', repeat: 'Ya mostrado', feeds: 'Alimenta a',
    tips: {
      resolved: '', unknown: 'Define el voltaje en el origen o conecta la alimentación que falta.',
      incomplete: 'Revisa el extremo sin nivel y su alimentación.', mismatch: 'Comprueba ambos niveles o añade un conversor.',
      range: 'Compara la fuente con los límites de entrada.', cycle: 'Interrumpe el bucle de referencias o de cables POWER.',
      conflict: 'Revisa las fuentes conectadas a la misma entrada.',
    },
  },
  en: {
    title: 'Voltages', trace: 'Path to supply', fixed: 'Fixed', inherited: 'Inherited', unknown: 'Unspecified',
    resolved: 'Matching levels', mismatch: 'Level mismatch', incomplete: 'Missing level', cycle: 'Supply cycle',
    conflict: 'Conflicting supplies', range: 'Outside range', faults: 'Errors', pending: 'Pending',
    clear: 'No issues on checked connections', go: 'Open port', repeat: 'Already shown', feeds: 'Supplies',
    tips: {
      resolved: '', unknown: 'Set the source voltage or connect the missing supply.',
      incomplete: 'Check the unrated port and its supply.', mismatch: 'Check both levels or add a level shifter.',
      range: 'Compare the supply with the input limits.', cycle: 'Break the loop in the references or POWER wiring.',
      conflict: 'Check supplies connected to the same input.',
    },
  },
}

export function severity(status: VoltageStatus) {
  if (status === 'resolved') return 'ok'
  return status === 'unknown' || status === 'incomplete' ? 'pending' : 'fault'
}

export function symbol(status: VoltageStatus) {
  return { resolved: '✓', unknown: '?', incomplete: '⚠', mismatch: '≠', range: '⚠', cycle: '↻', conflict: '⇄' }[status]
}

export function volts(reading: VoltageReading) {
  return reading.value === undefined ? '? V' : reading.value + ' V'
}

export type VoltageTarget = { node: string; id: string }
export type Diagnostic = { status: VoltageStatus; ends: (VoltageTarget & { label: string; reading: VoltageReading })[] }

export function diagnostics(doc: Diagram, graph: VoltageGraph, edgeId?: string): Diagnostic[] {
  const nodes = new Map(doc.nodes.map(n => [n.id, n.block]))
  const checked = new Set<Port>()
  const items: Diagnostic[] = []
  function endpoint(node: string, id: string, reading: VoltageReading) {
    const block = nodes.get(node)!
    const port = block.ports.find(p => p.id === id)!
    checked.add(port)
    return { node, id, label: block.name + ' · ' + port.label, reading }
  }
  for (const edge of doc.edges) {
    if (edgeId && edge.id !== edgeId) continue
    const check = graph.edges.get(edge.id)
    if (!check) continue
    const ends = [endpoint(edge.source, edge.sourcePort, check.from), endpoint(edge.target, edge.targetPort, check.to)]
    if (edgeId || check.status !== 'resolved') items.push({ status: check.status, ends })
  }
  if (!edgeId) {
    for (const node of doc.nodes) for (const port of node.block.ports) {
      if (checked.has(port) || !(port.voltageFrom || port.logicVoltageFrom)) continue
      const result = graph.port(node.id, port.id)!
      const reading = port.logicVoltageFrom ? result.logic : result.power
      if (reading.status !== 'resolved') items.push({ status: reading.status, ends: [endpoint(node.id, port.id, reading)] })
    }
  }
  return items.sort((a, b) => Number(severity(a.status) !== 'fault') - Number(severity(b.status) !== 'fault'))
}
