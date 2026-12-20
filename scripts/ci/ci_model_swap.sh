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
  # The Director's gemini-3.5-flash is swapped too: it shares the same 20 a day.
  read -ra pool0 <<< "${CI_GEMINI_POOL:-gemini-4-hydrogen gemini-3.5-flash-lite}"
  # gemini-4-hydrogen is a thinking model with a low per-minute limit and 503s often; 19 Dec its daily 20 ran out and
  # phases 7/8 failed with 429 on every run it was picked. Keep it out of the rotation unless it is all there is.
  pool=(); for m in "${pool0[@]}"; do [ "$m" = "gemini-4-hydrogen" ] || pool+=("$m"); done
  [ "${#pool[@]}" -ge 2 ] || pool=("${pool0[@]}")
  k=$(( ${GITHUB_RUN_NUMBER:-0} % ${#pool[@]} ))
  a="${pool[$k]}"; b="${pool[$(( (k + 1) % ${#pool[@]} ))]}"; c="${pool[$(( (k + 2) % ${#pool[@]} ))]}"
  # Three names, three different models when the pool has them: phase 8 runs several workers at once and two names on
  # one model put all of that on one free per-minute limit (20 Dec: moments_failed 429 right after the daily reset).
  [ "${#pool[@]}" -ge 3 ] || c="$b"
  swap="gemini-3.8-flash=$a,gemini-3.7-flash=$b,gemini-3.5-flash=$c"
  # 20 Dec, measured after the daily reset: the writer on the real gemini-3.8-flash / 3.7-flash got 503 "high demand" and
  # 429, and the 3.5-flash name swapped to another model 429'd phase 8. The run where every editor job passed kept
  # 3.5-flash as is with the Director on flash-lite. So when the pool has both, the writer names go to 3.5-flash and
  # flash-lite, the 3.5-flash name stays, and the Director is flash-lite.
  pool_has() { local x; for x in "${pool[@]}"; do [ "$x" = "$1" ] && return 0; done; return 1; }
  if pool_has gemini-3.5-flash && pool_has gemini-3.5-flash-lite; then
    swap="gemini-3.8-flash=gemini-3.5-flash,gemini-3.7-flash=gemini-3.5-flash-lite"
    auto_director="gemini-3.5-flash-lite"
  fi
  # The Director rotates through the same pool (no model variable to maintain): the next pool model that is not one
  # the writer uses in this run. gemini-4-hydrogen is skipped (low per-minute limit; it refused the Director's burst).
  auto_director="${auto_director:-}"
  for off in 3 4 5 6 7 8; do
    cand="${pool[$(( (k + off) % ${#pool[@]} ))]}"
    if [ "$cand" = "$a" ] || [ "$cand" = "$b" ] || [ "$cand" = "$c" ] || [ "$cand" = "gemini-4-hydrogen" ]; then continue; fi
    [ -n "$auto_director" ] || auto_director="$cand"; break
  done

fi
files=$(git ls-files 'supabase/functions/*.ts' 'worker/src/*.ts' 'worker/model_routing_v1.json' | grep -v -e '\.test\.ts$' -e '/__tests__/')
IFS=',' read -ra pairs <<< "$swap"
# All swaps in ONE pass via placeholders, so a target that equals a later "from" is never rewritten twice
# (13 Dec: gemini-3.8->3.7 then 3.7->3.5 chained and put the writer on the capped 3.5 model).
exprs1=(); exprs2=(); i=0
for p in "${pairs[@]}"; do
  from="${p%%=*}"; to="${p#*=}"
  [ -n "$from" ] && [ -n "$to" ] || continue
  n=$(grep -l -- "$from" $files | wc -l || true)
  echo "ci model swap: $from -> $to in $n files"
  # Exact model id only: "gemini-3.8-flash" never touches "gemini-3.8-flash-lite".
  exprs1+=(-e "s/${from//./\\.}([\"'\`])/@@SWAP${i}@@\1/g")
  exprs2+=(-e "s/@@SWAP${i}@@/${to}/g")
  i=$((i + 1))
done
if [ "$i" -gt 0 ]; then
  echo "$files" | xargs sed -i -E "${exprs1[@]}"
  echo "$files" | xargs sed -i -E "${exprs2[@]}"
fi
# The Director gets its own model. Phase 8 calls it 2-3 times inside a minute (happy, cancel, flag-off control); on
# one shared preview model the third call was refused (run 49040126531, C1 director_provider_http) while the first
# two passed. The lite model has the higher per-minute free limit, so the Director stays on it in every run.
director="${CI_DIRECTOR_MODEL:-${auto_director:-gemini-3.5-flash-lite}}"
if [ -n "$director" ] && [ -f worker/src/jobs/directorContract.ts ]; then
  sed -i -E "s/(DIRECTOR_MODEL *= *['\"])gemini-[0-9a-z.-]+(['\"])/\1${director}\2/" worker/src/jobs/directorContract.ts
  echo "ci model swap: Director -> $(grep -oE "DIRECTOR_MODEL *= *['\"][^'\"]+" worker/src/jobs/directorContract.ts | head -1)"
fi
