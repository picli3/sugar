type Quantity = number | string | undefined
type Language = 'es' | 'en'

function amount(value: Quantity) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}

export function formatQuota(value: Quantity, language: Language, bytes = false, exact = false) {
  const n = amount(value)
  if (n === null) return '—'
  const scale = exact ? 0 : n >= 1e9 ? 3 : n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0
  const unit = ['', 'K', 'M', 'G'][scale] + (bytes ? 'B' : '')
  const number = (n / 1000 ** scale).toLocaleString(language, { maximumFractionDigits: 2 })
  return unit ? number + ' ' + unit : number
}

export function quotaUsage(usage: Quantity, limit: Quantity) {
  const used = amount(usage), total = amount(limit)
  if (used === null || total === null) return null
  const available = Math.max(0, total - used)
  const percent = total ? Math.min(100, used / total * 100) : used ? 100 : 0
  const label = used > total ? 'over' : !total ? 'none' : used && percent < 1 ? '<1%'
    : available && percent > 99 ? '>99%' : Math.round(percent) + '%'
  return { used, available, total, percent, label }
}
