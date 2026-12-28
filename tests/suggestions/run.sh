#!/bin/sh
set -eu
cd "$(dirname "$0")"
repo=$(cd ../.. && pwd -P)
tmp=$(mktemp -d "$repo/tests/suggestions/.trial.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
# Isolate npm configuration, browser-like storage, operation logs and the mock.
clean() { env -i PATH="$PATH" HOME="$tmp" TMPDIR="$tmp" "$@"; }
clean npm install --prefix "$tmp" --ignore-scripts --no-fund --save-exact \
  ai@7.1.7 @ai-sdk/anthropic@4.0.121 zod@4.6.7 sharp@0.35.6
clean node --permission --allow-addons --localstorage-file="$tmp/recovery.db" \
  --allow-fs-read="$tmp" --allow-fs-write="$tmp" --allow-fs-read="$repo/node_modules" \
  --allow-fs-read="$repo/packages/vite-plugin/node_modules" \
  --allow-fs-read="$repo/packages/vite-plugin/dist" \
  --allow-fs-read="$repo/packages/vite-plugin/editor/recovery.ts" \
  "$repo/tests/suggestions/trial.mjs"
# The file lock uses fchmod, which Node blocks in permission mode.
clean node --localstorage-file="$tmp/recovery.db" "$repo/tests/suggestions/save.mjs"
