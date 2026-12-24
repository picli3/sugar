export type SettingsSection = 'profile' | 'security' | 'github' | 'privacy' | 'storage' | 'mail' | 'ai' | 'audit'

export function settingsGroups(admin: boolean) {
  const personal: SettingsSection[] = ['profile', 'security', 'github', 'privacy']
  const administration: SettingsSection[] = ['mail', 'ai', 'storage', 'audit']
  if (!admin) personal.push('storage')
  return { personal, administration: admin ? administration : [] }
}
