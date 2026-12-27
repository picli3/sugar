// These are nominal signal levels, independent of the block's supply rails.
export const logicLevels = [1.2, 1.5, 1.8, 2.5, 2.8, 3, 3.3, 5]
export function isDigital(protocol) {
  return /^(?:I2C|SPI|QSPI|UART|USART|GPIO|PWM|I2S|DIGITAL|1WIRE|ONEWIRE|SWD|JTAG|ENABLE|RESET|INTERRUPT|IRQ)\d*(?:[ ._:/-].+)?$/.test(
    protocol.trim().toUpperCase().replaceAll('²', '2').replace(/^1-WIRE/, '1WIRE'))
}

export function supportsLogic(port) {
  return isDigital(port.protocol) || !!port.compatibleWith?.some(isDigital)
}

// A legacy exception belongs to a specific wire and pair of unconfigured ports.
// It cannot be reused for another pin or to strip a configured voltage.
export function legacyWires(doc) {
  const nodes = new Map(doc.nodes.map(node => [node.id, new Map(node.block.ports.map(p => [p.id, p]))]))
  const wires = new Map()
  for (const e of doc.edges) {
    const a = nodes.get(e.source)?.get(e.sourcePort), b = nodes.get(e.target)?.get(e.targetPort)
    if (a && b && a.logicVoltage === undefined && b.logicVoltage === undefined && (isDigital(a.protocol) || isDigital(b.protocol))) {
      wires.set(e.id, wireIdentity(e, a, b))
    }
  }
  return wires
}

export function wireIdentity(edge, a, b) {
  return JSON.stringify([edge.source, edge.sourcePort, a.protocol, edge.target, edge.targetPort, b.protocol])
}
