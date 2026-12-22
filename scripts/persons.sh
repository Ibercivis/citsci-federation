#!/bin/sh
# Every Person the Broker holds, one row each, with the Identity Sources they
# can arrive through.
#
#   pnpm persons           # once
#   pnpm persons --watch   # redraws until Ctrl-C
#
# It reads the Broker's database, because nothing else shows two Identities
# that resolve to one Person: a Brokered App receives only a Person Identifier
# (ADR-0002), and the account console shows only the Person who looks at it.
# `--watch` is for a demo, beside a browser (`docs/trying-it-by-hand.md`).
#
# Delete it when a screen of ours shows a Person beside their Identities, or
# after the last demo it was written for.
set -eu

# Whichever stack is up. The Brokered Composition and the Broker alone are two
# compose projects, and this is the one container both of them have.
container=$(docker ps --filter label=com.docker.compose.service=broker-db \
  --format '{{.Names}}' | head -n 1)

if [ -z "$container" ]; then
  echo "persons: nothing named broker-db is running. \`pnpm apps:up\`?" >&2
  exit 1
fi

# `pending` is what the Broker is still waiting for before this Person may
# reach an application; `passwords` is how many credentials it holds for them,
# which is zero for everybody who arrived through an Identity Source.
query="
  SELECT u.id || '@ibercivis.es' AS person_identifier,
         coalesce(u.email, '(withheld)') AS address,
         u.email_verified AS affirmed,
         coalesce((SELECT string_agg(f.identity_provider, ' + ' ORDER BY 1)
                     FROM federated_identity f WHERE f.user_id = u.id), '-') AS identities,
         (SELECT count(*) FROM credential c WHERE c.user_id = u.id) AS passwords,
         coalesce((SELECT string_agg(r.required_action, ', ' ORDER BY 1)
                     FROM user_required_action r WHERE r.user_id = u.id), '-') AS pending
    FROM user_entity u JOIN realm rl ON rl.id = u.realm_id
   WHERE rl.name = 'citsci'
   ORDER BY u.created_timestamp;"

persons() {
  docker exec -i "$container" psql -U keycloak -d keycloak -P pager=off -c "$query"
}

if [ "${1-}" = "--watch" ]; then
  # Home, erase, drop the scrollback, by hand and not with `clear`: `clear`
  # needs terminfo and fails where TERM is unset, and `set -e` would end the loop.
  while true; do
    printf '\033[H\033[2J\033[3J'
    date '+%H:%M:%S'
    persons
    sleep 2
  done
fi

persons
