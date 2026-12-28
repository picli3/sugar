import { profileDefaults } from './profile.js'
import { configError } from '../config/secrets.js'

const issuer = 'https://accounts.google.com'

// Google recommends trusting an address only where it is authoritative: Gmail, or a Workspace
// domain (hd). Any other verified address may have changed owner, so Sugar verifies it by mail.
export function googleEmail({ email, email_verified: verified, hd }) {
  if (verified !== true || typeof email !== 'string') return undefined
  return /@gmail\.com$/i.test(email) || (typeof hd === 'string' && hd) ? email : undefined
}

// Fixed metadata: no discovery request at startup and no URL from the environment or a browser.
// Returns nothing while disabled, so unused credentials cannot stop the API.
export function googleAdapter(env = process.env) {
  if (env.EXTERNAL_GOOGLE_ENABLED !== 'true') return undefined
  const clientId = env.GOOGLE_CLIENT_ID || '', clientSecret = env.GOOGLE_CLIENT_SECRET || ''
  if (!/^[\w-]{1,200}\.apps\.googleusercontent\.com$/.test(clientId)) throw configError('GOOGLE_CLIENT_ID')
  if (!/^[\x21-\x7e]{1,256}$/.test(clientSecret)) throw configError('GOOGLE_CLIENT_SECRET')
  return {
    server: {
      issuer,
      authorization_endpoint: issuer + '/o/oauth2/v2/auth',
      token_endpoint: 'https://oauth2.googleapis.com/token',
      jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
      id_token_signing_alg_values_supported: ['RS256'],
    },
    client: { client_id: clientId },
    clientSecret,
    scopes: ['openid', 'email', 'profile'],
    profileClaims: claims => profileDefaults('google', claims.sub, claims.name, claims.picture),
    verifiedEmail: googleEmail,
  }
}
