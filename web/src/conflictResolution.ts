// Resolves the differences that could not be combined on their own (#101). Everything else keeps the
// combination of #100. Nothing here writes: `finishResolution` sends one save, and only with every
// difference decided, no broken references and the server still at the revision that was compared.
import YAML from 'yaml'
import { alignDiagrams, electricalConflicts, labelOf, mergeAligned, missingReferences, pathKey, portPath, readDiagram, sameContent,
  type Aligned, type Collision, type MergeConflict, type Side } from './diagramMerge'
import { rejected, statusOf, type Rejected, type Remote, type Sources } from './revisionMerge'
import { resolveVoltages, type PortReading } from './voltageGraph.js'
import type { Diagram, DiagramEdge, Port } from './types'

// A decision is stored under the exact content it was taken for: the original, both versions and what
// depends on them. When any of that changes, the key changes too and the difference is pending again.
export type Decisions = Record<string, Side>
export type ConflictGroup = 'project' | 'block' | 'connection' | 'annotation'
export type Target = { node: string; port?: string } | { edge: string }
export type WireState = { wires: string[]; ports: { label: string; port: Port; reading?: PortReading }[] }
type Involved = { wires: string[]; ports: [string, string][] }
export type ConflictItem = MergeConflict & {
  key: string
  choice?: Side
  group: ConflictGroup
  // Where it is on the board. Missing when the element doesn't exist in the local version.
  target?: Target
  // Connections and ports that depend on the block or port in question.
  affected: string[]
  // Only for wire problems: the elements that take the chosen version, and how each version has them.
  involved?: Involved
  versions?: { base: WireState; local: WireState; remote: WireState }
}
export type Issue = { kind: 'reference' | 'electrical' | 'port'; path: string[]; label: string; status?: string; missing?: string }
export type Change = { side: Side; kind: 'added' | 'removed' | 'changed'; path: string[]; label: string }
export type Resolved = { document: Diagram; items: ConflictItem[]; pending: number; issues: Issue[]; automatic: Change[]; ready: boolean }

type Fields = Record<string, unknown>
const isMap = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const samePath = (a: string[], b: string[]) => pathKey(a) === pathKey(b)
const startsWith = (path: string[], prefix: string[]) => prefix.every((name, index) => path[index] === name)
const isPort = (path: string[]) => path.length === 5 && path[2] === 'block' && path[3] === 'ports'
// The conflict is about a whole block, connection or port, not about some of its properties.
const isElement = ({ kind, path, fields }: Collision) => !fields && kind !== 'order' &&
  ((path.length === 2 && ['nodes', 'edges'].includes(path[0])) || (path[0] === 'nodes' && isPort(path)))
const touches = (wire: DiagramEdge, node: string, port?: string) =>
  (wire.source === node && (port === undefined || wire.sourcePort === port)) || (wire.target === node && (port === undefined || wire.targetPort === port))
const findPort = (doc: Diagram, node: string, port: string) => doc.nodes.find(item => item.id === node)?.block.ports.find(item => item.id === port)
const references = (port: Port) => [port.voltageFrom, port.logicVoltageFrom, port.electrical?.pullUpFrom].filter((id): id is string => !!id)
const connected = (doc: Diagram, wire: DiagramEdge) => !!findPort(doc, wire.source, wire.sourcePort) && !!findPort(doc, wire.target, wire.targetPort)

const endpoints = ['source', 'sourcePort', 'target', 'targetPort']
const voltageGroups = [['voltage', 'voltageFrom'], ['logicVoltage', 'logicVoltageFrom'], ['electrical']]
const wireFields = ['protocol', 'direction', 'compatibleWith', 'maxConnections', 'voltageRange', ...voltageGroups.flat()]
function copyFields<T extends object>(target: T, source: object, names: string[]): T {
  const copy = { ...target } as Fields
  for (const name of names) {
    if (Object.hasOwn(source, name)) copy[name] = (source as Fields)[name]
    else delete copy[name]
  }
  return copy as T
}

function dependants(doc: Diagram, node: string, port?: string) {
  const followers = port === undefined ? [] : (doc.nodes.find(item => item.id === node)?.block.ports || []).filter(item => references(item).includes(port))
  return { wires: doc.edges.filter(wire => touches(wire, node, port)), followers }
}
function keyOf(conflict: Collision, sides: Aligned) {
  const { path, fields, base, local, remote } = conflict
  const needs = isElement(conflict) && path[0] === 'nodes' ? [sides.local, sides.remote].map(doc => dependants(doc, path[1], path[4])) : undefined
  return JSON.stringify({ path, fields, base, local, remote, needs })
}

