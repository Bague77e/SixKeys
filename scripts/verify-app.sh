#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
app="${1:-$PWD/.build/SixKeys.app}"
codesign --verify --strict --deep --verbose=2 "$app"
cmp app/Info.plist "$app/Contents/Info.plist"
for f in bridge/*.mjs; do cmp "$f" "$app/Contents/Resources/$(basename "$f")"; done
"$app/Contents/MacOS/SixKeys" --verify-local
mkdir -p work
for f in tests/*.mjs; do
  echo "Testing $f"
  env -i HOME="$PWD/work" PATH=/usr/bin:/bin TEST_BRIDGE="$app/Contents/Resources/service.mjs" \
    "$app/Contents/MacOS/node" --no-warnings "$f"
done
echo 'PASS bundled runtime without a system Node installation on PATH'
