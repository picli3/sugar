// Texts of the resolution view (#101): what each version has, in words and with units.
import { editsBetween, type Change, type ConflictItem, type Issue, type Resolved, type WireState } from './conflictResolution'
import { formatProperty } from './propertyDisplay'
import { fieldName, mergeLabels } from './revisionMerge'
import { diagnostics, symbol, voltageText } from './voltageDiagnostics'
import { resolveVoltages, type VoltageStatus } from './voltageGraph.js'
import type { Diagram, DiagramNode, Port } from './types'

type Language = 'es' | 'en'
export type Version = 'base' | 'local' | 'remote'

export const resolutionLabels = {
  es: {
    open: 'Resolver diferencias', title: 'Resolver diferencias', close: 'Cerrar sin guardar',
    intro: 'Elige qué valor queda en cada diferencia. Nada se guarda hasta que confirmes.',
    automaticNone: 'No hay otros cambios que combinar.', automatic: 'Cambios combinados automáticamente: {mine} tuyos, {theirs} del servidor.',
    showAutomatic: 'Ver cambios combinados', yours: 'Tuyo', server: 'Servidor',
    pending: 'Quedan {count} por decidir', pendingOne: 'Queda 1 por decidir', decided: 'Todas las diferencias están decididas',
    project: 'Proyecto', block: 'Bloques', connection: 'Conexiones', annotation: 'Anotaciones',
    original: 'Original', mine: 'Tu versión', theirs: 'Versión del servidor', unsaved: 'sin guardar', savedBy: 'guardada por {author}',
    keepMine: 'Conservar el mío', useServer: 'Usar el del servidor', undo: 'Deshacer decisión', choices: 'Qué valor queda en {name}',
    chosen: 'Elegido', undecided: 'Por decidir', locate: 'Ver en el tablero', notOnBoard: 'No está en tu tablero.',
    missing: 'No existe', deleted: 'Borrado', unset: 'Sin definir', empty: 'Vacío', unchanged: 'Sin cambios', yes: 'Sí', no: 'No',
    in: 'entrada', out: 'salida', bidirectional: 'bidireccional', limit: 'máx. {count} conexiones', accepts: 'admite {range} V',
    portAdded: 'Puerto añadido: {name}', portRemoved: 'Puerto quitado: {name}', ports: '{count} puertos', noWire: 'Sin conexión', more: 'y {count} más',
    deletedMine: 'Tú lo borraste y en el servidor se cambió.', deletedTheirs: 'Se borró en el servidor y tú lo cambiaste.',
    usedTheirs: 'Tú lo borraste y en el servidor se está usando.', usedMine: 'Se borró en el servidor y tú lo estás usando.',
    unsetMine: 'Tú quitaste este valor y en el servidor se cambió.', unsetTheirs: 'Se quitó en el servidor y tú lo cambiaste.',
    added: 'Se añadió en ambas versiones con contenido distinto. Queda una de las dos, no se duplica.',
    ordered: 'Ambas versiones cambiaron el orden.',
    deletionEffect: 'Si se borra, también se quita o cambia lo que depende de él: {names}. Si se conserva, vuelven sus conexiones sin cambios.',
    dependsOn: 'Depende de este puerto: {names}.',
    wireEffect: 'La versión que elijas aplica sus conexiones, puertos y voltajes a estos elementos. El resto de los cambios se conserva.',
    protocol: 'Los protocolos de los puertos no son compatibles.', direction: 'La dirección de los puertos no permite la conexión.',
    limitExceeded: 'Se supera el límite de conexiones del puerto.',
    result: 'Resultado', levels: 'Conexiones con el valor elegido', ready: 'Sin referencias rotas ni problemas nuevos en las conexiones. El servidor lo comprueba antes de guardar.',
    problems: 'El resultado todavía no es válido', problemsHint: 'Cambia alguna decisión relacionada o vuelve a editar. Tu trabajo sigue intacto.',
    broken: '{name} necesita {missing}, que no queda en el resultado.', refused: 'El servidor no admite este resultado:',
    save: 'Guardar versión', review: 'Llevar al tablero sin guardar', download: 'Descargar mi YAML', edit: 'Volver a editar',
    saveHint: 'Se guarda una sola versión nueva. La v{revision} queda en el historial.',
    moved: 'Llegó la v{revision} y no se guardó nada. Decisiones que siguen siendo válidas: {kept}. Decisiones retiradas: {dropped}. Revisa y confirma de nuevo.',
    busy: 'Comprobando…', saved: 'Guardado como v{revision} con tus decisiones.', reviewed: 'El resultado está en el tablero, sin guardar. Revísalo y guarda.',
    same: 'El resultado es igual a la v{revision}. No hizo falta guardar otra versión.',
  },
  en: {
    open: 'Resolve differences', title: 'Resolve differences', close: 'Close without saving',
    intro: 'Choose which value stays for each difference. Nothing is saved until you confirm.',
    automaticNone: 'There are no other changes to combine.', automatic: 'Changes combined automatically: {mine} yours, {theirs} from the server.',
    showAutomatic: 'Show combined changes', yours: 'Yours', server: 'Server',
    pending: '{count} left to decide', pendingOne: '1 left to decide', decided: 'Every difference is decided',
    project: 'Project', block: 'Blocks', connection: 'Connections', annotation: 'Annotations',
    original: 'Original', mine: 'Your version', theirs: 'Server version', unsaved: 'not saved', savedBy: 'saved by {author}',
    keepMine: 'Keep mine', useServer: 'Use the server’s', undo: 'Undo decision', choices: 'Which value stays for {name}',
    chosen: 'Chosen', undecided: 'To decide', locate: 'Show on the board', notOnBoard: 'It is not on your board.',
    missing: 'Does not exist', deleted: 'Deleted', unset: 'Not set', empty: 'Empty', unchanged: 'No changes', yes: 'Yes', no: 'No',
    in: 'input', out: 'output', bidirectional: 'bidirectional', limit: 'max. {count} connections', accepts: 'accepts {range} V',
    portAdded: 'Port added: {name}', portRemoved: 'Port removed: {name}', ports: '{count} ports', noWire: 'Not connected', more: 'and {count} more',
    deletedMine: 'You deleted it and it was changed on the server.', deletedTheirs: 'It was deleted on the server and you changed it.',
    usedTheirs: 'You deleted it and it is in use on the server.', usedMine: 'It was deleted on the server and you are using it.',
    unsetMine: 'You removed this value and it was changed on the server.', unsetTheirs: 'It was removed on the server and you changed it.',
    added: 'It was added in both versions with different content. One of them stays; it is not duplicated.',
    ordered: 'Both versions changed the order.',
    deletionEffect: 'If it is deleted, whatever depends on it is also removed or changed: {names}. If it stays, its unchanged connections come back.',
    dependsOn: 'Depends on this port: {names}.',
    wireEffect: 'The version you choose applies its connections, ports and voltages to these elements. All other changes are kept.',
    protocol: 'The protocols of the ports are not compatible.', direction: 'The direction of the ports does not allow the connection.',
    limitExceeded: 'The connection limit of the port is exceeded.',
    result: 'Result', levels: 'Connections with the chosen value', ready: 'No broken references or new connection problems. The server checks it before saving.',
    problems: 'The result is not valid yet', problemsHint: 'Change a related decision or go back to editing. Your work is intact.',
    broken: '{name} needs {missing}, which is not in the result.', refused: 'The server does not accept this result:',
    save: 'Save version', review: 'Take to the board without saving', download: 'Download my YAML', edit: 'Back to editing',
    saveHint: 'A single new version is saved. v{revision} stays in the history.',
    moved: 'v{revision} arrived and nothing was saved. Decisions that still apply: {kept}. Decisions withdrawn: {dropped}. Review and confirm again.',
    busy: 'Checking…', saved: 'Saved as v{revision} with your decisions.', reviewed: 'The result is on the board, not saved. Review it and save.',
    same: 'The result is the same as v{revision}. No new version was needed.',
  },
}
export type ResolutionKey = keyof typeof resolutionLabels.es
export const resolutionText = (key: ResolutionKey, language: Language, values: Record<string, string | number> = {}) =>
  resolutionLabels[language][key].replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(values, name) ? String(values[name]) : match)

