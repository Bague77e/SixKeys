# Release procedure

## Local builds

The app version and integer build are in app/Info.plist. A preview uses the tag `v<version>-preview.<build>`. Increase the build for every candidate. Use a new semantic version for changes to behavior or compatibility and update CHANGELOG.md, README.md and the [release notes](RELEASE-NOTES.md) together. Never replace the contents of a published tag.

The local build uses an ad hoc signature and hardened runtime. It does not contact Apple's notary service or GitHub. Keep the local DMG private. A checksum checks file integrity and does not establish who published it.

## Before sharing anything

- Confirm repository owner, public or private visibility, whether to share code or only documentation and a binary, code ownership, icon rights, license and supported models. Resolve the final bundle identifier before distributing. A change affects login items, user defaults and credential migration.
- Review the precise release tree with `git ls-files`. If publishing source, consider a reviewed, history-free export of the release tree. A public repository exposes its reachable Git history, and GitHub adds source archives to releases. For binary-only distribution use a separate documentation repository and omit developer-only instructions. JavaScript in an app bundle remains readable.
- Check Apple and vendor terms, InputKit notices and Node security updates. Verify app and device compatibility using [the test plan](TESTING.md). Use a real fictional-data recording only after hardware verification. Keep the illustrated demo labeled as such.
- Keep signing identities, certificates, tokens, device records, logs, private handoff material, fixtures generated at runtime and local builds out of Git. Check Git author identity and the signing name shown to recipients.
- Before adding a public link, replace the README availability paragraph with the actual approved prerelease URL. A prerelease may not be selected by a latest-release link.

## Public preview

For an ad hoc prerelease, run `sh scripts/package.sh --preview` after verifying the app. The image contains the verified app, an Applications link and a short setup guide. Publish the matching SHA-256 file and flag the release as a prerelease. State clearly that Apple has not notarized the app and macOS may block first launch. Keep developer-only images ending in `-local.dmg` private.

## Optional distribution build after approval

For a normal direct-download experience, use an Apple Developer ID Application identity and a notarytool keychain profile on the release Mac. Developer ID is for direct Mac distribution outside the App Store. No App Store listing is created. See [Apple's notarization guidance](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) and [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository).

The first block signs locally. Set DEVELOPER_ID to the exact certificate display name in the release shell. Check the runtime's entitlements and verify the fully qualified signing authority on both binaries.

```sh
sh scripts/test.sh
sh scripts/build-local.sh --distribution
sh scripts/verify-app.sh
codesign -dv --verbose=4 .build/SixKeys.app/Contents/MacOS/node
codesign -dv --verbose=4 .build/SixKeys.app
```

The next block uploads software to Apple. Only run it after explicit approval for notarization. Set NOTARY_PROFILE to a local Keychain profile. Stop at any failure or a status other than Accepted. Check the log before proceeding.

```sh
ditto -c -k --keepParent .build/SixKeys.app .build/SixKeys-notary.zip
xcrun notarytool submit .build/SixKeys-notary.zip --keychain-profile "$NOTARY_PROFILE" --wait
xcrun stapler staple .build/SixKeys.app
xcrun stapler validate .build/SixKeys.app
spctl --assess --type execute --verbose=4 .build/SixKeys.app
sh scripts/package.sh --distribution
```

For notarization, select the Developer ID distribution DMG. Set IMAGE to its absolute path. Submit that exact signed image for the separately approved packaging step, then regenerate the checksum after stapling. The example commands assume the same working shell.

```sh
xcrun notarytool submit "$IMAGE" --keychain-profile "$NOTARY_PROFILE" --wait
xcrun stapler staple "$IMAGE"
xcrun stapler validate "$IMAGE"
hdiutil verify "$IMAGE"
spctl --assess --type open --context context:primary-signature --verbose=4 "$IMAGE"
(cd "$(dirname "$IMAGE")" && shasum -a 256 "$(basename "$IMAGE")" > "$(basename "$IMAGE").sha256")
```

Mount the final image, check the copied app with stapler and codesign, rerun the app verification and complete the clean-Mac rows. The local packaging script uses HFS+ catalog normalization to keep empty Finder icon coordinates off nested binaries. Verify the staple survives copying. Use a mounted staging image if a future toolchain needs different metadata preservation.

## GitHub draft

After approval to create a remote and share the selected files, push the reviewed commit and its exact tag. Open **Releases → Draft a new release**, select the tag, paste the reviewed notes, attach only the verified DMG and its final SHA-256 file and mark it as a prerelease. Save the draft. Confirm owner, release audience, asset names, hashes and the absence of private data before publishing. Do not attach the development handoff. There is no automatic push or publish job in this project.
