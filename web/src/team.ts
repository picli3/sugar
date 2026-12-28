// Project team with its connection state. Contract: api/src/presence (#93).
export type TeamStatus = { id: string; role: 'owner' | 'editor' | 'reader'; online: boolean }
export type TeamMember = TeamStatus & { name: string | null; avatar: string | null }
type Language = 'es' | 'en'

export const teamPollMs = 30_000
// Matches the server margin: without news for this long, nobody can be shown as connected.
export const teamStaleMs = 120_000

export const teamLabels = {
  es: {
    title: 'Equipo del proyecto', owner: 'Propietario', editor: 'Editor', reader: 'Lector', online: 'Conectado', offline: 'Desconectado',
    someone: 'Usuario de Sugar', you: 'tú', rest: '{count} personas más. Ver el equipo', close: 'Cerrar', more: 'Se muestran las primeras {count} personas.',
  },
  en: {
    title: 'Project team', owner: 'Owner', editor: 'Editor', reader: 'Reader', online: 'Online', offline: 'Offline',
    someone: 'Sugar user', you: 'you', rest: '{count} more people. View the team', close: 'Close', more: 'Showing the first {count} people.',
  },
}

export function memberName(member: Pick<TeamMember, 'id' | 'name'>, me: string, language: Language) {
  const text = teamLabels[language], name = member.name || text.someone
  return member.id === me ? `${name} (${text.you})` : name
}
export function memberDetails(member: TeamStatus, language: Language) {
  const text = teamLabels[language]
  return `${text[member.role]} · ${member.online ? text.online : text.offline}`
}

// Connected people first, otherwise the order of the server: the visible avatars are the useful ones.
export function teamSlots(members: TeamMember[], limit: number) {
  const sorted = [...members].sort((a, b) => Number(b.online) - Number(a.online))
  const shown = sorted.length > limit ? sorted.slice(0, limit - 1) : sorted
  return { sorted, shown, rest: sorted.length - shown.length }
}

// Applies a light status update, or returns null when people or roles changed and the team must be read again.
export function applyStatus(members: TeamMember[], status: TeamStatus[]) {
  const current = new Map(status.map(item => [item.id, item]))
  if (status.length !== members.length || members.some(member => current.get(member.id)?.role !== member.role)) return null
  return members.map(member => ({ ...member, online: current.get(member.id)!.online }))
}
