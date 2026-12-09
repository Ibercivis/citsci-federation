#!/bin/sh
# Runs deploy.ts on the Node that deploy/node.sh pins, installing it first if
# this host does not have it yet. Arguments are deploy.ts's (deploy/README.md).
#
# It is also what the deploy.sh of a commit from before deploy.ts runs, once it
# has checked out a commit with deploy.ts: `--env-file PATH --ref SHA
# [--reset]`, with DEPLOY_LOG set and the lock held.

set -eu

cd "$(dirname -- "$0")/.."

# Node reads --env-file as its own option.
for arg do
  shift
  case "$arg" in
    --env-file) set -- "$@" --env ;;
    *) set -- "$@" "$arg" ;;
  esac
done

# Only the deploy.sh from before deploy.ts runs this with DEPLOY_LOG set.
# deploy.ts takes the lock itself, so the one inherited is given back, and it
# starts the way a deploy starts: in a log of its own, fetching the ref again.
if [ -n "${DEPLOY_LOG-}" ]; then
  rmdir deploy/logs/lock 2>/dev/null || true
  unset DEPLOY_LOG
fi

# What node.sh says names the deploy user's home, and this output is a public
# workflow log, so it goes to a private log of its own, as deploy.ts's does.
mkdir -p deploy/logs
chmod 700 deploy/logs
node_log=deploy/logs/$(date -u +%Y%m%dT%H%M%SZ)-$$-node.log
(umask 077 && : >>"$node_log")
if ! node=$(sh deploy/node.sh 2>>"$node_log"); then
  echo "deploy: FAILED. The full output is in $node_log on the server"
  exit 1
fi
[ -s "$node_log" ] || rm -f "$node_log"
exec "$node" deploy/deploy.ts "$@"
