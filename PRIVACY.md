# What SixKeys can see

Before setup, the sample menu runs in memory. It does not start the bridge or access the keyboard. Connecting starts a local helper with your Mac account's file permissions. This app is not sandboxed. You can decline and continue using the original Codex layer.

## Read access

| Location | Purpose |
| --- | --- |
| ~/.codex/config.toml | Read Codex Micro tap, recency and lighting preferences. |
| ~/.codex/.codex-global-state.sqlite | Identify the active account, allowed remote hosts, last route and thread bindings. For delayed chat updates, a read-only SQLite query returns only a conversation key and numeric resume deadline, never the resume token or message contents. |
| ~/.codex/sqlite/codex.db | Read titles, conversation and project identifiers, origin, timestamps and activity. |
| ~/.codex/thread_history_1.sqlite and ~/.codex/state_5.sqlite | Read turn status, ordering and receipt markers. |
| ~/Library/Logs/com.openai.codex and ~/Library/Logs/input/main.log | Read recent log segments for lifecycle, routing and device timing events. |
| ~/Library/Application Support/input/input_storage.json | Match the device, profile, controls and layer layout. |

The bridge opens SQLite connections read-only. It does not query message bodies. Configuration files and log buffers can include sensitive information beyond the fields used. Conversation titles appear in the menu and can be captured in screenshots. Keyboard colors may disclose activity to bystanders. The screen lock suppresses navigation. Lighting follows the desktop lock preference.

## Communication and persistence

The bundled helper talks to Input on 127.0.0.1:19147 over a local WebSocket. Input authorization uses a bearer credential. The helper saves it as plain JSON in `~/Library/Application Support/SixKeys2/input-access.json` (file mode 0600, directory 0700). Other software running as your user may read it. Do not share this file. SixKeys does not request your Mac password or access Keychain. Earlier preview entries in Keychain are left untouched. Keep Input up to date and run only trusted local software. The local socket is not a cryptographic check of the server's identity.

SixKeys sends identifiers, actions, colors and layer operations to Input. It opens conversation URLs in the unified desktop app, which may contact its own services. SixKeys has no analytics, cloud sync, external API or automatic updater. The developer build downloads Node if absent.

The private ~/Library/Application Support/SixKeys2 folder holds a pre-install device record (before.json, potentially including other mappings and macros), serial and layer positions (layer.json), counters and status codes (status.json), and up to 128 hashed completion records with timestamps (completions.json). Hashes are pseudonymous. These files persist after quitting. Preferences store setup consent and native mode. Login registration is optional. No titles or message bodies are intentionally written to the status or completion files.

## Removal and support

Turn off **Launch at Login**, quit SixKeys and move it from Applications to the Trash. Verify the original layer in Input. To remove the remaining configuration, delete only the SixKeys layer, revoke its authorization in Input if listed, and remove the SixKeys2 folder described above after saving any backup you want to keep. Trashing the app alone leaves settings and authorization files on the Mac.

Report problems with app versions, connection type, error label and fictional reproduction steps. Never attach databases, support files, tokens, private screenshots, serial numbers, conversation links or raw logs.
