import { deliveryEnabled } from './channel.js'
import crypto from 'node:crypto'
import { digest } from './preferences.js'
import { error } from '../shared/http.js'
import { postId, found } from './service.js'

export async function initCampaigns(q) {
  await q(`CREATE TABLE IF NOT EXISTS news_campaigns (
    id uuid PRIMARY KEY, post_id uuid NOT NULL REFERENCES news_posts(id), version integer NOT NULL,
    approved_by uuid REFERENCES users(id) ON DELETE SET NULL, approved_at timestamptz NOT NULL DEFAULT now(),
    scheduled_at timestamptz NOT NULL, cancelled_at timestamptz, cancelled_by uuid REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE(post_id,version)
  )`)
  await q(`CREATE TABLE IF NOT EXISTS news_deliveries (
    campaign uuid REFERENCES news_campaigns(id), recipient uuid REFERENCES users(id) ON DELETE CASCADE,
    preference_at timestamptz NOT NULL, verified_at timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','accepted','skipped','failed','uncertain')),
    attempts integer NOT NULL DEFAULT 0, next_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(campaign,recipient)
  )`)
  await q("CREATE INDEX IF NOT EXISTS news_ready ON news_deliveries(next_at) WHERE state='pending'")
}

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}
export function renderMail(post, origin, token) {
  const { title, summary, image, alt, language, link } = post.content
  const en = language === 'en'
  const read = en ? 'Read in Sugar' : 'Leer en Sugar'
  const off = en ? 'Manage or unsubscribe' : 'Gestionar o cancelar suscripción'
  const url = origin + '/#news=' + post.id
  const unsubscribe = origin + '/#unsubscribe=' + token
  const links = [url, link].filter(Boolean)
  const attachments = []
  if (image) attachments.push({ cid: 'cover@sugar', contentType: image.split(';')[0].slice(5), content: Buffer.from(image.split(',')[1], 'base64') })
  const text = [title, summary, read, ...links, off, unsubscribe].join('\n\n')
  const html = `<main lang="${language}" style="max-width:600px;margin:auto;font:16px/1.6 sans-serif">
    <strong style="color:#b54711">Sugar</strong><h1>${escape(title)}</h1>
    ${image ? '<img style="max-width:100%" src="cid:cover@sugar" alt="' + escape(alt) + '">' : ''}
    <p>${escape(summary)}</p><p><a href="${escape(url)}">${read}</a></p>
    ${link ? '<p><a href="' + escape(link) + '">' + escape(link) + '</a></p>' : ''}
    <small><a href="${escape(unsubscribe)}">${off}</a></small></main>`
  return { subject: 'Sugar · ' + title, text, html, attachments }
}

const eligible = `u.active AND u.closed_at IS NULL AND u.email_verified_at IS NOT NULL
  AND (f.choices->>(p.content->>'topic'))='true'`
const audience = `SELECT u.id,f.updated_at::text AS pref,u.email_verified_at::text AS verified
  FROM users u JOIN news_preferences f ON f.user_id=u.id CROSS JOIN news_posts p
  WHERE p.id=$1 AND ${eligible} ORDER BY u.id`
const conflict = () => error(409, 'Vuelve a revisar el envío / Review the mailing again')

