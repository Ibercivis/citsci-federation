#!/bin/sh
# The only thing CI's SSH key can run (deploy/README.md). sshd puts what the
# client asked for in SSH_ORIGINAL_COMMAND, and two requests are accepted:
#
#     deploy <ref>
#     deploy <ref> reset
set -eu

refuse() {
  echo "refused: not a deploy request" >&2
  exit 2
}

request=${SSH_ORIGINAL_COMMAND-}
case "$request" in
  *[!A-Za-z0-9._/\ -]*) refuse ;;
esac

set -f
# shellcheck disable=SC2086
set -- $request
[ "$#" -ge 2 ] && [ "$#" -le 3 ] && [ "$1" = deploy ] || refuse
case "$2" in
  -* | *..*) refuse ;;
esac

cd "$(dirname -- "$0")/.."
case "${3-}" in
  '') exec node deploy/deploy.ts --ref "$2" ;;
  reset) exec node deploy/deploy.ts --ref "$2" --reset ;;
  *) refuse ;;
esac
