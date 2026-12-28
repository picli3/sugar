import { personColumns, personTextFields } from '../shared/identity.js'
import { boundedLegacyList, boundedMetadataPage } from '../shared/legacy-list.js'
import { browseCollection } from '../shared/collection-browse.js'
const fields = `p.id,p.name,p.revision,p.yaml,p.visibility,p.created_by,p.sync_repository,p.sync_branch,p.settings_version,p.created_at,${personColumns('u', 'p.created_by', 'creator')}`
const join = 'FROM projects p LEFT JOIN users u ON u.id=p.created_by'

// Every write participating in a transaction receives that transaction's query function.
export function createProjectRepository(query) {
  return {
    browse: (user, options) => browseCollection(query, 'project', user, options),
    async find(id, userId, execute = query, lock = false) {
      // Lock first, then read membership with a fresh statement snapshot after any waiter.
      if (lock) await execute('SELECT id FROM projects WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id])
      return (await execute(`SELECT ${fields},m.role AS member_role ${join} LEFT JOIN project_members m ON m.project_id=p.id AND m.user_id=$2 WHERE p.id=$1 AND p.deleted_at IS NULL`, [id, userId])).rows[0]
    },
    async public(id) { return (await query(`SELECT ${fields} ${join} WHERE p.id=$1 AND p.visibility='public' AND p.deleted_at IS NULL`, [id])).rows[0] },
    async shared(token) { return (await query(`SELECT ${fields} ${join} WHERE p.share_token=$1 AND (p.share_expires_at IS NULL OR p.share_expires_at>now()) AND p.deleted_at IS NULL`, [token])).rows[0] },
    async previewAccess(id, shared) {
      const condition = shared
        ? 'share_token IS NOT NULL AND (share_expires_at IS NULL OR share_expires_at>now())'
        : "visibility='public'"
      return (await query(`SELECT revision,share_token FROM projects
        WHERE id=$1 AND deleted_at IS NULL AND ${condition}`, [id])).rows[0]
    },
    async list(user) {
      return boundedLegacyList(query, `SELECT p.id,p.name,p.revision,p.created_at,p.visibility,p.created_by,p.sync_repository,p.sync_branch,p.settings_version,${personColumns('u', 'p.created_by', 'creator')} ${join} LEFT JOIN project_members m ON m.project_id=p.id AND m.user_id=$1 WHERE p.deleted_at IS NULL AND (p.visibility='public' OR p.created_by=$1 OR $2='Admin' OR m.user_id IS NOT NULL) ORDER BY p.name,p.id`, [user.id, user.role], { order: 'r.name,r.id', textFields: ['name','visibility','sync_repository','sync_branch',...personTextFields('creator')] })
    },
    async access(id, userId, execute = query, lock = false) {
      if (lock) await execute('SELECT id FROM projects WHERE id=$1 AND deleted_at IS NULL FOR SHARE', [id])
      return (await execute(`SELECT p.id,p.created_by,p.visibility,m.role AS member_role,p.revision FROM projects p
        LEFT JOIN project_members m ON m.project_id=p.id AND m.user_id=$2 WHERE p.id=$1 AND p.deleted_at IS NULL`, [id, userId])).rows[0]
    },
    async setFavorite(id, userId, favorite, tx) {
      if (favorite) await tx('INSERT INTO project_favorites(user_id,project_id) VALUES($2,$1) ON CONFLICT DO NOTHING', [id, userId])
      else await tx('DELETE FROM project_favorites WHERE project_id=$1 AND user_id=$2', [id, userId])
    },
    async page(user, { limit, after }) {
      const values = [], bind = value => { values.push(value); return '$' + values.length }
      const owner = bind(user.id) + '::uuid'
      const position = after ? `(${bind(after.at)}::timestamptz,${bind(after.id)}::uuid)` : ''
      const boundary = after && !after.favorite ? `AND (p.created_at,p.id)<${position}` : ''
      const cap = bind(limit + 1)
      const columns = 'p.id,p.name,p.revision,p.created_at,p.visibility,p.created_by,p.sync_repository,p.sync_branch,p.settings_version'
      const normal = (filter, membership = '') => `(SELECT ${columns},false AS favorite
        FROM projects p ${membership} WHERE p.deleted_at IS NULL ${filter} ${boundary}
        AND NOT EXISTS(SELECT 1 FROM project_favorites f WHERE f.user_id=${owner} AND f.project_id=p.id)
        ORDER BY p.created_at DESC,p.id DESC LIMIT ${cap})`
      const candidates = []
      if (!after || after.favorite) {
        const access = user.role === 'Admin' ? '' : `AND (p.created_by=${owner} OR p.visibility='public' OR EXISTS(
          SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=${owner}))`
        candidates.push(`(SELECT ${columns},true AS favorite FROM project_favorites f JOIN projects p ON p.id=f.project_id
          WHERE f.user_id=${owner} AND p.deleted_at IS NULL ${access} ${after ? `AND (p.created_at,p.id)>${position}` : ''}
          ORDER BY p.created_at,p.id LIMIT ${cap})`)
      }
      if (user.role === 'Admin') candidates.push(normal(''))
      else {
        candidates.push(normal(`AND p.created_by=${owner}`),
          normal(`AND p.visibility='public' AND p.created_by IS DISTINCT FROM ${owner}`),
          normal(`AND p.visibility<>'public' AND p.created_by IS DISTINCT FROM ${owner}`, `JOIN project_members m ON m.project_id=p.id AND m.user_id=${owner}`))
      }
      const order = alias => `${alias}.favorite DESC,
        CASE WHEN ${alias}.favorite THEN ${alias}.created_at END, CASE WHEN ${alias}.favorite THEN ${alias}.id END,
        ${alias}.created_at DESC,${alias}.id DESC`
      return boundedMetadataPage(query, `SELECT p.*,${personColumns('u', 'p.created_by', 'creator')},
        to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
        FROM (${candidates.join(' UNION ALL ')}) p LEFT JOIN users u ON u.id=p.created_by ORDER BY ${order('p')} LIMIT ${cap}`, values, { order: order('r'), textFields: ['name', 'visibility', 'sync_repository', 'sync_branch', ...personTextFields('creator')], limit })
    },
    async members(id) {
      return boundedLegacyList(query, 'SELECT m.user_id,u.email,m.role,u.active FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=$1 ORDER BY u.email,m.user_id', [id], { order: 'r.email,r.user_id', textFields: ['email','role'] })
    },
    membersPage(id, { limit, after }) {
      return boundedMetadataPage(query, 'SELECT m.user_id AS id,m.user_id,u.email,m.role,u.active FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=$1 AND ($2::uuid IS NULL OR m.user_id>$2::uuid) ORDER BY m.user_id LIMIT $3', [id, after, limit + 1], { order: 'r.id', textFields: ['email','role'], limit })
    },
    async memberAccount(email, tx) {
      return (await tx('SELECT id,email,role,active FROM users WHERE email=$1 AND active=true FOR SHARE', [email])).rows[0]
    },
    async memberRole(id, userId, tx) {
      return (await tx('SELECT role FROM project_members WHERE project_id=$1 AND user_id=$2', [id, userId])).rows[0]?.role ?? null
    },
    async setMember(id, userId, role, tx) {
      await tx('INSERT INTO project_members(project_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(project_id,user_id) DO UPDATE SET role=excluded.role', [id, userId, role])
    },
    async removeMember(id, userId, tx) {
      return (await tx('DELETE FROM project_members WHERE project_id=$1 AND user_id=$2 RETURNING user_id', [id, userId])).rows[0]?.user_id
    },
    async create(id, name, yaml, authorId, tx) {
      await tx('INSERT INTO projects(id,name,revision,yaml,created_by) VALUES($1,$2,1,$3,$4)', [id, name, yaml, authorId])
    },
    async addRevision(id, revision, yaml, authorId, summary, tx) {
      await tx('INSERT INTO project_revisions(project_id,revision,yaml,author_id,summary) VALUES($1,$2,$3,$4,$5)', [id, revision, yaml, authorId, summary])
    },
    async save(id, expected, name, yaml, tx) {
      return (await tx('UPDATE projects SET name=$3,yaml=$4,revision=revision+1 WHERE id=$1 AND revision=$2 AND deleted_at IS NULL RETURNING revision', [id, expected, name, yaml])).rows[0]
    },
    async settings(id, expected, visibility, repository, branch, tx) {
      return (await tx('UPDATE projects SET share_expires_at=CASE WHEN visibility IS DISTINCT FROM $3 THEN NULL ELSE share_expires_at END,share_token=CASE WHEN visibility IS DISTINCT FROM $3 THEN NULL ELSE share_token END,visibility=$3,sync_repository=$4,sync_branch=$5,settings_version=settings_version+1 WHERE id=$1 AND settings_version=$2 AND deleted_at IS NULL RETURNING revision,yaml', [id, expected, visibility, repository, branch])).rows[0]
    },
    async addSettingsHistory(id, authorId, before, after, tx) {
      await tx('INSERT INTO project_settings_history(project_id,author_id,before,after) VALUES($1,$2,$3::jsonb,$4::jsonb)', [id, authorId, JSON.stringify(before), JSON.stringify(after)])
    },
    async skipPendingSync(id, tx) {
      await tx("UPDATE sync_jobs SET status='skipped',error='Destino de sincronización cambiado' WHERE kind='project' AND record_id=$1 AND status='pending'", [id])
    },
    async settingsHistory(id) {
      return boundedLegacyList(query, `SELECT h.id::text AS _legacy_id,h.before,h.after,h.created_at,${personColumns('u', 'h.author_id', 'author')} FROM project_settings_history h LEFT JOIN users u ON u.id=h.author_id WHERE h.project_id=$1 ORDER BY h.id DESC`, [id], { order: 'r._legacy_id::bigint DESC', textFields: ['before','after',...personTextFields('author')] })
    },
    async settingsHistoryPage(id, { limit, before }) {
      const args = [id], boundary = before === null ? '' : 'AND h.id<$2::bigint'
      if (before !== null) args.push(before)
      args.push(limit + 1)
      return boundedMetadataPage(query, `SELECT h.id::text AS id,h.before,h.after,h.created_at,${personColumns('u', 'h.author_id', 'author')} FROM project_settings_history h
        LEFT JOIN users u ON u.id=h.author_id WHERE h.project_id=$1 ${boundary} ORDER BY h.id DESC LIMIT $${args.length}`, args, { order: 'r.id::bigint DESC', textFields: ['before', 'after', ...personTextFields('author')], limit })
    },
    async shareStatus(id) {
      const row = (await query(`SELECT share_expires_at FROM projects WHERE id=$1 AND deleted_at IS NULL
        AND share_token IS NOT NULL AND (share_expires_at IS NULL OR share_expires_at>now())`, [id])).rows[0]
      return { active: !!row, expiresAt: row?.share_expires_at ?? null }
    },
    async share(id, token, expiresAt) {
      // Recopying a live link preserves its deadline unless explicitly edited.
      const active = 'share_token IS NOT NULL AND (share_expires_at IS NULL OR share_expires_at>now())'
      return (await query(`UPDATE projects SET
        share_token=CASE WHEN ${active} THEN share_token ELSE $2 END,
        share_expires_at=CASE WHEN ${active} AND NOT $3::boolean THEN share_expires_at ELSE $4::timestamptz END
        WHERE id=$1 AND deleted_at IS NULL AND visibility='private'
        RETURNING share_token,share_expires_at`, [id, token, expiresAt !== undefined, expiresAt ?? null])).rows[0]
    },
    async revokeShare(id) { await query('UPDATE projects SET share_token=NULL,share_expires_at=NULL WHERE id=$1', [id]) },
    async revisions(id) {
      return boundedLegacyList(query, `SELECT r.revision,r.summary,r.created_at,${personColumns('u', 'r.author_id', 'author')} FROM project_revisions r LEFT JOIN users u ON u.id=r.author_id WHERE project_id=$1 ORDER BY revision DESC`, [id], { order: 'r.revision DESC', textFields: ['summary',...personTextFields('author')] })
    },
    async revisionsPage(id, { limit, before }) {
      const args = [id], boundary = before === null ? '' : 'AND r.revision<$2::integer'
      if (before !== null) args.push(before)
      args.push(limit + 1)
      return boundedMetadataPage(query, `SELECT r.revision,r.summary,r.created_at,${personColumns('u', 'r.author_id', 'author')} FROM project_revisions r
        LEFT JOIN users u ON u.id=r.author_id WHERE r.project_id=$1 ${boundary} ORDER BY r.revision DESC LIMIT $${args.length}`, args, { order: 'r.revision DESC', textFields: ['summary', ...personTextFields('author')], limit })
    },
    async revision(id, revision) {
      return (await query('SELECT yaml FROM project_revisions WHERE project_id=$1 AND revision=$2', [id, revision])).rows[0]
    },
    // Latest of the 200 newest revisions that mentions a node, to recognize an undone deletion.
    async revisionMentioning(id, nodeId, tx) {
      return (await tx(`SELECT r.yaml FROM (SELECT revision,yaml FROM project_revisions WHERE project_id=$1 ORDER BY revision DESC LIMIT 200) r
        WHERE strpos(r.yaml,$2)>0 ORDER BY r.revision DESC LIMIT 1`, [id, nodeId])).rows[0]
    },
    async textAuthors(ids, execute = query) {
      return (await execute(`SELECT u.id,u.display_name,u.closed_at IS NOT NULL AS closed,a.image AS avatar
        FROM users u LEFT JOIN user_avatars a ON a.user_id=u.id WHERE u.id=ANY($1::uuid[])`, [ids])).rows
    },
    async comparison(id, from, to) {
      return (await query('SELECT revision,yaml FROM project_revisions WHERE project_id=$1 AND revision=ANY($2::int[])', [id, [from, to]])).rows
    },
  }
}
