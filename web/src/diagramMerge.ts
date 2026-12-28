// Three-way merge of project documents (#100). It works on the Sugar model: nodes, connections and ports
// are matched by ID, never by YAML line or array position. It is pure and deterministic: swapping both
// sides gives the same clean document and the same conflicts with their sides swapped.
import { parseHardwareYaml } from './hardwareYaml'
import { resolveVoltages } from './voltageGraph.js'
import type { Diagram } from './types'

// field: both sides changed a value. delete: one side removed what the other changed. add: both sides
// added the same ID with different content. reference: one side removed what the other now uses.
// order: both sides reordered a list. electrical: a voltage problem that neither side had on its own.
// port: a connection that the ports of the result don't allow (only reported while resolving, #101).
export type ConflictKind = 'field' | 'delete' | 'add' | 'reference' | 'order' | 'electrical' | 'port'
export type MergeConflict = {
  kind: ConflictKind
  // IDs and property names, for example ['nodes', nodeId, 'block', 'ports', portId, 'voltage'].
  path: string[]
  // Properties that only make sense together. The values are then objects with those properties.
  fields?: string[]
  // Name of the affected block, port or connection. Empty for the project itself.
  label: string
  // A missing key means the value does not exist on that side, which is different from null.
  base?: unknown; local?: unknown; remote?: unknown
  usedBy?: string[][]
  status?: string
}
// With conflicts, the document is only a proposal: it keeps the server value (or the surviving one) of
// each conflict, so it never loses data, but it must not be applied or saved without a decision.
export type MergeResult = { document: Diagram; conflicts: MergeConflict[] }
export type Side = 'local' | 'remote'
export type Collision = Omit<MergeConflict, 'label'>
// The decision for a conflict, or undefined while it is pending (#101).
export type Choose = (conflict: Collision) => Side | undefined

type Fields = Record<string, unknown>
type Item = Fields & { id: string }
type Shape = {
  atomic?: boolean // One decision for the whole value.
  list?: Shape // Items with an ID.
  names?: boolean // Distinct strings, which act as their own ID.
  groups?: string[][]
  keys?: Record<string, Shape>
}
type Context = { conflicts: Collision[]; needed: Map<string, string[][]>; choose?: Choose }

const atomic: Shape = { atomic: true }
const port: Shape = {
  // A fixed value and its reference exclude each other.
  groups: [['voltage', 'voltageFrom'], ['logicVoltage', 'logicVoltageFrom']],
  keys: { voltageRange: atomic, electrical: atomic, compatibleWith: { names: true } },
}
const node: Shape = {
  groups: [['libraryId', 'libraryVersion']],
  keys: {
    position: atomic,
    visibleProperties: { names: true },
    annotation: { groups: [['width', 'height']] },
    block: { groups: [['category', 'subcategory']], keys: { ports: { list: port } } },
  },
}
const edge: Shape = { groups: [['source', 'sourcePort', 'target', 'targetPort']], keys: { route: atomic } }
const project: Shape = { keys: { nodes: { list: node }, edges: { list: edge } } }

const absent = Symbol('absent')
const isMap = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const read = (value: Fields, key: string): unknown => Object.hasOwn(value, key) ? value[key] : absent
export const pathKey = (path: string[]) => JSON.stringify(path)

// Order matters in lists and not in the properties of a map.
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => sameContent(value, b[index]))
  if (!isMap(a) || !isMap(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameContent(a[key], b[key]))
}

function report(context: Context, kind: ConflictKind, path: string[], values: { base: unknown; local: unknown; remote: unknown }, extra: Partial<Collision> = {}): Side | undefined {
  const present = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== absent))
  const conflict: Collision = { kind, path, ...present, ...extra }
  context.conflicts.push(conflict)
  return context.choose?.(conflict)
}

