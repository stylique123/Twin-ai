#!/usr/bin/env bash
# Weekly: delete old staging test-run users and their rows, in small batches.
# STAGING ONLY (otgzjsagybpgtwweuptj). Production (jmdecibuytznsonrasxw) is
# refused here before any connection, and users.sql checks the ref again.
#
# Each call of users.sql is one short transaction over BATCH_SIZE users; the
# loop sleeps between batches and stops at MAX_USERS, at PURGE_BUDGET queued
# purge_media jobs, or at MAX_SECONDS, whichever comes first. Whatever is left
# is picked up next week. Re-running is safe: it only ever deletes users that
# match the fixture marker and are older than MAX_AGE_DAYS.
set -euo pipefail

: "${STAGING_DB_URL:?STAGING_DB_URL is not set}"
MAX_AGE_DAYS="${MAX_AGE_DAYS:-14}"
BATCH_SIZE="${BATCH_SIZE:-25}"
MAX_USERS="${MAX_USERS:-3000}"
PURGE_BUDGET="${PURGE_BUDGET:-500}"
PURGE_BACKLOG="${PURGE_BACKLOG:-200}"
SLEEP_SECONDS="${SLEEP_SECONDS:-2}"
MAX_SECONDS="${MAX_SECONDS:-2400}"

case "$STAGING_DB_URL" in
  *jmdecibuytznsonrasxw*) echo "::error::STAGING_DB_URL points at the PRODUCTION project ref — refusing."; exit 1 ;;
  *otgzjsagybpgtwweuptj*) : ;;
  *) echo "::error::STAGING_DB_URL does not point at the staging project ref — refusing."; exit 1 ;;
esac
for v in MAX_AGE_DAYS BATCH_SIZE MAX_USERS PURGE_BUDGET PURGE_BACKLOG SLEEP_SECONDS MAX_SECONDS; do
  case "${!v}" in ''|*[!0-9]*) echo "::error::$v must be a whole number"; exit 1 ;; esac
done
# Never let a typo turn this into a sweep of recent runs' users.
if [ "$MAX_AGE_DAYS" -lt 3 ]; then echo "::error::MAX_AGE_DAYS must be at least 3"; exit 1; fi

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
after_created='-infinity'
after_id='00000000-0000-0000-0000-000000000000'
deleted=0; skipped=0; purges=0; seen=0; batches=0
start=$SECONDS

while :; do
  if [ "$seen" -ge "$MAX_USERS" ]; then echo "== stop: looked at $seen users (MAX_USERS)"; break; fi
  if [ $((SECONDS - start)) -ge "$MAX_SECONDS" ]; then echo "== stop: time budget reached"; break; fi
  out=$(psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 \
    -v target_ref=otgzjsagybpgtwweuptj \
    -v max_age_days="$MAX_AGE_DAYS" -v batch_size="$BATCH_SIZE" \
    -v purge_budget="$((PURGE_BUDGET - purges))" -v purge_backlog="$PURGE_BACKLOG" \
    -v after_created="$after_created" -v after_id="$after_id" \
    -f "$here/users.sql" | tail -n 1)
  IFS='|' read -r d s p c i <<<"$out"
  batches=$((batches + 1))
  deleted=$((deleted + d)); skipped=$((skipped + s)); purges=$((purges + p)); seen=$((seen + d + s))
  if [ $((d + s)) -eq 0 ]; then echo "== done: no more old fixture users"; break; fi
  after_created="$c"; after_id="$i"
  echo "batch $batches: deleted $d, skipped $s, purge_media queued $p"
  sleep "$SLEEP_SECONDS"
done

echo "== users: deleted $deleted, skipped $skipped (append-only rows or purge cap; retried next week), purge_media jobs queued $purges of $PURGE_BUDGET"
