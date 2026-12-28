// Private notices about the reader's own access to projects. Contract: api/src/notices (#91).
export type Notice = {
  id: string; kind: 'granted' | 'changed' | 'revoked'; role: 'editor' | 'reader' | null
  project_id: string | null; project_name: string; actor: string | null
  created_at: string; unread: boolean; can_open: boolean
}
export type BellTab = 'projects' | 'news'
type Language = 'es' | 'en'

export const noticeLabels = {
  es: {
    title: 'Avisos', projects: 'Proyectos', news: 'Novedades', unread: 'sin leer', empty: 'Sin avisos de proyectos',
    mark: 'Marcar como leído', open: 'Abrir proyecto', more: 'Ver más', someone: 'Un usuario de Sugar', closed: 'Ya no tienes acceso a este proyecto.',
    unavailable: 'El proyecto ya no está disponible o no tienes acceso.', discard: '¿Abrir el proyecto y descartar los cambios sin guardar?',
  },
  en: {
    title: 'Notifications', projects: 'Projects', news: 'News', unread: 'unread', empty: 'No project notices',
    mark: 'Mark as read', open: 'Open project', more: 'Load more', someone: 'A Sugar user', closed: 'You no longer have access to this project.',
    unavailable: 'The project is no longer available or you do not have access.', discard: 'Open the project and discard unsaved changes?',
  },
}

export function noticeText(notice: Pick<Notice, 'kind' | 'role' | 'actor'>, language: Language) {
  const actor = notice.actor || noticeLabels[language].someone, editor = notice.role === 'editor'
  if (language === 'en') {
    const role = editor ? 'edit' : 'read'
    return { granted: `${actor} gave you ${role} access`, changed: `${actor} changed your access. You now have ${role} access`, revoked: `${actor} removed your access` }[notice.kind]
  }
  const role = editor ? 'edición' : 'lectura'
  return { granted: `${actor} te dio acceso de ${role}`, changed: `${actor} cambió tu acceso. Ahora es de ${role}`, revoked: `${actor} retiró tu acceso` }[notice.kind]
}

export const badge = (count: number) => count > 99 ? '99+' : String(count)
export const bellLabel = (count: number, language: Language) => {
  const text = noticeLabels[language]
  return count ? `${text.title} · ${count} ${text.unread}` : text.title
}
// Open on whatever is pending, project notices first.
export const initialTab = (counts: Record<BellTab, number>): BellTab => !counts.projects && counts.news ? 'news' : 'projects'
export function tabFromKey(current: BellTab, key: string): BellTab | null {
  if (key === 'Home') return 'projects'
  if (key === 'End') return 'news'
  return key === 'ArrowLeft' || key === 'ArrowRight' ? (current === 'projects' ? 'news' : 'projects') : null
}

// A notice that arrives between two pages must not repeat rows already shown.
export function appendNotices(current: Notice[], next: Notice[]) {
  const known = new Set(current.map(item => item.id))
  return [...current, ...next.filter(item => !known.has(item.id))]
}

// Email links use /#project=<id>. The address is cleaned so a reload doesn't open it again.
export function takeProjectLink(location: Pick<Location, 'hash' | 'pathname' | 'search'>, history: Pick<History, 'replaceState' | 'state'>) {
  const id = /^#project=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(location.hash)?.[1]
  if (id) history.replaceState(history.state, '', location.pathname + location.search)
  return id || ''
}

// Keep the UUID in this tab across the external sign-in redirect. It grants no access.
export function resumeNoticeLink(id: string, externalReturn: boolean, storage?: Pick<Storage, 'setItem' | 'getItem' | 'removeItem'>) {
  const key = 'sugar:notice-project'
  try {
    const tab = storage ?? window.sessionStorage
    const saved = externalReturn && tab.getItem(key)
    if (id) tab.setItem(key, id)
    else tab.removeItem(key)
    if (!id && saved && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(saved)) return saved
  } catch { /* Direct sign-in still works without storage. */ }
  return id
}
