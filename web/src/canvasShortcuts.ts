import type { DiagramNode } from './types'

type Key = Pick<KeyboardEvent, 'key' | 'altKey' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'isComposing' | 'defaultPrevented'>

export function canvasShortcut(event: Key, selection: 'node' | 'edge' | null) {
  if (!selection || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return null
  if (event.ctrlKey || event.metaKey) {
    return selection === 'node' && event.ctrlKey !== event.metaKey && event.key.toLowerCase() === 'd' ? 'duplicate' : null
  }
  return event.key === 'Delete' || event.key === 'Backspace' ? 'remove' : null
}

export function copyDiagramNode(source: DiagramNode, nodes: DiagramNode[]): DiagramNode {
  // Saved diagram data is JSON-compatible. Copy nested Vue proxies without sharing ports or properties.
  const copy: DiagramNode = JSON.parse(JSON.stringify(source))
  copy.id = crypto.randomUUID()
  delete copy.groupId
  const occupied = new Set(nodes.map(node => node.position.x + ',' + node.position.y))
  for (let step = 1; step <= nodes.length + 1; step++) {
    copy.position.x = source.position.x + step * 40
    copy.position.y = source.position.y + step * 40
    if (!occupied.has(copy.position.x + ',' + copy.position.y)) break
  }
  return copy
}
