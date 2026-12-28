import crypto from 'node:crypto'

// Private notices about the reader's own access to a project (#91). The project name is a snapshot:
// someone who lost access keeps the notice without learning later changes. Mail state lives in the
// same row, so the notice and its pending delivery commit or roll back together.
export async function initNotices(q) {
  await q(`CREATE TABLE IF NOT EXISTS project_notices (
    id uuid PRIMARY KEY, recipient uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL, project_name text NOT NULL,
    actor uuid REFERENCES users(id) ON DELETE SET NULL,
    kind text NOT NULL CHECK(kind IN ('granted','changed','revoked')),
    role text CHECK(role IN ('editor','reader')), CHECK((role IS NULL)=(kind='revoked')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), read_at timestamptz,
    mail_state text NOT NULL DEFAULT 'skipped' CHECK(mail_state IN ('pending','sending','accepted','skipped','failed','uncertain')),
    mail_attempts integer NOT NULL DEFAULT 0, mail_next_at timestamptz NOT NULL DEFAULT now(), mail_error text
  )`)
  await q('CREATE INDEX IF NOT EXISTS project_notices_page ON project_notices(recipient,created_at DESC,id DESC)')
  await q('CREATE INDEX IF NOT EXISTS project_notices_unread ON project_notices(recipient) WHERE read_at IS NULL')
  await q('CREATE INDEX IF NOT EXISTS project_notices_project ON project_notices(project_id)')
  await q("CREATE INDEX IF NOT EXISTS project_notices_mail ON project_notices(mail_next_at) WHERE mail_state IN ('pending','sending')")
}

export function createNoticeRepository(q) {
  return {
    async add(tx, { recipient, projectId, projectName, actor, kind, role, mail }) {
      await tx(`INSERT INTO project_notices(id,recipient,project_id,project_name,actor,kind,role,mail_state)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [crypto.randomUUID(), recipient, projectId, projectName, actor, kind, role, mail ? 'pending' : 'skipped'])
    },
    async unread(user) {
      return (await q('SELECT count(*)::int AS unread FROM project_notices WHERE recipient=$1 AND read_at IS NULL', [user])).rows[0].unread
    },
    // can_open is a hint for the interface. Opening the project always checks permission again.
    async page(user, limit, at, id) {
      return (await q(`SELECT n.id,n.kind,n.role,n.project_id,n.project_name,n.created_at,n.read_at,a.display_name AS actor,
        n.created_at::text || '|' || n.id AS cursor,
        (n.kind<>'revoked' AND p.id IS NOT NULL AND p.deleted_at IS NULL AND (p.created_by=u.id OR p.visibility='public' OR u.role='Admin'
          OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=u.id))) AS can_open
        FROM project_notices n JOIN users u ON u.id=n.recipient
        LEFT JOIN users a ON a.id=n.actor AND a.closed_at IS NULL LEFT JOIN projects p ON p.id=n.project_id
        WHERE n.recipient=$1 AND ($3::timestamptz IS NULL OR (n.created_at,n.id)<($3::timestamptz,$4::uuid))
        ORDER BY n.created_at DESC,n.id DESC LIMIT $2`, [user, limit, at, id])).rows
    },
    async markRead(user, id) {
      return (await q('UPDATE project_notices SET read_at=COALESCE(read_at,now()) WHERE id=$2 AND recipient=$1', [user, id])).rowCount
    },
    // Reserve one message. A send interrupted by a crash is ambiguous and is never repeated.
    async claim(tx) {
      await tx("UPDATE project_notices SET mail_state='uncertain',mail_error='INTERRUPTED' WHERE mail_state='sending' AND mail_next_at<now()")
      await tx("UPDATE project_notices SET mail_state='failed',mail_error=COALESCE(mail_error,'EXPIRED') WHERE mail_state='pending' AND created_at<now()-interval '1 day'")
      const row = (await tx(`SELECT n.id,n.kind,n.role,n.project_id,n.project_name,n.created_at,n.mail_attempts+1 AS attempt,
        u.email,u.language,a.display_name AS actor,(u.active AND u.closed_at IS NULL) AS allowed
        FROM project_notices n JOIN users u ON u.id=n.recipient LEFT JOIN users a ON a.id=n.actor AND a.closed_at IS NULL
        WHERE n.mail_state='pending' AND n.mail_next_at<=now()
        ORDER BY n.mail_next_at,n.created_at LIMIT 1 FOR UPDATE OF n SKIP LOCKED`)).rows[0]
      if (!row) return
      if (row.allowed) await tx("UPDATE project_notices SET mail_state='sending',mail_attempts=mail_attempts+1,mail_next_at=now()+interval '5 minutes' WHERE id=$1", [row.id])
      else await tx("UPDATE project_notices SET mail_state='skipped' WHERE id=$1", [row.id])
      return row
    },
    async settle(id, state, code) {
      await q(`UPDATE project_notices SET mail_state=$2,mail_error=$3,mail_next_at=now()+mail_attempts*mail_attempts*interval '2 minutes'
        WHERE id=$1 AND mail_state='sending'`, [id, state, code])
    },
  }
}
