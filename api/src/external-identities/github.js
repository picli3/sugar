import { profileDefaults } from './profile.js'
import { configError } from '../config/secrets.js'

const issuer = 'https://github.com/login/oauth'

// Only the numeric id identifies the account. The login is a display suggestion.
// GitHub's public profile email is not evidence of verification.
async function identity(token, request) {
  const response = await request('https://api.github.com/user', { redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2026-03-10' } })
  if (response.status !== 200) throw new Error('GitHub identity unavailable')
  const { id, type, login, avatar_url } = await response.json()
  if (type !== 'User' || !Number.isSafeInteger(id) || id < 1) throw new Error('GitHub identity invalid')
  return { subject: String(id), ...profileDefaults('github', String(id), login, avatar_url) }
}

// Sign-in only. The repository connection (github-link/) keeps its own GitHub App, credentials,
// callback and tokens. Sharing one client would tie both together, so it is refused.
export function githubAdapter(env = process.env, request = fetch) {
  if (env.EXTERNAL_GITHUB_ENABLED !== 'true') return undefined
  const clientId = env.GITHUB_LOGIN_CLIENT_ID || '', clientSecret = env.GITHUB_LOGIN_CLIENT_SECRET || ''
  if (!/^[A-Za-z0-9_.-]{1,200}$/.test(clientId) || clientId === env.GITHUB_CLIENT_ID) throw configError('GITHUB_LOGIN_CLIENT_ID')
  if (!/^[\x21-\x7e]{1,256}$/.test(clientSecret)) throw configError('GITHUB_LOGIN_CLIENT_SECRET')
  return {
    server: { issuer, authorization_endpoint: issuer + '/authorize', token_endpoint: issuer + '/access_token' },
    client: { client_id: clientId },
    clientSecret,
    scopes: [],
    request,
    profile: token => identity(token, request),
  }
}