const isMap = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const maxLines = 8
function shorten(lines: string[], language: Language) {
  return lines.length > maxLines ? [...lines.slice(0, maxLines), resolutionText('more', language, { count: lines.length - maxLines })] : lines
}
const portName = (node: DiagramNode | undefined, id: unknown) => node?.block.ports.find(port => port.id === id)?.label || String(id)

// `path` ends in the property. Units belong to known properties, never to free ones with the same name.
function valueText(path: string[], value: unknown, doc: Diagram, language: Language): string {
  const t = resolutionLabels[language], name = path[path.length - 1], node = path[0] === 'nodes' ? doc.nodes.find(item => item.id === path[1]) : undefined
  if (value === undefined) return t.unset
  if (value === null || value === '') return t.empty
  if (typeof value === 'boolean') return value ? t.yes : t.no
  if (path[3] === 'ports') {
    if (name === 'voltage' || name === 'logicVoltage') return `${value} V`
    if (name === 'voltageFrom' || name === 'logicVoltageFrom') return portName(node, value)
    if (name === 'voltageRange' && isMap(value)) return `${value.min}–${value.max} V`
    if (name === 'direction' && (value === 'in' || value === 'out' || value === 'bidirectional')) return t[value]
    if (name === 'electrical' && isMap(value)) return Object.entries(value).map(([key, entry]) =>
      key + ' ' + (typeof entry === 'number' ? entry + ' V' : key === 'pullUpFrom' ? portName(node, entry) : String(entry))).join(', ')
  }
  if ((path.length === 3 && ['position', 'route'].includes(name)) && isMap(value)) {
    return Object.entries(value).map(([key, entry]) => `${key} ${typeof entry === 'number' ? Math.round(entry) : entry}`).join(', ')
  }
  if (path[2] === 'annotation' && ['width', 'height', 'fontSize'].includes(name)) return `${value} px`
  if (path.length === 3 && name === 'libraryVersion') return `v${value}`
  if (path.length === 3 && name === 'groupId') return doc.nodes.filter(item => item.groupId === value || (node?.groupId && item.groupId === node.groupId)).map(item => item.block.name).join(', ') || String(value)
  if (Array.isArray(value) && value.every(entry => typeof entry === 'string')) return value.join(', ')
  return formatProperty(value)
}
function wireText(wire: Record<string, unknown>, doc: Diagram) {
  const end = (node: unknown, port: unknown) => {
    const found = doc.nodes.find(item => item.id === node)
    return (found?.block.name || String(node)) + ' · ' + portName(found, port)
  }
  return end(wire.source, wire.sourcePort) + ' → ' + end(wire.target, wire.targetPort)
}
function portLines(port: Port, path: string[], doc: Diagram, language: Language) {
  const shown = ['protocol', 'direction', 'voltage', 'voltageFrom', 'voltageRange', 'logicVoltage', 'logicVoltageFrom'] as const
  return shown.filter(name => port[name] !== undefined).map(name => fieldName(name, language) + ': ' + valueText([...path, name], port[name], doc, language))
}
function stateLines(state: WireState, status: string | undefined, language: Language) {
  const t = resolutionLabels[language], rules = ['protocol', 'direction', 'limit'].includes(status || '')
  return [...(state.wires.length ? state.wires : [t.noWire]), ...state.ports.map(({ label, port, reading }) => {
    if (rules) return `${label}: ${port.protocol} · ${t[port.direction]}` + (port.maxConnections ? ' · ' + resolutionText('limit', language, { count: port.maxConnections }) : '')
    const level = port.protocol.trim() === 'POWER' ? reading?.power : reading?.logic, range = port.voltageRange
    return `${label}: ` + (level?.value === undefined ? t.unset : level.value + ' V') + (range ? ` (${resolutionText('accepts', language, { range: `${range.min}–${range.max}` })})` : '')
  })]
}