// Deleting a block also deleted its connections, so keeping the block brings back the untouched ones.
function restoreWires(document: Diagram, sides: Aligned, items: ConflictItem[]): Diagram {
  const edges = [...document.edges]
  for (const item of items) {
    if (!isElement(item) || item.path[0] !== 'nodes' || !['delete', 'reference'].includes(item.kind)) continue
    const keeper: Side = 'local' in item ? 'local' : 'remote', other: Side = keeper === 'local' ? 'remote' : 'local'
    if (item.choice !== keeper) continue
    for (const wire of sides.base.edges) {
      if (!touches(wire, item.path[1], item.path[4]) || edges.some(edge => edge.id === wire.id)) continue
      const kept = sides[keeper].edges.find(edge => edge.id === wire.id)
      if (kept && sameContent(kept, wire) && !sides[other].edges.some(edge => edge.id === wire.id) && connected(document, kept)) edges.push(kept)
    }
  }
  return { ...document, edges }
}

// What used a deleted block or port takes the version of whoever deleted it: there the connection was
// also deleted, or goes somewhere else. An explicit decision for the other version is never undone.
function followDeletions(document: Diagram, sides: Aligned, items: ConflictItem[]): Diagram {
  const done = new Set<string>()
  for (;;) {
    const found = [...missingReferences(document)].find(([, user]) => !done.has(pathKey(user)))
    if (!found) return document
    const [missing, user] = found
    done.add(pathKey(user))
    const exists = (doc: Diagram) => isPort(missing) ? !!findPort(doc, missing[1], missing[4]) : doc.nodes.some(item => item.id === missing[1])
    const side: Side = exists(sides.local) ? 'remote' : 'local'
    if (items.some(({ kind, path, choice }) => choice && choice !== side && kind !== 'order' &&
      (startsWith(user, path) || samePath(path, [...user, 'electrical'])))) continue
    const source = sides[side]
    if (user[0] === 'edges') {
      const own = source.edges.find(edge => edge.id === user[1])
      document = { ...document, edges: document.edges.flatMap(edge => edge.id !== user[1] ? [edge] : own ? [own] : []) }
      continue
    }
    const own = findPort(source, user[1], user[4]), gone = missing[4]
    if (!own) continue
    document = mapPort(document, user[1], user[4], port => copyFields(port, own, [
      ...(port.voltageFrom === gone ? voltageGroups[0] : []),
      ...(port.logicVoltageFrom === gone ? voltageGroups[1] : []),
      ...(port.electrical?.pullUpFrom === gone ? voltageGroups[2] : []),
    ]))
  }
}
const mapPort = (doc: Diagram, node: string, id: string, change: (port: Port) => Port): Diagram => ({ ...doc, nodes: doc.nodes.map(item =>
  item.id === node ? { ...item, block: { ...item.block, ports: item.block.ports.map(port => port.id === id ? change(port) : port) } } : item) })

// Rules of a connection that the server also enforces, to offer a decision instead of only its message.
function portProblems(doc: Diagram): Map<string, Collision> {
  const found = new Map<string, Collision>(), uses = new Map<string, { path: string[]; port: Port; count: number }>()
  const add = (path: string[], status: string) => found.set(pathKey([...path, status]), { kind: 'port', path, status })
  const accepts = (a: Port, b: Port) => [a.protocol, ...(a.compatibleWith || [])].some(name => name.trim() === b.protocol.trim())
  for (const wire of doc.edges) {
    const from = findPort(doc, wire.source, wire.sourcePort), to = findPort(doc, wire.target, wire.targetPort)
    if (!from || !to) continue
    if (!accepts(from, to) && !accepts(to, from)) add(['edges', wire.id], 'protocol')
    else if (from.direction === 'in' || to.direction === 'out') add(['edges', wire.id], 'direction')
    for (const [path, port] of [[portPath(wire.source, from.id), from], [portPath(wire.target, to.id), to]] as [string[], Port][]) {
      const use = uses.get(pathKey(path)) || { path, port, count: 0 }
      use.count++
      uses.set(pathKey(path), use)
    }
  }
  for (const { path, port, count } of uses.values()) if (port.maxConnections && count > port.maxConnections) add(path, 'limit')
  return found
}
// Only problems that neither version had. One that was already accepted is left to the server.
function wireProblems(document: Diagram, sides: Aligned): Collision[] {
  const ours = portProblems(sides.local), theirs = portProblems(sides.remote)
  const ports = [...portProblems(document)].filter(([key]) => !ours.has(key) && !theirs.has(key)).map(([, problem]) => problem)
  const reported = new Set(ports.map(problem => pathKey(problem.path)))
  return [...ports, ...electricalConflicts(document, sides.local, sides.remote).filter(problem => !reported.has(pathKey(problem.path)))]
}

