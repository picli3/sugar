import type { Diagram } from './types'

type Key = Pick<KeyboardEvent, 'key' | 'altKey' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'isComposing' | 'defaultPrevented'>

export function editorCommand(event: Key) {
  if (event.defaultPrevented || event.isComposing) return null
  if (event.altKey) {
    if (event.ctrlKey || event.metaKey) return null
    switch (event.key) {
      case 'ArrowLeft': return event.shiftKey ? 'centerX' : 'left'
      case 'ArrowRight': return event.shiftKey ? 'centerX' : 'right'
      case 'ArrowUp': return event.shiftKey ? 'centerY' : 'top'
      case 'ArrowDown': return event.shiftKey ? 'centerY' : 'bottom'
      default: return null
    }
  }
  if (event.key === '?' && !event.ctrlKey && !event.metaKey) return 'help'
  const key = event.key.toLowerCase()
  if (!event.ctrlKey && !event.metaKey) {
    if (event.shiftKey) {
      switch (key) {
        case 'f': return 'fitSelection'
        case 'h': return 'spaceX'
        case 'v': return 'spaceY'
        default: return null
      }
    }
    switch (key) {
      case 'l': return 'lock'
      case 'f': return 'fit'
      case 'b': return 'blocks'
      case 'p': return 'properties'
      case 'y': return 'yaml'
      case 'h': return 'history'
      case 'i': return 'ai'
      case ' ': return 'pan'
      default: return null
    }
  }
  if (event.ctrlKey && event.metaKey) return null
  if (key === '+' || key === '=') return 'zoomIn'
  if (key === 'g') return event.shiftKey ? 'ungroup' : 'group'
  if (event.shiftKey) return key === 'z' ? 'redo' : null
  switch (key) {
    case '-': return 'zoomOut'
    case '0': return 'actualSize'
    case ',': return 'settings'
    case 'k': return 'search'
    case 'z': return 'undo'
    case 'c': return 'copy'
    case 'x': return 'cut'
    case 'v': return 'paste'
    case 'a': return 'all'
    case 's': return 'save'
    default: return null
  }
}

// Keep transient editor history bounded even for diagrams with embedded assets.
export function createDiagramHistory(limit = 60, maxCharacters = 12_000_000) {
  let entries: string[] = []
  let index = -1
  let group: object | undefined
  return {
    reset() {
      entries = []
      index = -1
      group = undefined
    },
    record(doc: Diagram, gesture?: object) {
      const snapshot = JSON.stringify(doc)
      if (entries[index] === snapshot) return
      entries.length = index + 1
      if (gesture && gesture === group && index > 0) entries[index] = snapshot
      else entries[++index] = snapshot
      group = gesture
      let size = entries.reduce((sum, item) => sum + item.length, 0)
      while (index > 0 && (index > limit || size > maxCharacters)) {
        size -= entries.shift()!.length
        index--
      }
    },
    step(direction: -1 | 1): Diagram | undefined {
      const next = index + direction
      if (!entries[next]) return
      group = undefined
      index = next
      return JSON.parse(entries[index])
    },
  }
}

export type DiagramFragment = Pick<Diagram, 'nodes' | 'edges'>

export function copyFragment(doc: Diagram, ids: Set<string>): DiagramFragment {
  return JSON.parse(JSON.stringify({
    nodes: doc.nodes.filter(node => ids.has(node.id)),
    edges: doc.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)),
  }))
}

export function pasteFragment(doc: Diagram, source: DiagramFragment): DiagramFragment {
  const copy: DiagramFragment = structuredClone(source)
  const ids = new Map(copy.nodes.map(node => [node.id, crypto.randomUUID()]))
  const groups = new Map<string, string>()
  const occupied = new Set(doc.nodes.map(({ position: p }) => p.x + ',' + p.y))
  let offset = 40
  while (offset <= 40 * doc.nodes.length && copy.nodes.some(({ position: p }) =>
    occupied.has((p.x + offset) + ',' + (p.y + offset)))) offset += 40
  for (const node of copy.nodes) {
    node.id = ids.get(node.id)!
    if (node.groupId) {
      if (!groups.has(node.groupId)) groups.set(node.groupId, crypto.randomUUID())
      node.groupId = groups.get(node.groupId)
    }
    node.position.x += offset
    node.position.y += offset
  }
  for (const edge of copy.edges) {
    edge.id = crypto.randomUUID()
    edge.source = ids.get(edge.source)!
    edge.target = ids.get(edge.target)!
    if (edge.route) {
      edge.route.x += offset
      edge.route.y += offset
      if (edge.route.targetX !== undefined) edge.route.targetX += offset
    }
  }
  return copy
}
