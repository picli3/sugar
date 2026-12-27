import type { Diagram } from './types'
export type VoltageReading = { status: 'resolved' | 'unknown' | 'range' | 'cycle' | 'conflict'; value?: number }
export type PortReading = { power: VoltageReading; logic: VoltageReading; mismatch: boolean; incomplete: boolean }
export type VoltageStep = {
  node: string; name: string; id: string; label: string; reading: VoltageReading
  range?: { min: number; max: number }; fixed?: number; feeds?: number; repeated: boolean
}
export type VoltageStatus = VoltageReading['status'] | 'mismatch' | 'incomplete'
export type VoltageEdge = { status: VoltageStatus; digital: boolean; from: VoltageReading; to: VoltageReading }
export type VoltageGraph = ReturnType<typeof resolveVoltages>
export function resolveVoltages(doc: Diagram): {
  port(node: string, id: string): PortReading | undefined
  edges: Map<string, VoltageEdge>
  trace(node: string, id: string, logic?: boolean): VoltageStep[]
}
export function isDigital(protocol: string): boolean
