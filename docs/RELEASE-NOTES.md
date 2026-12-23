# SixKeys 2.6.0 Preview · Build 48

**A smaller menu and faster lighting when the keyboard is quiet.**

## What changed

- Open the **Input** submenu for connection, access, layer and native Codex controls. The six conversation rows now use small status dots, with explicit icon visibility on macOS 27. [Privacy and removal instructions](../PRIVACY.md) and [licenses](../THIRD_PARTY.md) live in the repository.
- For a long Work follow-up, keep the blue light past ten minutes when the local activity and prepared session still agree. This fallback expires after an hour. Completion and cancellation take priority.
- When local device logs show a quiet connection, the lighting guard for an existing chat drops from 160 to 120 ms. Presses, native transitions and uncertain device state keep the full guard. Input and native queues are checked again before each write.
- On Bluetooth layer activation, SixKeys leaves a brief gap around the first second for native RGB traffic. Other keys may settle slightly later during startup. This does not delay link dispatch.
- When the desktop app reuses a route and the chat catalog lags, SixKeys also checks the current account’s local resume timestamp and streaming status. The timestamp is inferred from a four-hour expiry window on the tested desktop version. It can be unavailable or change in future versions.
- After navigation, SixKeys checks for native lighting traffic before sending its own update. USB and Bluetooth use separate write intervals. Conversation links can open while a light update is pending.
- Match a Work session that starts with an existing conversation ID, even when the local activity table has not updated. Clear the running state on completion or cancellation.
- Use one click target for the entire Launch at Login row, recheck registration and show the system login settings if enabling the item fails.
- Restored the 2.5.6 local authorization file. SixKeys never accesses Keychain. The credential is plain JSON readable by processes running under your account. Keep it private.
- From another app, double-tap the same conversation key within 350 ms to bring ChatGPT forward. Once you’re there, tap any mapped key once to switch.
- If **Focus ChatGPT with a single tap** is enabled, one press works from any app.
- A focus change clears an unfinished double tap. A single press that was waiting for a new conversation link is discarded if you leave ChatGPT.
- The helper filters duplicate press and click events from one physical tap. Tests cover the timing boundary, stale targets, event duplication and switching focus.

## Upgrading

Quit SixKeys, replace the installed copy and reopen it. Keep the existing keyboard layer. If you used Builds 38–40, the old Keychain entry stays untouched. To reconnect once, choose **Input → Request Input Access** and then **Approve** in Input. Select **Input → Use Existing SixKeys Layer…** if offered.

Build 39 fixed a connection issue that prevented the authorization prompt from appearing. That fix is included here.

## Preview scope

Apple silicon, macOS 14 or later, Work Louder Input and the unified ChatGPT desktop app are required. The DMG is ad hoc signed and has not been notarized by Apple. macOS may block the first launch. Read [Apple’s guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac) before deciding whether to open it. When single-tap focus is off, the first background tap waits for a second tap and leaves the background conversation unchanged. Bluetooth traffic and desktop storage changes can affect updates.

For feedback, share the build number, connection type, which app was in front and what happened using sample conversations. Keep real titles, identifiers, credentials and logs private.

[Setup and controls](../README.md#setup)
