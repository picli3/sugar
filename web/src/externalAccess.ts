import { reactive } from 'vue'
import { choices } from './news.ts'
import type { MfaChallenge } from './mfa.ts'
import type { User } from './types.ts'

// Browser side of the external sign-in contract (#71, api/README.md). Repository access to
// GitHub is unrelated and keeps its own callback in github.ts.
export const externalNames = { google: 'Google', github: 'GitHub', x: 'X' } as const
export type ExternalProvider = keyof typeof externalNames
export type ExternalLanguage = 'es' | 'en'
type CallbackParams = { state: string; code?: string; error?: string; iss?: string }
export type ExternalEntry =
  | { kind: 'callback'; provider: ExternalProvider | null; params: CallbackParams | null }
  | { kind: 'proof'; proof: string | null }
export type ReturnTarget = { owner: string; id: string }

const isProvider = (value: unknown): value is ExternalProvider => typeof value === 'string' && Object.hasOwn(externalNames, value)
export const enabledExternal = (value: unknown) => (Object.keys(externalNames) as ExternalProvider[])
  .filter(name => Array.isArray(value) && value.includes(name))

// Read the provider return once and clean the address before anything else runs.
// The values only live in memory until they are sent to the API.
export function takeExternalEntry(location: Pick<Location, 'pathname' | 'search' | 'hash'>, history: Pick<History, 'replaceState'>): ExternalEntry | null {
  const path = /^\/auth\/external(?:\/([^/]*))?(?:\/.*)?$/.exec(location.pathname)
  if (!path) return takeExternalProof(location, history)
  const input = new URLSearchParams(location.search)
  history.replaceState(null, '', '/')
  const provider = isProvider(path[1]) ? path[1] : null
  const params: Record<string, string> = {}
  for (const [name, limit] of Object.entries({ state: 512, code: 2048, error: 64, iss: 512 })) {
    const values = input.getAll(name)
    if (!values.length) continue
    if (values.length > 1 || !values[0] || values[0].length > limit) return { kind: 'callback', provider, params: null }
    params[name] = values[0]
  }
  const valid = provider && params.state && !params.code !== !params.error
  return { kind: 'callback', provider, params: valid ? params as CallbackParams : null }
}

export function takeExternalProof(location: Pick<Location, 'pathname' | 'search' | 'hash'>, history: Pick<History, 'replaceState'>): ExternalEntry | null {
  const proof = new URLSearchParams(location.hash.slice(1)).get('external-verify')
  if (proof === null) return null
  history.replaceState(null, '', location.pathname + location.search)
  // A wrong proof would spend the attempt, so malformed ones never reach the API.
  return { kind: 'proof', proof: /^[\w-]{43}$/.test(proof) ? proof : null }
}

// The API builds this address. Still, never leave Sugar for anything but the chosen provider.
const providerHosts: Record<ExternalProvider, string[]> = {
  google: ['accounts.google.com'], github: ['github.com'], x: ['x.com', 'twitter.com'],
}
export function isProviderUrl(provider: ExternalProvider, value: unknown): value is string {
  if (typeof value !== 'string') return false
  let url: URL
  try { url = new URL(value) } catch { return false }
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && providerHosts[provider].includes(url.hostname)
}

// Only the project to reopen and the language survive the trip, in this tab. Never codes or tokens.
const returnKey = 'sugar:external-return'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export function returnTarget(value: any): ReturnTarget | null {
  return typeof value?.owner === 'string' && uuid.test(value.owner) && typeof value.id === 'string' && uuid.test(value.id)
    ? { owner: value.owner, id: value.id } : null
}
type ReturnStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const tabStore = (): ReturnStore | null => { try { return window.sessionStorage } catch { return null } }
export function saveExternalReturn(language: ExternalLanguage, target: ReturnTarget | null, store = tabStore()) {
  try { store?.setItem(returnKey, JSON.stringify({ language, target: returnTarget(target) })) } catch { /* Signing in works without it. */ }
}
export function takeExternalReturn(store = tabStore()): { language: ExternalLanguage | null; target: ReturnTarget | null } {
  try {
    const saved = JSON.parse(store?.getItem(returnKey) || 'null')
    store?.removeItem(returnKey)
    return { language: saved?.language === 'es' || saved?.language === 'en' ? saved.language : null, target: returnTarget(saved?.target) }
  } catch {
    try { store?.removeItem(returnKey) } catch { /* Storage is not available. */ }
    return { language: null, target: null }
  }
}

