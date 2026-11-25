#!/usr/bin/env bash
# Stop the local BBchat backend and delete its data.
set -euo pipefail
cd "$(dirname "$0")"
docker compose down -v --remove-orphans