// The connection, its ports and the supplies behind them. A shared bus only matters to its own checks.
function involvedIn({ kind, path, status }: Collision, docs: Diagram[]): Involved {
  const wires = new Set<string>(), ports = new Map<string, [string, string]>()
  const bus = status === 'electricalFault' || status === 'unverified'
  for (const doc of docs) {
    if (path[0] === 'nodes') {
      ports.set(pathKey([path[1], path[4]]), [path[1], path[4]])
      for (const wire of doc.edges) if (touches(wire, path[1], path[4])) wires.add(wire.id)
      continue
    }
    const wire = doc.edges.find(edge => edge.id === path[1])
    if (!wire) continue
    wires.add(wire.id)
    const queue: [string, string][] = [[wire.source, wire.sourcePort], [wire.target, wire.targetPort]], seen = new Set<string>()
    for (const [node, id] of queue) {
      const key = pathKey([node, id]), port = findPort(doc, node, id)
      if (seen.has(key) || !port) continue
      seen.add(key)
      ports.set(key, [node, id])
      if (kind === 'port') continue
      for (const reference of references(port)) queue.push([node, reference])
      for (const other of doc.edges) {
        if (other.id === wire.id || !touches(other, node, id)) continue
        const incoming = other.target === node && other.targetPort === id
        const peer: [string, string] = incoming ? [other.source, other.sourcePort] : [other.target, other.targetPort]
        const power = port.protocol.trim() === 'POWER' && findPort(doc, ...peer)?.protocol.trim() === 'POWER'
        if (power ? !incoming : !bus) continue
        wires.add(other.id)
        queue.push(peer)
      }
    }
  }
  return { wires: [...wires], ports: [...ports.values()] }
}
// The chosen version of a wire problem. Names, routes and any other property keep their combination.
function takeSide(document: Diagram, involved: Involved, source: Diagram): Diagram {
  const own = new Map(source.edges.map(edge => [edge.id, edge])), wires = new Set(involved.wires)
  let next: Diagram = { ...document, edges: document.edges.flatMap(edge => {
    const version = own.get(edge.id)
    return !wires.has(edge.id) ? [edge] : version ? [copyFields(edge, version, endpoints)] : []
  }) }
  for (const [node, id] of involved.ports) {
    const version = findPort(source, node, id)
    if (version) next = mapPort(next, node, id, port => copyFields(port, version, wireFields))
  }
  const present = new Set(document.edges.map(edge => edge.id))
  const added = involved.wires.flatMap(id => !present.has(id) && own.has(id) && connected(next, own.get(id)!) ? [own.get(id)!] : [])
  return { ...next, edges: [...next.edges, ...added] }
}
function wireVersions(problem: Collision, involved: Involved, sides: Aligned, docs: Diagram[]) {
  const versions = [sides.base, sides.local, sides.remote]
  const differs = (read: (doc: Diagram) => unknown) => !versions.every(doc => sameContent(read(doc), read(versions[0])))
  const ends = new Set(docs.flatMap(doc => doc.edges.filter(edge => edge.id === problem.path[1])
    .flatMap(edge => [pathKey([edge.source, edge.sourcePort]), pathKey([edge.target, edge.targetPort])])))
  const electrical = (port?: Port) => port && copyFields({}, port, wireFields)
  const ports = involved.ports.filter(([node, id]) => problem.path[0] === 'nodes' || ends.has(pathKey([node, id])) || differs(doc => electrical(findPort(doc, node, id))))
  const wires = involved.wires.filter(id => id === problem.path[1] || problem.path[0] === 'nodes' || differs(doc => {
    const wire = doc.edges.find(edge => edge.id === id)
    return wire && copyFields({}, wire, endpoints)
  }))
  const [base, local, remote] = versions.map((doc): WireState => {
    const graph = resolveVoltages(doc)
    return {
      wires: wires.filter(id => doc.edges.some(edge => edge.id === id)).map(id => labelOf(['edges', id], [doc])),
      ports: ports.flatMap(([node, id]) => {
        const port = findPort(doc, node, id)
        return port ? [{ label: labelOf(portPath(node, id), [doc]), port, reading: graph.port(node, id) }] : []
      }),
    }
  })
  return { base, local, remote }
}
function wireKey({ path, status }: Collision, involved: Involved, sides: Aligned) {
  const [base, local, remote] = [sides.base, sides.local, sides.remote].map(doc => [
    involved.wires.map(id => doc.edges.find(edge => edge.id === id) ?? null),
    involved.ports.map(([node, id]) => { const port = findPort(doc, node, id); return port ? copyFields({}, port, wireFields) : null }),
  ])
  return JSON.stringify({ path, status, involved, base, local, remote })
}
// A decision that already sets part of a wire can't be contradicted by another one.
function decides({ kind, path, fields }: Collision, involved: Involved) {
  if (kind === 'order') return false
  if (path[0] === 'edges') return path.length === 2 && involved.wires.includes(path[1])
  const wired = (names?: string[]) => !names || names.some(name => wireFields.includes(name))
  return path[0] === 'nodes' && involved.ports.some(([node, port]) => path[1] === node && (path.length === 2 ? !fields
    : path[3] === 'ports' && path[4] === port && wired(path.length === 5 ? fields : [path[5]])))
}

