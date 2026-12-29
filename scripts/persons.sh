#!/bin/sh
# Every Person the Broker has, one row each, with their Identity Sources.
#
#   pnpm persons           # once
#   pnpm persons --watch   # redraws until Ctrl-C
#
# Why it exists: `docs/trying-it-by-hand.md`. Delete it when a screen of ours
# shows a Person beside their Identities, or after the last demo.
set -eu

# The one container that both compose projects have.
container=$(docker ps --filter label=com.docker.compose.service=broker-db \
  --format '{{.Names}}' | head -n 1)

if [ -z "$container" ]; then
  echo "persons: nothing named broker-db is running. \`pnpm apps:up\`?" >&2
  exit 1
fi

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
  # Not `clear`: it fails where TERM is unset, and `set -e` would end the loop.
  while true; do
    printf '\033[H\033[2J\033[3J'
    date '+%H:%M:%S'
    persons
    sleep 2
  done
fi

persons
