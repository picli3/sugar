import crypto from 'node:crypto'
import YAML from 'yaml'
import { parseYaml, stringify } from '../model.js'

// Text annotations keep who created them in `annotation.author` (an account ID). The document
// is client input, so the value it carries is only a claim: the server decides it on every save.
const isText = node => node?.annotation?.kind === 'text'
const authorOf = node => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(node.annotation.author) ? node.annotation.author : null
export const textAuthors = doc => new Map((Array.isArray(doc?.nodes) ? doc.nodes : []).filter(isText).map(node => [node.id, authorOf(node)]))

// Rewrites only the affected values so comments and formatting in hand-written YAML survive.
function setAuthors(yaml, changes, doc = changes.size ? YAML.parseDocument(yaml) : null) {
  if (!changes.size) return yaml
  let shared = false
  YAML.visit(doc, { Alias() { shared = true; return YAML.visit.BREAK } })
  if (shared) {
    // An aliased annotation belongs to several nodes; give each changed node its own copy.
    const value = doc.toJS({ maxAliasCount: 100 })
    value.nodes = value.nodes.map((node, index) => {
      if (!changes.has(index)) return node
      const { author: _claimed, ...annotation } = node.annotation, author = changes.get(index)
      return { ...node, annotation: author ? { ...annotation, author } : annotation }
    })
    return stringify(value)
  }
  for (const [index, author] of changes) {
    const path = ['nodes', index, 'annotation', 'author']
    if (author) doc.setIn(path, author)
    else doc.deleteIn(path)
  }
  return doc.toString({ lineWidth: 0 })
}

/**
 * Returns the YAML to store, with verified authors.
 * - A text already in `previous` keeps its author (or stays unsigned), whatever the YAML claims.
 * - A new text belongs to the session user. When it is not claimed as theirs it may be an undone
 *   deletion, so `recover(ids)` looks the node up in the revisions the server already verified.
 */
export async function verifyTextAuthors({ yaml, project, previous, userId, recover }) {
  const known = previous ? textAuthors(parseYaml(previous)) : new Map()
  const wanted = new Map(), unknown = []
  project.nodes.forEach((node, index) => {
    if (!node.annotation) return
    if (!isText(node)) wanted.set(index, null)
    else if (known.has(node.id)) wanted.set(index, known.get(node.id))
    else {
      wanted.set(index, userId)
      if (node.annotation.author !== userId) unknown.push(index)
    }
  })
  if (unknown.length && recover) {
    const found = await recover(unknown.map(index => project.nodes[index].id))
    for (const index of unknown) if (found.has(project.nodes[index].id)) wanted.set(index, found.get(project.nodes[index].id))
  }
  const changes = new Map([...wanted].filter(([index, author]) => {
    const { annotation } = project.nodes[index]
    return author ? annotation.author !== author : 'author' in annotation
  }))
  return { yaml: setAuthors(yaml, changes), authors: new Map([...wanted].filter(([index]) => isText(project.nodes[index])).map(([index, author]) => [project.nodes[index].id, author])) }
}

// Bounded walk through recent history. One matching revision usually resolves every node of an undo.
export async function recoverTextAuthors(ids, findRevision) {
  const pending = new Set(ids), found = new Map()
  for (let attempts = 0; pending.size && attempts < 10; attempts++) {
    const [id] = pending, saved = await findRevision(id)
    pending.delete(id)
    if (!saved) continue
    const authors = textAuthors(parseYaml(saved.yaml))
    for (const candidate of [id, ...pending]) if (authors.has(candidate)) {
      found.set(candidate, authors.get(candidate))
      pending.delete(candidate)
    }
  }
  return found
}

// Author IDs never leave the project team: public pages, links, exports and GitHub get this copy.
export function withoutTextAuthors(yaml) {
  if (typeof yaml !== 'string' || !yaml.includes('author')) return yaml
  const doc = YAML.parseDocument(yaml), value = doc.toJS({ maxAliasCount: 100 }), changes = new Map()
  value?.nodes?.forEach?.((node, index) => { if (node?.annotation && 'author' in node.annotation) changes.set(index, null) })
  return setAuthors(yaml, changes, doc)
}

// What the team sees for each author. A closed account keeps a stable tag but no name or photo.
export function authorProfiles(rows, projectId) {
  return Object.fromEntries(rows.map(({ id, display_name, closed, avatar }) => [id, {
    name: closed ? null : display_name || null,
    avatar: closed ? null : avatar || null,
    // Tells unnamed collaborators apart within one project and cannot be matched across projects.
    tag: crypto.createHash('sha256').update(projectId + ':' + id).digest('hex').slice(0, 5).toUpperCase(),
  }]))
}