const atomic = new Set(['position', 'route', 'voltageRange', 'electrical'])
type Edit = Pick<Change, 'kind' | 'path'> & { value?: unknown }
export function editsBetween(base: Diagram, doc: Diagram): Edit[] {
  const edits: Edit[] = []
  const compare = (before: object, after: object, path: string[], skip: string[] = []) => {
    const old = before as Fields, now = after as Fields
    for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (skip.includes(key) || sameContent(old[key], now[key])) continue
      const next = [...path, key]
      if (isMap(old[key]) && isMap(now[key]) && !atomic.has(key)) compare(old[key], now[key], next)
      else edits.push({ kind: 'changed', path: next, value: now[key] })
    }
  }
  const items = <T extends { id: string }>(before: T[], after: T[], path: string[], inside: (a: T, b: T, path: string[]) => void) => {
    const old = new Map(before.map(item => [item.id, item])), now = new Map(after.map(item => [item.id, item]))
    for (const id of old.keys()) if (!now.has(id)) edits.push({ kind: 'removed', path: [...path, id] })
    for (const [id, item] of now) {
      const previous = old.get(id)
      if (previous) inside(previous, item, [...path, id])
      else edits.push({ kind: 'added', path: [...path, id] })
    }
  }
  compare(base, doc, [], ['nodes', 'edges'])
  items(base.nodes, doc.nodes, ['nodes'], (a, b, path) => {
    compare(a, b, path, ['block'])
    compare(a.block, b.block, [...path, 'block'], ['ports'])
    items(a.block.ports, b.block.ports, [...path, 'block', 'ports'], compare)
  })
  items(base.edges, doc.edges, ['edges'], compare)
  return edits
}
// Changes of each side that reach the result without a decision.
function automaticChanges(document: Diagram, sides: Aligned, items: ConflictItem[], docs: Diagram[]): Change[] {
  const index = (edits: Edit[]) => new Map(edits.map(edit => [pathKey(edit.path), edit]))
  const same = (edit: Edit, other?: Edit) => !!other && edit.kind === other.kind && sameContent(edit.value, other.value)
  const result = index(editsBetween(sides.base, document)), theirs = editsBetween(sides.base, sides.remote), shared = index(theirs)
  const covered = (path: string[]) => items.some(item => {
    if (item.kind === 'order') return false
    if (item.involved) return path[0] === 'edges' ? item.involved.wires.includes(path[1]) && (path.length === 2 || endpoints.includes(path[2]))
      : path.length === 6 && wireFields.includes(path[5]) && item.involved.ports.some(([node, port]) => samePath(path.slice(0, 5), portPath(node, port)))
    if (item.fields) return path.length === item.path.length + 1 && startsWith(path, item.path) && item.fields.includes(path[path.length - 1])
    return startsWith(path, item.path) || startsWith(item.path, path)
  })
  const list = (side: Side, edits: Edit[]) => edits.filter(edit => same(edit, result.get(pathKey(edit.path))) && !covered(edit.path))
    .map(({ kind, path }): Change => ({ side, kind, path, label: labelOf(path, docs) }))
  return [...list('local', editsBetween(sides.base, sides.local).filter(edit => !same(edit, shared.get(pathKey(edit.path))))), ...list('remote', theirs)]
}