function decide(context: Context, base: unknown, local: unknown, remote: unknown, path: string[], fields?: string[]): unknown {
  if (sameContent(local, remote) || sameContent(base, local)) return remote
  if (sameContent(base, remote)) return local
  const side = report(context, base !== absent && (local === absent || remote === absent) ? 'delete' : 'field', path,
    { base, local, remote }, fields ? { fields } : {})
  if (side) return side === 'local' ? local : remote
  return remote === absent ? local : remote
}

// Shared entries follow the side that reordered them. Entries of only one side stay after the shared
// entry that precedes them there; two runs at the same place are sorted by ID to stay deterministic.
function mergeOrder(base: string[], local: string[], remote: string[], kept: { has: (id: string) => boolean }, prefer?: Side) {
  const inLocal = new Set(local), inRemote = new Set(remote), inBase = new Set(base)
  const shared = (ids: string[]) => ids.filter(id => kept.has(id) && inLocal.has(id) && inRemote.has(id))
  const before = shared(base), ours = shared(local), theirs = shared(remote)
  let spine = theirs, clash = false
  if (!sameContent(ours, theirs)) {
    const moved = (ids: string[]) => !sameContent(ids.filter(id => inBase.has(id)), before)
    const movedHere = moved(ours), movedThere = moved(theirs)
    clash = movedHere === movedThere
    const first = prefer ? prefer === 'local' : JSON.stringify(ours) < JSON.stringify(theirs)
    if (clash ? first : movedHere) spine = ours
  }
  const anchors = new Set(spine), runs = new Map<string | null, string[][]>()
  for (const ids of [local, remote]) {
    let run: string[] | undefined, anchor: string | null = null
    for (const id of ids) {
      if (!kept.has(id)) continue
      if (anchors.has(id)) { anchor = id; run = undefined; continue }
      if (!run) runs.set(anchor, [...(runs.get(anchor) || []), run = []])
      run.push(id)
    }
  }
  const order: string[] = []
  for (const anchor of [null, ...spine]) {
    if (anchor !== null) order.push(anchor)
    for (const run of (runs.get(anchor) || []).sort((a, b) => a[0] < b[0] ? -1 : 1)) order.push(...run)
  }
  return { order, clash, ours, theirs, before }
}

function mergeMap(context: Context, base: Fields, local: Fields, remote: Fields, shape: Shape, path: string[]): Fields {
  const merged = new Map<string, unknown>(), done = new Set<string>()
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    if (done.has(key)) continue
    const group = shape.groups?.find(names => names.includes(key))
      ?.filter(name => [base, local, remote].some(side => Object.hasOwn(side, name)))
    if (group && group.length > 1) {
      for (const name of group) done.add(name)
      const pick = (side: Fields) => {
        const found = group.filter(name => Object.hasOwn(side, name)).map(name => [name, side[name]])
        return found.length ? Object.fromEntries(found) : absent
      }
      const value = decide(context, pick(base), pick(local), pick(remote), path, group)
      if (isMap(value)) for (const [name, entry] of Object.entries(value)) merged.set(name, entry)
      continue
    }
    const value = mergeValue(context, read(base, key), read(local, key), read(remote, key), shape.keys?.[key] || {}, [...path, key])
    if (value !== absent) merged.set(key, value)
  }
  const { order } = mergeOrder(Object.keys(base), Object.keys(local), Object.keys(remote), merged)
  // fromEntries defines own properties, so a "__proto__" key stays plain data.
  return Object.fromEntries(order.map(key => [key, merged.get(key)]))
}

