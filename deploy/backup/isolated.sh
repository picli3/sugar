# Executed only inside the disposable PostgreSQL container, with no network or host mounts.
set -eu
export PGDATA=/tmp/cluster PGHOST=/tmp PGUSER=postgres PGDATABASE=postgres
initdb -D "$PGDATA" --auth-local=trust --auth-host=reject --no-sync </dev/null
pg_ctl -D "$PGDATA" -o "-k /tmp -h ''" -l /tmp/postgres.log -w start </dev/null
trap 'pg_ctl -D "$PGDATA" -m immediate -w stop' EXIT
pg_restore --no-password --exit-on-error --single-transaction --no-owner --no-acl -d postgres
psql -X -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM projects; SELECT count(*) FROM project_revisions; SELECT count(*) FROM images; SELECT count(*) FROM settings;'
test "$(psql -X -At -v ON_ERROR_STOP=1 -c 'SELECT EXISTS (SELECT 1 FROM users)')" = t
