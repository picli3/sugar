import { asyncRoute, noStore } from '../shared/http.js'
import { sendLogin } from '../auth/routes.js'
import { sessionLifetime } from '../auth/service.js'
import { lifetime } from './service.js'

// Authenticated counterpart (#73). Its attempts use another cookie and never sign anyone in.
export function registerAccessRoutes(app, { access, auth, sessionSecure, controls }) {
  const base = '/api/me/access'
  const options = req => ({ httpOnly: true, secure: sessionSecure || req.secure, sameSite: 'strict', path: base })
  app.get(base, noStore, asyncRoute(async (req, res) => res.json(await access.status(req.user, req.sessionId))))
  app.post(base + '/link', noStore, controls.credentials, asyncRoute(async (req, res) => {
    const { url, cookie } = await access.begin(req.user, req.sessionId, req.body)
    res.cookie('external_link', cookie, { ...options(req), maxAge: lifetime }).json({ url })
  }))
  app.post(base + '/link/complete', noStore, controls.external, asyncRoute(async (req, res) => {
    res.clearCookie('external_link', options(req))
    res.json(await access.complete(req.user, req.sessionId, req.cookies.external_link, req.body))
  }))
  app.post(base + '/unlink', noStore, controls.credentials, asyncRoute(async (req, res) => {
    res.json(await access.unlink(req.user, req.sessionId, req.body))
  }))
  app.post(base + '/password', noStore, controls.credentials, asyncRoute(async (req, res) => {
    const session = await access.password(req.user, req.sessionId, req.body)
    res.cookie('session', auth.signSession(session), { ...options(req), maxAge: sessionLifetime * 1000, path: '/' })
    res.json({ password: true })
  }))
}

export function registerExternalRoutes(app, { service, sessionSecure, controls }) {
  const base = '/api/auth/external'
  const options = req => ({ httpOnly: true, secure: sessionSecure || req.secure, sameSite: 'strict', path: base })
  app.get(base, noStore, (_, res) => res.json({ providers: service.providers }))
  app.post(base + '/start', controls.external, asyncRoute(async (req, res) => {
    const { url, cookie } = await service.start(req.body)
    res.cookie('external_flow', cookie, { ...options(req), maxAge: lifetime }).json({ url })
  }))
  // Don't charge the shared registration mail budget for requests without a live attempt.
  app.post(base + '/email', (req, res, next) => {
    service.checkEmailStep(req.cookies.external_flow)
    controls.registration(req, res, next)
  })
  for (const action of ['callback', 'email', 'confirm']) {
    app.post(base + '/' + action, controls.external, asyncRoute(async (req, res) => {
      const result = await service[action](req.cookies.external_flow, req.body)
      if (result.next) {
        if (action === 'email') res.cookie('external_flow', req.cookies.external_flow, { ...options(req), maxAge: lifetime })
        return res.status(202).json(result)
      }
      res.clearCookie('external_flow', options(req))
      sendLogin(req, res, result, sessionSecure)
    }))
  }
}
