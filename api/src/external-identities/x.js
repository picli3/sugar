import { configError } from '../config/secrets.js'

const issuer = 'https://x.com'

// The numeric id belongs to the account; the alias can change and be taken by someone else.
// The email is not requested, so signup always uses Sugar's own verification.
// Every call may be billed to the owner: one read per sign-in, without retries.
async function identity(token, request) {
  const response = await request('https://api.x.com/2/users/me', { redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { Accept: 'application/json', Authorization: 'Bearer ' + token } })
  if (response.status !== 200) throw new Error('X identity unavailable')
  const subject = (await response.json())?.data?.id
  if (typeof subject !== 'string' || !/^[1-9]\d{0,19}$/.test(subject)) throw new Error('X identity invalid')
  return { subject }
}

// Returns nothing while disabled, so unused credentials cannot stop the API.
export function xAdapter(env = process.env, request = fetch) {
  if (env.EXTERNAL_X_ENABLED !== 'true') return undefined
  const clientId = env.X_CLIENT_ID || '', clientSecret = env.X_CLIENT_SECRET || ''
  if (!/^[\w-]{1,200}$/.test(clientId)) throw configError('X_CLIENT_ID')
  if (!/^[\x21-\x7e]{1,256}$/.test(clientSecret)) throw configError('X_CLIENT_SECRET')
  return {
    server: { issuer, authorization_endpoint: issuer + '/i/oauth2/authorize', token_endpoint: 'https://api.x.com/2/oauth2/token' },
    client: { client_id: clientId },
    // X documents plain Base64. oauth4webapi's ClientSecretBasic would escape "-" and "_" first.
    authenticate: (_server, _client, _body, headers) => {
      headers.set('authorization', 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'))
    },
    scopes: ['users.read', 'tweet.read'], // Both are required by /2/users/me. Read only.
    request,
    profile: token => identity(token, request),
  }
}
