import type { Diagram } from './types'
export type VoltageReading = { status: 'resolved' | 'unknown' | 'range' | 'cycle' | 'conflict'; value?: number }
export type PortReading = { power: VoltageReading; logic: VoltageReading; mismatch: boolean; incomplete: boolean }
export function resolveVoltages(doc: Diagram): {
  port(node: string, id: string): PortReading | undefined
  edges: Map<string, { status: VoltageReading['status'] | 'mismatch' | 'incomplete'; digital: boolean; from: VoltageReading; to: VoltageReading }>
}
export function isDigital(protocol: string): boolean