// Message keys of i18n.ts. Server text is never shown, so it can't reveal which identifier conflicted.
export type ExternalFailure = { key: string; wait: string }
const known = ['externalInvalid', 'externalCancelled', 'externalUnavailable', 'externalRegistrationClosed', 'externalDenied',
  'externalSignInToLink', 'externalMailUnavailable', 'mfaRateLimited']
const fail = (key: string, wait = '60'): never => { throw Object.assign(new Error(key), { external: { key, wait } }) }
export const externalFailure = (error: unknown): ExternalFailure =>
  (error as { external?: ExternalFailure } | null)?.external || { key: 'externalTemporary', wait: '60' }

async function post(action: string, body: object, request: typeof fetch) {
  const response = await request('/api/auth/external/' + action, {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(35000),
  })
  const value = await response.json().catch(() => null)
  if (response.ok) return value
  if (known.includes(value?.error)) fail(value.error)
  if (response.status === 429) fail('rateLimitWait', response.headers.get('Retry-After') || '60')
  if (response.status >= 500) fail('externalTemporary')
  return fail(action === 'email' ? 'externalEmailInvalid' : 'externalInvalid')
}

export async function startExternal(provider: ExternalProvider, request: typeof fetch = fetch): Promise<string> {
  const url: unknown = (await post('start', { provider }, request))?.url
  return isProviderUrl(provider, url) ? url : fail('externalTemporary')
}

// After these the attempt no longer exists on the server and the person must start again.
const final = known.filter(key => key !== 'externalUnavailable')
export type ExternalStep = 'callback' | 'email' | 'sent' | 'confirm' | 'failed'

let flows = 0
// Lives outside the component so that reading the privacy page doesn't lose a pending signup.
export function createExternalFlow(entry: ExternalEntry, done: (result: User | MfaChallenge) => void | Promise<void>, request: typeof fetch = fetch) {
  let params = entry.kind === 'callback' ? entry.params : null
  const proof = entry.kind === 'proof' ? entry.proof : null
  const usable = !!(params || proof)
  const state = reactive({
    step: (!usable ? 'failed' : proof ? 'confirm' : 'callback') as ExternalStep,
    provider: entry.kind === 'callback' ? entry.provider : null,
    failure: (usable ? null : { key: 'externalInvalid', wait: '' }) as ExternalFailure | null,
    busy: false, email: '', news: choices(true),
  })
  async function send(action: 'callback' | 'email' | 'confirm', body: object) {
    if (state.busy) return
    state.busy = true
    state.failure = null
    try {
      const result = await post(action, body, request)
      if (result?.mfaRequired === true || typeof result?.id === 'string') await done(result)
      else if (action === 'callback' && (result?.next === 'email' || result?.next === 'confirm')) state.step = result.next
      else if (action === 'email' && result?.next === 'verify') state.step = 'sent'
      else fail('externalTemporary')
    } catch (error) {
      state.failure = externalFailure(error)
      if (action === 'callback' || final.includes(state.failure.key)) state.step = 'failed'
    } finally { state.busy = false }
  }
  return {
    id: ++flows,
    state,
    async callback() {
      const input = params
      params = null
      if (input) await send('callback', { provider: state.provider, ...input })
    },
    email: (language: ExternalLanguage) => send('email', { email: state.email, language }),
    confirm: (language: ExternalLanguage) => send('confirm', { language, news: { ...state.news }, ...(proof ? { proof } : {}) }),
  }
}
export type ExternalFlow = ReturnType<typeof createExternalFlow>
