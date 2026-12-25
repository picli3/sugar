import type { Diagram, Port } from './types'

export function withProtocols(port: Port, names: string[]): Port {
  const updated = { ...port }
  if (names.length) updated.compatibleWith = names
  else delete updated.compatibleWith
  return updated
}

// Keep an existing wire valid when removing an exception from a project copy.
export function supportsConnections(doc: Diagram, nodeId: string, port: Port) {
  const allowed = new Set([port.protocol.trim(), ...(port.compatibleWith || []).map(name => name.trim())])
  const nodes = new Map(doc.nodes.map(n => [n.id, n.block.ports]))
  return doc.edges.every(edge => {
    const source = edge.source === nodeId && edge.sourcePort === port.id
    if (!source && !(edge.target === nodeId && edge.targetPort === port.id)) return true
    const other = nodes.get(source ? edge.target : edge.source)?.find(p => p.id === (source ? edge.targetPort : edge.sourcePort))
    return !!other && (allowed.has(other.protocol.trim()) || !!other.compatibleWith?.some(name => name.trim() === port.protocol.trim()))
  })
}
