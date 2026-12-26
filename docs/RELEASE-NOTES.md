# SixKeys 2.6.0 Preview · Build 50

Fixes an intermittent ChatGPT error page when switching to a project conversation from another app.

## What changed

SixKeys now opens the conversation directly in its project when the desktop app provides a project ID. This skips an extra redirect that could interrupt the switch. Conversations outside projects and native Codex links work as before.

Double-tap an Agent Key from another app, then tap once to switch while ChatGPT is in front. Key timing and lighting are unchanged.

## Updating from Build 49

Choose **Quit and Restore Codex**, replace SixKeys in **Applications** with the copy from the new DMG and reopen it. Keep your existing SixKeys layer and leave Work Louder Input running.

## Compatibility

Requires Apple silicon, macOS 14 or later, a Work Louder Creator Micro 2, Work Louder Input and the unified ChatGPT desktop app. Node.js is included.

This preview is ad hoc signed and has not been notarized by Apple. macOS may block the first launch. See [Apple’s guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).

Bluetooth traffic can delay lighting updates. SixKeys relies on local activity records that can change with desktop app updates.

[Setup](../README.md#setup) · [Change log](../CHANGELOG.md) · [Privacy and removal](../PRIVACY.md)
