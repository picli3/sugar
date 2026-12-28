// Combines unsaved work with revisions saved by others (#100), using the exact base revision, the local
// document and the current server document. Nothing is written unless the merge is clean, the server
// validates it and the revision that was analyzed is still the current one.
import YAML from 'yaml'
import { mergeDiagrams, readDiagram, sameContent, type MergeConflict } from './diagramMerge'
import type { Diagram } from './types'

export type Remote = { revision: number; yaml?: string }
// conflicts: a decision is needed. base: the base revision is gone. invalid: a document can't be read.
// rules: the server rejected the combined document. race: others kept saving during every attempt.
export type ConflictReason = 'conflicts' | 'base' | 'invalid' | 'rules' | 'race'
export type Rejected = { status: 'conflict'; reason: ConflictReason; revision: number; conflicts: MergeConflict[]; proposal?: Diagram; message?: string }
export type Combined<T> = { status: 'clean'; remote: T; document: Diagram; yaml: string } | { status: 'same'; remote: T } | Rejected

export type Sources<T> = {
  yaml: string
  baseRevision: number
  latest: () => Promise<T>
  revision: (revision: number) => Promise<string>
  validate: (yaml: string) => Promise<unknown>
  // False once the person left the project or the account: no request may follow.
  active: () => boolean
}
export const mergeAttempts = 3
export const statusOf = (error: unknown) => (error as { status?: number } | null)?.status
export const rejected =(reason: ConflictReason, revision: number, extra: Partial<Rejected> = {}): Rejected => ({ status: 'conflict', reason, revision, conflicts: [], ...extra })

async function compare<T extends Remote>({ yaml, baseRevision, revision }: Sources<T>, remote: T): Promise<Combined<T>> {
  let base: string
  try { base = await revision(baseRevision) } catch (error) {
    if (statusOf(error) !== 404) throw error
    return rejected('base', remote.revision)
  }
  let documents: Diagram[]
  try { documents = [base, yaml, remote.yaml || ''].map(readDiagram) } catch { return rejected('invalid', remote.revision) }
  const { document, conflicts } = mergeDiagrams(documents[0], documents[1], documents[2])
  if (conflicts.length) return rejected('conflicts', remote.revision, { conflicts, proposal: document })
  if (sameContent(document, documents[2])) return { status: 'same', remote }
  return { status: 'clean', remote, document, yaml: YAML.stringify(document, { lineWidth: 0 }) }
}

// Synchronizing only prepares a draft. Undefined when the person left meanwhile.
export async function combineRevisions<T extends Remote>(sources: Sources<T>): Promise<Combined<T> | undefined> {
  const { latest, validate, active } = sources
  let remote = await latest()
  for (let attempt = 0; attempt < mergeAttempts; attempt++) {
    if (!active()) return
    const result = await compare(sources, remote)
    if (!active()) return
    if (result.status !== 'clean') return result
    try {
      await validate(result.yaml)
      return active() ? result : undefined
    } catch (error) {
      if (!active()) return
      if (statusOf(error) !== 400) throw error
      // The server validates against its current revision, which may no longer be the one analyzed.
      const next = await latest()
      if (!active()) return
      if (next.revision === remote.revision) return rejected('rules', remote.revision, { proposal: result.document, message: (error as Error).message })
      remote = next
    }
  }
  return rejected('race', remote.revision)
}

type SaveSources<T, S> = Sources<T> & {
  save: (yaml: string, expectedRevision: number) => Promise<S>
  // False when the person chose to replace a specific revision: a newer one needs a new decision.
  combine?: boolean
}
// `remote` is the revision that was combined, when there was one, and `yaml` the document that was saved.
export type SaveResult<T, S> = { status: 'saved'; saved: S; yaml: string; remote?: T } | { status: 'same'; remote: T } | Rejected

