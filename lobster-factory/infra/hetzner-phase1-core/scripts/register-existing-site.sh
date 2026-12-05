#!/bin/bash
# register-existing-site.sh -- record a hand-built WordPress site (built before the site flow, e.g. soulful) in
# /etc/awarewave/sites-adopted.d/<slug>.json, so `aw-hosting-gate.sh site-wp <slug> plugin-update` can act on it.
# Host-only, run as root by an operator. NOT reachable through the gate: next-admin can never create or change a record.
# Record format and why it is not sites.d: templates/client-wp/render.sh "Adopted sites".
#
#   register-existing-site.sh --slug <slug> --domain <domain> --compose-dir <dir> --db-name <db> --port <port> [--apply]
#   e.g. --slug soulful --domain soulfulexpression.org --compose-dir /root/soulful --db-name soulful --port 8081
#
# Without --apply: checks and prints the record, writes nothing. Checks (any failure = exit 1, nothing written):
#   - values pass render.sh (slug, domain, path outside /root/sites, db name, port 1024-65535)
#   - the slug is not a created site (sites.d) and has no different adopted record (same values again = no-op)
#   - <slug>-wp and <slug>-db are running; <slug>-wp's compose working_dir label = --compose-dir (the dir is really
#     this site's compose project, so the name derivation cannot land on someone else's containers)
#   - <slug>-wp has wp-cli at /usr/local/bin/wp and WordPress at /var/www/html (where the gate runs it)
#   - <slug>-db holds a database named --db-name (asked with the root password from that container's env, never argv)
#   - 127.0.0.1:<port> with Host: <domain> answers 200/301/302 (the port the gate's health check will use)
# Undo: rm /etc/awarewave/sites-adopted.d/<slug>.json (nothing else is created).
set -u
umask 022
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
HERE="$(dirname "$(realpath "$0")")"
die() { echo "register-existing-site: $*" >&2; exit 1; }

SLUG="" DOMAIN="" DIR="" DB="" PORT="" APPLY=0
while [[ $# -gt 0 ]]; do
  [[ "$1" == --apply || $# -ge 2 ]] || die "$1 needs a value"
  case "$1" in
    --slug) SLUG="${2-}"; shift 2 ;;
    --domain) DOMAIN="${2-}"; shift 2 ;;
    --compose-dir) DIR="${2-}"; DIR="${DIR%/}"; shift 2 ;;
    --db-name) DB="${2-}"; shift 2 ;;
    --port) PORT="${2-}"; shift 2 ;;
    --apply) APPLY=1; shift ;;
    *) die "unknown argument: $1 (see the header)" ;;
  esac
done
[[ -n "$SLUG" && -n "$DOMAIN" && -n "$DIR" && -n "$DB" && -n "$PORT" ]] || die "--slug --domain --compose-dir --db-name --port are all required"
[[ "$(id -u)" == 0 ]] || die "run as root"

# shellcheck source=templates/client-wp/render.sh
source "$HERE/templates/client-wp/render.sh" || die "templates/client-wp/render.sh missing next to this script"
record="$(client_wp_render_adopted "$SLUG" "$DOMAIN" "$DIR" "$DB" "$PORT" 2000-01-01T00:00:00Z)" || exit 1

why="$(client_wp_lock_dir_ready 2>&1)" || die "$why"
exec 9>"$(client_wp_lock_file "$SLUG")" && flock -n 9 || die "another create/vhost/wp/teardown of $SLUG is running"

[[ ! -e "$(client_wp_registry_file "$SLUG")" ]] || die "$SLUG is a created site ($(client_wp_registry_file "$SLUG")) -- not adopted"
F="$(client_wp_adopted_file "$SLUG")"
if [[ -e "$F" ]]; then
  cur="$(client_wp_read_adopted "$SLUG")" || die "existing $F is invalid -- fix or remove it by hand first"
  want="$(printf 'domain=%s\nport=%d\ncompose_dir=%s\ndb_name=%s' "$DOMAIN" "$((10#$PORT))" "$DIR" "$DB")"
  [[ "$(sed '/^adopted_at=/d' <<<"$cur")" == "$want" ]] || die "$F exists with other values -- remove it by hand to re-register"
  echo "already registered: $F (unchanged)"; exit 0
fi

WP="$(client_wp_container "$SLUG")"; DBC="$(client_wp_db_container "$SLUG")"
for c in "$WP" "$DBC"; do
  [[ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" == true ]] || die "$c is not running"
done
wd="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$WP" 2>/dev/null)"
[[ "${wd%/}" == "$DIR" ]] || die "$WP belongs to compose dir '${wd:-none}', not $DIR"
[[ -d "$DIR" ]] || die "$DIR is not a directory"
# The gate runs wp-cli inside <slug>-wp at /var/www/html (aw-hosting-gate.sh WP_PATH): a hand-built image must have both.
docker exec "$WP" test -x /usr/local/bin/wp -a -f /var/www/html/wp-load.php </dev/null >/dev/null 2>&1   || die "$WP has no /usr/local/bin/wp or no /var/www/html/wp-load.php -- the gate could not run wp-cli there"
dbs="$(docker exec "$DBC" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot --batch --skip-column-names -e "SHOW DATABASES"' </dev/null 2>/dev/null)" \
  || die "cannot list databases in $DBC"
grep -qxF "$DB" <<<"$dbs" || die "$DBC has no database '$DB'"
code="$(curl -s -o /dev/null -w '%{http_code}' -m 20 -H "Host: $DOMAIN" -H 'X-Forwarded-Proto: https' "http://127.0.0.1:$((10#$PORT))/" 2>/dev/null || true)"
[[ "$code" =~ ^(200|301|302)$ ]] || die "127.0.0.1:$PORT with Host: $DOMAIN answered ${code:-000} -- wrong port?"

if (( ! APPLY )); then
  echo "checks passed; would write $F:"; sed 's/2000-01-01T00:00:00Z/<now>/' <<<"$record"; echo "(dry run: add --apply)"; exit 0
fi
client_wp_write_adopted "$SLUG" "$DOMAIN" "$DIR" "$DB" "$PORT" || exit 1
client_wp_read_adopted "$SLUG" >/dev/null || die "written, but $F does not read back -- remove it"
command -v logger >/dev/null 2>&1 && logger -t register-existing-site -- "adopted $SLUG $DOMAIN dir=$DIR db=$DB port=$PORT"
echo "registered: $F"
