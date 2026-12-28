import { asyncRoute, noStore } from '../shared/http.js'
import { sendLogin } from '../auth/routes.js'
import { lifetime } from './service.js'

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
