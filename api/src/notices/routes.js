import { asyncRoute, noStore } from '../shared/http.js'

// Every query is bound to the signed-in recipient; there is no administrative view.
export function registerNotices(app, notices) {
  app.use('/api/notices', noStore)
  app.get('/api/notices', asyncRoute(async (req, res) => res.json(await notices.list(req.user, req.query.before))))
  app.get('/api/notices/count', asyncRoute(async (req, res) => res.json(await notices.count(req.user))))
  app.post('/api/notices/read', asyncRoute(async (req, res) => res.json(await notices.read(req.user, req.body?.id))))
}
