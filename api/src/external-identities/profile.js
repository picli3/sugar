import { createHash } from 'node:crypto'
import { avatarThumbnail } from '../profile/avatar.js'
import { displayName } from '../shared/identity.js'
import { reportFailure } from '../shared/logging.js'

// Only verified provider responses reach here. Keep optional profile metadata
// separate from the stable subject, and never derive a public name from email.
export function profileDefaults(provider, subject, name, picture) {
  let label, url
  if (typeof name === 'string' && name.length <= 256 && !name.includes('@')) {
    try { label = displayName(name) } catch { /* optional field */ }
  }
  if (typeof picture === 'string' && picture.length <= 2048) {
    try {
      const source = new URL(picture)
      const google = provider === 'google' && /^lh[0-9]\.googleusercontent\.com$/.test(source.hostname)
      const github = provider === 'github' && source.hostname === 'avatars.githubusercontent.com' && source.pathname === '/u/' + subject
      if ((google || github) && source.protocol === 'https:' && !source.port && !source.username && !source.password) {
        if (github) source.searchParams.set('s', '192')
        url = source.href
      }
    } catch { /* no picture */ }
  }
  return label || url ? { defaults: { name: label || null, picture: url || null } } : {}
}

// Never forward OAuth credentials, follow redirects or stream unbounded files.
export async function fetchAvatar(url, request = fetch) {
  const signal = AbortSignal.timeout(3000)
  let response
  try {
    response = await request(url, { redirect: 'error', signal, credentials: 'omit' })
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (response.status !== 200 || !['image/jpeg', 'image/png', 'image/webp'].includes(mime) ||
        Number(response.headers.get('content-length')) > 1_000_000) return null
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > 1_000_000) return null
      chunks.push(chunk)
    }
    return await avatarThumbnail(mime, Buffer.concat(chunks).toString('base64'))
  } catch { return null }
  finally { if (response?.body && !response.bodyUsed) await response.body.cancel().catch(() => {}) }
}

const digest = value => createHash('sha256').update(value).digest('hex')
export function createProfileDefaults({ q, transaction, request }) {
  const pending = new Map()
  const account = `SELECT u.display_name, u.profile_name_set, u.profile_photo_set,
      EXISTS(SELECT 1 FROM user_avatars WHERE user_id=u.id) AS has_photo
    FROM users u WHERE u.id=$1 AND u.active AND u.closed_at IS NULL
    AND EXISTS(SELECT 1 FROM external_identities WHERE user_id=u.id AND provider=$2 AND subject=$3)`
  const needsPhoto = row => !row.profile_photo_set && !row.has_photo
  const needsName = row => !row.profile_name_set && !row.display_name

  async function apply(user, { provider, subject, defaults }) {
    if (!defaults) return
    try {
      const args = [user.id, provider, subject]
      const current = (await q(account, args)).rows[0]
      if (!current) return
      // Fetch outside the lock. A failed download can be retried at the next login.
      const avatar = defaults.picture && needsPhoto(current) ? await fetchAvatar(defaults.picture, request) : null
      if (!avatar && !(defaults.name && needsName(current))) return
      await transaction(async tx => {
        await tx('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user.id])
        const row = (await tx(account, args)).rows[0]
        if (!row) return
        if (defaults.name && needsName(row)) {
          await tx('UPDATE users SET display_name=$2,profile_name_set=true WHERE id=$1', [user.id, defaults.name])
        }
        if (avatar && needsPhoto(row)) {
          await tx('INSERT INTO user_avatars(user_id,image) VALUES($1,$2) ON CONFLICT DO NOTHING', [user.id, avatar])
          await tx('UPDATE users SET profile_photo_set=true WHERE id=$1', [user.id])
        }
      })
    } catch (err) {
      // Optional personalization must never interrupt authentication.
      reportFailure('External profile unavailable', err)
    }
  }
  return {
    apply,
    async afterLogin(result, identity) {
      if (!result || !identity.defaults) return result
      if (result.mfaRequired) {
        if (pending.size < 5000) {
          const key = digest(result.challenge)
          const timer = setTimeout(() => pending.delete(key), 300000)
          timer.unref()
          pending.set(key, { identity, timer })
        }
      } else await apply(result.user, identity)
      return result
    },
    async afterMfa(result, challenge) {
      const key = digest(challenge), item = pending.get(key)
      if (item) {
        pending.delete(key)
        clearTimeout(item.timer)
        await apply(result.user, item.identity)
      }
    },
  }
}
