#!/bin/sh
# Starts the whole Brokered Composition (ADR-0009). docs/trying-it-by-hand.md
# says what it does, step by step.
#
# It seeds only a database with no accounts. After the first sign-in through
# the Broker, an application has accounts that the seed did not create, and
# both seed commands refuse such a database.
#
# With no arguments it builds. Any arguments replace that default and go to
# `docker compose up` as they are, for example `--no-build`. Compose refuses
# `--build --no-build`, so `--build` cannot be hardcoded and added to.
#
# `--reset` deletes the data of the composition first, as `pnpm apps:reset`
# does. It is here, and not chained before this script, so that every refusal
# below runs first. When it was chained, `down -v` deleted the volumes before a
# `production` stack was refused.

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

reset=no
if [ "${1-}" = --reset ]; then
  reset=yes
  shift
fi

# APPS_EXTRA_COMPOSE_FILE names one more file to lay on top: CI's image cache.
# Compose ignores COMPOSE_FILE once `-f` is given, so it cannot be that.
compose() {
  docker compose -f compose.yaml -f compose.apps.yaml \
    ${APPS_EXTRA_COMPOSE_FILE:+-f "$APPS_EXTRA_COMPOSE_FILE"} "$@"
}

# Every address is declared in `.env`. The shell overrides any of them, as it
# does for compose. Sourcing a file assigns every name in it, so `export -p`
# saves the shell's exported values first, and the eval restores them.
#
# `.env` derives COMPOSE_PROFILES from BROKER_MODE by interpolation. When the
# shell sets the mode, COMPOSE_PROFILES is unset, and compose interpolates it
# again from the shell's mode.
shell_env=$(export -p)
shell_mode=${BROKER_MODE-}
set -a
# shellcheck disable=SC1091
. ./.env
eval "$shell_env"
[ -z "$shell_mode" ] || unset COMPOSE_PROFILES
set +a

# In `production` the applications cannot start: each sends its mail to the
# catcher, which that mode does not run. Compose would refuse with an error
# about a dependency, not about the mode.
if [ "$BROKER_MODE" = production ]; then
  echo "BROKER_MODE is production, which runs no mail catcher, and every" >&2
  echo "application of the composition sends its mail there." >&2
  echo "Bring them up in demo or testing instead; a change of mode needs a reset:" >&2
  echo "  BROKER_MODE=demo pnpm apps:reset" >&2
  exit 1
fi

# Nothing above this line deletes anything: a mode that cannot start is
# refused while the data is still there.
if [ "$reset" = yes ]; then
  echo "== the composition's data, thrown away"
  # Orphans too: a container started under this project's name from files
  # that are not these is what seam 2 sends a reset to clear.
  compose --profile '*' down -v --remove-orphans
fi

# The Broker-only stack and this one are one proxy and one port 8080 apart, so
# compose fails to bind rather than explaining itself. Said here instead.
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

# A failure below is reported at the end, and the run goes on: the addresses
# are what somebody came for.
failed=0

# How the shared steps fetch an address: through the proxy. `--cacert`
# because only the proxy's own authority signs the Broker's certificate. Plain
# HTTP addresses ignore it.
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
