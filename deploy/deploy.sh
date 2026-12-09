#!/bin/sh
# Hands a deploy over to deploy.ts. Nothing else.
#
# The deploy.sh of a commit from before deploy.ts deploys only a commit that
# has a deploy/deploy.sh. Once it has checked one out, it runs that commit's
# deploy/deploy.sh as `--env-file PATH --ref SHA [--reset]`, with DEPLOY_LOG
# set and the lock held. This file is what it finds, so the workflow can deploy
# the first commit with deploy.ts, and every commit after a revert past it.
#
# Delete it once no commit from before deploy.ts will be deployed again.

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

# deploy.ts takes the lock itself, so the one inherited is given back, and it
# starts the way a deploy starts: in a log of its own, fetching the ref again.
if [ -n "${DEPLOY_LOG-}" ]; then
  rmdir deploy/logs/lock 2>/dev/null || true
  unset DEPLOY_LOG
fi

exec node deploy/deploy.ts "$@"
