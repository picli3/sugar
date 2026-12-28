import assert from 'node:assert/strict'
import { generateKeyPairSync, randomInt, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { googleAdapter } from '../src/external-identities/google.js'
import { githubAdapter } from '../src/external-identities/github.js'
import { xAdapter } from '../src/external-identities/x.js'

// Local doubles of the servers of Google, GitHub and X (#77). Sugar's own adapters stay real.
// Nothing here is a credential and no request leaves the process.
export const names = ['google', 'github', 'x']
export const credentials = {
  GOOGLE_CLIENT_ID: '123-synthetic.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'synthetic-secret',
  GITHUB_LOGIN_CLIENT_ID: 'synthetic-github', GITHUB_LOGIN_CLIENT_SECRET: 'synthetic-secret',
  X_CLIENT_ID: 'synthetic-x', X_CLIENT_SECRET: 'synthetic-secret',
}
export const environment = enabled => ({ ...credentials,
  ...Object.fromEntries(names.map(name => ['EXTERNAL_' + name.toUpperCase() + '_ENABLED', String(enabled.includes(name))])) })

export function person(name) {
  const subject = String(randomInt(1, 2 ** 47))
  return { subject, email: `${name}-${subject}@gmail.com` }
}

const profiles = {
  'https://api.github.com/user': ['github', subject => ({ id: Number(subject), type: 'User', login: 'synthetic', avatar_url: 'https://avatars.githubusercontent.com/u/' + subject })],
  'https://api.x.com/2/users/me': ['x', subject => ({ data: { id: subject, username: 'synthetic' } })],
}
const tokenUrls = {
  'https://oauth2.googleapis.com/token': 'google', 'https://github.com/login/oauth/access_token': 'github', 'https://api.x.com/2/oauth2/token': 'x',
}

export function simulatedProviders() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const grants = new Map(), tokens = new Map(), down = new Set(), requests = []
  async function request(target, options) {
    requests.push(target)
    if (target === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [publicKey.export({ format: 'jwk' })] })
    const [name, body] = profiles[target] || [tokenUrls[target]]
    assert.ok(name, 'unexpected request: ' + target)
    if (down.has(name)) return Response.json({ title: 'synthetic problem' }, { status: 503 })
    if (body) return Response.json(body(tokens.get(new Headers(options.headers).get('authorization').slice('Bearer '.length))))
    // Each code belongs to one person and is accepted once, so concurrent visits never mix.
    const code = options.body.get('code'), grant = grants.get(code)
    if (!grants.delete(code)) return Response.json({ error: 'invalid_grant' }, { status: 400 })
    const access_token = 'token-' + randomUUID()
    tokens.set(access_token, grant.subject)
    const id_token = name === 'google' ? jwt.sign({ iss: 'https://accounts.google.com', aud: credentials.GOOGLE_CLIENT_ID, nonce: grant.nonce,
      sub: grant.subject, name: 'Ana Ruiz', picture: 'https://lh3.googleusercontent.com/a/synthetic', email: grant.email, email_verified: true }, privateKey, { algorithm: 'RS256', expiresIn: 60 }) : undefined
    return Response.json({ access_token, token_type: 'bearer', id_token })
  }
  return {
    down, requests,
    adapters(env) {
      const google = googleAdapter(env)
      return { google: google && { ...google, request }, github: githubAdapter(env, request), x: xAdapter(env, request) }
    },
    // The person accepts on the provider's page and returns with these values.
    accept(address, { subject, email }) {
      const code = 'code-' + randomUUID(), params = new URL(address).searchParams
      grants.set(code, { subject, email, nonce: params.get('nonce') })
      return { state: params.get('state'), code }
    },
  }
}
