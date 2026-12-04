#!/bin/sh
# Starts TableFlow on this computer with Docker: builds the app, starts its database, opens the browser.
# Needs Docker Desktop (Mac) or Docker Engine with Compose (Linux). Nothing else.
#
#   Stop:            docker compose --env-file .env.docker down
#   Stop and erase:  docker compose --env-file .env.docker down -v
set -eu
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and run this again." >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker is installed but not running. Start Docker Desktop, wait until it says it is running, then run this again." >&2
  exit 1
fi

# Settings for this computer, created once. The secret signs guest table tokens: keep the file private.
if [ ! -f .env.docker ]; then
  if command -v openssl >/dev/null 2>&1; then
    secret=$(openssl rand -hex 48)
  else
    secret=$(od -An -tx1 -N48 /dev/urandom | tr -d ' \n')
  fi
  printf 'GUEST_TOKEN_SECRET=%s\nHOST_PORT=3000\nPUBLIC_ORIGIN=http://localhost:3000\n' "$secret" > .env.docker
  echo "Created .env.docker with a new random secret."
fi

echo "Building and starting TableFlow. The first run downloads and builds everything: allow a few minutes."
docker compose --env-file .env.docker up --build --detach --wait

url=$(sed -n 's/^PUBLIC_ORIGIN=//p' .env.docker)
url=${url:-http://localhost:3000}
cat <<EOF

TableFlow is running at $url

Staff sign-in (password: ember-demo-2026)
  owner@ember-saffron.test     dashboard, settings, staff
  manager@ember-saffron.test   dashboard, menu
  kitchen@ember-saffron.test   kitchen display
  waiter@ember-saffron.test    floor
  cashier@ember-saffron.test   floor and payments
Guests: open a demo table from the home page (try it on your phone on the same Wi-Fi, see README).

Stop it with: docker compose --env-file .env.docker down
EOF
if command -v open >/dev/null 2>&1; then
  open "$url"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$url" >/dev/null 2>&1 || true
fi
