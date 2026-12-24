import crypto from 'node:crypto'
import { error, asyncRoute, noStore } from '../shared/http.js'

export const topics = ['features', 'updates', 'tutorials']
export const disabled = Object.fromEntries(topics.map(key => [key, false]))

export function preferences(value) {
  if (!value || Array.isArray(value) || Object.keys(value).length !== topics.length ||
      topics.some(key => typeof value[key] !== 'boolean')) error(400, 'Preferencias inválidas / Invalid preferences')
  return Object.fromEntries(topics.map(key => [key, value[key]]))
}

export async function initPreferences(q) {
  await q(`CREATE TABLE IF NOT EXISTS news_preferences (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    choices jsonb NOT NULL, source text NOT NULL, wording integer NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), revision integer NOT NULL DEFAULT 1
  )`)
  await q(`CREATE TABLE IF NOT EXISTS news_opt_out (
    digest text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`)
  await q(`CREATE OR REPLACE FUNCTION reset_news_address() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      DELETE FROM news_opt_out WHERE user_id=NEW.id;
      DELETE FROM news_preferences WHERE user_id=NEW.id;
      RETURN NEW;
    END $$`)
  await q(`CREATE OR REPLACE TRIGGER reset_news_address AFTER UPDATE OF email ON users
    FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email) EXECUTE FUNCTION reset_news_address()`)
}

export const digest = token => crypto.createHash('sha256').update(token).digest('hex')

export function registerOptOut(app, q) {
  app.post('/api/news/unsubscribe', noStore, asyncRoute(async (req, res) => {
    const { token, all } = req.body || {}
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || typeof all !== 'boolean') error(400, 'Invalid link')
    const result = await q(`WITH token AS (
      SELECT user_id,topic FROM news_opt_out WHERE digest=$1
    ), changed AS (
      UPDATE news_preferences p SET
        choices=CASE WHEN $2 THEN $3::jsonb ELSE choices || jsonb_build_object(o.topic,false) END,
        updated_at=clock_timestamp(),source='unsubscribe',revision=revision+1
      FROM token o WHERE p.user_id=o.user_id
        AND (CASE WHEN $2 THEN choices<>$3::jsonb ELSE choices->>o.topic='true' END)
    ) SELECT topic FROM token`, [digest(token), all, disabled])
    if (!result.rowCount) error(400, 'Invalid link')
    res.json({ ok: true })
  }))
}

export function registerPreferences(app, q) {
  app.get('/api/me/news', noStore, asyncRoute(async (req, res) => {
    const row = (await q('SELECT choices,revision FROM news_preferences WHERE user_id=$1', [req.user.id])).rows[0]
    res.json(row || { choices: disabled, revision: 0 })
  }))
  app.put('/api/me/news', noStore, asyncRoute(async (req, res) => {
    const choices = preferences(req.body?.choices), revision = req.body.revision
    if (!Number.isSafeInteger(revision) || revision < 0) error(400, 'Invalid revision')
    const result = revision === 0
      ? await q(`INSERT INTO news_preferences(user_id,choices,source) VALUES($1,$2,'settings')
          ON CONFLICT DO NOTHING RETURNING choices,revision`, [req.user.id, choices])
      : await q(`UPDATE news_preferences SET choices=$2,source='settings',updated_at=clock_timestamp(),revision=revision+1
          WHERE user_id=$1 AND revision=$3 RETURNING choices,revision`, [req.user.id, choices, revision])
    if (!result.rowCount) error(409, 'Recarga las preferencias / Reload preferences')
    res.json(result.rows[0])
  }))
}
