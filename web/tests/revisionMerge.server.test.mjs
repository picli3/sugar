import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import YAML from 'yaml'
import { componentLoader } from '../test-support/components.mjs'

// The combination against the real project service and document rules, with rows kept in memory.
// The web image is built without `api/`, so this only runs in a full checkout with both installs.
const api = await Promise.all([import('../../api/src/projects/service.js'), import('../../api/src/model.js')]).catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
})
const options = { skip: !api && 'api/ is not installed' }
const { load } = await componentLoader({ after })
const { saveRevision } = await load('revisionMerge.ts')

const ana = { id: 'aaaaaaaa-0000-0000-0000-000000000001', role: 'dev' }, leo = { id: 'bbbbbbbb-0000-0000-0000-000000000002', role: 'dev' }
const port = (id, extra = {}) => ({ id, label: id, protocol: 'POWER', direction: 'out', ...extra })
const node = (id, ports, extra = {}) => ({ id, position: { x: 0, y: 0 }, block: { name: id, function: 'Prueba', ports }, ...extra })
const note = (id, extra = {}) => ({ id, position: { x: 0, y: 0 }, block: { name: 'Texto', function: 'annotation', ports: [] },
  annotation: { kind: 'text', width: 240, height: 88, text: 'Nota', fontSize: 22, fontWeight: 500, align: 'left', italic: false, color: '', ...extra } })
const supply = node('psu', [port('out', { voltage: 5 })]), sink = node('load', [port('in', { direction: 'in', voltageRange: { min: 3, max: 6 }, maxConnections: 1 })])
const wire = (id, source) => ({ id, source, sourcePort: 'out', target: 'load', targetPort: 'in' })
const doc = (nodes, edges = []) => YAML.stringify({ name: 'Proyecto', nodes, edges })

function setup(yaml) {
  const [{ createProjectService }, { validateProject }] = api
  const project = { id: 'p', name: 'Proyecto', yaml, revision: 10, created_by: ana.id, visibility: 'private', sync_repository: 'owner/repo', sync_branch: 'main' }
  const revisions = [{ revision: 10, yaml }], members = { [leo.id]: 'editor' }, jobs = []
  const projects = {
    find: async (_id, userId) => ({ ...project, member_role: members[userId] ?? null }),
    save: async (_id, expected, name, content) => {
      if (expected !== project.revision) return
      Object.assign(project, { name, yaml: content, revision: expected + 1 })
      return { revision: project.revision }
    },
    addRevision: async (_id, revision, content, author, summary) => { revisions.push({ revision, yaml: content, author, summary }) },
    revision: async (_id, wanted) => revisions.find(item => item.revision === wanted),
    revisionMentioning: async (_id, id) => [...revisions].reverse().find(item => item.yaml.includes(id)),
    textAuthors: async () => [],
  }
  const service = createProjectService({ projects, transaction: fn => fn(async () => {}), categoryIcons: async () => ({}),
    replaceEmbeddedImages: async content => content, enqueue: async (_kind, _id, revision) => { jobs.push(revision) } })
  const save = (user, content, summary) => saveRevision({
    yaml: content, baseRevision: 10, active: () => true,
    latest: () => service.open('p', user), revision: wanted => service.revision('p', user, wanted),
    validate: async text => validateProject(text, { previousYaml: (await service.get('p', user, { edit: true })).yaml }),
    save: (text, expectedRevision) => service.save('p', user, { yaml: text, expectedRevision, summary }),
  })
  return { project, revisions, members, jobs, save, nodes: () => YAML.parse(project.yaml).nodes }
}

test('two accounts save from v10 and keep history, summaries, authors and GitHub jobs', options, async () => {
  const f = setup(doc([supply, sink]))
  await f.save(ana, doc([supply, sink, note('note', { author: ana.id })]), 'Nota de Ana')
  const moved = { ...sink, position: { x: 80, y: 0 } }
  const result = await f.save(leo, doc([supply, moved, note('other', { author: leo.id })]), 'Mover carga')
  assert.deepEqual([result.status, f.project.revision, result.remote.revision], ['saved', 12, 11])
  assert.deepEqual(f.nodes().map(n => [n.id, n.position.x, n.annotation?.author]).sort(),
    [['load', 80, undefined], ['note', 0, ana.id], ['other', 0, leo.id], ['psu', 0, undefined]])
  assert.deepEqual(f.revisions.slice(1).map(r => [r.revision, r.author, r.summary]), [[11, ana.id, 'Nota de Ana'], [12, leo.id, 'Mover carga']])
  assert.deepEqual(f.jobs, [11, 12])
  assert.match(f.revisions[1].yaml, /note/); assert.doesNotMatch(f.revisions[1].yaml, /other/)
})

test('rules that only the server knows stop the combination without writing', options, async () => {
  const second = node('psu2', [port('out', { voltage: 5 })])
  const f = setup(doc([supply, second, sink]))
  await f.save(ana, doc([supply, second, sink], [wire('w1', 'psu')]))
  const result = await f.save(leo, doc([supply, second, sink], [wire('w2', 'psu2')]))
  assert.deepEqual([result.reason, f.project.revision, f.jobs.length], ['rules', 11, 1])
  assert.match(result.message, /Límite de conexiones/)
})

test('a removed collaborator can’t combine or save', options, async () => {
  const f = setup(doc([supply, sink]))
  await f.save(ana, doc([supply, sink, note('note', { author: ana.id })]))
  delete f.members[leo.id]
  await assert.rejects(f.save(leo, doc([supply, { ...sink, position: { x: 5, y: 5 } }])), { status: 403 })
  assert.equal(f.project.revision, 11)
})
