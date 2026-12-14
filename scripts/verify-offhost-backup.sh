#!/usr/bin/env bash
# Verify the newest off-host database backup folder on the owner's workstation.
# Runs locally (Git Bash on Windows, or any POSIX shell). It does not touch production.
#
# Usage:
#   bash scripts/verify-offhost-backup.sh                # newest dated folder under the default dir
#   bash scripts/verify-offhost-backup.sh --record       # write missing .sha256 sidecars first
#   bash scripts/verify-offhost-backup.sh --dir DIR      # other root (default /e/Nong-kati-backups)
#   bash scripts/verify-offhost-backup.sh --date YYYY-MM-DD
#
# Exit 0 only when every dump in the folder passed its checksum and its archive test.
set -euo pipefail

DIR="${NK_OFFHOST_DIR:-/e/Nong-kati-backups}"
RECORD=0
WANT_DATE=""

usage() {
  printf '%s\n' \
    "verify-offhost-backup.sh [--dir DIR] [--date YYYY-MM-DD] [--record]" \
    "" \
    "  --dir DIR           root that holds dated folders (default $DIR)" \
    "  --date YYYY-MM-DD   check this dated folder instead of the newest" \
    "  --record            write a .sha256 sidecar for dumps that have none" \
    "" \
    "Prints one line per dump and a final RESULT line. Exit 0 = all good."
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="${2:?--dir needs a value}"; shift 2 ;;
    --date) WANT_DATE="${2:?--date needs a value}"; shift 2 ;;
    --record) RECORD=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'unknown argument: %s\n' "$1" >&2; exit 2 ;;
  esac
done

[ -d "$DIR" ] || { printf 'RESULT: FAIL  no such directory: %s\n' "$DIR"; exit 1; }

if [ -n "$WANT_DATE" ]; then
  FOLDER="$DIR/$WANT_DATE"
else
  FOLDER="$(ls -1d "$DIR"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] 2>/dev/null | sort | tail -n 1)"
fi

[ -n "${FOLDER:-}" ] && [ -d "$FOLDER" ] || {
  printf 'RESULT: FAIL  no dated backup folder under %s\n' "$DIR"
  exit 1
}

printf 'folder: %s\n' "$FOLDER"

COUNT=0
FAILED=0

for FILE in "$FOLDER"/*.sql.gz "$FOLDER"/*.sql.zip; do
  [ -f "$FILE" ] || continue
  COUNT=$((COUNT + 1))
  BASE="$(basename "$FILE")"
  SIDE="$FILE.sha256"

  if [ ! -f "$SIDE" ]; then
    if [ "$RECORD" -eq 1 ]; then
      ( cd "$FOLDER" && sha256sum "$BASE" > "$BASE.sha256" )
      printf '%s: .sha256 written\n' "$BASE"
    else
      printf '%s: FAIL no .sha256 sidecar (use --record)\n' "$BASE"
      FAILED=$((FAILED + 1))
      continue
    fi
  fi

  if ! ( cd "$FOLDER" && sha256sum -c --strict "$BASE.sha256" >/dev/null 2>&1 ); then
    printf '%s: FAIL checksum mismatch\n' "$BASE"
    FAILED=$((FAILED + 1))
    continue
  fi

  case "$BASE" in
    *.gz)
      if ! gzip -t "$FILE"; then
        printf '%s: FAIL gzip integrity\n' "$BASE"
        FAILED=$((FAILED + 1))
        continue
      fi
      TABLES="$(gzip -dc "$FILE" | grep -c '^CREATE TABLE' || true)"
      SIZE="$(stat -c %s "$FILE")"
      SUM="$(sha256sum "$FILE" | cut -d' ' -f1)"
      printf '%s: OK  %s B  sha256 %s  CREATE TABLE lines %s\n' "$BASE" "$SIZE" "$SUM" "$TABLES"
      ;;
    *.zip)
      if ! unzip -tq "$FILE" >/dev/null 2>&1; then
        printf '%s: FAIL zip integrity\n' "$BASE"
        FAILED=$((FAILED + 1))
        continue
      fi
      SIZE="$(stat -c %s "$FILE")"
      SUM="$(sha256sum "$FILE" | cut -d' ' -f1)"
      printf '%s: OK  %s B  sha256 %s\n' "$BASE" "$SIZE" "$SUM"
      ;;
  esac
done

if [ "$COUNT" -eq 0 ]; then
  printf 'RESULT: FAIL  no dump in %s\n' "$FOLDER"
  exit 1
fi

if [ "$FAILED" -gt 0 ]; then
  printf 'RESULT: FAIL  %s of %s artifacts failed in %s\n' "$FAILED" "$COUNT" "$FOLDER"
  exit 1
fi

printf 'RESULT: OK  %s artifacts verified in %s\n' "$COUNT" "$FOLDER"
