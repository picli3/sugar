import { externalNames, isProviderUrl, type ExternalEntry, type ExternalProvider } from './externalAccess.ts'
import { sessionRequest } from './sessionRequest.ts'

// Sign-in methods of the current account (#73). Repository access to GitHub is in github.ts.
export type AccessMethod = { provider: ExternalProvider; available: boolean; linkedAt: string | null; removable: boolean }
export type AccessStatus = { password: boolean; mfa: boolean; recent: boolean; methods: AccessMethod[] }
export type LinkReturn = Extract<ExternalEntry, { kind: 'callback' }>
export type AccessProof = { currentPassword?: string; code?: string; recovery?: boolean }

// The provider returns to the same address for signing in and linking. This tab remembers which
// one it started, only to choose the screen: the API keeps both kinds of attempts apart.
const linkKey = 'sugar:external-link'
type LinkStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const tabStore = (): LinkStore | null => { try { return window.sessionStorage } catch { return null } }
export function markLink(provider: ExternalProvider | null, store = tabStore()) {
  try { provider ? store?.setItem(linkKey, provider) : store?.removeItem(linkKey) } catch { /* Storage is not available. */ }
}
export function takeLinkReturn(entry: ExternalEntry | null, store = tabStore()): LinkReturn | null {
  let provider: string | null = null
  try { provider = store?.getItem(linkKey) ?? null } catch { /* Storage is not available. */ }
  markLink(null, store)
  return provider && entry?.kind === 'callback' && entry.provider === provider ? entry : null
}

// Message keys of i18n.ts. Unknown server text is never shown.
const keys: Record<string, string> = {
  accessPasswordInvalid: 'mfaPasswordInvalid', accessRecentRequired: 'accessRecentRequired', accessChanged: 'accessChanged',
  accessAlreadyLinked: 'accessChanged', accessNotLinked: 'accessChanged', accessIdentityTaken: 'accessIdentityTaken',
  accessLastMethod: 'accessLastMethod', accessPasswordRules: 'registrationPasswordHint', externalUnavailable: 'accessUnavailable',
  externalInvalid: 'accessInvalid', externalCancelled: 'accessCancelled', mfaInvalid: 'mfaInvalid', mfaRateLimited: 'mfaRateLimited',
  mfaInputInvalid: 'mfaInputInvalid', mfaKeyMissing: 'mfaKeyMissing', mfaSecretInvalid: 'mfaSecretInvalid',
}
export type AccessFailure = { key: string; wait: string }
export const accessFailure = (error: unknown): AccessFailure => (error as { access?: AccessFailure } | null)?.access || { key: 'accessFailed', wait: '60' }

async function send(path: string, body: object | undefined, request: typeof fetch) {
  const response = await request('/api/me/access' + path, body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(35000) }
    : { credentials: 'same-origin' })
  const value = await response.json().catch(() => null)
  if (response.ok && value) return value
  const key = Object.hasOwn(keys, value?.error) ? keys[value.error] : response.status === 429 ? 'rateLimitWait' : 'accessFailed'
  throw Object.assign(new Error(key), { access: { key, wait: response.headers.get('Retry-After') || '60' } })
}

export async function accessStatus(request: typeof fetch = sessionRequest): Promise<AccessStatus> {
  const value = await send('', undefined, request)
  return { password: value.password === true, mfa: value.mfa === true, recent: value.recent === true,
    methods: (Array.isArray(value.methods) ? value.methods : []).filter((item: AccessMethod) => Object.hasOwn(externalNames, item?.provider)) }
}
export async function startLink(provider: ExternalProvider, proof: AccessProof, request: typeof fetch = sessionRequest): Promise<string> {
  const { url } = await send('/link', { provider, ...proof }, request)
  if (!isProviderUrl(provider, url)) throw new Error('accessFailed')
  return url
}
export async function finishLink(entry: LinkReturn, request: typeof fetch = sessionRequest) {
  if (!entry.params) throw Object.assign(new Error('accessInvalid'), { access: { key: 'accessInvalid', wait: '' } })
  await send('/link/complete', { provider: entry.provider, ...entry.params }, request)
}
export const unlinkMethod = (provider: ExternalProvider, proof: AccessProof, request: typeof fetch = sessionRequest) => send('/unlink', { provider, ...proof }, request)
export const addPassword = (newPassword: string, proof: AccessProof, request: typeof fetch = sessionRequest) => send('/password', { newPassword, ...proof }, request)
