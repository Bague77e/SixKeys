# SixKeys

By default, the six Agent Keys on the **Work Louder Creator Micro 2** work only with Codex. **SixKeys** brings the same lights and shortcuts to ChatGPT on Mac.

<p align="center">
  <img src="docs/SixKeys.png" width="574" alt="A Creator Micro 2 with key lights matching the conversation status dots in the SixKeys menu">
</p>

**[Download SixKeys for Apple silicon](https://github.com/Bague77e/SixKeys/releases/download/v2.6.0-preview.48/SixKeys-2.6.0-preview.48-arm64.dmg)** · macOS 14+ · [Preview 2.6.0, build 48](https://github.com/Bague77e/SixKeys/releases/tag/v2.6.0-preview.48)

This preview is ad hoc signed and hasn’t been notarized by Apple. macOS may block the first launch. See [Apple’s guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).

## Setup

1. Connect your Creator Micro 2 and select its original Codex layer in **Work Louder Input**. Keep Input running.
2. In the **ChatGPT desktop app**, sign in, open a chat and set the Agent Keys source to **Recent**.
3. Open the DMG, drag **SixKeys** to **Applications** and launch it. Node.js is included.
4. Choose **Connect to Input**, then **Approve** in Input. If prompted, create or reuse a SixKeys layer. Your Codex layer stays intact.

To switch back, choose **Input → Switch to Native Codex** or **Quit and Restore Codex** from the [SixKeys menu](docs/Menu.png).

## How it works

![ChatGPT sends activity to SixKeys. Work Louder Input updates the key lights and relays key presses so SixKeys can open the matching chat.](docs/How-it-works.webp)

SixKeys reads local conversation metadata and desktop logs to map your six most recent chats across ChatGPT, Work and Codex to the keys. **Work Louder Input** updates the lights and sends key presses back to SixKeys to open the matching chat.

No OpenAI API key is needed. Input authorization stays on your Mac. Delayed logs can slow down the lights, and desktop app updates may affect activity detection.

<details>
<summary>Key lights and troubleshooting</summary>

Blue means a task is running, green means a new reply is ready, orange means your input is needed, red signals an error and white means the chat is idle or read. [See the demo](docs/Demo.svg).

If the keys stop responding, choose **SixKeys → Input → Open Input** and check the device. Then choose **Request Input Access** or **Rescan for SixKeys Layer**, whichever appears.

</details>

[Privacy and removal](PRIVACY.md) · [Release notes](docs/RELEASE-NOTES.md) · [Build and test](docs/TESTING.md) · [Third-party licenses](THIRD_PARTY.md)

*Independent project. Unaffiliated with Work Louder or OpenAI. [Creator Micro 2 product image](https://www.worklouder.cc/creator-micro-2) © Work Louder. The cover pairs fictional chats with simulated lights and key icons inspired by [Codex Micro](https://www.worklouder.cc/codex-micro).*
