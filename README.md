# SixKeys

SixKeys brings **ChatGPT, Work and Codex** to the six Agent Keys on a **Work Louder Creator Micro 2**. See which conversations are running, spot a new reply and jump back in without opening the sidebar.

<p align="center">
  <img src="docs/SixKeys.png" width="574" alt="Black Creator Micro 2 with six translucent Agent Keys and a clear Voice key alongside the SixKeys menu with six sample conversations">
</p>

**[Download SixKeys for Apple silicon](https://github.com/Bague77e/SixKeys/releases/download/v2.6.0-preview.48/SixKeys-2.6.0-preview.48-arm64.dmg)** · macOS 14+ · [Preview 2.6.0, build 48](https://github.com/Bague77e/SixKeys/releases/tag/v2.6.0-preview.48)

This preview is ad hoc signed and has not been notarized by Apple. macOS may block the first launch. Review [Apple’s guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac) before opening it.

## Using the keys

Open SixKeys in the macOS menu bar to see your six most recent conversations. The numbers match the keys on your keyboard.

In the [sample menu](docs/Menu.png), the Kyoto plan is still running. The shoe comparison has a new reply. Tap **2** to read it. If you start a new chat, the others move down one slot and their lights move with them.

- **In ChatGPT**, tap a key once to switch conversations. The selected key pulses.
- **From another app**, double-tap the same key within 350 ms. If you enable **Focus ChatGPT with a single tap**, one tap works from anywhere.
- **From the menu**, click a conversation title to open it.

| Key light | Meaning |
| --- | --- |
| Blue | A reply or task is in progress. |
| Green | A new reply is waiting. Open the conversation to clear it. |
| Orange | The task needs your input. |
| Red | The task encountered an error. |
| White | Idle or already read. The menu shows a gray dot. |

<details>
<summary>See how a key changes from running to unread to read</summary>

![Illustrated demo of a hiking plan on key 1 changing from blue to green to white](docs/Demo.svg)

</details>

## Setup

1. Connect one Creator Micro 2 and select its original Codex layer in **Work Louder Input**. In the unified **ChatGPT desktop app**, sign in, open a conversation and set the Agent Keys source to **Recent**.
2. Open the downloaded DMG, drag **SixKeys** to **Applications** and launch it. Node.js is included.
3. Choose **Connect to Input**, then **Approve** in Input. If prompted, reuse an existing SixKeys layer or confirm adding a separate one. Your original Codex layer stays in place.
4. Open the SixKeys menu. Check that each number matches the conversation you expect. Enable **Launch at Login** if you want SixKeys to start with your Mac.

To go back to the original keys, choose **Input → Switch to Native Codex** or **Quit and Restore Codex**.

## How it works

![SixKeys reads ChatGPT desktop activity and sends light updates through Work Louder Input to Creator Micro 2. Key presses travel back through Input to SixKeys to open the matching chat.](docs/How-it-works.webp)

**SixKeys** reads local conversation metadata and recent desktop logs. It matches each conversation to its current key and decides which color to show.

**Work Louder Input** connects SixKeys to the keyboard. It authorizes access, manages the keyboard layers, applies light changes and sends key presses back to SixKeys. Keep Input running in the background.

If the keys stop responding, open **SixKeys → Input**. Choose **Open Input** to check the device. Depending on the connection, the submenu offers **Request Input Access** or **Rescan for SixKeys Layer**.

SixKeys requires no OpenAI API key. It stores Input authorization locally. Delayed activity records can delay a light, and desktop app updates can change how SixKeys detects activity.

[Privacy and removal](PRIVACY.md) · [Release notes](docs/RELEASE-NOTES.md) · [Build and test](docs/TESTING.md) · [Third-party licenses](THIRD_PARTY.md)

*Independent project. Unaffiliated with Work Louder or OpenAI. [Creator Micro 2 product image](https://www.worklouder.cc/creator-micro-2) © Work Louder. The cover pairs fictional chats with simulated lights and key icons inspired by [Codex Micro](https://www.worklouder.cc/codex-micro).*
