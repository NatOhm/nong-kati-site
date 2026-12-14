#!/bin/sh
# scripts/backup-mariadb.sh — nightly logical backup of the MariaDB database the shop runs on.
#
# Runs as a plain shell script on purpose: Plesk's scheduled tasks execute inside the vhost
# chroot, where there is no `node` and — measured on this host — no `date` and no `tr`
# (see docs/deploy-hostatom-manual.md, "The chroot has no date"; and the 2026-11-02 deploy that
# died on `tr: command not found`). So this script uses neither: every timestamp falls back to a
# shell builtin and then to a counter, and no output is passed through `tr`.
#
# It needs only `mariadb-dump`/`mysqldump`, `gzip`, `mkdir`, `mv`, `rm`, `ls` and `wc` — plus
# `sha256sum` (sidecar) and `find` (age pruning), both optional and guarded.
#
# Guarantees
#   · a dump is written to a `.partial` file and only renamed after `gzip -t` passes, so a failed
#     or truncated dump never appears under a name that looks restorable;
#   · any dump/compression failure exits non-zero (a scheduled task that "succeeded" while
#     writing rubbish is worse than one that failed);
#   · pruning never deletes the newest surviving dump, and never the one just written.
#
# Configuration (environment):
#   DATABASE_URL     mysql://user:password@host:port/database   (password must be URL-safe,
#                    i.e. free of :/?#[]@ — use MYSQL_PWD instead if it is not)
#   or MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PWD / MYSQL_DATABASE
#   BACKUP_DIR       where the dumps go                (default: /var/backups/nong-kati)
#                    In the Plesk task chroot the jail root is the vhost directory, so a shell
#                    task must point this at something inside it, e.g. /backups
#                    (= /var/www/vhosts/<domain>/backups).
#   PREFIX           file-name prefix                  (default: nong_kati)
#   RETENTION_COUNT  how many dumps to keep            (default: 14)
#   RETENTION_DAYS   also drop dumps older than N days (default: 0 = keep by count only;
#                    ignored when `find` is not on PATH)
#   STAMP            override the timestamp in the filename (any string without slashes)
#
# Usage
#   DATABASE_URL="mysql://user:pass@localhost:3306/nong_kati" \
#     BACKUP_DIR=/var/backups/nong-kati ./scripts/backup-mariadb.sh
#
# Exit: 0 dump written and pruned · 1 dump or verification failed · 2 configuration error.

set -eu

# ── timestamps without `date` ──────────────────────────────────────────────
# 1) `date -u` when it exists (SSH, Run Node.js console, any normal host).
# 2) bash's `printf '%(...)T'` builtin (no external binary; the chroot shell is bash).
# 3) "-" — the run still works, the filename falls back to the counter below.
now_stamp() {
  if command -v date >/dev/null 2>&1; then
    _s=$(date -u '+%Y%m%d-%H%M%S' 2>/dev/null) || _s=''
  else
    _s=$(printf '%(%Y%m%d-%H%M%S)T' -1 2>/dev/null) || _s=''
    case $_s in
      [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]) ;;
      *) _s='' ;;                       # not a bash builtin here: dash prints the format verbatim
    esac
  fi
  if [ -z "$_s" ]; then printf '%s' '-'; else printf '%s' "$_s"; fi
}

log() { printf '%s  %s\n' "$(now_stamp)" "$*"; }
die() {
  printf '%s  ✖ %s\n' "$(now_stamp)" "$*" >&2
  exit 1
}

umask 077

# Plesk's scheduler does not pass secrets, and putting a password in the task command puts it
# in the panel (and in logs) forever. Point the task at a 0600 file instead.
if [ -n "${BACKUP_ENV_FILE:-}" ]; then
  [ -r "$BACKUP_ENV_FILE" ] || {
    printf '✖ BACKUP_ENV_FILE=%s is not readable\n' "$BACKUP_ENV_FILE" >&2
    exit 2
  }
  set -a
  # shellcheck disable=SC1090
  . "$BACKUP_ENV_FILE"
  set +a
fi

BACKUP_DIR=${BACKUP_DIR:-/var/backups/nong-kati}
PREFIX=${PREFIX:-nong_kati}
RETENTION_COUNT=${RETENTION_COUNT:-14}
RETENTION_DAYS=${RETENTION_DAYS:-0}