export function createCampaigns({ q, transaction, mail, secret, config }) {
  async function requireEnabled(tx) {
    if (!await deliveryEnabled(tx, config)) error(403, 'Envíos desactivados / Mailing disabled')
  }
  async function review(tx, id, actor) {
    const post = found((await tx("SELECT id,content,version FROM news_posts WHERE id=$1 AND state='published' FOR SHARE", [postId(id)])).rows[0])
    const people = (await tx(audience, [id])).rows
    const stamp = crypto.createHmac('sha256', secret).update('news:v1:' + JSON.stringify([actor, id, post.version, people])).digest('hex')
    return { post, people, stamp }
  }
  return {
    async preview(actor, id) {
      const { post, people, stamp, enabled } = await transaction(async tx => ({
        enabled: await deliveryEnabled(tx, config), ...await review(tx, id, actor),
      }))
      const { subject, text, html } = renderMail(post, config.origin || '', 'preview')
      return { enabled, count: people.length, stamp, version: post.version, subject, text, html }
    },
    async test(actor, id, input) {
      const { post, stamp } = await transaction(async tx => {
        await requireEnabled(tx)
        return review(tx, id, actor.id)
      })
      if (input?.stamp !== stamp) conflict()
      const message = renderMail(post, config.origin, 'test')
      try { await mail.sendNews(actor.email, { ...message, subject: '[TEST] ' + message.subject }) }
      catch { error(502, 'Error SMTP / SMTP error') }
    },
    async approve(actor, id, input) {
      if (input?.at !== undefined && (typeof input.at !== 'string' || !input.at.endsWith('Z'))) error(400, 'Invalid date')
      const at = input?.at ? new Date(input.at) : new Date()
      if (!Number.isFinite(at.getTime()) || (input?.at && at.getTime() <= Date.now())) error(400, 'Fecha inválida / Invalid date')
      if (!config.enabled) error(403, 'Envíos desactivados / Mailing disabled')
      try { await mail.assertConfigured() } catch { error(503, 'SMTP no disponible / SMTP unavailable') }
      return transaction(async tx => {
        await requireEnabled(tx)
        const { post, people, stamp } = await review(tx, id, actor)
        if (!people.length || input?.stamp !== stamp || input.confirm !== true) conflict()
        const campaign = crypto.randomUUID()
        const created = await tx(`INSERT INTO news_campaigns(id,post_id,version,approved_by,scheduled_at)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [campaign, id, post.version, actor, at])
        if (!created.rowCount) conflict()
        await tx(`INSERT INTO news_deliveries(campaign,recipient,preference_at,verified_at)
          SELECT $1,id,pref,verified FROM jsonb_to_recordset($2::jsonb) AS a(id uuid,pref timestamptz,verified timestamptz)`,
        [campaign, JSON.stringify(people)])
        return { id: campaign }
      })
    },
    async history(id) {
      return (await q(`SELECT c.id,c.version,c.scheduled_at,c.cancelled_at,c.approved_at,c.approved_by,
        jsonb_object_agg(d.state,d.n) AS counts FROM news_campaigns c JOIN (
          SELECT campaign,state,count(*)::int AS n FROM news_deliveries GROUP BY campaign,state
        ) d ON d.campaign=c.id WHERE c.post_id=$1 GROUP BY c.id ORDER BY c.approved_at DESC`, [postId(id)])).rows
    },
    async cancel(actor, id, campaign) {
      await transaction(async tx => {
        const result = await tx(`UPDATE news_campaigns SET cancelled_at=now(),cancelled_by=$1
          WHERE post_id=$2 AND id=$3 AND cancelled_at IS NULL`, [actor, postId(id), postId(campaign)])
        if (!result.rowCount) conflict()
        await tx("UPDATE news_deliveries SET state='skipped' WHERE campaign=$1 AND state='pending'", [campaign])
      })
    },
  }
}

// Reserve exactly one envelope. Never retry an ambiguous SMTP outcome after a crash.
export function createNewsWorker({ q, transaction, mail, config }) {
  async function claim(tx) {
    if (!await deliveryEnabled(tx, config)) return
    await tx("UPDATE news_deliveries SET state='uncertain' WHERE state='sending' AND next_at < now()")
    const row = (await tx(`SELECT d.campaign,d.recipient,d.attempts,u.email,p.id,p.content,
      (c.cancelled_at IS NULL AND p.state='published' AND p.version=c.version AND ${eligible}
       AND f.updated_at=d.preference_at AND u.email_verified_at=d.verified_at) AS allowed
      FROM news_deliveries d JOIN news_campaigns c ON c.id=d.campaign JOIN news_posts p ON p.id=c.post_id
      JOIN users u ON u.id=d.recipient LEFT JOIN news_preferences f ON f.user_id=u.id
      WHERE d.state='pending' AND d.next_at<=now() AND c.scheduled_at<=now()
      ORDER BY d.next_at,c.scheduled_at LIMIT 1 FOR UPDATE OF d SKIP LOCKED`)).rows[0]
    if (!row) return
    await tx(`UPDATE news_deliveries SET state=$3,attempts=attempts+1,next_at=now()+interval '5 minutes'
      WHERE campaign=$1 AND recipient=$2`, [row.campaign,row.recipient,row.allowed ? 'sending' : 'skipped'])
    if (!row.allowed) return
    const token = crypto.randomBytes(32).toString('hex')
    await tx('INSERT INTO news_opt_out(digest,user_id,topic) VALUES($1,$2,$3)', [digest(token), row.recipient, row.content.topic])
    return { ...row, token }
  }
  return async function tick() {
    if (!config.enabled) return
    const job = await transaction(claim)
    if (!job) return
    let state = 'accepted'
    try { await mail.sendNews(job.email, renderMail(job, config.origin, job.token)) }
    catch (e) {
      const transient = e.responseCode >= 400 && e.responseCode < 500
      state = transient && job.attempts < 2 ? 'pending' : transient || e.responseCode >= 500 ? 'failed' : 'uncertain'
    }
    await q(`UPDATE news_deliveries SET state=$3,next_at=now()+attempts*interval '5 minutes'
      WHERE campaign=$1 AND recipient=$2 AND state='sending'`, [job.campaign, job.recipient, state])
  }
}
