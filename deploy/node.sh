#!/bin/sh
# Prints the path of the Node that runs deploy.ts on this host. The first time,
# it downloads it into the deploy user's home, so the host needs no sudo for it.
#
# The version and its checksums are pinned here. Take them from the release's
# SHASUMS256.txt, after checking that file's signature against the keys in
# github.com/nodejs/release-keys. The next deploy installs the version written
# here and removes the one before.
#
# Progress goes to standard error. Standard output is only the path.

set -eu

version=v24.23.0
case "$(uname -sm)" in
  "Linux x86_64")
    platform=linux-x64
    sum=87245483164e626bcc267117435d5642609c53df37a26cc51d9545cc9956b49a
    ;;
  "Linux aarch64")
    platform=linux-arm64
    sum=bf65da170e4379961830989f2ae8e56cc537797ff836568da955ea66a267a7fd
    ;;
  *)
    echo "deploy: no Node is pinned for $(uname -sm)" >&2
    exit 1
    ;;
esac

name=node-$version-$platform
home=${XDG_DATA_HOME:-$HOME/.local/share}/citsci-deploy
node=$home/$name/bin/node

if [ ! -x "$node" ]; then
  echo "deploy: installing Node $version in $home" >&2
  mkdir -p "$home"
  work=$(mktemp -d "$home/.install.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --proto '=https' -o "$work/$name.tar.gz" \
    "https://nodejs.org/dist/$version/$name.tar.gz"
  # The archive runs as the deploy user, who is in the docker group, so
  # nothing is unpacked before it matches the pin.
  actual=$(sha256sum <"$work/$name.tar.gz")
  [ "${actual%% *}" = "$sum" ] || {
    echo "deploy: the Node downloaded does not match its pinned checksum" >&2
    exit 1
  }
  tar -xzf "$work/$name.tar.gz" -C "$work"
  # Whichever finishes first is kept: the result is the same.
  mv "$work/$name" "$home/" 2>/dev/null || [ -x "$node" ]
  for other in "$home"/node-*; do
    [ "$other" = "$home/$name" ] || rm -rf "$other"
  done
fi

printf '%s\n' "$node"
