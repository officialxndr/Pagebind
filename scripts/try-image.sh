#!/bin/bash
# Builds a server image, starts it and asks how it is: bash scripts/try-image.sh <folder> [Dockerfile]
set -euo pipefail
docker build -t pagebind-try ${2:+-f "$2"} "$1"
data=$(mktemp -d); chmod 777 "$data"; echo '{"mode":"full","backup_hour":3,"ssl":false,"certfile":"fullchain.pem","keyfile":"privkey.pem"}' > "$data/options.json"
id=$(docker run -d -p 8420:8420 -v "$data:/data" pagebind-try); trap 'docker logs "$id"; docker rm -f "$id" > /dev/null' EXIT
for _ in $(seq 30); do info=$(curl -fs localhost:8420/api/info) && break; sleep 1; done
want=$(node scripts/version.mjs); echo "$info"; grep -q "\"version\":\"$want\"" <<< "$info"; curl -fs localhost:8420/ | grep -q '<title>'