// Edits of one whole block or port against its original.
function elementLines(item: ConflictItem, value: unknown, doc: Diagram, original: Diagram, language: Language): string[] {
  const t = resolutionLabels[language], [kind, id] = item.path
  if (kind === 'edges') {
    const wire = value as Record<string, unknown>
    return [wireText(wire, doc), ...(isMap(wire.route) ? [fieldName('route', language) + ': ' + valueText(['edges', id, 'route'], wire.route, doc, language)] : [])]
  }
  const port = item.path.length === 5
  if (item.base === undefined || value === item.base) {
    if (port) return portLines(value as Port, item.path, doc, language)
    const { block, position } = value as DiagramNode
    return [block.name, block.model || block.function, resolutionText('ports', language, { count: block.ports.length }) + (block.ports.length ? ': ' + block.ports.map(entry => entry.label).join(', ') : ''),
      fieldName('position', language) + ': ' + valueText(['nodes', id, 'position'], position, doc, language)]
  }
  const wrap = (content: unknown): Diagram => ({ name: '', edges: [], nodes: [port
    ? { id, position: { x: 0, y: 0 }, block: { name: '', function: '', ports: [content as Port] } } : content as DiagramNode] })
  const lines = editsBetween(wrap(item.base), wrap(value)).map(edit => {
    if (edit.path.length === 5 && edit.path[3] === 'ports' && edit.kind !== 'changed') {
      const source = edit.kind === 'added' ? doc : original
      return resolutionText(edit.kind === 'added' ? 'portAdded' : 'portRemoved', language, { name: portName(source.nodes.find(node => node.id === id), edit.path[4]) })
    }
    const inside = !port && edit.path[3] === 'ports' ? portName(doc.nodes.find(node => node.id === id), edit.path[4]) + ' · ' : ''
    return inside + fieldName(edit.path[edit.path.length - 1], language) + ': ' + valueText(edit.path, edit.value, doc, language)
  })
  return lines.length ? lines : [t.unchanged]
}

