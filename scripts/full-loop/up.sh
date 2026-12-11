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
# Edge functions run inside docker and sign URLs with their own base
# (http://kong:8000). Make that address reach the stack from the runner too,
# the way the hosted project's one public URL does.
grep -q " kong$" /etc/hosts || echo "127.0.0.1 kong" | sudo tee -a /etc/hosts >/dev/null
sudo iptables -t nat -C OUTPUT -p tcp -d 127.0.0.1 --dport 8000 -j REDIRECT --to-ports 54321 2>/dev/null \
  || sudo iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport 8000 -j REDIRECT --to-ports 54321
curl -s -o /dev/null -w 'kong:8000 -> %{http_code}\n' http://kong:8000/rest/v1/ || true
echo "stack up in $(( $(date +%s) - start )) s"
