import { lockCurrentAccount, rotateMfaSession } from '../mfa/accounts.js'
import { consumeFactor } from '../mfa/proofs.js'
import { error } from '../shared/http.js'

// A session starts right after a full sign-in, so its age proves recent authentication
// for accounts that have no password to repeat.
const recent = "created_at>clock_timestamp()-interval '10 minutes'"
const denied = (status, message) => ({ status, message })
const signedOut = () => denied(401, 'Sesión inválida o caducada. Vuelve a entrar.')

// Every change locks the account first, then its session and factor, like the MFA changes.
export function createAccessRepository({ q, transaction, secretBox }) {
  // Denials are returned, not thrown, so that a failed factor stays counted.
  async function change(task) {
    const result = await transaction(task)
    // A wrong factor must not sign the browser out: 401 is kept for lost sessions.
    if (result.status) error(result.message === 'mfaInvalid' ? 400 : result.status, result.message)
    return result.value
  }
  async function prove(tx, { userId, sessionId, expectedHash, code, recovery }) {
    const user = await lockCurrentAccount(tx, userId, sessionId)
    if (!user) return signedOut()
    if (user.password_hash !== expectedHash) return denied(409, 'accessChanged')
    if (expectedHash === null && !(await tx(`SELECT ${recent} AS recent FROM user_sessions WHERE id=$1`, [sessionId])).rows[0].recent) {
      return denied(403, 'accessRecentRequired')
    }
    const factor = await consumeFactor(tx, secretBox, userId, { code, recovery })
    return factor.status ? factor : { user, mfa: factor.enabled }
  }
  const linked = async (tx, userId) => (await tx('SELECT provider FROM external_identities WHERE user_id=$1', [userId])).rows.map(row => row.provider)

  return {
    async status(userId, sessionId) {
      const account = (await q(`SELECT u.password_hash IS NOT NULL AS password,
        EXISTS(SELECT 1 FROM mfa_credentials WHERE user_id=u.id AND enabled) AS mfa,
        EXISTS(SELECT 1 FROM user_sessions WHERE id=$2 AND user_id=u.id AND ${recent}) AS recent
        FROM users u WHERE u.id=$1`, [userId, sessionId])).rows[0]
      return { ...account, linked: (await q('SELECT provider,linked_at FROM external_identities WHERE user_id=$1', [userId])).rows }
    },
    authorizeLink: (proof, provider) => change(async tx => {
      const proved = await prove(tx, proof)
      if (proved.status) return proved
      return (await linked(tx, proof.userId)).includes(provider) ? denied(409, 'accessAlreadyLinked') : {}
    }),
    // Only call with an identity the provider has just confirmed for this same session.
    async link({ userId, sessionId }, { provider, subject }) {
      try {
        return await change(async tx => {
          const user = await lockCurrentAccount(tx, userId, sessionId)
          if (!user) return signedOut()
          await tx('INSERT INTO external_identities(provider,subject,user_id) VALUES($1,$2,$3)', [provider, subject, userId])
          return { value: user }
        })
      } catch (e) {
        // Never reassign an identity, nor tell which account holds it.
        if (e.code === '23505') error(409, 'accessIdentityTaken')
        throw e
      }
    },
    unlink: (proof, provider, available) => change(async tx => {
      const proved = await prove(tx, proof)
      if (proved.status) return proved
      const methods = await linked(tx, proof.userId)
      if (!methods.includes(provider)) return denied(404, 'accessNotLinked')
      // A provider that the operator turned off cannot be the only way back in.
      if (proof.expectedHash === null && !methods.some(name => name !== provider && available(name))) return denied(409, 'accessLastMethod')
      await tx('DELETE FROM external_identities WHERE user_id=$1 AND provider=$2', [proof.userId, provider])
      // Close whatever the removed method opened, including a pending MFA challenge. Leave
      // users.auth_version alone: changing it also deletes the GitHub repository connection.
      await tx('UPDATE user_sessions SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL', [proof.userId, proof.sessionId])
      await tx('UPDATE mfa_credentials SET challenge_hash=NULL,challenge_expires_at=NULL,challenge_auth_version=NULL WHERE user_id=$1', [proof.userId])
      return { value: proved.user }
    }),
    // First password only. Replacing one keeps its own endpoint and proof.
    setPassword: (proof, passwordHash) => change(async tx => {
      const proved = await prove(tx, proof)
      if (proved.status) return proved
      const version = (await tx('UPDATE users SET password_hash=$2,auth_version=auth_version+1 WHERE id=$1 RETURNING auth_version', [proof.userId, passwordHash])).rows[0].auth_version
      const now = (await tx('SELECT clock_timestamp() AS now')).rows[0].now
      return { value: { user: proved.user, session: await rotateMfaSession(tx, proof.userId, version, proved.mfa, now) } }
    }),
  }
}
