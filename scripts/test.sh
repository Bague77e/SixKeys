#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p work
runtime=$(sh scripts/runtime.sh)
node="$runtime/bin/node"
unset NODE_OPTIONS NODE_PATH SK_ORDER_FIXTURE
for f in bridge/*.mjs; do "$node" --check "$f"; done
for f in tests/*.mjs; do
  echo "Testing $f"
  "$node" --no-warnings "$f"
done
