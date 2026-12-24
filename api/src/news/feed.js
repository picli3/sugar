import { asyncRoute, noStore, error } from '../shared/http.js'
import { topics } from './preferences.js'
import { found, postId, pageResult } from './service.js'

export async function initFeed(q) {
  await q(`CREATE TABLE IF NOT EXISTS news_reads (
    user_id uuid REFERENCES users(id) ON DELETE CASCADE, post_id uuid REFERENCES news_posts(id) ON DELETE CASCADE,
    read_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,post_id)
  )`)
}
const unread = "p.published_at >= u.created_at AND r.post_id IS NULL"
const visible = `FROM news_posts p JOIN users u ON u.id=$1
  LEFT JOIN news_reads r ON r.post_id=p.id AND r.user_id=u.id WHERE p.state='published'`

export function createFeed(q) {
  return {
    async count(user) {
      return (await q(`SELECT count(*)::int AS unread, statement_timestamp()::text AS snapshot ${visible} AND ${unread}`, [user])).rows[0]
    },
    async list(user, topic, before) {
      if (topic && !topics.includes(topic)) error(400, 'Invalid category')
      const [at, id, ...rest] = String(before || '').split('|')
      if (before && (!Number.isFinite(Date.parse(at)) || !postId(id) || rest.length)) error(400, 'Invalid cursor')
      const rows = (await q(`SELECT p.id,p.content - 'image' - 'body' AS content,p.published_at,
        p.published_at::text || '|' || p.id AS cursor, (${unread}) AS unread ${visible}
        AND ($2::text IS NULL OR p.content->>'topic'=$2)
        AND ($3::timestamptz IS NULL OR (p.published_at,p.id)<($3,$4::uuid))
        ORDER BY p.published_at DESC,p.id DESC LIMIT 21`, [user, topic || null, at || null, id || null])).rows
      const { items, more } = pageResult(rows)
      return { items, next: more ? items.at(-1).cursor : null }
    },
    async mark(user, id, snapshot) {
      if (id) postId(id)
      else if (typeof snapshot !== 'string' || !Number.isFinite(Date.parse(snapshot))) error(400, 'Invalid snapshot')
      await q(`INSERT INTO news_reads(user_id,post_id) SELECT u.id,p.id ${visible} AND ${unread}
        AND (p.id=$2::uuid OR ($2 IS NULL AND p.published_at <= LEAST($3::timestamptz,statement_timestamp())))
        ON CONFLICT DO NOTHING`, [user, id || null, id ? null : snapshot])
    },
  }
}
export function registerFeed(app, q, repo) {
  const feed = createFeed(q)
  app.use('/api/news', noStore)
  app.get('/api/news/count', asyncRoute(async (req, res) => res.json(await feed.count(req.user.id))))
  app.get('/api/news', asyncRoute(async (req, res) => res.json(await feed.list(req.user.id, req.query.topic, req.query.before))))
  app.get('/api/news/:id', asyncRoute(async (req, res) => res.json(found(await repo.find(postId(req.params.id))))))
  app.post('/api/news/read', asyncRoute(async (req, res) => {
    await feed.mark(req.user.id, req.body?.id, req.body?.snapshot)
    res.json(await feed.count(req.user.id))
  }))
}
