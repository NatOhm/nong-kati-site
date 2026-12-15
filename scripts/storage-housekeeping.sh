#!/bin/bash
# Daily storage housekeeping for the Plesk scheduler (vhost chroot, cwd=httpdocs).
#
#   run   (default): 30-day slip retention + media orphan sweep (apply=1)
#   probe           : read-only check (version + media report, no deletion)
#
# The Plesk scheduler kills any task command that contains "$", so the task
# command is only "bash scripts/storage-housekeeping.sh" and all logic lives here.
# The receipt is started before any network request. Each operation records its
# curl exit status, HTTP status and the application response body. Credentials
# stay in tmp/cron-curl.conf and are only passed with curl -K; never echoed.

set -u

mode="${1:-run}"
here="${0%/*}"
[ "$here" = "$0" ] && here="."
cd "$here/.." 2>/dev/null || exit 2

mkdir -p tmp 2>/dev/null

if [ "$mode" = "probe" ]; then
  receipt="tmp/storage-probe-receipt.txt"
else
  receipt="tmp/storage-receipt.txt"
fi

ts="$(printf '%(%Y-%m-%dT%H:%M:%S%z)T' -1 2>/dev/null || true)"
{
  printf '=== storage-housekeeping start mode=%s ===\n' "$mode"
  printf 'started_at=%s epoch=%s tz_offset=%s\n' "${ts:-unknown}" "${EPOCHSECONDS:-unknown}" "$(printf '%(%z)T' -1 2>/dev/null || true)"
  printf 'cwd=%s script=%s bash=%s\n' "$PWD" "$0" "${BASH_VERSION:-unknown}"
  if [ "$mode" = "probe" ]; then
    printf 'env: TZ=%s PATH=%s\n' "${TZ:-unset}" "${PATH:-unset}"
    printf 'user=%s\n' "$(id 2>/dev/null | head -c 160)"
    printf 'files: %s\n' "$(ls -l scripts/ca-bundle.pem tmp/cron-curl.conf 2>&1 | head -c 400)"
  fi
} > "$receipt"

status=0
run_api() {
  label="$1"
  method="$2"
  url="$3"
  out="$4"
  : > tmp/storage-curl-err.tmp
  code="$(curl -sS --max-time 120 --cacert scripts/ca-bundle.pem -K tmp/cron-curl.conf -X "$method" -o "$out" -w '%{http_code}' "$url" 2>tmp/storage-curl-err.tmp)"
  rc=$?
  err="$(head -c 300 tmp/storage-curl-err.tmp 2>/dev/null)"
  body="$(head -c 800 "$out" 2>/dev/null)"
  {
    printf 'op=%s method=%s curl_exit=%s http_status=%s\n' "$label" "$method" "$rc" "${code:-none}"
    printf 'op=%s app_result=%s\n' "$label" "${body:-none}"
    [ -n "$err" ] && printf 'op=%s curl_stderr=%s\n' "$label" "$err"
  } >> "$receipt"
  rm -f tmp/storage-curl-err.tmp
  if [ "$rc" -ne 0 ] || [ "$code" != "200" ]; then
    status=1
  fi
  return 0
}

if [ "$mode" = "probe" ]; then
  run_api version GET "https://nongkatistore.com/api/v1/version" "tmp/storage-probe-version.json"
  run_api media_report POST "https://nongkatistore.com/api/v1/internal/media/sweep" "tmp/storage-probe-media.json"
elif [ "$mode" = "run" ]; then
  run_api slip_retention POST "https://nongkatistore.com/api/v1/internal/settings/slip-retention" "tmp/retention-last.json"
  run_api media_sweep POST "https://nongkatistore.com/api/v1/internal/media/sweep?apply=1" "tmp/media-sweep-last.json"
else
  printf 'unknown mode=%s\n' "$mode" >> "$receipt"
  status=2
fi

printf '=== storage-housekeeping end exit=%s ===\n' "$status" >> "$receipt"
cat "$receipt"
exit "$status"
