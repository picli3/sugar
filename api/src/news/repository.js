import { initCampaigns } from './campaigns.js'
import { initFeed } from './feed.js'
export async function initNews(q) {
  await q(`CREATE TABLE IF NOT EXISTS news_posts (
    id uuid PRIMARY KEY, author uuid REFERENCES users(id) ON DELETE SET NULL,
    content jsonb NOT NULL, state text NOT NULL CHECK(state IN ('draft','published','withdrawn')),
    version integer NOT NULL DEFAULT 1, published_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  await initFeed(q)
  await initCampaigns(q)
  await q('CREATE INDEX IF NOT EXISTS news_latest ON news_posts(published_at DESC,id DESC) WHERE state=\'published\'')
  await q(`CREATE TABLE IF NOT EXISTS news_changes (
    post_id uuid REFERENCES news_posts(id), version integer, actor uuid REFERENCES users(id) ON DELETE SET NULL,
    state text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(post_id,version)
  )`)
}

export function newsRepository(q, transaction) {
  return {
    async manage(page) {
      return (await q(`SELECT id,version,state,updated_at,content - 'body' - 'image' AS content
        FROM news_posts ORDER BY updated_at DESC,id DESC LIMIT 21 OFFSET $1`, [page * 20])).rows
    },
    async find(id, admin = false) {
      return (await q("SELECT id,content,version,state,published_at FROM news_posts WHERE id=$1 AND ($2 OR state='published')", [id, admin])).rows[0]
    },
    async save(actor, id, version, state, content, previous) {
      return transaction(async tx => {
        const result = version === 0
          ? await tx("INSERT INTO news_posts(id,author,content,state) VALUES($1,$2,$3,'draft') RETURNING id,version,state", [id, actor, content])
          : await tx(`UPDATE news_posts SET version=version+1,content=$3,state=$4,updated_at=now(),
              published_at=CASE WHEN $4='published' THEN coalesce(published_at,clock_timestamp()) ELSE published_at END
              WHERE id=$1 AND version=$2 AND state=$5 RETURNING id,version,state`, [id, version, content, state, previous])
        const post = result.rows[0]
        if (post && previous === 'published') {
          await tx(`UPDATE news_deliveries d SET state='skipped' FROM news_campaigns c
            WHERE d.campaign=c.id AND c.post_id=$1 AND d.state='pending'`, [id])
        }
        if (post) await tx('INSERT INTO news_changes(post_id,version,actor,state) VALUES($1,$2,$3,$4)', [id, post.version, actor, post.state])
        return post
      })
    },
  }
}
