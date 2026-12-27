import type { Annotation, Diagram, DiagramNode } from './types'

// Public identity of someone who created a text. `tag` tells apart people without a public name.
export type TextAuthor = { name: string | null; avatar: string | null; tag: string }
export type TextSignature = { label: string; name: string | null; image: string | null }

// Undefined when the text has no known author or this viewer did not receive author data.
export function textSignature(annotation: Annotation | undefined, people: Record<string, TextAuthor>, member: string): TextSignature | undefined {
  if (annotation?.kind !== 'text' || !annotation.author || !Object.hasOwn(people, annotation.author)) return
  const { name, avatar, tag } = people[annotation.author]
  return { label: name || `${member} ${tag}`, name, image: avatar }
}

// Up to two initials from the public name; empty when it has no letters or digits.
export function authorInitials(name: string | null | undefined) {
  const words = (name || '').split(/\s+/).map(word => word.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean) as string[]
  return (words.length > 1 ? words[0] + words[words.length - 1] : words[0] || '').toLocaleUpperCase()
}

// A copy is a new text by whoever makes it. The server verifies this claim when saving.
export function claimTexts(nodes: DiagramNode[], userId: string) {
  for (const { annotation } of nodes) if (annotation?.kind === 'text') annotation.author = userId
  return nodes
}

// Adopts the authors the server stored. Returns whether anything differed from the local copy.
export function applyTextAuthors(nodes: DiagramNode[], authors: Record<string, string | null> = {}) {
  let changed = false
  for (const { id, annotation } of nodes) {
    if (annotation?.kind !== 'text' || !Object.hasOwn(authors, id) || (annotation.author ?? null) === authors[id]) continue
    changed = true
    if (authors[id]) annotation.author = authors[id]
    else delete annotation.author
  }
  return changed
}

// Downloaded files can leave the project team, so they carry the text but not who wrote it.
export function withoutTextAuthors(doc: Diagram): Diagram {
  return { ...doc, nodes: doc.nodes.map(node => {
    if (node.annotation?.kind !== 'text' || !('author' in node.annotation)) return node
    const { author: _author, ...annotation } = node.annotation
    return { ...node, annotation }
  }) }
}