# ── connection ─────────────────────────────────────────────────────────────
if [ -n "${DATABASE_URL:-}" ]; then
  case "$DATABASE_URL" in
    mysql://*) ;;
    *) die "DATABASE_URL must start with mysql:// (got ${DATABASE_URL%%://*}://…)" ;;
  esac
  rest=${DATABASE_URL#mysql://}
  case "$rest" in
    *@*) ;;
    *) die "DATABASE_URL has no user@host part" ;;
  esac
  creds=${rest%%@*}
  tail_part=${rest#*@}
  case "$creds" in
    *:*) ;;
    *) die "DATABASE_URL has no password (user:password@host)" ;;
  esac
  MYSQL_USER=${creds%%:*}
  MYSQL_PWD=${creds#*:}
  host_port=${tail_part%%/*}
  case "$tail_part" in
    */*) db_part=${tail_part#*/} ;;
    *) die "DATABASE_URL has no database name" ;;
  esac
  MYSQL_DATABASE=${db_part%%\?*}
  case "$host_port" in
    *:*) MYSQL_HOST=${host_port%%:*}; MYSQL_PORT=${host_port##*:} ;;
    *) MYSQL_HOST=$host_port; MYSQL_PORT=3306 ;;
  esac
else
  : "${MYSQL_DATABASE:?MYSQL_DATABASE (or DATABASE_URL) is required}"
  MYSQL_HOST=${MYSQL_HOST:-localhost}
  MYSQL_PORT=${MYSQL_PORT:-3306}
  : "${MYSQL_USER:?MYSQL_USER (or DATABASE_URL) is required}"
  : "${MYSQL_PWD:?MYSQL_PWD (or DATABASE_URL) is required}"
fi
export MYSQL_PWD

# ── tool discovery ─────────────────────────────────────────────────────────
DUMP_BIN=''
for candidate in mariadb-dump mysqldump; do
  if command -v "$candidate" >/dev/null 2>&1; then
    DUMP_BIN=$candidate
    break
  fi
done
[ -n "$DUMP_BIN" ] || die "neither mariadb-dump nor mysqldump is on PATH"
command -v gzip >/dev/null 2>&1 || die "gzip is not on PATH"

mkdir -p "$BACKUP_DIR" || die "cannot create $BACKUP_DIR"
[ -w "$BACKUP_DIR" ] || die "$BACKUP_DIR is not writable"

# ── filename ───────────────────────────────────────────────────────────────
if [ -n "${STAMP:-}" ]; then
  stamp=$STAMP
else
  stamp=$(now_stamp)
  if [ "$stamp" = '-' ]; then
    # No clock at all: keep a counter so a run can never overwrite the previous dump.
    seq_file="$BACKUP_DIR/.$PREFIX.seq"
    seq_n=0
    [ -r "$seq_file" ] && seq_n=$(cat "$seq_file" 2>/dev/null || echo 0)
    case $seq_n in ''|*[!0-9]*) seq_n=0 ;; esac
    seq_n=$((seq_n + 1))
    stamp=$(printf 'seq%04d' "$seq_n")
    # A counter file that was deleted or reset must never reuse a name that already exists.
    while [ -e "$BACKUP_DIR/$PREFIX-$stamp.sql.gz" ]; do
      seq_n=$((seq_n + 1))
      stamp=$(printf 'seq%04d' "$seq_n")
    done
    printf '%s\n' "$seq_n" > "$seq_file"
  fi
