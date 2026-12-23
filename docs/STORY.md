# Why I put my recent chats on six physical keys

I’d leave a task running in Codex, move on to a question in ChatGPT, then catch myself opening the sidebar just to check whether the first task was done.

My Creator Micro 2 already had six keys that could show the status of Codex threads. I wanted those same keys to follow the work I was actually switching between, including ordinary ChatGPT conversations and Work.

![Six fictional chats and their matching keys](Demo.svg)

## A light needs to follow the conversation

Imagine a task running on key 1. You start another chat. The new one takes the first slot, and the running task moves to key 2. When the task finishes, **key 2 should turn green**.

That small detail shaped the design. A key tells you where a conversation is right now. The conversation owns its running and unread state. When you need the title, the menu bar shows the same six slots in the same order.

## Green means there is something to read

A brief flash is easy to miss while you’re looking at another screen. SixKeys keeps a background reply green until you view it, for as long as the keyboard stays awake. If you’re already reading that conversation, a brief pulse is enough.

Orange has a different job. It tells you a task needs a decision. Pressing the key opens the conversation and leaves the decision to you.

## One tap inside the app, two to come back

An early build made me double-tap every time I switched chats. That felt reasonable when I was in another app. Once I was back in ChatGPT, the second tap felt redundant.

Build 40 checks which app is in front at the moment you press a key. Inside ChatGPT, one tap switches conversations. Outside it, a double tap brings the window forward. If you prefer a single tap everywhere, SixKeys follows the desktop preference.

## A way back to the original controls

I wanted to try this without losing the keyboard layout I already used. SixKeys keeps its mappings on a separate layer. If the keyboard already has a matching layer, you can reuse it. Switching back to Native Codex is a menu action.

That’s the interaction I wanted from the start. I can finish what I’m doing, glance at the keyboard and choose when to go back.

[Back to SixKeys](../README.md)