export async function saveRevision<T extends Remote, S>(sources: SaveSources<T, S>): Promise<SaveResult<T, S> | undefined> {
  const { baseRevision, latest, validate, save, active, combine = true } = sources
  let yaml = sources.yaml, expected = baseRevision, remote: T | undefined
  for (let attempt = 0; attempt < mergeAttempts; attempt++) {
    try {
      await validate(yaml)
      if (!active()) return
      const saved = await save(yaml, expected)
      return active() ? { status: 'saved', saved, yaml, remote } : undefined
    } catch (error) {
      if (!active()) return
      // Both validations compare with the current revision, so an outdated document may be refused as
      // invalid (400) before the revision check has a chance to answer with a conflict (409).
      const status = statusOf(error)
      if (status !== 400 && status !== 409) throw error
      let next: T
      try { next = await latest() } catch (failure) { throw status === 400 && ![403, 404].includes(statusOf(failure) || 0) ? error : failure }
      if (!active()) return
      if (next.revision === expected) {
        if (remote && status === 400) return rejected('rules', next.revision, { message: (error as Error).message })
        throw error
      }
      if (!combine) return rejected('race', next.revision)
      // Always from the original base and document: a previous attempt never becomes a new base.
      const result = await compare(sources, next)
      if (!active()) return
      if (result.status !== 'clean') return result
      remote = next; yaml = result.yaml; expected = next.revision
    }
  }
  return rejected('race', expected)
}