// The lines that describe one version of a conflict.
export function versionLines(item: ConflictItem, version: Version, docs: Record<Version, Diagram>, language: Language): string[] {
  const t = resolutionLabels[language], doc = docs[version], { path, fields, kind } = item
  if (item.versions) return shorten(stateLines(item.versions[version], item.status, language), language)
  const element = !fields && (path.length === 2 && ['nodes', 'edges'].includes(path[0]) || path.length === 5 && path[3] === 'ports')
  if (!(version in item)) return [element ? version !== 'base' && 'base' in item ? t.deleted : t.missing : t.unset]
  const value = item[version]
  if (kind === 'order' && Array.isArray(value)) {
    const node = path[0] === 'nodes' && path[1] ? doc.nodes.find(entry => entry.id === path[1]) : undefined
    const wire = (id: string) => { const edge = doc.edges.find(entry => entry.id === id); return edge ? wireText(edge, doc) : id }
    return shorten(value.map((id, index) => `${index + 1}. ` + (node ? portName(node, id) : path[0] === 'edges' ? wire(id) : doc.nodes.find(entry => entry.id === id)?.block.name || id)), language)
  }
  if (element) return shorten(elementLines(item, value, doc, docs.base, language), language)
  if (fields && isMap(value)) {
    if (path[0] === 'edges') return [wireText(value, doc)]
    return Object.entries(value).map(([name, entry]) => fieldName(name, language) + ': ' + valueText([...path, name], entry, doc, language))
  }
  return [valueText(path, value, doc, language)]
}

export function conflictTitle({ kind, path, fields, label }: ConflictItem, language: Language) {
  const element = !fields && (path.length === 2 && ['nodes', 'edges'].includes(path[0]) || path.length === 5 && path[3] === 'ports')
  const names = kind === 'electrical' || kind === 'port' || element ? [] : (fields || path.slice(-1)).map(name => fieldName(name, language))
  return [label || mergeLabels[language].project, names.join(', ')].filter(Boolean).join(': ')
}

const ruleText = (status: string | undefined, language: Language) => {
  const t = resolutionLabels[language]
  return status === 'protocol' ? t.protocol : status === 'direction' ? t.direction : status === 'limit' ? t.limitExceeded
    : status && status in voltageText[language].tips ? voltageText[language][status as VoltageStatus] + '. ' + voltageText[language].tips[status as VoltageStatus] : ''
}
// Why it needs a decision and what else each choice changes.
export function conflictNotes(item: ConflictItem, language: Language): string[] {
  const t = resolutionLabels[language], { kind, path, fields } = item, notes: string[] = []
  const element = !fields && (path.length === 2 || path.length === 5 && path[3] === 'ports'), names = item.affected.join('; ')
  if (kind === 'delete') notes.push('local' in item ? element ? t.deletedTheirs : t.unsetTheirs : element ? t.deletedMine : t.unsetMine)
  if (kind === 'reference') notes.push('local' in item ? t.usedMine : t.usedTheirs)
  if (kind === 'add') notes.push(t.added)
  if (kind === 'order') notes.push(t.ordered)
  if (item.versions) notes.push(ruleText(item.status, language), t.wireEffect)
  else if (names) notes.push(resolutionText(kind === 'delete' && element || kind === 'reference' ? 'deletionEffect' : 'dependsOn', language, { names }))
  return notes.filter(Boolean)
}
export function issueText(issue: Issue, language: Language) {
  if (issue.kind === 'reference') return resolutionText('broken', language, { name: issue.label, missing: issue.missing || '' })
  return issue.label + ': ' + ruleText(issue.status, language)
}
export function changeText({ kind, path, label }: Change, language: Language) {
  const name = label || mergeLabels[language].project
  if (kind === 'added') return '+ ' + name
  if (kind === 'removed') return '− ' + name
  return name + ': ' + fieldName(path[path.length - 1], language)
}

// Levels at both ends of the connections that a decision reaches, read from the resulting diagram.
export function levelChecks(items: ConflictItem[], { document }: Pick<Resolved, 'document'>, language: Language): Map<string, string[]> {
  const graph = resolveVoltages(document), found = new Map<string, string[]>()
  for (const { key, choice, path, involved } of items) {
    if (!choice) continue
    const wires = document.edges.filter(edge => involved ? involved.wires.includes(edge.id) : path[0] === 'edges' ? edge.id === path[1]
      : path[3] === 'ports' && ((edge.source === path[1] && edge.sourcePort === path[4]) || (edge.target === path[1] && edge.targetPort === path[4])))
    const lines = wires.flatMap(edge => diagnostics(document, graph, edge.id)).map(({ status, ends }) =>
      `${symbol(status)} ${voltageText[language][status]}: ` + ends.map(end => end.label + ' ' + (end.reading.value === undefined ? '? V' : end.reading.value + ' V')).join(' → '))
    if (lines.length) found.set(key, shorten(lines, language))
  }
  return found
}
