import type { ElectricalResult, Check } from './electrical.js'
import type { Diagram, Port } from './types'
import type { VoltageGraph, VoltageReading, VoltageStatus } from './voltageGraph.js'

export const voltageText = {
  es: {
    electricalFault: 'Incompatibilidad eléctrica', unverified: 'Faltan garantías', margins: 'Márgenes con los datos declarados', missing: 'Sin datos',
    reasons: { busLow:'Peor nivel bajo del bus', high:'VOH mín. − VIH mín.', low:'VIL máx. − VOL máx.', rise:'Alto − VT+ máx.', fall:'VT− mín. − bajo',
      min:'Límite inferior', max:'Límite superior', absMin:'Mínimo absoluto', absMax:'Máximo absoluto',
      drive:'Salida push-pull en bus de drenador abierto', pullConflict:'Pull-ups contradictorios', pullMissing:'Pull-up sin definir o sin alimentación', condition:'El nivel no coincide con la condición de la ficha', driveMissing:'Tipo de salida sin confirmar' },
    title: 'Voltajes', trace: 'Recorrido hasta la fuente', fixed: 'Fijo', inherited: 'Heredado', unknown: 'Sin definir',
    resolved: 'Niveles compatibles', mismatch: 'Niveles incompatibles', incomplete: 'Falta un nivel', cycle: 'Ciclo de alimentación',
    conflict: 'Fuentes contradictorias', range: 'Fuera de rango', faults: 'Errores', pending: 'Pendientes',
    clear: 'Sin problemas en las conexiones evaluadas', go: 'Abrir puerto', repeat: 'Ya mostrado', feeds: 'Alimenta a',
    tips: {
      electricalFault: 'Revisa los límites y los márgenes negativos.', unverified: 'No se puede confirmar la compatibilidad.',
      resolved: '', unknown: 'Define el voltaje en el origen o conecta la alimentación que falta.',
      incomplete: 'Revisa el extremo sin nivel y su alimentación.', mismatch: 'Comprueba ambos niveles o añade un conversor.',
      range: 'Compara la fuente con los límites de entrada.', cycle: 'Interrumpe el bucle de referencias o de cables POWER.',
      conflict: 'Revisa las fuentes conectadas a la misma entrada.',
    },
  },
  en: {
    electricalFault: 'Electrical mismatch', unverified: 'Missing guarantees', margins: 'Margins from declared limits', missing: 'No data',
    reasons: { busLow:'Worst bus low level', high:'VOH min − VIH min', low:'VIL max − VOL max', rise:'High − VT+ max', fall:'VT− min − low',
      min:'Lower limit', max:'Upper limit', absMin:'Absolute minimum', absMax:'Absolute maximum',
      drive:'Push-pull on open-drain bus', pullConflict:'Conflicting pull-ups', pullMissing:'Missing or unpowered pull-up', condition:'Voltage differs from datasheet condition', driveMissing:'Unknown output drive' },
    title: 'Voltages', trace: 'Path to supply', fixed: 'Fixed', inherited: 'Inherited', unknown: 'Unspecified',
    resolved: 'Matching levels', mismatch: 'Level mismatch', incomplete: 'Missing level', cycle: 'Supply cycle',
    conflict: 'Conflicting supplies', range: 'Outside range', faults: 'Errors', pending: 'Pending',
    clear: 'No issues on checked connections', go: 'Open port', repeat: 'Already shown', feeds: 'Supplies',
    tips: {
      electricalFault: 'Check limits and negative margins.', unverified: 'Compatibility cannot be confirmed.',
      resolved: '', unknown: 'Set the source voltage or connect the missing supply.',
      incomplete: 'Check the unrated port and its supply.', mismatch: 'Check both levels or add a level shifter.',
      range: 'Compare the supply with the input limits.', cycle: 'Break the loop in the references or POWER wiring.',
      conflict: 'Check supplies connected to the same input.',
    },
  },
}

export function severity(status: VoltageStatus) {
  if (status === 'resolved') return 'ok'
  return status === 'unverified' || status === 'unknown' || status === 'incomplete' ? 'pending' : 'fault'
}

export function symbol(status: VoltageStatus) {
  return { electricalFault: '⚠', unverified: '?', resolved: '✓', unknown: '?', incomplete: '⚠', mismatch: '≠', range: '⚠', cycle: '↻', conflict: '⇄' }[status]
}

export function volts(reading: VoltageReading) {
  return reading.value === undefined ? '? V' : reading.value + ' V'
}

export type VoltageTarget = { node: string; id: string }
export type Diagnostic = { status: VoltageStatus; electrical?: ElectricalResult; ends: (VoltageTarget & { label: string; conditions?: string; reading: VoltageReading })[] }

export function diagnostics(doc: Diagram, graph: VoltageGraph, edgeId?: string): Diagnostic[] {
  const nodes = new Map(doc.nodes.map(n => [n.id, n.block]))
  const checked = new Set<Port>()
  const items: Diagnostic[] = []
  function endpoint(node: string, id: string, reading: VoltageReading) {
    const block = nodes.get(node)!
    const port = block.ports.find(p => p.id === id)!
    checked.add(port)
    return { node, id, conditions: port.electrical?.conditions, label: block.name + ' · ' + port.label, reading }
  }
  for (const edge of doc.edges) {
    if (edgeId && edge.id !== edgeId) continue
    const check = graph.edges.get(edge.id)
    if (!check) continue
    const ends = [endpoint(edge.source, edge.sourcePort, check.from), endpoint(edge.target, edge.targetPort, check.to)]
    if (edgeId || check.status !== 'resolved') {
      const electrical = check.status === 'resolved' && check.electrical?.pending ? undefined : check.electrical
      items.push({ status: check.status, electrical, ends })
    }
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

export function checkLabel(check: Check, language: 'es' | 'en', pull?: number) {
  const t = voltageText[language]
  const label = check.reason === 'high' && pull !== undefined ? 'Pull-up − VIH' : t.reasons[check.reason]
  const margin = check.margin
  const value = margin !== undefined ? (margin > 0 ? '+' : '') + Number(margin.toPrecision(6)) + ' V'
    : ['busLow','high','low','rise','fall','min','max'].includes(check.reason) ? t.missing : ''
  return [label, value].filter(Boolean).join(' · ')
}