function mergeItems(context: Context, base: Item[], local: Item[], remote: Item[], shape: Shape, path: string[]): Item[] {
  const byId = (items: Item[]) => new Map(items.map(item => [item.id, item]))
  const before = byId(base), ours = byId(local), theirs = byId(remote), merged = new Map<string, Item>()
  for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
    const old = before.get(id), mine = ours.get(id), other = theirs.get(id), itemPath = [...path, id]
    if (mine && other) {
      if (old) { merged.set(id, mergeMap(context, old, mine, other, shape, itemPath) as Item); continue }
      // Two different blocks or ports are never blended into one. The same wire can still take the
      // route that only one side adjusted.
      const trial: Context = { conflicts: [], needed: context.needed }
      const both = shape === edge ? mergeMap(trial, {}, mine, other, shape, itemPath) as Item : other
      const compatible = shape === edge ? !trial.conflicts.length : sameContent(mine, other)
      const side = compatible ? undefined : report(context, 'add', itemPath, { base: absent, local: mine, remote: other })
      merged.set(id, compatible ? both : side === 'local' ? mine : other)
      continue
    }
    const left = (mine || other)!
    if (old) {
      const usedBy = context.needed.get(pathKey(itemPath)), changed = !sameContent(old, left)
      if (!changed && !usedBy) continue
      const side = report(context, changed ? 'delete' : 'reference', itemPath, { base: old, local: mine ?? absent, remote: other ?? absent }, usedBy ? { usedBy } : {})
      if (side === (mine ? 'remote' : 'local')) continue
    }
    merged.set(id, left)
  }
  const ids = (items: Item[]) => items.map(item => item.id)
  let result = mergeOrder(ids(base), ids(local), ids(remote), merged)
  if (result.clash) {
    const side = report(context, 'order', path, { base: result.before, local: result.ours, remote: result.theirs })
    if (side) result = mergeOrder(ids(base), ids(local), ids(remote), merged, side)
  }
  return result.order.map(id => merged.get(id)!)
}

function mergeNames(base: string[], local: string[], remote: string[]): string[] {
  const before = new Set(base), ours = new Set(local), theirs = new Set(remote)
  const kept = new Set([...ours, ...theirs].filter(name => (ours.has(name) && theirs.has(name)) || !before.has(name)))
  return mergeOrder([...before], [...ours], [...theirs], kept).order
}

function mergeValue(context: Context, base: unknown, local: unknown, remote: unknown, shape: Shape, path: string[]): unknown {
  if (shape.list && Array.isArray(local) && Array.isArray(remote)) {
    return mergeItems(context, Array.isArray(base) ? base : [], local, remote, shape.list, path)
  }
  const names = (value: unknown): value is string[] | typeof absent => value === absent || (Array.isArray(value) && value.every(name => typeof name === 'string'))
  if (shape.names && names(base) && names(local) && names(remote)) {
    const list = (value: string[] | typeof absent) => value === absent ? [] : value
    const merged = mergeNames(list(base), list(local), list(remote))
    return merged.length || (local !== absent && remote !== absent) ? merged : absent
  }
  if (!shape.atomic && isMap(local) && isMap(remote)) return mergeMap(context, isMap(base) ? base : {}, local, remote, shape, path)
  return decide(context, base, local, remote, path)
}

export const portPath = (nodeId: string, portId: string) => ['nodes', nodeId, 'block', 'ports', portId]
// Pairs of [missing block or port, connection or port that needs it].
export function* missingReferences(doc: Diagram): Generator<[string[], string[]]> {
  const ports = new Map(doc.nodes.map(item => [item.id, new Set(item.block.ports.map(entry => entry.id))]))
  for (const item of doc.edges) for (const [nodeId, portId] of [[item.source, item.sourcePort], [item.target, item.targetPort]]) {
    if (!ports.has(nodeId)) yield [['nodes', nodeId], ['edges', item.id]]
    else if (!ports.get(nodeId)!.has(portId)) yield [portPath(nodeId, portId), ['edges', item.id]]
  }
  for (const item of doc.nodes) for (const entry of item.block.ports) {
    for (const reference of [entry.voltageFrom, entry.logicVoltageFrom, entry.electrical?.pullUpFrom]) {
      if (reference && !ports.get(item.id)!.has(reference)) yield [portPath(item.id, reference), portPath(item.id, entry.id)]
    }
  }
}

