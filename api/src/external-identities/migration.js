// Run inside the maintenance transaction. Existing local credentials stay untouched.
export async function initExternalIdentities(tx) {
  await tx('ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL')
  await tx(`CREATE TABLE IF NOT EXISTS external_identities (
    provider text COLLATE "C" NOT NULL CHECK (provider IN ('google','github','x')),
    subject text COLLATE "C" NOT NULL CHECK (octet_length(subject) BETWEEN 1 AND 255 AND subject !~ '[[:space:]]'),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    linked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, subject),
    UNIQUE (user_id, provider)
  )`)
}

// Only for an explicit downgrade before adoption. Never discard a login method.
export async function rollbackExternalIdentities(tx) {
  await tx('LOCK TABLE users, external_identities IN ACCESS EXCLUSIVE MODE')
  if ((await tx('SELECT 1 FROM external_identities LIMIT 1')).rowCount) throw Error('External identities still in use')
  await tx('ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL')
  await tx('DROP TABLE external_identities')
}
