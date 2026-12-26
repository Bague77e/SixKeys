# Change log

## 2.6.0-preview.50 · Public preview

- Open ChatGPT and Work conversations directly in their project to avoid an intermittent error page when switching from another app.
- Use the current project ID when a chat moves. Keep the standard conversation link for chats outside projects and older catalogs without project information.
- Test background double taps, foreground single taps, project changes and link validation.

## 2.6.0-preview.49 · Previous preview

- Fix a blue Agent Key that could stay lit after a Work conversation finished or was canceled. SixKeys now matches the final status to the temporary ID used when the chat started.
- Keep the key linked to the same chat while the conversation list catches up. A newer turn can still light it blue.
- Add regression tests for delayed chat IDs, completion before the first catalog update, cancellation, errors and follow-up turns.

## 2.6.0-preview.48 · Previous preview

- Group connection and layer actions under Input. Replace emoji with small colored status dots and explicitly request visible icons on macOS 27. Move removal and privacy guidance to the repository.
- Keep long Work follow-ups blue beyond ten minutes when the prepared session and account-specific activity agree. End the fallback after an hour or earlier on completion or cancellation.
- Check that a stalled lighting request does not block conversation link dispatch.
- Shorten quiet chat lighting guards to 120 ms. Keep the 160 ms guard for presses and when the controller may be busy.
- Leave the first-second boundary clear during BLE layer activation after a startup collision observed in internal build 44.
- Add regression tests for native traffic, battery polls, missing logs, overlapping key presses and layer startup.

## 2.6.0-preview.43 · Previous preview

- Detect follow-ups that reuse a route while the chat catalog is behind. Filter the fallback by owner, conversation and freshness. Ignore stale signals after completion or cancellation.
- Give native RGB updates time to start after a route change, skip an extra delay for selection changes and pace USB and Bluetooth writes separately.
- Add delayed-sync, mixed conversation, six-key routing and lighting timing tests.

## 2.6.0-preview.42 · Previous preview

- Light the selected key blue for an existing Work conversation with a direct session ID, even before the active turn table updates. Check completion, stale events and account boundaries.
- Handle click tracking across the login switch row, verify macOS registration after a short delay and open Login Items on registration failure.

## 2.6.0-preview.41 · Previous preview

- Restore owner-only local Input authorization as in 2.5.6. Remove Keychain access from setup, startup, reconnect and uninstall. Users of builds 38–40 can approve again in Input without changing layers.
- Verify authorization recovery, private file permissions and restart with simulated credentials.

## 2.6.0-preview.40 · Previous preview

- Switch chats with a single tap in the foreground. Keep the 350 ms double tap for bringing ChatGPT forward unless single-tap focus is enabled.
- Cancel pending tap pairs across changes in focus, account or tapping preference. Protect foreground navigation from delayed links after the user switches away.
- Test actual bridge focus events with a simulated Input device and cover duplicate key events.

## 2.6.0-preview.39 · Previous preview

- Fix a WebSocket handshake failure before Input authorization. Use the hardened Node helper with only the JIT entitlement. Keep the menu app unentitled.
- Offer to resume incomplete authorization and retry the local connection immediately on demand.
- Verify the signed helper with a real WebSocket upgrade on a disposable loopback port, without sending credentials or touching Input.

## 2.6.0-preview.38 · Superseded

- Bundle a verified Apple silicon Node runtime and the full runtime notices. Resolve desktop applications by bundle identifier.
- Separate local access, Input authorization and keyboard changes. Add a six-chat preview that works without hardware.
- Store Input authorization in the login keychain and require confirmation for new or unpaired layers. Reject a stale confirmation when the device, profile, owner or configuration changes.
- Use macOS login items. Remember an explicit switch to Native Codex. Add a guided uninstall.
- Add hardware-free lifecycle tests, clean-PATH verification and local disk-image packaging.

## 2.5.6 · Original development snapshot

- Track the six most recent conversations across ChatGPT, Work and Codex.
- Follow background completions across restarts, track read state and space lighting requests during Bluetooth activity.
- Preserve the native Codex layer and offer menu bar navigation.
