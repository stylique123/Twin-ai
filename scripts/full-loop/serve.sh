#!/usr/bin/env bash
# (Re)start `supabase functions serve` on the throwaway stack with the given
# extra KEY=VALUE env lines, then wait until OUR serve answers. Used to flip
# function secrets (e.g. EDITOR_V2_START_ENABLED) the way `supabase secrets
# set` does on the hosted project.
set -euo pipefail
pkill -f "supabase functions serve" 2>/dev/null || true
sleep 2
{ echo "GEMINI_API_KEY=${GEMINI_API_KEY:-}"; echo "FINAL_WRITER=all"; for kv in "$@"; do echo "$kv"; done; } > /tmp/fn.env
: > /tmp/functions.log
nohup supabase functions serve --workdir /tmp/fl --env-file /tmp/fn.env >> /tmp/functions.log 2>&1 &
for i in $(seq 1 60); do grep -q "Serving functions on" /tmp/functions.log && break; sleep 2; done
sleep 3
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS http://127.0.0.1:54321/functions/v1/start-editor-v2 || true)
  case "$code" in 000|502|503) sleep 2 ;; *) echo "functions up ($code) after ${i}x2 s; env: $(sed 's/=.*//' /tmp/fn.env | tr '\n' ' ')"; exit 0 ;; esac
done
echo "::error::functions serve never answered"; tail -50 /tmp/functions.log; exit 1