const smaller = (a: string, b: string) => a < b ? a : b
// The same blocks grouped at the same time receive two random group IDs for one intention.
function alignGroups(base: Diagram, local: Diagram, remote: Diagram): [Diagram, Diagram] {
  const groups = (doc: Diagram) => {
    const members = new Map<string, string[]>()
    for (const { id, groupId } of doc.nodes) if (groupId) members.set(groupId, [...(members.get(groupId) || []), id])
    return members
  }
  const known = groups(base), ours = groups(local), theirs = groups(remote)
  const names = new Map<string, string>(), found = new Map<string, string>()
  for (const [id, members] of theirs) if (!known.has(id) && !ours.has(id)) found.set(JSON.stringify(members.sort()), id)
  for (const [id, members] of ours) {
    const twin = known.has(id) || theirs.has(id) ? undefined : found.get(JSON.stringify(members.sort()))
    if (twin) for (const name of [id, twin]) names.set(name, smaller(id, twin))
  }
  const rename = (doc: Diagram): Diagram => names.size
    ? { ...doc, nodes: doc.nodes.map(item => item.groupId && names.has(item.groupId) ? { ...item, groupId: names.get(item.groupId)! } : item) } : doc
  return [rename(local), rename(remote)]
}
// Two people who draw the same wire want one connection, not two parallel ones.
function alignConnections(base: Diagram, local: Diagram, remote: Diagram): [Diagram, Diagram] {
  const ids = (doc: Diagram) => new Set(doc.edges.map(item => item.id))
  const known = ids(base), ours = ids(local), theirs = ids(remote)
  const ends = (item: Diagram['edges'][number]) => JSON.stringify([item.source, item.sourcePort, item.target, item.targetPort])
  const names = new Map<string, string>(), found = new Map<string, string[]>()
  for (const item of remote.edges) if (!known.has(item.id) && !ours.has(item.id)) found.set(ends(item), [...(found.get(ends(item)) || []), item.id])
  for (const item of local.edges) {
    const twin = known.has(item.id) || theirs.has(item.id) ? undefined : found.get(ends(item))?.shift()
    if (twin) for (const name of [item.id, twin]) names.set(name, smaller(item.id, twin))
  }
  const rename = (doc: Diagram): Diagram => names.size
    ? { ...doc, edges: doc.edges.map(item => names.has(item.id) ? { ...item, id: names.get(item.id)! } : item) } : doc
  return [rename(local), rename(remote)]
}

// The server decides the author of each text on every save, so a difference there is never an edit.
function withoutAuthors(doc: Diagram): [Diagram, Map<string, string | undefined>] {
  const authors = new Map<string, string | undefined>()
  const nodes = doc.nodes.map(item => {
    if (item.annotation?.kind !== 'text') return item
    const { author, ...annotation } = item.annotation
    authors.set(item.id, author)
    return { ...item, annotation }
  })
  return [{ ...doc, nodes }, authors]
}

// Each side can be valid on its own and still break a wire together, for example a new 3.3 V connection
// and a supply changed to 5 V. Problems a side already had were accepted there and stay as they are.
const electricalProblems = (doc: Diagram) => new Map([...resolveVoltages(doc).edges]
  .filter(([, { status, nominal }]) => !['resolved', 'unknown'].includes(status) && (status !== 'unverified' || nominal === 'mismatch'))
  .map(([id, { status }]) => [id, status as string]))
export function electricalConflicts(document: Diagram, local: Diagram, remote: Diagram): Collision[] {
  const found = electricalProblems(document)
  if (!found.size) return []
  const ours = electricalProblems(local), theirs = electricalProblems(remote)
  return [...found].filter(([id, status]) => ours.get(id) !== status && theirs.get(id) !== status)
    .map(([id, status]) => ({ kind: 'electrical', path: ['edges', id], status }))
}

