#!/bin/sh
# Run from the project root. Return only the validated extraction path on stdout.
set -eu
[ "$(uname -m)" = arm64 ] || { echo "Use an Apple silicon Mac in native mode." >&2; exit 1; }
version=v24.24.0
sha=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
base=node-$version-darwin-arm64
mkdir -p .build/runtime
cd .build/runtime
if [ ! -f "$base.tar.gz" ]; then
  tmp=$(mktemp "$PWD/download.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 "https://nodejs.org/dist/$version/$base.tar.gz" -o "$tmp"
  echo "$sha  $tmp" | shasum -a 256 -c - >&2
  mv "$tmp" "$base.tar.gz"
fi
echo "$sha  $base.tar.gz" | shasum -a 256 -c - >&2
tar -xzf "$base.tar.gz" "$base/bin/node" "$base/LICENSE"
codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"' "$base/bin/node"
[ "$(lipo -archs "$base/bin/node")" = arm64 ]
printf '%s\n' "$PWD/$base"
