import { person, people } from '../shared/identity.js'
import crypto from 'node:crypto'
import { documentDiff } from '../shared/document-diff.js'
import { error, requiredText } from '../shared/http.js'
import { requireEdit, requireProjectAccess, projectPermissions } from '../auth/policies.js'
import { normalizeColorLiterals, parseYaml, stringify, validateProject, revisionSummary } from '../model.js'
import { repositorySettings } from './validation.js'
import { revisionPageInput, revisionPageResult, bigintPageInput, identifierPageInput, identifierPageResult } from '../shared/pagination.js'
import { projectPageInput, projectPageResult } from './pagination.js'
import { authorProfiles, recoverTextAuthors, textAuthors, verifyTextAuthors, withoutTextAuthors } from './text-authorship.js'

export function createProjectService({ projects, recordLibraryReferences, libraryUpdates, transaction, storage, enqueue, categoryIcons, replaceEmbeddedImages, attachImages = async () => {}, attachSchematics = async () => {}, recordNotice = async () => {}, syncTargets }) {
  const get = async (id, user, options, tx, lock = false) => {
    const project = requireProjectAccess(await projects.find(id, user.id, tx, lock), user, options)
    const yaml = isTeam(project, user) ? project.yaml : withoutTextAuthors(project.yaml)
    return person({ ...project, yaml, permissions: projectPermissions(project, user) }, user, 'creator')
  }
  // Signed-in visitors of a public project are readers, but not part of its team.
  const isTeam = (project, user) => project.created_by === user.id || user.role === 'Admin' || ['editor', 'reader'].includes(project.member_role)
  const profiles = async (id, authors, tx) => {
    const ids = [...new Set(authors)].filter(Boolean)
    return ids.length ? authorProfiles(await projects.textAuthors(ids, tx), id) : {}
  }
  // The same document without author IDs is what leaves Sugar for GitHub.
  const synchronize = (id, revision, yaml, tx, target) => enqueue('project', id, revision, withoutTextAuthors(yaml), tx, target)
  const publicResult = async project => {
    // Anonymous and link readers only ever see the optional public name.
    const { id, name, yaml, revision, creator, visibility } = person(project, null, 'creator')
    return { id, name, yaml: withoutTextAuthors(yaml), revision, creator, visibility, category_icons: await categoryIcons(yaml) }
  }
  const write = (id, action) => storage ? storage.write('project', id, action) : transaction(action)
  return {
    get,
    // The editor also needs the public identity of the people who signed texts. Only the team gets it.
    async open(id, user) {
      const project = await get(id, user)
      if (!isTeam(project, user)) return project
      const authors = project.yaml.includes('author') ? [...textAuthors(parseYaml(project.yaml)).values()] : []
      return { ...project, text_authors: await profiles(id, project.permissions.canEdit ? [...authors, user.id] : authors) }
    },
    async exported(id, user) { return withoutTextAuthors((await get(id, user)).yaml) },
    async browse(user, query) {
      const page = await projects.browse(user, query)
      return libraryUpdates ? libraryUpdates(page, user) : page
    },
    async icons(id, user, query = {}) {
      const project = await get(id, user), base = query.baseRevision
      if (Object.keys(query).some(key => key !== 'baseRevision') || (base !== undefined && (typeof base !== 'string' || !/^[1-9]\d{0,9}$/.test(base) || Number(base) > 2147483647))) error(400, 'Revisión de contexto inválida / Invalid context revision')
      if (base !== undefined && Number(base) !== project.revision) error(409, 'El proyecto cambió; recarga para actualizar sus iconos / Project changed; reload to update its icons')
      return categoryIcons(project.yaml)
    },
    list: async user => people(await projects.list(user), user, 'creator'),
    async page(user, query) {
      const input = projectPageInput(query)
      const page = await projects.page(user, input)
      return projectPageResult(page.rows, input.limit, item => person(item, user, 'creator'), page.more)
    },
    async setFavorite(id, user, input) {
      const favorite = input?.favorite
      if (typeof favorite !== 'boolean') error(400, 'Favorito inválido / Invalid favorite')
      await transaction(async tx => {
        requireProjectAccess(await projects.access(id, user.id, tx, true), user)
        await projects.setFavorite(id, user.id, favorite, tx)
      })
      return { favorite }
    },
    async public(id) {
      const project = await projects.public(id)
      if (!project) error(404, 'Proyecto público no encontrado')
      return publicResult(project)
    },
    async shared(token) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) error(404, 'Enlace no encontrado')
      const project = await projects.shared(token)
      if (!project) error(404, 'Enlace no encontrado')
      return publicResult(project)
    },
    async members(id, user) { await get(id, user, { ownerOnly: true }); return projects.members(id) },
    async membersPage(id, user, query) {
      await get(id, user, { ownerOnly: true })
      const input = identifierPageInput(query), page = await projects.membersPage(id, input)
      return identifierPageResult(page.rows, input.limit, ({ id, ...member }) => member, page.more)
    },
    async setMember(id, user, input) {
      await get(id, user, { ownerOnly: true })
      const email = requiredText(input.email, 'Email').toLowerCase(), role = input.role
      if (!['editor', 'reader'].includes(role)) error(400, 'Permiso de proyecto inválido')
      return transaction(async tx => {
        const current = await get(id, user, { ownerOnly: true }, tx, true)
        const account = await projects.memberAccount(email, tx)
        if (!account) error(404, 'Usuario activo no encontrado')
        if (account.id === current.created_by) error(400, 'El propietario mantiene acceso al proyecto')
        if (role === 'editor' && account.role === 'view') error(400, 'Los usuarios con rol view solo pueden ser lectores')
        // The project row is locked, so concurrent requests compare against the committed role.
        const previous = await projects.memberRole(id, account.id, tx)
        if (previous !== role) {
          await projects.setMember(id, account.id, role, tx)
          await recordNotice(tx, { project: current, recipient: account.id, actor: user.id, kind: previous ? 'changed' : 'granted', role })
        }
        return { user_id: account.id, email: account.email, role, active: account.active }
      })
    },
    async removeMember(id, user, memberId) {
      await get(id, user, { ownerOnly: true })
      await transaction(async tx => {
        const current = await get(id, user, { ownerOnly: true }, tx, true)
        if (memberId === current.created_by) error(400, 'El propietario mantiene acceso al proyecto')
        const removed = await projects.removeMember(id, memberId, tx)
        if (removed) await recordNotice(tx, { project: current, recipient: removed, actor: user.id, kind: 'revoked' })
      })
    },
    async create(user, input) {
      requireEdit(user)
      const submitted = normalizeColorLiterals(requiredText(input.yaml || stringify({ name: input.name || 'Nuevo proyecto', nodes: [], edges: [] }), 'YAML'))
      const project = validateProject(submitted, { previousYaml: null })
      // Whoever imports a document adds its texts; authors claimed in the file are not evidence.
      const { yaml } = await verifyTextAuthors({ yaml: submitted, project, userId: user.id })
      if (yaml !== submitted) parseYaml(yaml)
      const id = crypto.randomUUID(), summary = revisionSummary(input.summary, 'Proyecto creado')
      await write(id, async tx => {
        await projects.create(id, project.name, yaml, user.id, tx)
        await attachImages(yaml, 'project', id, user, tx)
        await attachSchematics(project, 'project', id, user, tx)
        await recordLibraryReferences?.(tx, id, 1, project)
        await projects.addRevision(id, 1, yaml, user.id, summary, tx)
      })
      return { id, revision: 1 }
    },
    async settings(id, user, input, sessionId) {
      const current = await get(id, user, { ownerOnly: true })
      const visibility = input.visibility
      if (!['public', 'private'].includes(visibility)) error(400, 'Visibilidad inválida')
      let { repository, branch } = repositorySettings(input)
      const expected = Number(input.expectedSettingsVersion)
      if (!Number.isInteger(expected) || expected < 1) error(400, 'Versión de configuración inválida')
      const authorize = ['sync_installation_id','sync_repository_id','sync_confirm_public'].some(key => Object.hasOwn(input, key))
      let grant
      if (authorize) {
        if (!repository || !syncTargets) error(400, 'GITHUB_INPUT_INVALID')
        grant = await syncTargets.prepare(current, user, sessionId, input, repository, branch)
        repository = grant.repository
      }
      const before = { visibility: current.visibility, sync_repository: current.sync_repository, sync_branch: current.sync_branch }
      const after = { visibility, sync_repository: repository, sync_branch: branch, ...(authorize ? { sync_authorized: true } : {}) }
      if (authorize || JSON.stringify(before) !== JSON.stringify(after)) {
        const changedTarget = authorize || repository !== current.sync_repository || branch !== current.sync_branch
        const mutate = repository && changedTarget ? action => write(id, action) : transaction
        await mutate(async tx => {
          await get(id, user, { ownerOnly: true }, tx, true)
          const saved = await projects.settings(id, expected, visibility, repository, branch, tx)
          if (!saved) error(409, 'La configuración cambió; recarga antes de guardar')
          if (changedTarget && syncTargets) await syncTargets.save(tx, id, grant)
          await projects.addSettingsHistory(id, user.id, before, after, tx)
          if (changedTarget) await projects.skipPendingSync(id, tx)
          if (repository && changedTarget) await synchronize(id, saved.revision, saved.yaml, tx, { repository, branch })
        })
      }
      return get(id, user)
    },
    async settingsHistory(id, user) { await get(id, user); return people(await projects.settingsHistory(id), user, 'author') },
    async settingsHistoryPage(id, user, query) {
      requireProjectAccess(await projects.access(id, user.id), user)
      const input = bigintPageInput(query)
      const page = await projects.settingsHistoryPage(id, input)
      return identifierPageResult(page.rows, input.limit, item => person(item, user, 'author'), page.more)
    },
    async shareStatus(id, user) {
      await get(id, user, { ownerOnly: true })
      return projects.shareStatus(id)
    },
    async share(id, user, input) {
      const project = await get(id, user, { ownerOnly: true })
      if (project.visibility === 'public') return { path: `/?public=${project.id}` }
      const expiresAt = input?.expiresAt
      if (expiresAt != null && (typeof expiresAt !== 'string' || !(Date.parse(expiresAt) > Date.now()) ||
          new Date(expiresAt).toISOString() !== expiresAt)) {
        error(400, 'Selecciona una fecha futura / Select a future date')
      }
      const link = await projects.share(project.id, crypto.randomBytes(32).toString('base64url'), expiresAt)
      if (!link) error(409, 'Vuelve a abrir el proyecto / Reopen the project')
      return { path: `/?share=${link.share_token}`, expiresAt: link.share_expires_at }
    },
    async revokeShare(id, user) { await get(id, user, { ownerOnly: true }); await projects.revokeShare(id) },
    async save(id, user, input) {
      const previous = await get(id, user, { edit: true })
      const submitted = normalizeColorLiterals(requiredText(input.yaml, 'YAML'))
      const project = validateProject(submitted, { previousYaml: previous.yaml }), expected = Number(input.expectedRevision)
      if (!Number.isInteger(expected) || expected < 1) error(400, 'Revisión esperada inválida')
      const summary = revisionSummary(input.summary, 'Proyecto actualizado')
      return write(id, async tx => {
        const current = await get(id, user, { edit: true }, tx, true)
        if (current.revision !== expected) error(409, 'El proyecto cambió; recarga antes de guardar')
        // Compare with the locked document: it holds the last authors the server verified.
        const { yaml, authors } = await verifyTextAuthors({ yaml: submitted, project, previous: current.yaml, userId: user.id,
          recover: ids => recoverTextAuthors(ids, nodeId => projects.revisionMentioning(id, nodeId, tx)) })
        if (yaml !== submitted) parseYaml(yaml) // Added authors count toward the document limits.
        const saved = await projects.save(id, expected, project.name, yaml, tx)
        if (!saved) error(409, 'El proyecto cambió; recarga antes de guardar')
        const revision = saved.revision
        await attachImages(yaml, 'project', id, user, tx)
        await attachSchematics(project, 'project', id, user, tx)
        await recordLibraryReferences?.(tx, id, revision, project)
        await projects.addRevision(id, revision, yaml, user.id, summary, tx)
        if (current.sync_repository) await synchronize(id, revision, yaml, tx, { repository: current.sync_repository, branch: current.sync_branch })
        // The editor reconciles its open copy with the authors that were actually stored.
        return authors.size ? { revision, annotation_authors: Object.fromEntries(authors), text_authors: await profiles(id, authors.values(), tx) } : { revision }
      })
    },
    async revisions(id, user) { await get(id, user); return people(await projects.revisions(id), user, 'author') },
    async revisionsPage(id, user, query) {
      requireProjectAccess(await projects.access(id, user.id), user)
      const input = revisionPageInput(query)
      const page = await projects.revisionsPage(id, input)
      return revisionPageResult(people(page.rows, user, 'author'), input.limit, 'revision', page.more)
    },
    async revision(id, user, revision) {
      const project = await get(id, user)
      const saved = await projects.revision(id, revision)
      if (!saved) error(404, 'Revisión no encontrada')
      return isTeam(project, user) ? saved.yaml : withoutTextAuthors(saved.yaml)
    },
    async diff(id, user, input) {
      const project = await get(id, user), visible = yaml => isTeam(project, user) ? yaml : withoutTextAuthors(yaml)
      const a = Number(input.from), b = Number(input.to)
      if (!Number.isInteger(a) || !Number.isInteger(b)) error(400, 'Selecciona dos revisiones')
      const rows = await projects.comparison(id, a, b)
      const one = rows.find(r => r.revision === a), two = rows.find(r => r.revision === b)
      if (!one || !two) error(404, 'Revisión no encontrada')
      return documentDiff('project.yaml', visible(one.yaml), visible(two.yaml), `revision ${a}`, `revision ${b}`)
    },
    async restore(id, user, input) {
      await get(id, user, { edit: true })
      const wanted = Number(input.revision), expected = Number(input.expectedRevision)
      if (!Number.isInteger(wanted) || !Number.isInteger(expected)) error(400, 'Revisión inválida')
      const source = await projects.revision(id, wanted)
      if (!source) error(404, 'Revisión no encontrada')
      const revision = await write(id, async tx => {
        const current = await get(id, user, { edit: true }, tx, true)
        const yaml = normalizeColorLiterals(await replaceEmbeddedImages(source.yaml, 'project', tx, { ownerId: user.id }))
        const doc = validateProject(yaml)
        const saved = await projects.save(id, expected, doc.name, yaml, tx)
        if (!saved) error(409, 'El proyecto cambió; recarga antes de restaurar')
        const revision = saved.revision
        await attachImages(yaml, 'project', id, user, tx)
        await attachSchematics(doc, 'project', id, user, tx)
        await recordLibraryReferences?.(tx, id, revision, doc)
        await projects.addRevision(id, revision, yaml, user.id, `Restaurada revisión ${wanted}`, tx)
        if (current.sync_repository) await synchronize(id, revision, yaml, tx, { repository: current.sync_repository, branch: current.sync_branch })
        return revision
      })
      return { revision }
    },
  }
}