export function labelOf(path: string[], docs: Diagram[]): string {
  const find = (id: string) => docs.flatMap(doc => doc.nodes.filter(item => item.id === id))
  const nodeName = (id: string) => find(id)[0]?.block.name || id
  if (path[0] === 'nodes' && path[1]) {
    const portId = path[3] === 'ports' ? path[4] : undefined
    const label = portId && (find(path[1]).flatMap(item => item.block.ports).find(entry => entry.id === portId)?.label || portId)
    return nodeName(path[1]) + (label ? ' · ' + label : '')
  }
  const wire = path[0] === 'edges' && docs.flatMap(doc => doc.edges).find(item => item.id === path[1])
  return wire ? nodeName(wire.source) + ' → ' + nodeName(wire.target) : ''
}

export type Aligned = { base: Diagram; local: Diagram; remote: Diagram; sign: (document: Diagram) => Diagram }
// The three documents ready to compare. `sign` returns a copy of the result with its text authors.
export function alignDiagrams(base: Diagram, local: Diagram, remote: Diagram): Aligned {
  const [before] = withoutAuthors(base)
  const [mine, claimed] = withoutAuthors(local), [other, verified] = withoutAuthors(remote)
  let [ours, theirs] = alignGroups(before, mine, other)
  ;[ours, theirs] = alignConnections(before, ours, theirs)
  const sign = (document: Diagram): Diagram => structuredClone({ ...document, nodes: document.nodes.map(item => {
    if (item.annotation?.kind !== 'text') return item
    const author = verified.has(item.id) ? verified.get(item.id) : claimed.get(item.id)
    return author === undefined ? item : { ...item, annotation: { ...item.annotation, author } }
  }) })
  return { base: before, local: ours, remote: theirs, sign }
}

export function mergeAligned({ base, local, remote }: Aligned, choose?: Choose): { document: Diagram; conflicts: Collision[] } {
  // A deleted block or port that the result still uses must be kept and decided. Each pass can only
  // discover elements that exist on one side, so this ends when nothing new is missing.
  const needed: Context['needed'] = new Map()
  let context: Context, document: Diagram
  for (;;) {
    context = { conflicts: [], needed, choose }
    document = mergeMap(context, base as unknown as Fields, local as unknown as Fields, remote as unknown as Fields, project, []) as unknown as Diagram
    const missing = new Map<string, string[][]>()
    for (const [path, user] of missingReferences(document)) {
      const key = pathKey(path)
      if (!needed.has(key)) missing.set(key, [...(missing.get(key) || []), user])
    }
    if (!missing.size) break
    for (const [key, users] of missing) needed.set(key, users)
  }

  return { document, conflicts: context.conflicts }
}

export function mergeDiagrams(base: Diagram, local: Diagram, remote: Diagram): MergeResult {
  const sides = alignDiagrams(base, local, remote)
  const { document, conflicts } = mergeAligned(sides)
  const found = conflicts.length ? conflicts : electricalConflicts(document, sides.local, sides.remote)
  const docs = [sides.base, sides.remote, sides.local]
  return { document: sides.sign(document), conflicts: found.map(conflict => ({ ...conflict, label: labelOf(conflict.path, docs) })) }
}

// Reads what the merge needs to be able to trust. Everything else is validated by the server.
export function readDiagram(yaml: string): Diagram {
  const doc: unknown = parseHardwareYaml(yaml)
  const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
  const items = (value: unknown): value is Item[] => Array.isArray(value) && value.every(item => isMap(item) && text(item.id)) &&
    new Set(value.map(item => item.id)).size === value.length
  const valid = isMap(doc) && text(doc.name) && items(doc.nodes) && items(doc.edges) &&
    doc.nodes.every(item => isMap(item.position) && isMap(item.block) && text(item.block.name) && items(item.block.ports) &&
      item.block.ports.every(entry => text(entry.protocol) && text(entry.direction))) &&
    doc.edges.every(item => ['source', 'sourcePort', 'target', 'targetPort'].every(key => text(item[key])))
  if (!valid) throw new Error('Invalid project document')
  return doc as unknown as Diagram
}
