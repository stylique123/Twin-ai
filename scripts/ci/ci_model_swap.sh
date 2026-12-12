#!/usr/bin/env bash
# CI-ONLY model swap for the FREE test Gemini key (owner "change models", 12 Dec 2026).
# The free tier allows 20 requests a day PER MODEL, and the app's writer model (gemini-3.8-flash) is used up first.
# These checks prove plumbing (the writer answers, the editor directs, money moves), not script quality, so in CI
# only, the checked-out copy is pointed at models that still have quota. Prod and real users never run this: it edits
# the runner's throwaway checkout, nothing else. Scoring keeps the real writer model.
# CI_GEMINI_SWAP="from=to,from=to" (repo variable); "off" disables it.
set -euo pipefail
swap="${CI_GEMINI_SWAP:-auto}"
if [ "$swap" = "off" ]; then echo "ci model swap: off"; exit 0; fi
# auto (owner, 12 Dec: "rotate between these different models for all the tests"): each run takes the next pair from
# the free models, by run number, so one model's 20 a day are not spent by every run.
if [ "$swap" = "auto" ]; then
  pool=(gemini-4-hydrogen gemini-3.5-flash-lite gemini-3.5-flash)
  k=$(( ${GITHUB_RUN_NUMBER:-0} % ${#pool[@]} ))
  swap="gemini-3.8-flash=${pool[$k]},gemini-3.7-flash=${pool[$(( (k + 1) % ${#pool[@]} ))]}"
fi
files=$(git ls-files 'supabase/functions/*.ts' 'worker/src/*.ts' 'worker/model_routing_v1.json' | grep -v -e '\.test\.ts$' -e '/__tests__/')
IFS=',' read -ra pairs <<< "$swap"
for p in "${pairs[@]}"; do
  from="${p%%=*}"; to="${p#*=}"
  [ -n "$from" ] && [ -n "$to" ] || continue
  n=$(grep -l -- "$from" $files | wc -l || true)
  # Exact model id only: "gemini-3.8-flash" never touches "gemini-3.8-flash-lite".
  echo "$files" | xargs sed -i -E "s/${from//./\\.}([\"'\`])/${to}\1/g"
  echo "ci model swap: $from -> $to in $n files"
done
