import type { User } from './types'

export type AccountAction = 'deleteUser' | 'reactivateUser' | 'reopenAccount'

export function accountAction(member: Pick<User, 'id' | 'active' | 'closed_at'>, actorId: string, now = Date.now()): AccountAction | null {
  if (member.id === actorId) return null
  if (member.closed_at) {
    const deadline = Date.parse(member.closed_at) + 30 * 24 * 3600 * 1000
    return now < deadline ? 'reopenAccount' : null
  }
  return member.active ? 'deleteUser' : 'reactivateUser'
}