export function resolveDiagrams(base: Diagram, local: Diagram, remote: Diagram, decisions: Decisions = {}): Resolved {
  const sides = alignDiagrams(base, local, remote), docs = [sides.base, sides.remote, sides.local]
  const choice = (key: string): Side | undefined => Object.hasOwn(decisions, key) ? decisions[key] : undefined
  const annotation = (id: string) => docs.some(doc => doc.nodes.some(item => item.id === id && item.annotation))
  const describe = (conflict: Collision, key: string): ConflictItem => {
    const { path } = conflict, element = isElement(conflict)
    const node = path[0] === 'nodes' ? path[1] : undefined, port = path[3] === 'ports' ? path[4] : undefined
    const affected = new Set<string>()
    if (node && (element || (port && [...(conflict.fields || []), path[5]].some(name => wireFields.includes(name))))) {
      for (const doc of [sides.local, sides.remote]) {
        const { wires, followers } = dependants(doc, node, port)
        for (const wire of wires) affected.add(labelOf(['edges', wire.id], [doc, ...docs]))
        for (const follower of followers) affected.add(labelOf(portPath(node, follower.id), [doc, ...docs]))
      }
    }
    const target: Target | undefined = path[0] === 'edges' ? local.edges.some(edge => edge.id === path[1]) ? { edge: path[1] } : undefined
      : node && local.nodes.some(item => item.id === node) ? { node, ...(port && findPort(local, node, port) ? { port } : {}) } : undefined
    return { ...conflict, key, choice: choice(key), label: labelOf(path, docs), affected: [...affected], target,
      group: path[0] === 'edges' ? 'connection' : !node ? 'project' : annotation(node) ? 'annotation' : 'block' }
  }

  const merged = mergeAligned(sides, conflict => choice(keyOf(conflict, sides)))
  const items = merged.conflicts.map(conflict => describe(conflict, keyOf(conflict, sides)))
  let document = followDeletions(restoreWires(merged.document, sides, items), sides, items)
  const issues: Issue[] = []
  // Wires are judged on the decided diagram. Before that, a problem could belong to a value nobody chose.
  if (items.every(item => item.choice) && missingReferences(document).next().done) {
    const settled: ConflictItem[] = []
    for (;;) {
      const waiting: ConflictItem[] = [], blocked: Issue[] = []
      let next: ConflictItem | undefined
      for (const problem of wireProblems(document, sides)) {
        const involved = involvedIn(problem, [document, sides.local, sides.remote])
        const label = labelOf(problem.path, [document, ...docs])
        if (settled.some(item => samePath(item.path, problem.path)) || items.some(item => decides(item, involved))) {
          blocked.push({ kind: problem.kind as Issue['kind'], path: problem.path, status: problem.status, label })
          continue
        }
        const item = { ...describe(problem, wireKey(problem, involved, sides)), label, involved, versions: wireVersions(problem, involved, sides, [document, ...docs]) }
        if (item.choice) { next = item; break }
        waiting.push(item)
      }
      if (!next) {
        items.push(...settled, ...waiting)
        issues.push(...blocked)
        break
      }
      settled.push(next)
      document = takeSide(document, next.involved!, sides[next.choice!])
    }
  }
  for (const [missing, user] of missingReferences(document)) {
    issues.push({ kind: 'reference', path: user, label: labelOf(user, [document, ...docs]), missing: labelOf(missing, docs) })
  }
  const pending = items.filter(item => !item.choice).length
  return { document: sides.sign(document), items, pending, issues, automatic: automaticChanges(document, sides, items, docs), ready: !pending && !issues.length }
}

