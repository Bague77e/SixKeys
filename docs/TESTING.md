# Verification guide

## Reproducible local checks

On an Apple silicon Mac with Xcode or compatible Command Line Tools and Python 3, run these commands from the project root.

```sh
sh scripts/test.sh
sh scripts/build-local.sh
sh scripts/verify-app.sh
sh scripts/package.sh
```

The first build downloads a pinned Node archive and checks its digest, signature and architecture. The local app is under `.build/`. The default image in `dist/` is for local tests. Use `sh scripts/package.sh --preview` to reproduce the ad hoc preview layout.

To verify the actual image, mount it, copy SixKeys.app into a clean temporary directory, and run `sh scripts/verify-app.sh "/absolute/path/to/SixKeys.app"` from the project root. Run `hdiutil verify` on the image and `shasum -a 256 -c` on its checksum file in the same directory.

The WebSocket regression test runs a temporary HTTP upgrade listener on a random IPv4 loopback port, checks the InputKit endpoint and closes the connection without authentication. It runs against the signed helper during packaging. The other regression suites cover read receipts, new turns, archive filtering, ordering, foreground and background behavior, remote hosts, key timing, BLE scheduling, failure recovery, authorization, stale offers, layer changes, native restoration and redaction. The lifecycle test loads the service from the supplied app with a test-only replacement for Input. It does not open the real Input socket. The other suites use source modules. The verification script compares their source bytes with the bundle.

For a logged-in Mac GUI session, quit any earlier instance first. Launch the app executable with `--smoke-test` to exercise the AppKit sample rows, status icons and link validation, or `--demo` to keep a sample menu open. Neither mode starts the bridge. Do not run these in a shell without WindowServer access.

## Compatibility checklist

Use a clean Mac account, a disposable desktop test identity and a saved keyboard configuration. Record build, macOS, architecture, Input and desktop versions, model, firmware and transport. Do not collect real titles or credentials.

| Test | Expected result |
| --- | --- |
| No Node or previous installation | Mount and drag the app to Applications. Cancel setup. No helper, paired device, new layer or login item. |
| First setup | Approve in Input. Cancel the separate layer prompt and check for zero writes. Confirm once. Expect one new layer and unchanged native mappings. |
| Permissions | Refuse, retry, revoke access and restart. Check local file mode 0600, directory 0700 and no token in logs or IPC. Verify no Keychain prompt on update. |
| Native mode | Switch to Codex, use every original key, knob and joystick, then quit and reopen. Native mode should persist until resumed. |
| Menu | Check all six status dots on macOS 27. Hover over Input in connected, unauthorised, unbound and native modes. Verify that connection actions appear only in the submenu. |
| Login | Test off, on, OS approval pending, logout/login, manual Open Input and upgrade while disabled. Verify one instance and no unwanted foreground window. |
| Six sample tasks | Use a standard chat, Work, local and remote Codex. Start, reorder, finish in background, open, start again and archive. Confirm blue, green and white. Test approval and failure separately. |
| Safety | Disconnect, add another device, move layers, change profile, fill all slots, reject a stale offer, lock and unlock. No unrelated layer changes. |
| Tap behavior | Disable single-tap focus. Double-tap a conversation from Finder, then tap another key once in ChatGPT. Return to Finder and check that one tap leaves it in front. Repeat with single-tap focus enabled. |
| Timing | For each transport record press to navigation and desktop event to lighting acknowledgement separately. Report median and p95 over at least 20 samples, plus timeouts. |
| Uninstall | Follow the [manual removal steps](../PRIVACY.md#removal-and-support). Check the original Codex layer, login item, authorization and unrelated files before reinstalling. |
| Distribution | Test a browser-downloaded signed and stapled image on another Mac, including offline launch and an upgrade. |

## Preview evidence

Build 39 paired with a Creator Micro 2 Pro on a local Mac. The running service reported a matching layer, key events, conversation-open requests and acknowledged lighting operations. It restored the original layer on exit. Those counters do not establish navigation latency or confirm which conversation was displayed.

Build 42 passed the six automated suites, including the foreground and background transition in the simulated device lifecycle, existing Work follow-ups with a full conversation ID, login registration decisions, the 350 ms boundary and the WebSocket handshake. The image passed checksum verification. Verify the tap sequence on hardware before making a broader compatibility claim.

Build 43 adds a delayed-sync replay, separate ordinary ChatGPT and Work fixtures, account isolation, cancellation, retries and a seventh conversation arriving mid-switch. The lifecycle benchmark reports median, p95 and maximum for 36 link requests, 24 selected-key updates, 20 starts and 20 completions. It uses a mock Input client. These are service timings. They exclude screen rendering and physical LED response.

Build 48 includes a long Work follow-up with a delayed catalog, a bounded fallback and a completion check. Scheduling tests cover the quiet guard, overlapping presses, missing logs, startup traffic and USB pacing. The lifecycle test keeps a simulated lighting request pending for ten seconds, checks twelve link requests while it is blocked, then verifies lighting recovery. It cannot measure physical key delivery during a device failure.

For hardware runs, use only an already paired test layer. Keep live chat events separate from fixtures, observe native device traffic and stop on manual input. Match the target by conversation ID after every reorder. Time the Input acknowledgement separately from the visible light change. Confirm restoration of the original layer on exit.
