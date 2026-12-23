#!/bin/sh
# Offline release hygiene. Inspect the index as well as the built app.
set -eu
cd "$(dirname "$0")/.."
app=.build/SixKeys.app
codesign --verify --deep --strict "$app"
git diff --cached --check
git ls-files | awk '!/^(app\/|bridge\/|docs\/|tests\/|scripts\/|\.gitignore$|README.md$|PRIVACY.md$|THIRD_PARTY.md$|CHANGELOG.md$)/{print "Unexpected path", $0; bad=1}END{exit bad}'
if git ls-files | grep -Ei '(\.db|\.sqlite|\.pem|\.mobileprovision|\.zip|\.dmg|\.p12|\.p8|\.log|\.key|input-access\.json|input_storage\.json|before\.json|status\.json|layer\.json|completions\.json|START-HERE\.md)$'; then exit 1; fi
# Only print matching filenames, never secret values.
if git grep --cached -IlE '(/Us[e]rs/[^/]+/|[.]nv[m]/versions|cua[_]node|BEGIN ([A-Z]+ )?PRIVATE KE[Y]-----|gh[p]_[[:alnum:]]{30,}|sk-[[:alnum:]_-]{32,})' -- app bridge tests docs scripts '*.md'; then exit 1; fi
for name in SixKeys node; do
  test "$(lipo -archs "$app/Contents/MacOS/$name")" = arm64
  codesign -dv --verbose=4 "$app/Contents/MacOS/$name" 2>&1 | grep -q 'flags=.*runtime'
  if codesign -d --entitlements - "$app/Contents/MacOS/$name" 2>/dev/null | grep -q 'get-task-allow'; then exit 1; fi
done
codesign -d --entitlements - --xml "$app/Contents/MacOS/node" 2>/dev/null | plutil -p - | grep -q '"com.apple.security.cs.allow-jit" => true'
cmp bridge/kit/NOTICE "$app/Contents/Resources/kit/NOTICE"
cmp bridge/kit/LICENSE "$app/Contents/Resources/kit/LICENSE"
cmp .build/runtime/node-*/LICENSE "$app/Contents/Resources/Node-LICENSE.txt"
test -z "$(find "$app" -name '*.db' -o -name '*.sqlite*' -o -name '*.log' -o -name 'input-access.json')"
echo 'PASS release tree, runtime hardening and notices. Manual review still required.'
