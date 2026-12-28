import { sessionLifetime } from '../auth/service.js'
import { issueLockedChallenge } from '../mfa/challenges.js'
import { error } from '../shared/http.js'
import { randomUUID } from 'node:crypto'
import { insertVerifiedAccount } from '../registration/repository.js'
import { registrationEmail } from '../registration/service.js'
import { preferences } from '../news/preferences.js'

// Internal persistence only. The caller must verify the provider assertion and email
// before invoking this code. Never accept a client-supplied subject as proof.
export function createExternalIdentities(query, transaction) {
  return {
    async activeUserId({ provider, subject }) {
      const result = await query(`SELECT u.id FROM external_identities e JOIN users u ON u.id=e.user_id
        WHERE e.provider=$1 AND e.subject=$2 AND u.active AND u.closed_at IS NULL`, [provider, subject])
      return result.rows[0]?.id ?? null
    },
    async createVerified({ provider, subject, verifiedEmail, language, news }) {
      const account = registrationEmail({ email: verifiedEmail, language })
      const choices = preferences(news)
      if (typeof subject !== 'string') throw new TypeError('Expected a stable provider identifier')
      return transaction(async tx => {
        const id = await insertVerifiedAccount(tx, randomUUID(), account, null, choices)
        if (!id) return null // Never link an existing account by email.
        // A concurrent duplicate must abort the entire signup, including preferences.
        await tx('INSERT INTO external_identities(provider,subject,user_id) VALUES($1,$2,$3)', [provider, subject, id])
        return id
      })
    },
  }
}

// Only called after provider verification. Recheck the binding, account and MFA
// under one lock before creating a session. Never identify a user by email.
export function externalLogin(transaction, auth) {
  return ({ provider, subject }, expectedId) => transaction(async tx => {
    const user = (await tx(`SELECT u.id,u.email,u.language,u.role,u.theme,u.auth_version,u.active,u.closed_at
      FROM users u JOIN external_identities e ON u.id=e.user_id
      WHERE e.provider=$1 AND e.subject=$2 FOR UPDATE OF u`, [provider, subject])).rows[0]
    if (!user) return null
    // The join may predate the lock. A method removed meanwhile must not open a session.
    if (!(await tx('SELECT 1 FROM external_identities WHERE provider=$1 AND subject=$2 AND user_id=$3', [provider, subject, user.id])).rowCount) error(400, 'externalInvalid')
    if (!user.active || user.closed_at || (expectedId && expectedId !== user.id)) error(401, 'externalDenied')
    const challenge = await issueLockedChallenge(tx, user)
    if (challenge.status) error(challenge.status, challenge.message)
    if (challenge.value) return { mfaRequired: true, ...challenge.value }
    const id = randomUUID()
    await tx('INSERT INTO user_sessions(id,user_id,auth_version,expires_at) VALUES($1,$2,$3,$4)',
      [id, user.id, user.auth_version, new Date(Date.now() + sessionLifetime * 1000)])
    const { active, closed_at, auth_version, ...identity } = user
    return { token: auth.signSession({ id, userId: user.id }), user: identity }
  })
}
