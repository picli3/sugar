import { parseYaml } from '../model.js'

const libraryId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function recordLibraryReferences(tx, id, revision, project) {
  const refs = []
  for (const node of Array.isArray(project?.nodes) ? project.nodes : []) {
    if (typeof node?.libraryId === 'string' && libraryId.test(node.libraryId) && Number.isInteger(node.libraryVersion)) {
      refs.push([node.libraryId, node.libraryVersion])
    }
  }
  await tx(`INSERT INTO project_library_refs(project_id,revision,refs) VALUES($1,$2,$3)
    ON CONFLICT(project_id) DO UPDATE SET revision=excluded.revision,refs=excluded.refs`, [id, revision, JSON.stringify(refs)])
}

// Index saved snapshots once, including archived projects that can later be restored.
export async function initLibraryReferences(q, transaction) {
  await q(`CREATE TABLE IF NOT EXISTS project_library_refs(
    project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    revision integer NOT NULL, refs jsonb NOT NULL)`)
  let after = null
  do {
    after = await transaction(async tx => {
      const { rows } = await tx(`SELECT p.id,p.yaml,p.revision FROM projects p
        LEFT JOIN project_library_refs r ON r.project_id=p.id
        WHERE ($1::uuid IS NULL OR p.id>$1) AND r.revision IS DISTINCT FROM p.revision
        ORDER BY p.id LIMIT 8 FOR UPDATE OF p`, [after])
      for (const row of rows) {
        let doc
        try { doc = parseYaml(row.yaml) } catch (err) {
          // Legacy documents outside current parser limits must remain untouched.
          if (![400, 413].includes(err.status)) throw err
        }
        await recordLibraryReferences(tx, row.id, row.revision, doc)
      }
      return rows.at(-1)?.id
    })
  } while (after)
}

export function createLibraryUpdates(q, blocks) {
  return async (page, user) => {
    if (!page.items.length) return page
    const { rows } = await q(`SELECT project_id,revision,refs FROM project_library_refs
      WHERE project_id=ANY($1::uuid[])`, [page.items.map(p => p.id)])
    const indexes = new Map(rows.map(row => [row.project_id, row]))
    const ids = new Set()
    for (const row of rows) for (const [id] of row.refs) ids.add(id)
    if (!ids.size) return page
    // Reuse the editor's live visibility check, never persist a per-user result.
    const latest = new Map((await blocks.latestVersions([...ids], user)).map(block => [block.id, block]))
    for (const item of page.items) {
      const index = indexes.get(item.id)
      if (index?.revision !== item.revision) continue
      const names = new Map()
      let count = 0
      for (const [id, version] of index.refs) {
        const block = latest.get(id)
        if (!block || block.latest_version <= version) continue
        count++
        names.set(id, block.name)
      }
      if (count) item.block_updates = { count, names: [...names.values()].slice(0, 2), more: Math.max(0, names.size - 2) }
    }
    return page
  }
}
