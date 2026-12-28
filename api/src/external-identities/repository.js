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
