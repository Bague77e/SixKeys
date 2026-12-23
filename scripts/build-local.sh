#!/bin/sh
# No installation, launch, registration or network submission.
set -eu
cd "$(dirname "$0")/.."
runtime=$(sh scripts/runtime.sh)
app="$PWD/.build/SixKeys.app"
identity=-
timestamp=--timestamp=none
if [ "${1:-}" = "--distribution" ]; then
  identity=${DEVELOPER_ID:?Set a Developer ID Application identity}
  case "$identity" in "Developer ID Application: "*) ;; *) exit 2;; esac
  timestamp=--timestamp
fi
rm -rf "$app"
bin="$app/Contents/MacOS"
res="$app/Contents/Resources"
mkdir -p "$bin" "$res/kit/dist"
cp app/Info.plist "$app/Contents/"
cp app/SixKeys.icns "$res/"
swiftc -O -target arm64-apple-macosx14.0 -module-cache-path "$PWD/.build/ModuleCache" app/Launcher.swift -o "$bin/SixKeys"
cp bridge/*.mjs "$res/"
cp bridge/kit/LICENSE bridge/kit/NOTICE bridge/kit/package.json "$res/kit/"
cp bridge/kit/dist/*.js "$res/kit/dist/"
mkdir -p "$res/kit/dist/transport"
cp bridge/kit/dist/transport/*.js "$res/kit/dist/transport/"
cp "$runtime/LICENSE" "$res/Node-LICENSE.txt"
cp "$runtime/bin/node" "$bin/node"
cp PRIVACY.md "$res/"
sed 's|(bridge/kit/|(kit/|g' THIRD_PARTY.md > "$res/THIRD_PARTY.md"
plutil -lint "$app/Contents/Info.plist"
# Replace upstream entitlements (including get-task-allow). Only the helper needs JIT for Node WebSockets.
codesign --force --options runtime "$timestamp" --sign "$identity" --entitlements app/Runtime.entitlements --identifier local.sixkeys.runtime "$bin/node"
codesign --force --options runtime "$timestamp" --sign "$identity" "$app"
codesign --verify --deep --strict "$app"
env -i PATH=/usr/bin:/bin "$bin/node" --no-warnings --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; new DatabaseSync(":memory:").close(); if(typeof WebSocket!=="function"||typeof WebAssembly!=="object")process.exit(1)'
env -i PATH=/usr/bin:/bin TEST_BRIDGE="$res/service.mjs" "$bin/node" --no-warnings tests/websocket.mjs
printf '%s\n' "$app"
