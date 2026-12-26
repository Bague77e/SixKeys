# SixKeys 2.6.0 Preview · Build 49

Fixes a blue Agent Key that could stay lit after a Work conversation ended.

## What changed

A new Work chat can start with a temporary ID and finish under its permanent ID. SixKeys now matches the two, so an old running state can no longer override a later completion, cancellation or error.

An unread reply turns the key green. Opening the chat clears it. Sending a follow-up turns the key blue again. Key bindings and tap timing are unchanged.

## Updating from Build 48

Choose **Quit and Restore Codex**, replace SixKeys in **Applications** with the copy from the new DMG and reopen it. Keep your existing SixKeys layer and leave Work Louder Input running.

## Compatibility

Requires Apple silicon, macOS 14 or later, a Work Louder Creator Micro 2, Work Louder Input and the unified ChatGPT desktop app. Node.js is included.

This preview is ad hoc signed and has not been notarized by Apple. macOS may block the first launch. See [Apple’s guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).

Bluetooth traffic can delay lighting updates. SixKeys relies on local activity records that can change with desktop app updates.

[Setup](../README.md#setup) · [Change log](../CHANGELOG.md) · [Privacy and removal](../PRIVACY.md)
