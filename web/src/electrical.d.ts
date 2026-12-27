import type { Port } from './types'
export type Electrical = {
  drive?: 'pushPull' | 'openDrain'
  pullUp?: number; pullUpFrom?: string; atVoltage?: number; conditions?: string
  vihMin?: number; vilMax?: number; vtPlusMax?: number; vtMinusMin?: number
  inputMin?: number; inputMax?: number; absoluteMin?: number; absoluteMax?: number
  vohMin?: number; volMax?: number; outputMin?: number; outputMax?: number
}
export type Check = { reason: 'busLow' | 'high' | 'low' | 'rise' | 'fall' | 'min' | 'max' | 'absMin' | 'absMax' | 'drive' | 'pullConflict' | 'pullMissing' | 'condition' | 'driveMissing'; reverse: boolean; margin?: number }
export type ElectricalResult = { checks: Check[]; pull?: number; fault?: Check; pending: boolean }
export function electricalError(port: Port, ports: Port[]): string | undefined
