import { createHash, randomBytes } from 'node:crypto'
import { registrationEmail } from '../registration/service.js'
import { preferences } from '../news/preferences.js'
import { error } from '../shared/http.js'

const random = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest('hex')
const invalid = () => error(400, 'externalInvalid')
const conflict = () => error(409, 'externalSignInToLink')
const fields = (input, names) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !names.includes(k) || typeof input[k] !== 'string')) invalid()
}
export const lifetime = 10 * 60 * 1000

// One process owns the temporary proofs. Restarting cancels pending attempts.
// A phase is consumed synchronously before any network or database await.
export function createExternalService({ providers, registration, identities, login, sendVerification, clock = Date.now }) {
  const attempts = new Map()
  function forget(key) {
    clearTimeout(attempts.get(key)?.timer)
    attempts.delete(key)
  }
  function store(key, data) {
    const remaining = data.expires - clock()
    if (remaining <= 0) invalid()
    if (attempts.size >= 5000) error(429, 'externalBusy')
    const timer = setTimeout(() => forget(key), remaining)
    timer.unref()
    attempts.set(key, { ...data, timer })
  }
  function lookup(cookie, phase) {
    if (typeof cookie !== 'string' || !/^[\w-]{43}$/.test(cookie)) invalid()
    const key = digest(cookie), attempt = attempts.get(key)
    if (!attempt || attempt.phase !== phase) invalid()
    if (attempt.expires <= clock()) invalid()
    return attempt
  }
  function take(cookie, phase) {
    const attempt = lookup(cookie, phase)
    forget(digest(cookie))
    return attempt
  }
  async function begin(provider, phase, owner = {}) {
    const adapter = providers.get(provider)
    if (!adapter) error(404, 'externalUnavailable')
    const cookie = random(), { url, ...proof } = await adapter.authorize()
    store(digest(cookie), { ...proof, ...owner, provider, phase, expires: clock() + lifetime })
    return { url, cookie }
  }
  // Shared by sign-in and linking. Each phase only accepts its own attempts.
  async function identify(cookie, phase, input, owner) {
    fields(input, ['provider','code','state','iss','error'])
    const flow = take(cookie, phase)
    if (owner && (flow.userId !== owner.userId || flow.sessionId !== owner.sessionId)) invalid()
    const { provider, ...params } = input
    if (provider !== flow.provider || params.state !== flow.state) invalid()
    if (params.error === 'access_denied' && !params.code) error(400, 'externalCancelled')
    if (params.error || !params.code || params.code.length > 2048) invalid()
    let result
    try { result = await providers.get(provider).exchange(flow, params) }
    catch { invalid() } // Never log upstream bodies, codes, tokens or claims.
    const subject = result?.subject
    if (typeof subject !== 'string' || !subject || /[\s\0]/.test(subject) || Buffer.byteLength(subject) > 255 || flow.expires <= clock()) invalid()
    return { identity: { provider, subject, ...(result.defaults && { defaults: result.defaults }) }, verifiedEmail: result.verifiedEmail, expires: flow.expires }
  }
  const allowRegistration = () => { if (!registration.enabled) error(403, 'externalRegistrationClosed') }
  return {
    providers: [...providers.keys()],
    async start(input) {
      fields(input, ['provider'])
      return begin(input.provider, 'return')
    },
    // The caller must have proved the account again. The attempt belongs to that exact session.
    startLink: (owner, provider) => begin(provider, 'link', owner),
    finishLink: async (owner, cookie, input) => (await identify(cookie, 'link', input, owner)).identity,
    async callback(cookie, input) {
      const { identity, verifiedEmail, expires } = await identify(cookie, 'return', input)
      const session = await login(identity)
      if (session) return session
      allowRegistration()
      let email = null
      if (verifiedEmail) {
        try { email = registrationEmail({ email: verifiedEmail }).email }
        catch (e) { if (e.status !== 400) throw e } // Request a usable email through Sugar instead.
      }
      store(digest(cookie), { phase: email ? 'confirm' : 'email', identity, email, expires })
      return { next: email ? 'confirm' : 'email' }
    },
    checkEmailStep(cookie) {
      allowRegistration()
      lookup(cookie, 'email')
    },
    async email(cookie, input) {
      allowRegistration()
      const { email, language } = registrationEmail(input)
      const { identity } = take(cookie, 'email')
      const proof = random()
      try {
        await sendVerification({ email, language, external: true, url: registration.origin + '/#external-verify=' + proof })
      } catch { error(503, 'externalMailUnavailable') }
      store(digest(cookie), { phase: 'confirm', email, identity, proof: digest(proof), expires: clock() + lifetime })
      return { next: 'verify' }
    },
    async confirm(cookie, input) {
      allowRegistration()
      const { news, ...options } = input || {}
      fields(options, ['language','proof'])
      const choices = preferences(news)
      const { email, identity, proof } = take(cookie, 'confirm')
      if (proof && (!options.proof || digest(options.proof) !== proof)) invalid()
      let id
      try {
        id = await identities.createVerified({ ...identity, verifiedEmail: email, language: options.language, news: choices })
      } catch (e) {
        if (e.code === '23505') conflict()
        throw e
      }
      if (!id) conflict()
      return await login(identity, id) || invalid()
    },
  }
}
