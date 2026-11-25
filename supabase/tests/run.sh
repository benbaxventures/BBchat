#!/usr/bin/env bash
# Run the database tests (pgTAP) inside the local stack's database. Start it first: supabase/local/up.sh
set -euo pipefail
cd "$(dirname "$0")/../local"
status=0
for f in ../tests/*.test.sql; do
  name=$(basename "$f")
  echo "== $name"
  out=$(docker compose exec -T db psql -X -q -t -A -U postgres -d postgres -v ON_ERROR_STOP=1 -f "/bbchat/tests/$name" 2>&1) || status=1
  echo "$out" | grep -E "^(ok|not ok|#|[0-9]+\.\.[0-9]+)|ERROR" || true
  if echo "$out" | grep -qE "^not ok|Looks like|ERROR"; then status=1; fi
done
[ $status -eq 0 ] && echo "All database tests passed." || echo "Database tests FAILED."
exit $status
