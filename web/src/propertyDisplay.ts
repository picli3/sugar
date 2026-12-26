// Properties are untrusted project data; only absolute web links become clickable.
export function propertyUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return ''
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}

export function blockProperties(properties?: Record<string, unknown>) {
  return Object.entries(properties || {}).filter(([key]) => !['notes', 'url', 'urls'].includes(key))
}

export function visibleProperties(properties?: Record<string, unknown>, keys?: string[]) {
  if (!Array.isArray(keys) || !keys.length) return []
  const selected = new Set(keys)
  return blockProperties(properties).filter(([key]) => selected.has(key))
}

export function formatProperty(value: unknown) {
  return typeof value === 'string' ? value : value == null ? '—' : JSON.stringify(value)
}
