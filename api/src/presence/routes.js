import { asyncRoute, noStore } from '../shared/http.js'

export function registerPresence(app, presence) {
  // Registered after authentication: a revoked or expired session never reaches this route.
  app.post('/api/presence', noStore, asyncRoute(async (req, res) => { await presence.beat(req.sessionId); res.json({ ok: true }) }))
  app.get('/api/projects/:id/team', noStore, asyncRoute(async (req, res) => res.json(await presence.team(req.params.id, req.user))))
  app.get('/api/projects/:id/team/status', noStore, asyncRoute(async (req, res) => res.json(await presence.status(req.params.id, req.user))))
}
