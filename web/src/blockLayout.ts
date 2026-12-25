import type { DiagramNode } from './types'

type Layout = 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY' | 'spaceX' | 'spaceY'
type Size = { width: number; height: number }

export function organizeBlocks(nodes: DiagramNode[], ids: Set<string>, action: 'group' | 'ungroup' | 'lock' | 'unlock') {
  const selected = nodes.filter(n => ids.has(n.id))
  if (!selected.length) return nodes
  const lock = action === 'lock' && !selected.every(n => n.positionLocked)
  if (action === 'group' && new Set(selected.map(n => n.groupId || n)).size < 2) return nodes
  const anyLocked = selected.some(n => n.positionLocked)
  const groupId = action === 'group' ? crypto.randomUUID() : undefined
  return nodes.map(node => {
    if (!ids.has(node.id)) return node
    const next = { ...node }
    if (action === 'lock' || action === 'unlock') {
      if (lock) next.positionLocked = true
      else delete next.positionLocked
    } else if (groupId) {
      next.groupId = groupId
      if (anyLocked) next.positionLocked = true
    } else delete next.groupId
    return next
  })
}

// Treat each group as one measured rectangle, preserving its internal offsets.
export function layoutBlocks(nodes: DiagramNode[], sizes: Map<string, Size>, action: Layout) {
  const axis = ['left', 'right', 'centerX', 'spaceX'].includes(action) ? 'x' : 'y'
  const dimension = axis === 'x' ? 'width' : 'height'
  const units = new Map<string | DiagramNode, { start: number; end: number; members: DiagramNode[] }>()
  for (const node of nodes) {
    const size = sizes.get(node.id)
    if (!size) continue
    const key = node.groupId || node
    const unit = units.get(key) || { start: Infinity, end: -Infinity, members: [] }
    unit.start = Math.min(unit.start, node.position[axis])
    unit.end = Math.max(unit.end, node.position[axis] + size[dimension])
    unit.members.push(node)
    units.set(key, unit)
  }
  const boxes = [...units.values()].filter(box => !box.members.some(n => n.positionLocked))
  const distribute = action === 'spaceX' || action === 'spaceY'
  const positions = new Map<string, DiagramNode['position']>()
  if (boxes.length < (distribute ? 3 : 2)) return positions
  boxes.sort((a, b) => a.start - b.start)
  const start = boxes[0].start
  const end = Math.max(...boxes.map(box => box.end))
  const occupied = boxes.reduce((sum, box) => sum + box.end - box.start, 0)
  const gap = Math.max(0, (end - start - occupied) / (boxes.length - 1))
  let cursor = start
  for (const box of boxes) {
    const width = box.end - box.start
    const target = distribute ? (box === boxes.at(-1) && end - start >= occupied ? end - width : cursor)
      : action === 'left' || action === 'top' ? start
      : action === 'right' || action === 'bottom' ? end - width
      : (start + end - width) / 2
    cursor += width + gap
    for (const { id, position } of box.members) {
      positions.set(id, { ...position, [axis]: position[axis] + (target - box.start) })
    }
  }
  return positions
}
