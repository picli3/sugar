import bcrypt from 'bcryptjs'
import { mfaCode, mfaObject } from '../mfa/input.js'
import { error } from '../shared/http.js'
import { reportFailure } from '../shared/logging.js'

// Sign-in methods of the authenticated account (#73). The GitHub repository connection
// lives in github-link/ and is never read or changed here.
export function createAccessService({ repository, users, external, profiles, mail, runCredential = task => task(), comparePassword = bcrypt.compare }) {
  const available = provider => external.providers.includes(provider)
  // Accounts with a password repeat it. The rest need a recent session, checked under lock.
  async function prove(user, sessionId, input) {
    const factor = input.code === undefined ? {} : mfaCode(input), password = input.currentPassword
    const expectedHash = await runCredential(async () => {
      const hash = await users.activePasswordHash(user.id)
      if (hash === null) return null
      if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024 || !(await comparePassword(password, hash))) error(400, 'accessPasswordInvalid')
      return hash
    })
    return { userId: user.id, sessionId, expectedHash, ...factor }
  }
  // The change is already saved, so a mail failure never undoes or hides it.
  async function notify(account, purpose, provider) {
    if (!account.email_verified_at) return
    try { await mail.sendAccountMessage({ email: account.email, language: account.language, purpose, provider }) }
    catch { reportFailure('Account notification failed', {}) }
  }
  return {
    async status(user, sessionId) {
      const { linked, ...account } = await repository.status(user.id, sessionId)
      const usable = linked.filter(row => available(row.provider)).map(row => row.provider)
      return { ...account, methods: ['google', 'github', 'x'].flatMap(provider => {
        const row = linked.find(row => row.provider === provider)
        if (!row && !available(provider)) return []
        return [{ provider, available: available(provider), linkedAt: row?.linked_at ?? null,
          removable: !!row && (account.password || usable.some(name => name !== provider)) }]
      }) }
    },
    async begin(user, sessionId, input) {
      mfaObject(input, ['provider', 'currentPassword', 'code', 'recovery'])
      if (!available(input.provider)) error(404, 'externalUnavailable')
      await repository.authorizeLink(await prove(user, sessionId, input), input.provider)
      return external.startLink({ userId: user.id, sessionId }, input.provider)
    },
    async complete(user, sessionId, cookie, input) {
      const owner = { userId: user.id, sessionId }, identity = await external.finishLink(owner, cookie, input)
      await notify(await repository.link(owner, identity), 'method_linked', identity.provider)
      await profiles?.apply(user, identity)
      return { linked: identity.provider }
    },
    async unlink(user, sessionId, input) {
      mfaObject(input, ['provider', 'currentPassword', 'code', 'recovery'])
      if (typeof input.provider !== 'string') error(400, 'mfaInputInvalid')
      await notify(await repository.unlink(await prove(user, sessionId, input), input.provider, available), 'method_unlinked', input.provider)
      return { unlinked: input.provider }
    },
    async password(user, sessionId, input) {
      mfaObject(input, ['newPassword', 'code', 'recovery'])
      const fresh = input.newPassword
      if (typeof fresh !== 'string' || fresh.length < 12 || Buffer.byteLength(fresh) > 72) error(400, 'accessPasswordRules')
      if (await users.activePasswordHash(user.id) !== null) error(409, 'accessChanged')
      const proof = await prove(user, sessionId, input)
      const { user: account, session } = await repository.setPassword(proof, await runCredential(() => bcrypt.hash(fresh, 12)))
      await notify(account, 'password_added')
      return session
    },
  }
}
