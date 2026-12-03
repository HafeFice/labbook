# Security and privacy notes

*17 November 2026, updated 2 December 2026. Describes the state of version 1.0 as read from the source code.
Open points are listed at the end; they are not solved.*

## What the app does on your computer

- It reads and writes files in your lab book folder.
- It only reads in the folders you add as measurement data.
- It keeps a daily backup under `%LOCALAPPDATA%\Laborbuch`, and on an external drive if you set one.
- It starts other programs on request: ChemDraw, MestReNova, your LC-MS program, Python for evaluation figures,
  ProteoWizard for conversion, Claude Code for the chat.

The app itself opens one kind of network connection: the update check. At most once an hour it asks GitHub for the
announcement of the latest release (`aktualisierung.json`: version, file name, size, SHA-512); if that version is
newer, it downloads the installer from the same release into a temporary folder. The requests carry a generic user
agent and no data from your lab book; GitHub sees your IP address. The check can be switched off in the setup
("Updates"). Updates can also come from a shared folder (see the guide). Links (download pages, the sign-in page of
Claude) open in your browser when you click them.

## What leaves your computer

Nothing, unless you use Claude.

If you use the chat, Claude Code runs on your computer and talks to Anthropic. Whatever Claude reads in order to
answer is sent to Anthropic under the terms of your own Claude account: the text of entries, notes, results of
evaluations, and images you or Claude attach. The setup assistant says this before you sign in.

Measurement files themselves are evaluated locally (NMR processing, LC-MS reading). Claude receives the result as text
and figures, not the raw file, unless it is asked to open a file directly.

## How the windows are isolated

- The interface runs in sandboxed Electron windows with context isolation and without Node.js access.
- Its pages come from the app's own address (`lbapp://app`), served only from the folder of the built interface, not
  from `file://` (since 0.97.0). A page there cannot embed arbitrary files of the computer.
- It reaches files only through a fixed set of calls into the main process, which check that paths stay inside the
  lab book or the measurement folders. Every call is also checked for its sender: only the top frame of the app's own
  pages is accepted, the LC-MS viewer only for its few calls (since 0.92.2).
- Permissions such as the microphone (voice input) and the clipboard are granted only to the app's own pages (since
  0.97.0).
- The installed app has no Electron default menu, so there is no shortcut to the developer tools (since 0.92.2).
- Text pasted into the notebook is filtered to a short list of harmless tags.
- The LC-MS viewer runs in its own session without access to the lab book. A newer viewer file found in the raw data
  folder is used only if this is allowed in the setup; it is off by default.

## How Claude is connected

- The app starts a local server for the lab book tools on `127.0.0.1` with a random port. Requests need a key that
  only the app and the Claude process it starts know.
- The lab book tools (read an entry, add a row, write a card, evaluate a measurement, search the notes) are approved
  in advance. What Claude enters is marked as coming from Claude; values a person entered are only changed on request.
- The permission mode of the chat is chosen below the input field: "Auto", "Manual", "Allow edits", "Plan only".

## Open points

These are known and not yet solved. They matter mostly if entries or file names contain text from untrusted sources,
because such text could try to steer Claude (prompt injection).

| Point | Detail |
|---|---|
| Claude is not confined to the lab book tools | Approving the lab book tools in advance does not block the other tools of Claude Code. Shell, file writing and web access remain available within the chosen permission mode. The default mode is "Auto". |
| Some tools accept any path | `datei_ablegen` and the image input of the notebook tools copy from any readable path on the computer into the lab book. Kept on purpose for now: Claude places figures from its own working folder this way. |
| The interface can still do much | Own address, sender checks and limited permissions reduce the risk, but the interface can still open a terminal and confirm Claude's permission requests. A flaw in the text filter would still matter. |
| Updates are not signed | The installer is not code-signed. The app checks a downloaded installer against the size and SHA-512 checksum announced in the same GitHub release (or the same shared folder). This protects against broken downloads, not against someone who controls the release: authenticity rests on the GitHub account that publishes it (protected with two-factor authentication) and on HTTPS. Anyone who can write to a shared update folder can offer an installer. |

## Recommendations until these are solved

- Use the chat only with lab books and data you trust.
- Choose the permission mode "Manual" when working with material from others.
- Keep a shared update folder writable only for people you trust, or switch off updates and install releases by hand.