export const mergeLabels = {
  es: {
    combined: 'Tus cambios se combinaron con la versión v{remote}. Revísalos y guarda.',
    saved: 'Guardado como v{revision}, con los cambios de la v{remote} incluidos.',
    same: 'La versión v{remote} ya incluye tus cambios.',
    later: 'Se guardó la v{revision} con los cambios de todos. Sincroniza para verla junto con lo que sigues editando.',
    readonly: 'Ya no puedes editar este proyecto. Tus cambios siguen aquí: descárgalos antes de salir.',
    title: 'No se pudieron combinar los cambios',
    conflicts: 'Tus cambios y los de la revisión {revision} afectan a lo mismo. No se guardó nada; elige qué hacer.',
    base: 'La revisión en la que se basan tus cambios ya no está disponible para compararla con la {revision}. No se guardó nada.',
    invalid: 'Uno de los documentos no se puede leer para compararlo con la revisión {revision}. No se guardó nada; descarga tu versión para conservarla.',
    rules: 'La combinación con la revisión {revision} no cumple las reglas del proyecto. No se guardó nada.',
    race: 'El proyecto sigue cambiando y ya va por la revisión {revision}. No se guardó nada; inténtalo de nuevo.',
    more: 'Y {count} más', project: 'Proyecto',
    field: '{label}: valores distintos en {field}',
    delete: '{label}: una versión lo borró y la otra lo cambió',
    deleteField: '{label}: una versión quitó {field} y la otra lo cambió',
    add: '{label}: añadido en ambas versiones con el mismo identificador y contenido distinto',
    reference: '{label}: una versión lo borró y la otra lo está usando',
    order: '{label}: orden distinto en {field}',
    electrical: '{label}: los cambios juntos crean un problema de voltaje',
    port: '{label}: los cambios juntos crean una conexión que los puertos no admiten',
  },
  en: {
    combined: 'Your changes were combined with version v{remote}. Review them and save.',
    saved: 'Saved as v{revision}, including the changes from v{remote}.',
    same: 'Version v{remote} already includes your changes.',
    later: 'Saved v{revision} with everyone’s changes. Sync to see it together with what you are still editing.',
    readonly: 'You can no longer edit this project. Your changes are still here: download them before leaving.',
    title: 'The changes could not be combined',
    conflicts: 'Your changes and revision {revision} affect the same things. Nothing was saved; choose what to do.',
    base: 'The revision your changes are based on is no longer available to compare with revision {revision}. Nothing was saved.',
    invalid: 'One of the documents can’t be read to compare it with revision {revision}. Nothing was saved; download your version to keep it.',
    rules: 'The combination with revision {revision} breaks the project rules. Nothing was saved.',
    race: 'The project keeps changing and is now at revision {revision}. Nothing was saved; try again.',
    more: 'And {count} more', project: 'Project',
    field: '{label}: different values for {field}',
    delete: '{label}: deleted in one version and changed in the other',
    deleteField: '{label}: {field} was removed in one version and changed in the other',
    add: '{label}: added in both versions with the same identifier and different content',
    reference: '{label}: deleted in one version and in use in the other',
    order: '{label}: different order of {field}',
    electrical: '{label}: the changes together create a voltage problem',
    port: '{label}: the changes together create a connection the ports don’t allow',
  },
}
const fieldNames: Record<'es' | 'en', Record<string, string>> = {
  es: {
    name: 'nombre', function: 'función', model: 'modelo', image: 'imagen', color: 'color', category: 'categoría', subcategory: 'subcategoría',
    position: 'posición', positionLocked: 'bloqueo de posición', groupId: 'grupo', libraryId: 'bloque de la biblioteca', libraryVersion: 'versión de la biblioteca',
    properties: 'propiedades', notes: 'notas', urls: 'enlaces', url: 'enlace', design_block_kicad: 'esquema', text: 'texto', width: 'ancho', height: 'alto',
    label: 'etiqueta', protocol: 'protocolo', direction: 'dirección', maxConnections: 'límite de conexiones', voltage: 'voltaje', voltageFrom: 'origen del voltaje',
    voltageRange: 'rango de voltaje', logicVoltage: 'nivel lógico', logicVoltageFrom: 'origen del nivel lógico', electrical: 'datos eléctricos',
    compatibleWith: 'protocolos compatibles', visibleProperties: 'propiedades visibles', annotation: 'anotación', block: 'bloque',
    fontSize: 'tamaño del texto', fontWeight: 'grosor del texto', align: 'alineación', italic: 'cursiva', showAuthor: 'firma visible',
    route: 'recorrido', source: 'origen', target: 'destino', sourcePort: 'puerto de origen', targetPort: 'puerto de destino',
    nodes: 'bloques', edges: 'conexiones', ports: 'puertos',
  },
  en: {
    name: 'name', function: 'function', model: 'model', image: 'image', color: 'color', category: 'category', subcategory: 'subcategory',
    position: 'position', positionLocked: 'position lock', groupId: 'group', libraryId: 'library block', libraryVersion: 'library version',
    properties: 'properties', notes: 'notes', urls: 'links', url: 'link', design_block_kicad: 'schematic', text: 'text', width: 'width', height: 'height',
    label: 'label', protocol: 'protocol', direction: 'direction', maxConnections: 'connection limit', voltage: 'voltage', voltageFrom: 'voltage source',
    voltageRange: 'voltage range', logicVoltage: 'logic level', logicVoltageFrom: 'logic level source', electrical: 'electrical data',
    compatibleWith: 'compatible protocols', visibleProperties: 'visible properties', annotation: 'annotation', block: 'block',
    fontSize: 'text size', fontWeight: 'text weight', align: 'alignment', italic: 'italic', showAuthor: 'visible signature',
    route: 'route', source: 'source', target: 'target', sourcePort: 'source port', targetPort: 'target port',
    nodes: 'blocks', edges: 'connections', ports: 'ports',
  },
}

export const fieldName = (name: string, language: 'es' | 'en') => Object.hasOwn(fieldNames[language], name) ? fieldNames[language][name] : name

export function mergeText(key: Exclude<keyof typeof mergeLabels.es, 'project'>, language: 'es' | 'en', values: Record<string, string | number>) {
  return mergeLabels[language][key].replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match))
}
export function conflictText({ kind, path, fields, label }: MergeConflict, language: 'es' | 'en') {
  // Paths that end in an ID describe a whole block, port or connection.
  const whole = path.length === 2 || (path.length === 5 && path[3] === 'ports' && path[2] === 'block')
  const names = (fields || path.slice(-1)).map(name => fieldName(name, language))
  return mergeText(kind === 'delete' && (fields || !whole) ? 'deleteField' : kind, language,
    { label: label || mergeLabels[language].project, field: names.join(', ') })
}
