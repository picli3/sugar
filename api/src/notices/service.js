import { error } from '../shared/http.js'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export const noticePageSize = 20

function position(value) {
  if (value === undefined || value === '') return [null, null]
  const [at, id, ...rest] = typeof value === 'string' ? value.split('|') : []
  if (!at || !Number.isFinite(Date.parse(at)) || !uuid.test(id || '') || rest.length) error(400, 'Cursor inválido / Invalid cursor')
  return [at, id]
}

export function createNoticeService({ notices, mailEnabled = false }) {
  return {
    // Runs inside the membership transaction. People don't need a notice about their own action.
    async record(tx, { project, recipient, actor, kind, role = null }) {
      if (recipient === actor) return
      await notices.add(tx, { recipient, projectId: project.id, projectName: project.name, actor, kind, role, mail: mailEnabled })
    },
    async count(user) { return { unread: await notices.unread(user.id) } },
    async list(user, before) {
      const [at, id] = position(before)
      const rows = await notices.page(user.id, noticePageSize + 1, at, id), items = rows.slice(0, noticePageSize)
      return {
        items: items.map(({ cursor, read_at, ...item }) => ({ ...item, unread: !read_at })),
        next: rows.length > noticePageSize ? items.at(-1).cursor : null,
      }
    },
    async read(user, id) {
      if (typeof id !== 'string' || !uuid.test(id)) error(400, 'Identificador inválido / Invalid ID')
      if (!await notices.markRead(user.id, id)) error(404, 'Aviso no encontrado / Notice not found')
      return this.count(user)
    },
  }
}
