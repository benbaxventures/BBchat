#!/usr/bin/env bash
# Start the local BBchat backend and apply the database migrations.
set -euo pipefail
cd "$(dirname "$0")"

node keys.mjs
set -a; source .env; set +a

# Auth and Storage first: they create their own tables (auth, storage schemas), which the
# migrations build on.
docker compose up -d --wait db auth storage
echo "Applying migrations…"
for f in $(ls ../migrations/*.sql | sort); do
  echo "  $(basename "$f")"
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d postgres -f "/bbchat/migrations/$(basename "$f")" >/dev/null
done
docker compose up -d rest realtime functions gateway
# Push: new messages call the local push function (on a hosted project BENBAX sets these once;
# see supabase/README.md).
docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d postgres >/dev/null <<SQL
insert into private.settings (key, value) values
  ('push_url', 'http://functions:9000/push'),
  ('push_secret', '$PUSH_SECRET')
on conflict (key) do update set value = excluded.value;
SQL

echo -n "Waiting for the API"
for _ in $(seq 1 60); do
  if curl -fs "http://localhost:54321/auth/v1/health" >/dev/null 2>&1 &&
     curl -fs "http://localhost:54321/rest/v1/" -H "apikey: $ANON_KEY" >/dev/null 2>&1; then
    echo " ready."
    break
  fi
  echo -n "."; sleep 1
done
# Tell the REST API about the new tables and functions.
docker compose exec -T db psql -q -U postgres -d postgres -c "notify pgrst, 'reload schema'" >/dev/null

cat <<MSG

BBchat local backend is running at http://localhost:54321
Put these lines in app/.env.local, then run the app (npm run dev):

VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=$ANON_KEY
VITE_VAPID_PUBLIC_KEY=$VAPID_PUBLIC_KEY

Sign in with +233 20 000 0001 … +233 20 000 0019, code 123456 (no SMS is sent).
MSG
