#!/bin/sh
# Generate a read-only HFS+ image without mounting a staging disk.
set -eu
cd "$(dirname "$0")/.."
app="$PWD/.build/SixKeys.app"
version=$(plutil -extract CFBundleShortVersionString raw app/Info.plist)
build=$(plutil -extract CFBundleVersion raw app/Info.plist)
cmp app/Info.plist "$app/Contents/Info.plist"
codesign --verify --strict --deep "$app"
stage=$(mktemp -d "$PWD/.build/image.XXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/root" dist
ditto --noextattr --noqtn "$app" "$stage/root/SixKeys.app"
codesign --verify --deep --strict "$stage/root/SixKeys.app"
ln -s /Applications "$stage/root/Applications"
out="SixKeys-$version-preview.$build-arm64-local"
if [ "${1:-}" = "--distribution" ]; then
  for binary in "$app" "$app/Contents/MacOS/node"; do
    codesign -dv --verbose=4 "$binary" 2>&1 | grep -q '^Authority=Developer ID Application:'
  done
  xcrun stapler validate "$app"
  out="SixKeys-$version-preview.$build-arm64"
elif [ "${1:-}" = "--preview" ]; then
  out="SixKeys-$version-preview.$build-arm64"
  cat > "$stage/root/Read Me.txt" <<EOF
SixKeys $version (build $build) for Apple silicon · macOS 14 or later

This community preview is ad hoc signed and has not been notarized by Apple.
macOS may block first launch. Only install software you trust.
https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac

1. Open Work Louder Input. Connect a Creator Micro 2 and select its Codex layer.
2. In the unified ChatGPT desktop app, open a chat and select Recent for Agent Keys.
3. Drag SixKeys into Applications. Open the copy in Applications.
4. Choose Connect to Input. Approve in Input and confirm the separate SixKeys layer.
5. Use the SixKeys menu to see your six conversations or restore the original layer.

SixKeys reads local conversation metadata and logs. It stores Input authorization
in a local file under your Mac account. Keep this file private.
See Contents/Resources/PRIVACY.md and THIRD_PARTY.md inside the app for details.
SixKeys is an independent project, unaffiliated with Work Louder or OpenAI.
EOF
else
  printf 'Private test build. Ad hoc signed. No Apple notarization. Do not redistribute.\n' > "$stage/root/Local Preview.txt"
fi
hdiutil makehybrid -hfs -hfs-volume-name "SixKeys" -o "$stage/disk.dmg" "$stage/root"
python3 scripts/hfs-layout.py "$stage/disk.dmg"
hdiutil convert "$stage/disk.dmg" -format UDZO -o "$stage/compressed.dmg"
if [ "${1:-}" = "--distribution" ]; then
  codesign --force --sign "${DEVELOPER_ID:?}" --timestamp "$stage/compressed.dmg"
fi
hdiutil verify "$stage/compressed.dmg"
mv "$stage/compressed.dmg" "dist/$out.dmg"
cd dist
shasum -a 256 "$out.dmg" > "$out.dmg.sha256"
shasum -a 256 -c "$out.dmg.sha256"