fi
case $stamp in */*) die "STAMP must not contain /" ;; esac

NAME="${PREFIX}-${stamp}.sql.gz"
FINAL="$BACKUP_DIR/$NAME"
PARTIAL="$BACKUP_DIR/.$NAME.partial"
SQL_TMP="$BACKUP_DIR/.$NAME.sql"
ERR_TMP="$BACKUP_DIR/.$NAME.err"

cleanup_partials() { rm -f "$PARTIAL" "$SQL_TMP" "$ERR_TMP"; }
trap cleanup_partials EXIT

log "dumping $MYSQL_DATABASE@$MYSQL_HOST:$MYSQL_PORT with $DUMP_BIN → $FINAL"

# --single-transaction: consistent snapshot without locking the shop's writes.
# --hex-blob: gift-code ciphertext/nonce/hash are VARBINARY — a text dump would mangle them.
# --routines --triggers: everything needed to rebuild, not just tables.
if ! "$DUMP_BIN" \
  --host="$MYSQL_HOST" --port="$MYSQL_PORT" --user="$MYSQL_USER" \
  --single-transaction --quick --skip-lock-tables \
  --default-character-set=utf8mb4 --hex-blob \
  --routines --triggers --no-tablespaces \
  --databases "$MYSQL_DATABASE" \
  > "$SQL_TMP" 2>"$ERR_TMP"; then
  # No `tail`/`tr`/`head` here: the chroot has none of them, and the error file is short.
  err=$(cat "$ERR_TMP" 2>/dev/null)
  die "dump failed: $err"
fi
rm -f "$ERR_TMP"

[ -s "$SQL_TMP" ] || die "dump produced an empty file"

if ! gzip -9 -c "$SQL_TMP" > "$PARTIAL"; then
  die "compression failed"
fi
if ! gzip -t "$PARTIAL" >/dev/null 2>&1; then
  die "the compressed dump does not pass gzip -t — refusing to publish it"
fi
rm -f "$SQL_TMP"
mv "$PARTIAL" "$FINAL" || die "cannot move the finished dump into place"

# `wc -c` pads with spaces; the arithmetic expansion strips them without `tr`.
BYTES=$(($(wc -c < "$FINAL")))
[ "$BYTES" -gt 0 ] || die "the published dump is empty"
if command -v sha256sum >/dev/null 2>&1; then
  (cd "$BACKUP_DIR" && sha256sum "$NAME" > "$NAME.sha256")
elif command -v shasum >/dev/null 2>&1; then
  (cd "$BACKUP_DIR" && shasum -a 256 "$NAME" > "$NAME.sha256")
fi
log "wrote $NAME ($BYTES bytes)"

# ── retention ──────────────────────────────────────────────────────────────
# Newest first. The file just written is always index 1, so "keep the newest" is structural.
removed=0
prune_one() { rm -f "$1" "$1.sha256" && removed=$((removed + 1)); }

# Order matters only for *which* file goes; the newest is protected structurally (below), so
# `ls -1` (name order) is enough — the timestamp in the name sorts lexicographically. `ls -t` is
# used when it works, but the chroot is not guaranteed to have every option.
if ls -1t "$BACKUP_DIR"/"$PREFIX"-*.sql.gz >/dev/null 2>&1; then
  ORDER_CMD='ls -1t'
else
  ORDER_CMD='ls -1'
fi

# shellcheck disable=SC2086
set -- $($ORDER_CMD "$BACKUP_DIR"/"$PREFIX"-*.sql.gz 2>/dev/null || true)
if [ "$#" -gt 0 ]; then
  other_kept=0
  for file in "$@"; do
    [ "$file" = "$FINAL" ] && continue        # never prune the one just written
    other_kept=$((other_kept + 1))
    [ "$other_kept" -lt "$RETENTION_COUNT" ] && continue
    prune_one "$file"
  done
fi

if [ "$RETENTION_DAYS" -gt 0 ] 2>/dev/null && command -v find >/dev/null 2>&1; then
  for file in "$BACKUP_DIR"/"$PREFIX"-*.sql.gz; do
    [ -e "$file" ] || continue
    [ "$file" = "$FINAL" ] && continue          # never prune the one just written
    if [ -n "$(find "$file" -mtime +"$RETENTION_DAYS" 2>/dev/null)" ]; then
      prune_one "$file"
    fi
  done
fi

kept=$(($(ls -1 "$BACKUP_DIR"/"$PREFIX"-*.sql.gz 2>/dev/null | wc -l)))
log "retention: kept $kept dump(s) (count=$RETENTION_COUNT, days=$RETENTION_DAYS), removed $removed"
[ "$kept" -ge 1 ] || die "retention removed every dump — refusing to exit success"
[ -f "$FINAL" ] || die "the dump just written is missing — retention bug"
