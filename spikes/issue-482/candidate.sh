#!/usr/bin/env bash
# Spike for issue #482: run sign-in.mjs in a container, one way of reaching
# CitSciSort and the Broker per candidate.
#
#   spikes/issue-482/candidate.sh host
#
# Needs the Broker up (`pnpm broker:up`), CitSciSort's local environment up
# and signed-in-capable (its LOCAL-DEV.md), and its dev server on 3020.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
image=mcr.microsoft.com/playwright:v1.65.2-noble

run() {
  docker run --rm \
    -v "$here:/work/spike:ro" \
    -v "$root/node_modules:/work/node_modules:ro" \
    -w /work "$@"
}

case "${1:-}" in
  host)
    # The container shares the host's network, so its loopback is the host's:
    # localhost:3020 is the dev server and broker.localtest.me, which public
    # DNS answers with 127.0.0.1, is the Broker's published port.
    run --network host "$image" node spike/sign-in.mjs
    ;;
  forward)
    # The default bridge network, and a forwarder on the container's loopback
    # for the two ports the browser opens: the dev server, which also proxies
    # /api, and the Broker. On Linux the host only answers on host-gateway for
    # what listens beyond its own loopback, so the dev server has to be started
    # with --host.
    run --add-host host.docker.internal:host-gateway "$image" bash -c '
      node spike/forward.mjs host.docker.internal 3020 8443 &
      sleep 1
      node spike/sign-in.mjs'
    ;;
  resolver-rules)
    # The default bridge network, and Chromium told to resolve both names to
    # the host. Rules take an address, not a name, so host-gateway's address
    # is read inside the container first.
    run --add-host host.docker.internal:host-gateway "$image" bash -c '
      host=$(getent ahostsv4 host.docker.internal | awk "NR==1{print \$1}")
      rules="MAP localhost $host, MAP broker.localtest.me $host"
      CHROMIUM_ARGS="[\"--host-resolver-rules=$rules\"]" node spike/sign-in.mjs'
    ;;
  *)
    echo "usage: $0 host|forward|resolver-rules" >&2
    exit 2
    ;;
esac
