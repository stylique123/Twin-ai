#!/usr/bin/env bash
# Start a throwaway Supabase stack from EVERY migration in this checkout
# (full-loop only; never touches hosted staging or production).
set -euo pipefail
start=$(date +%s)
rm -rf /tmp/fl && mkdir -p /tmp/fl && cp -r supabase /tmp/fl/supabase
cp scripts/full-loop/0000_platform_defaults.sql /tmp/fl/supabase/migrations/0000_platform_defaults.sql
(cd /tmp/fl && supabase start -x studio,imgproxy,inbucket,vector,logflare,supavisor,realtime,postgres-meta) > /tmp/start.log 2>&1 \
  || { grep -nE "ERROR|error:|failed" /tmp/start.log | head -40; exit 1; }
(cd /tmp/fl && supabase status -o env) > /tmp/local.env
echo "stack up in $(( $(date +%s) - start )) s"
