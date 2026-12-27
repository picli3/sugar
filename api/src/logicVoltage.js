import { isDigital } from './voltageGraph.js'
export { isDigital }
// These are nominal signal levels, independent of the block's supply rails.
export const logicLevels = [1.2, 1.5, 1.8, 2.5, 2.8, 3, 3.3, 5]
export function supportsLogic(port) {
  return isDigital(port.protocol) || !!port.compatibleWith?.some(isDigital)
}
