#!/usr/bin/env bash
# (Re)start `supabase functions serve` on the throwaway stack with the given
# extra KEY=VALUE env lines, then wait until OUR serve answers. Used to flip
# function secrets (e.g. EDITOR_V2_START_ENABLED) the way `supabase secrets
# set` does on the hosted project.
set -euo pipefail
{ echo "GEMINI_API_KEY=${GEMINI_API_KEY:-}"; echo "FINAL_WRITER=all"; for kv in "$@"; do echo "$kv"; done; } > /tmp/fn.env
start_serve() {
  pkill -f "supabase functions serve" 2>/dev/null || true
  sleep 2
  : > /tmp/functions.log
  nohup supabase functions serve --workdir /tmp/fl --env-file /tmp/fn.env >> /tmp/functions.log 2>&1 &
  SERVE_PID=$!
  for i in $(seq 1 60); do
    grep -q "Serving functions on" /tmp/functions.log && break
    kill -0 "$SERVE_PID" 2>/dev/null || { echo "serve exited early:"; tail -30 /tmp/functions.log; return 1; }
    sleep 2
  done
  sleep 3
  for i in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS http://127.0.0.1:54321/functions/v1/start-editor-v2 || true)
    case "$code" in 000|502|503) sleep 2 ;; *) echo "functions up ($code) after ${i}x2 s; env: $(sed 's/=.*//' /tmp/fn.env | tr '\n' ' ')"; return 0 ;; esac
  done
  echo "serve did not answer; log:"; tail -40 /tmp/functions.log
  docker ps --format '{{.Names}} {{.Status}}' | grep -i edge || true
  return 1
}
# One retry: the serve container occasionally fails to come up on a busy
# runner. A second failure is a real failure.
start_serve || { echo "::warning::functions serve failed once; retrying"; start_serve; } \
  || { echo "::error::functions serve never answered"; exit 1; }
