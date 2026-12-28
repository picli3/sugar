import * as oauth from 'oauth4webapi'
import { publicOrigin } from '../security/headers.js'
import { configError } from '../config/secrets.js'

// Provider-specific metadata and profile extraction are server-side adapters (#74–76).
// No provider is enabled by default and no URL is taken from a browser or a token.
export function enabledProviders(env, origin, adapters) {
  const providers = new Map()
  for (const name of ['google', 'github', 'x']) {
    const flag = 'EXTERNAL_' + name.toUpperCase() + '_ENABLED'
    if ([undefined, '', 'false'].includes(env[flag])) continue
    const base = publicOrigin(origin)
    if (env[flag] !== 'true' || !adapters[name] || !base ||
        !(base.startsWith('https://') || ['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname))) throw configError(flag)
    providers.set(name, createProvider(adapters[name], base + '/auth/external/' + name))
  }
  return providers
}

const claimedEmail = claims => claims.email_verified === true ? claims.email : undefined

function createProvider({ server, client, clientSecret, scopes, profile, profileClaims, request = fetch, verifiedEmail = claimedEmail,
  authenticate = clientSecret && oauth.ClientSecretPost(clientSecret) }, redirectUri) {
  const oidc = scopes.includes('openid')
  const endpoints = [server.issuer, server.authorization_endpoint, server.token_endpoint]
  if (oidc) endpoints.push(server.jwks_uri)
  if (!client.client_id || typeof authenticate !== 'function' || (!oidc && typeof profile !== 'function') ||
      endpoints.some(url => !url || new URL(url).protocol !== 'https:')) throw configError('external provider')
  const options = () => ({ [oauth.customFetch]: request, signal: AbortSignal.timeout(10000) })
  return {
    async authorize() {
      const state = oauth.generateRandomState(), verifier = oauth.generateRandomCodeVerifier()
      const nonce = oidc ? oauth.generateRandomNonce() : undefined
      const url = new URL(server.authorization_endpoint)
      url.search = new URLSearchParams({ response_type: 'code', client_id: client.client_id,
        redirect_uri: redirectUri, ...(scopes.length ? { scope: scopes.join(' ') } : {}), state, code_challenge_method: 'S256',
        code_challenge: await oauth.calculatePKCECodeChallenge(verifier), ...(oidc ? { nonce } : {}) })
      return { url: url.href, state, verifier, nonce }
    },
    async exchange(flow, input) {
      const params = oauth.validateAuthResponse(server, client, new URLSearchParams(input), flow.state)
      const response = await oauth.authorizationCodeGrantRequest(server, client, authenticate, params, redirectUri, flow.verifier, options())
      const tokens = await oauth.processAuthorizationCodeResponse(server, client, response,
        oidc ? { requireIdToken: true, expectedNonce: flow.nonce } : {})
      if (!oidc) return profile(tokens.access_token)
      await oauth.validateApplicationLevelSignature(server, response, options())
      const claims = oauth.getValidatedIdTokenClaims(tokens)
      return { subject: claims.sub, verifiedEmail: verifiedEmail(claims), ...profileClaims?.(claims) }
    },
  }
}
