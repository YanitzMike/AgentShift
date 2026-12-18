#!/bin/sh
# Exercise what ships, not just files in the source checkout.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$tmp/home" "$tmp/archive"
# Avoid optional registries, install scripts and the developer's npm cache.
export HOME="$tmp/home"
export npm_config_cache="$tmp/cache"
export npm_config_update_notifier=false
npm pack --offline --ignore-scripts --pack-destination "$tmp/archive"
set -- "$tmp/archive/"*.tgz
test "$#" -eq 1 && test -f "$1"
npm install --offline --ignore-scripts --no-audit --no-fund --prefix "$tmp/install" "$1"
bin="$tmp/install/node_modules/.bin/agentshift"
installed="$tmp/install/node_modules/@yanitzmike/agentshift"
expected=$(node -p "require('./package.json').version")
test "$("$bin" --version)" = "$expected"
node "$installed/examples/check-handoff.mjs"
printf 'Package %s installed and verified offline.\n' "$expected"