export type Resolution<T> = {
  // The local text that was compared. The board must still match it when the result is applied.
  yaml: string
  baseRevision: number
  base: Diagram; local: Diagram; remote: Diagram
  server: T
  author: string | null
  decisions: Decisions
}
export type Prepared<T> = { status: 'ready'; resolution: Resolution<T>; kept: number; dropped: number }
type ResolutionSources<T> = Sources<T> & { author?: (revision: number) => Promise<string | null> }

export const resolvedState = <T>({ base, local, remote, decisions }: Resolution<T>) => resolveDiagrams(base, local, remote, decisions)
export function decide<T>(resolution: Resolution<T>, key: string, side?: Side): Resolution<T> {
  const { [key]: _previous, ...decisions } = resolution.decisions
  return { ...resolution, decisions: side ? { ...decisions, [key]: side } : decisions }
}

// Compares with the latest revision. Decisions of a previous comparison stay only where nothing changed.
export async function prepareResolution<T extends Remote>(sources: ResolutionSources<T>, previous?: Resolution<T> | null, latest?: T): Promise<Prepared<T> | Rejected | undefined> {
  const { yaml, baseRevision, active } = sources
  const server = latest ?? await sources.latest()
  if (!active()) return
  let original: string
  try { original = await sources.revision(baseRevision) } catch (error) {
    if (!active()) return
    if (statusOf(error) !== 404) throw error
    return rejected('base', server.revision)
  }
  // The name is only informative, so it never prevents resolving.
  const author = await sources.author?.(server.revision).catch(() => null) ?? null
  if (!active()) return
  let documents: Diagram[]
  try { documents = [original, yaml, server.yaml || ''].map(readDiagram) } catch { return rejected('invalid', server.revision) }
  const [base, local, remote] = documents
  const chosen = (resolved: Resolved) => resolved.items.filter(item => item.choice)
  const before = previous ? chosen(resolvedState(previous)).length : 0
  const decisions = Object.fromEntries(chosen(resolveDiagrams(base, local, remote, previous?.decisions)).map(item => [item.key, item.choice!]))
  const kept = Object.keys(decisions).length
  return { status: 'ready', resolution: { yaml, baseRevision, base, local, remote, server, author, decisions }, kept, dropped: Math.max(0, before - kept) }
}

export type Finished<T, S> =
  | { status: 'saved'; saved: S; yaml: string; remote: T }
  | { status: 'valid'; document: Diagram; remote: T }
  // The result is the server version, so there is nothing to save.
  | { status: 'same'; remote: T }
  | { status: 'pending' }
  | { status: 'refused'; message: string }
  // Someone saved meanwhile: the new comparison needs its own confirmation.
  | { status: 'moved'; next: Prepared<T> | Rejected }

// Checks the result with the server and, with `save`, writes it as one revision. It never retries the
// write by itself, so what is saved is always what the person confirmed.
export async function finishResolution<T extends Remote, S>(sources: ResolutionSources<T>, resolution: Resolution<T>, save?: (yaml: string, expectedRevision: number) => Promise<S>): Promise<Finished<T, S> | undefined> {
  const { latest, validate, active } = sources, { document, ready } = resolvedState(resolution), remote = resolution.server
  if (!ready) return { status: 'pending' }
  if (!active()) return
  // No conditional PUT will catch a stale revision when accepting the server
  // version or moving the result to the board. Check before replacing the draft.
  const unchanged = sameContent(document, resolution.remote)
  if (unchanged || !save) {
    const current = await latest()
    if (!active()) return
    if (current.revision !== remote.revision) {
      const next = await prepareResolution(sources, resolution, current)
      return next && { status: 'moved', next }
    }
    if (unchanged) return { status: 'same', remote: current }
  }
  const yaml = YAML.stringify(document, { lineWidth: 0 })
  try {
    await validate(yaml)
    if (!active()) return
    if (!save) return { status: 'valid', document, remote }
    const saved = await save(yaml, remote.revision)
    return active() ? { status: 'saved', saved, yaml, remote } : undefined
  } catch (error) {
    if (!active()) return
    const status = statusOf(error)
    if (status !== 400 && status !== 409) throw error
    let current: T
    try { current = await latest() } catch (failure) { throw status === 400 && ![403, 404].includes(statusOf(failure) || 0) ? error : failure }
    if (!active()) return
    if (current.revision === remote.revision) {
      if (status === 400) return { status: 'refused', message: (error as Error).message }
      throw error
    }
    const next = await prepareResolution(sources, resolution, current)
    return next && { status: 'moved', next }
  }
}
