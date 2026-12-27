// Static DC checks, in volts. Mirrored in the web build (separate Docker contexts).
const inputKeys = ['vihMin','vilMax','vtPlusMax','vtMinusMin','inputMin','inputMax','absoluteMin','absoluteMax']
const outputKeys = ['vohMin','volMax','outputMin','outputMax']
const numeric = [...inputKeys, ...outputKeys, 'pullUp', 'atVoltage']
const fields = new Set([...numeric, 'drive', 'pullUpFrom', 'conditions'])

export function electricalError(port, ports) {
  const e = port.electrical
  if (!e || typeof e !== 'object' || Array.isArray(e) || !Object.keys(e).length) return 'electrical'
  for (const key of Object.keys(e)) {
    if (!fields.has(key) || (numeric.includes(key) && !Number.isFinite(e[key]))) return key || 'electrical'
    if (inputKeys.includes(key) && port.direction === 'out') return key
    if ((outputKeys.includes(key) || key === 'drive') && port.direction === 'in') return key
  }
  if ('conditions' in e && (typeof e.conditions !== 'string' || !e.conditions.trim() || e.conditions.length > 500)) return 'conditions'
  if ('drive' in e && !['pushPull','openDrain'].includes(e.drive)) return 'drive'
  if (e.pullUp <= 0 || e.atVoltage <= 0) return 'pullUp / atVoltage'
  if ('pullUpFrom' in e && ('pullUp' in e || !ports.some(p => p?.id === e.pullUpFrom && typeof e.pullUpFrom === 'string' && p.id !== port.id && p.protocol?.trim?.() === 'POWER'))) return 'pullUpFrom'
  if (e.drive === 'pushPull' && ('pullUp' in e || 'pullUpFrom' in e)) return 'drive / pullUp'
  if (e.drive === 'openDrain' && ('vohMin' in e || 'outputMax' in e)) return 'openDrain / VOH'
  if (('vtPlusMax' in e || 'vtMinusMin' in e) && ('vihMin' in e || 'vilMax' in e)) return 'VT / VIH'
  for (const keys of [
    ['absoluteMin','inputMin','vilMax','vihMin','inputMax','absoluteMax'],
    ['absoluteMin','inputMin','vtMinusMin','vtPlusMax','inputMax','absoluteMax'],
    ['outputMin','volMax','vohMin','outputMax'],
  ]) {
    const present = keys.filter(k => k in e)
    for (let i = 1; i < present.length; i++) {
      const a = present[i-1], b = present[i]
      if (e[a] > e[b] || (e[a] === e[b] && ['vilMax','vtMinusMin','volMax'].includes(a))) return a + ' / ' + b
    }
  }
}

// A shared open-drain bus may have its pull-up on a third device.
export function busIndex(doc, get) {
  const links = new Map(), buses = new Map()
  function link(a, b) {
    if (!links.has(a)) links.set(a, [])
    links.get(a).push(b)
  }
  for (const edge of doc.edges) {
    const a = get(edge.source, edge.sourcePort), b = get(edge.target, edge.targetPort)
    if (!a || !b) continue
    const i2c = p => /^I[2²]C/i.test(p.port.protocol.trim())
    const drain = p => {
      const e = p.port.electrical
      return e?.drive === 'openDrain' || e?.pullUp !== undefined || !!e?.pullUpFrom
    }
    if (!(i2c(a) && i2c(b)) && !drain(a) && !drain(b)) continue
    link(a,b)
    link(b,a)
  }
  for (const start of links.keys()) {
    if (buses.has(start)) continue
    const bus = { active: false, pulls: new Set(), drivers: [] }
    const pending = [start]
    for (const item of pending) {
      if (buses.has(item)) continue
      buses.set(item,bus)
      pending.push(...links.get(item))
      const e = item.port.electrical
      if (item.port.direction !== 'in') {
        if (e?.drive !== 'openDrain' || e?.volMax === undefined || e?.outputMin === undefined) bus.incomplete = true
        else bus.drivers.push(item)
      }
      if (item.port.logicVoltageFrom && item.logic.status !== 'resolved' ||
          e?.atVoltage !== undefined && e.atVoltage !== item.logic.value) bus.condition = true
      if (!e) continue
      bus.active = true
      if (e.drive === 'pushPull') bus.pushPull = true
      if (e.pullUp !== undefined) bus.pulls.add(e.pullUp)
      if (e.pullUpFrom) {
        const supply = get(item.node.id, e.pullUpFrom)?.power
        if (supply?.status === 'resolved') bus.pulls.add(supply.value)
        else bus.unresolved = true
      }
    }
    // Only the two worst drivers are needed to exclude the receiver itself.
    bus.low = [...bus.drivers].sort((x,y) => y.port.electrical.volMax - x.port.electrical.volMax).slice(0,2)
    bus.floor = bus.drivers.sort((x,y) => x.port.electrical.outputMin - y.port.electrical.outputMin).slice(0,2)
  }
  return buses
}

export function electricalCheck(a, b, bus) {
  if (!a.port.electrical && !b.port.electrical && !bus?.active) return
  const checks = []
  const push = (reason, reverse = false, margin) => checks.push({ reason, reverse, margin })
  const pull = bus?.pulls.size === 1 ? [...bus.pulls][0] : undefined
  if (bus) {
    if (bus.pushPull) push('drive')
    if (bus.condition) push('condition')
    if (bus.incomplete) push('driveMissing')
    if (bus.pulls.size > 1) push('pullConflict')
    if (!bus.pulls.size || bus.unresolved) push('pullMissing')
  }
  function direction(source, target, reverse) {
    const out = source.port.electrical || {}, input = target.port.electrical || {}
    const compare = (key, left, right, optional = false) => {
      if (left === undefined || right === undefined) {
        if (!optional) push(key, reverse)
      } else {
        const delta = left - right
        push(key, reverse, Math.abs(delta) < 1e-12 ? 0 : delta)
      }
    }
    if ([source,target].some(p => p.port.electrical?.atVoltage !== undefined && p.port.electrical.atVoltage !== p.logic.value)) {
      push('condition', reverse)
      return
    }
    const high = bus ? pull : out.vohMin
    const peak = bus ? pull : out.outputMax
    const schmitt = input.vtPlusMax !== undefined || input.vtMinusMin !== undefined
    compare(schmitt ? 'rise' : 'high', high, schmitt ? input.vtPlusMax : input.vihMin)
    compare(schmitt ? 'fall' : 'low', schmitt ? input.vtMinusMin : input.vilMax, out.volMax)
    // An open-drain receiver sees the worst low from any participant.
    const worst = bus?.low.find(p => p !== target)
    if (worst && worst !== source && !bus.condition) {
      compare('busLow', schmitt ? input.vtMinusMin : input.vilMax, worst.port.electrical.volMax)
    }
    const floor = bus && !bus.condition ? bus.floor.find(p => p !== target)?.port.electrical.outputMin : out.outputMin
    compare('min', floor, input.inputMin)
    compare('max', input.inputMax, peak)
    compare('absMin', floor, input.absoluteMin, true)
    compare('absMax', input.absoluteMax, peak, true)
    if (!out.drive && !bus) push('driveMissing', reverse)
  }
  direction(a,b,false)
  if (a.port.direction === 'bidirectional' && b.port.direction === 'bidirectional') direction(b,a,true)
  const fault = checks.find(c => ['drive','pullConflict'].includes(c.reason) || c.margin < 0)
  const pending = checks.some(c => c.margin === undefined)
  return { checks, pull, fault, pending }
}
