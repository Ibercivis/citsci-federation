#!/bin/sh
# `docs/trying-it-by-hand.md` explains each step. Arguments replace `--build`,
# because compose refuses `--build --no-build`. `--reset` deletes the data here,
# and not in a command before this one, so that the mode is checked first.

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

reset=no
if [ "${1-}" = --reset ]; then
  reset=yes
  shift
fi

# Compose ignores COMPOSE_FILE once `-f` is given, so one more file needs a
# variable of ours.
compose() {
  docker compose -f compose.yaml -f compose.apps.yaml \
    ${APPS_EXTRA_COMPOSE_FILE:+-f "$APPS_EXTRA_COMPOSE_FILE"} "$@"
}

# The shell overrides `.env`, as it does for compose. Nothing here is exported:
# compose reads the file itself, and derives COMPOSE_PROFILES from the mode.
shell_env=$(export -p)
# shellcheck disable=SC1091
. ./.env
eval "$shell_env"

if [ "$BROKER_MODE" = production ]; then
  echo "BROKER_MODE is production, which runs no mail catcher, and every" >&2
  echo "application of the composition sends its mail there." >&2
  echo "Bring them up in demo or testing instead; a change of mode needs a reset:" >&2
  echo "  BROKER_MODE=demo pnpm apps:reset" >&2
  exit 1
fi

if [ "$reset" = yes ]; then
  echo "== the composition's data, thrown away"
  compose --profile '*' down -v --remove-orphans
fi

if [ -n "$(docker compose -f compose.yaml ps --status running --quiet 2>/dev/null)" ]; then
  echo "The Broker-only stack is up, and it holds port 8080." >&2
  echo "Bring it down first: \`docker compose down\` keeps its data," >&2
  echo "\`pnpm broker:down\` throws it away." >&2
  exit 1
fi

echo "== the applications, at their federation branch"
./scripts/checkout-apps.sh

echo
echo "== the composition"
[ "$#" -gt 0 ] || set -- --build
# A service these files no longer declare would otherwise keep running, and
# keep answering to its name on the composition's network.
compose up -d --wait --remove-orphans "$@"

failed=0

fetch() {
  curl -sS --max-time 15 --cacert proxy/data/ca/root.crt -w '%{http_code}' "$1"
}

# shellcheck source=scripts/app-steps.sh
. ./scripts/app-steps.sh

echo
echo "== the data each application existed with before the Broker"
migrate_and_seed || failed=1

echo
echo "== every address, read back through the proxy"
check_addresses || failed=1

echo
echo "The Broker's admin console: ${BROKER_ISSUER%/realms/*}/admin/ (admin / admin)"
echo "A browser reaches it once it trusts proxy/data/ca/root.crt, which README.md says how to do."
echo "Every seeded account's password is printed by the seed above."
echo "Mail: $MAIL_BASE_URL — nothing in the composition can reach a real address."
echo
echo "Logs: pnpm apps:logs <service>.  Down, keeping the data: pnpm apps:down."

exit "$failed"
