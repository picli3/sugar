import { registerFeed } from './feed.js'
import { asyncRoute, noStore } from '../shared/http.js'
import { requireAdmin } from '../auth/policies.js'
import { newsRepository } from './repository.js'
import { newsService } from './service.js'

export function registerNews(app, { q, transaction }) {
  const repo = newsRepository(q, transaction)
  registerFeed(app, q, repo)
  const editor = newsService(repo)
  app.use('/api/admin/news', noStore, (req, res, next) => { requireAdmin(req.user); next() })
  app.get('/api/admin/news', asyncRoute(async (req, res) => res.json(await editor.list(req.query.page))))
  app.get('/api/admin/news/:id', asyncRoute(async (req, res) => res.json(await editor.detail(req.params.id))))
  app.post('/api/admin/news', asyncRoute(async (req, res) => res.status(201).json(await editor.save(req.user, null, req.body))))
  app.put('/api/admin/news/:id', asyncRoute(async (req, res) => res.json(await editor.save(req.user, req.params.id, req.body))))
}
