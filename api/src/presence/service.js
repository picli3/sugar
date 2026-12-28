import { error } from '../shared/http.js'
import { teamLimit } from './repository.js'

// The page signals every 30 s. Browsers may slow a background tab to one timer per minute, so the
// margin still tolerates one lost signal. A closed last tab turns off after this margin.
export const presenceWindowMs = 120_000
const quietMs = 10_000

// `access` returns the project row with the caller's membership. All times come from the server.
export function createPresenceService({ presence, access, now = () => new Date() }) {
  async function team(projectId, user, details) {
    const project = await access(projectId, user.id)
    if (!project) error(404, 'Proyecto no encontrado')
    // Signed-in visitors of a public project can read it, but are not part of its team.
    const member = project.created_by === user.id || user.role === 'Admin' || ['editor', 'reader'].includes(project.member_role)
    if (!member) error(403, 'Solo el equipo del proyecto puede consultar sus miembros / Only the project team can see its members')
    const at = now(), rows = await presence.team(projectId, at.toISOString(), details)
    const online = seen => !!seen && at.getTime() - new Date(seen).getTime() < presenceWindowMs
    return {
      items: rows.slice(0, teamLimit).map(row => ({
        id: row.id, role: row.role, online: online(row.seen_at), ...(details ? { name: row.name ?? null, avatar: row.avatar ?? null } : {}),
      })),
      more: rows.length > teamLimit,
    }
  }
  return {
    beat: sessionId => presence.beat(sessionId, now().toISOString(), quietMs),
    team: (projectId, user) => team(projectId, user, true),
    // Same people without names or photos, light enough to poll.
    status: (projectId, user) => team(projectId, user, false),
  }
}
