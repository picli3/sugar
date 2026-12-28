// One timestamp per session, overwritten by each signal (#93). There is no history and no record of
// the page or project being visited.
export async function initPresence(q) {
  await q(`CREATE TABLE IF NOT EXISTS session_presence (
    session_id uuid PRIMARY KEY REFERENCES user_sessions(id) ON DELETE CASCADE, seen_at timestamptz NOT NULL
  )`)
}

export const teamLimit = 200
// Each photo is up to 40 kB, so only the first rows carry one.
const photoLimit = 40

export function createPresenceRepository(q) {
  return {
    // Several tabs share a session: skip the write when another one signalled moments ago.
    async beat(sessionId, now, quietMs) {
      const row = (await q(`INSERT INTO session_presence AS s(session_id,seen_at) VALUES($1,$2::timestamptz)
        ON CONFLICT(session_id) DO UPDATE SET seen_at=excluded.seen_at
        WHERE s.seen_at<excluded.seen_at-$3::integer*interval '1 millisecond' RETURNING (xmax=0) AS created`, [sessionId, now, quietMs])).rows[0]
      // Old timestamps have no use; clear them whenever a session starts signalling.
      if (row?.created) await q("DELETE FROM session_presence WHERE seen_at<$1::timestamptz-interval '1 day'", [now])
    },
    // Latest signal per person, counting only sessions that would still be accepted (see auth/sessions.js).
    async team(projectId, now, details) {
      return (await q(`SELECT t.*${details ? `,CASE WHEN t.position<=${photoLimit} THEN a.image END AS avatar` : ''},(
          SELECT max(p.seen_at) FROM user_sessions s JOIN session_presence p ON p.session_id=s.id
          WHERE s.user_id=t.id AND s.revoked_at IS NULL AND s.expires_at>$2::timestamptz AND s.auth_version=t.auth_version
            AND (s.mfa_verified OR NOT EXISTS(SELECT 1 FROM mfa_credentials c WHERE c.user_id=t.id AND c.enabled))
        ) AS seen_at FROM (
          SELECT u.id,u.display_name AS name,u.auth_version,m.role,
            row_number() OVER (ORDER BY m.role='owner' DESC,m.role='editor' DESC,lower(u.display_name) NULLS LAST,u.id) AS position
          FROM (
            SELECT created_by AS user_id,'owner' AS role FROM projects WHERE id=$1
            UNION ALL SELECT x.user_id,x.role FROM project_members x JOIN projects o ON o.id=x.project_id
              WHERE x.project_id=$1 AND x.user_id IS DISTINCT FROM o.created_by
          ) m JOIN users u ON u.id=m.user_id WHERE u.active
        ) t ${details ? 'LEFT JOIN user_avatars a ON a.user_id=t.id' : ''}
        WHERE t.position<=${teamLimit + 1} ORDER BY t.position`, [projectId, now])).rows
    },
  }
}
