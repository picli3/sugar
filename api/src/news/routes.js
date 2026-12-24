import { createChannel } from './channel.js'
import { createCampaigns } from './campaigns.js'
import { registerFeed } from './feed.js'
import { asyncRoute, noStore } from '../shared/http.js'
import { requireAdmin } from '../auth/policies.js'
import { newsRepository } from './repository.js'
import { newsService } from './service.js'

export function registerNews(app, options) {
  const { q, transaction, gate } = options
  const channel = createChannel(options)
  const campaigns = createCampaigns(options)
  const repo = newsRepository(q, transaction)
  registerFeed(app, q, repo)
  const editor = newsService(repo)
  app.use('/api/admin/news', noStore, (req, res, next) => { requireAdmin(req.user); next() })
  app.get('/api/admin/news', asyncRoute(async (req, res) => res.json(await editor.list(req.query.page))))
  app.get('/api/admin/news/channel', asyncRoute(async (_req, res) => res.json(await channel.status())))
  app.put('/api/admin/news/channel', gate, asyncRoute(async (req, res) => res.json(await channel.change(req.body))))
  app.get('/api/admin/news/:id', asyncRoute(async (req, res) => res.json(await editor.detail(req.params.id))))
  app.post('/api/admin/news', asyncRoute(async (req, res) => res.status(201).json(await editor.save(req.user, null, req.body))))
  app.put('/api/admin/news/:id', asyncRoute(async (req, res) => res.json(await editor.save(req.user, req.params.id, req.body))))
  app.get('/api/admin/news/:id/preview', asyncRoute(async (req, res) => res.json(await campaigns.preview(req.user.id, req.params.id))))
  app.get('/api/admin/news/:id/mail', asyncRoute(async (req, res) => res.json(await campaigns.history(req.params.id))))
  app.post('/api/admin/news/:id/test', gate, asyncRoute(async (req, res) => {
    await campaigns.test(req.user, req.params.id, req.body)
    res.json({ ok: true })
  }))
  app.post('/api/admin/news/:id/mail', gate, asyncRoute(async (req, res) => {
    res.status(201).json(await campaigns.approve(req.user.id, req.params.id, req.body))
  }))
  app.post('/api/admin/news/:id/mail/:campaign/cancel', asyncRoute(async (req, res) => {
    await campaigns.cancel(req.user.id, req.params.id, req.params.campaign)
    res.json({ ok: true })
  }))
}
