export type SettingsSection = 'profile' | 'security' | 'github' | 'privacy' | 'notifications' | 'storage' | 'mail' | 'ai' | 'audit' | 'news'

export function settingsGroups(admin: boolean) {
  const personal: SettingsSection[] = ['profile', 'security', 'github', 'privacy', 'notifications']
  const administration: SettingsSection[] = ['mail', 'ai', 'storage', 'audit', 'news']
  if (!admin) personal.push('storage')
  return { personal, administration: admin ? administration : [] }
}
