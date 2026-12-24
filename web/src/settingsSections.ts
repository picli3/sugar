export type SettingsSection = 'profile' | 'security' | 'github' | 'privacy' | 'notifications' | 'storage' | 'mail' | 'ai' | 'audit'

export function settingsGroups(admin: boolean) {
  const personal: SettingsSection[] = ['profile', 'security', 'github', 'privacy', 'notifications']
  const administration: SettingsSection[] = ['mail', 'ai', 'storage', 'audit']
  if (!admin) personal.push('storage')
  return { personal, administration: admin ? administration : [] }
}
