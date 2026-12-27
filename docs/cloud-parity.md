# What the Claude app has, and what we have

A list of what a person can do and see when they work on code in the Claude app, and whether it is useful for the local chats in
Tasmeer Multi. It steers the last work on our Android app and then the desktop.
It says what a thing does for the person. It is not a drawing of the Claude app: our look is [DESIGN.md](../DESIGN.md), our rules are
[PRODUCT.md](PRODUCT.md), and no text, icon, picture or layout of the Claude app belongs in our work.

**What was compared.** Desktop: this repository at `6a129e9`. Android: the local branch `tm/android-app-base-connection-951969` at `20e18ab`.
Both were read as code on Dec 27, 2026. Neither was run for this list.

## How to read the tables

- **Android** and **Desktop**: *there*, *partly*, *missing*, or *-* (does not apply). *Planned* (Android only): the next work package builds
  it, in `ui/activity/`, `ui/visual/`, `ui/artifacts/` or `preview/`. Android files are under `android/app/src/main/java/app/tasmeer/multi/`.
- **Gap**: how much work is left. S is about one small change, M a screen or a part with its tests, L several parts or a new connection.
  A is Android, D is desktop.
- **Source**: a letter from this list. Every page was read on **Dec 27, 2026**.

| Key | What it is |
|---|---|
| D | [The Code tab of the desktop app](https://code.claude.com/docs/en/desktop) |
| W | [Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web) and its [quickstart](https://code.claude.com/docs/en/web-quickstart) |
| M | [The phone app](https://code.claude.com/docs/en/mobile) |
| R | [Remote Control](https://code.claude.com/docs/en/remote-control): the phone app and the web page over a chat that runs on your PC. The closest thing to our Android app |
| P | [Projects](https://code.claude.com/docs/en/claude-projects) |
| T | [Scheduled tasks in the desktop app](https://code.claude.com/docs/en/desktop-scheduled-tasks) |
| Q | [Permission modes](https://code.claude.com/docs/en/permission-modes) |
| A | [Artifacts](https://code.claude.com/docs/en/artifacts) |
| N | [Release notes of the desktop app](https://claude.com/docs/cowork/changelog) |
| V | Official pictures: the [Google Play page](https://play.google.com/store/apps/details?id=com.anthropic.claude) and the [post on preview, review and merge](https://claude.com/resources/articles/preview-review-and-merge-with-claude-code) (Feb 20, 2026) |

## 1. The table

### Chat list and search

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source |
|---|---|---|---|---|---|---|---|
| L1 | A list of chats with their state | A row per chat: title, where it runs, time, a mark for its state | Yes: the first thing you look at | there (`ui/ChatListScreen.kt`) | there (`src/ui/sidebar.js`) | none | D, V |
| L2 | Chats that wait for you stand out | They can be told apart from those that work or are done | Yes: rule 5 of PRODUCT.md | there: a section on top with its count | there (`src/app.js`) | none | V, P |
| L3 | Show only one state | Buttons with a number: waiting, working, finished | Yes: with many chats, the quick way to "what is done?" | missing | partly: filters for engine, star and archive, not for state (`src/app.js`, `inFilter`) | A S, D S | V |
| L4 | The question itself in the list, with a button to allow | You read what is asked and answer without opening the chat | Yes: saves the most taps on a phone. Only for a short question or a whole command, else it opens the chat | missing; the contract's `Chat` has no question in it | partly: one word says what kind it is (`src/app.js`, `need-why`) | A M, D M | V |
| L5 | Group and sort the list | Chats under headings of your choice | Yes | partly: fixed sections, folder name on the card | there: folders, own order, newest first (`src/app.js`, `src/hub/index.js`) | A S | D |
| L6 | Rename, pin, archive, delete | A menu on the chat; the row moves or goes | Yes. Delete stays on the PC: it cannot be undone | missing: a pin is shown, not set; needs new calls | there (`src/hub/index.js`, `chatMenu`) | A M | D, W |
| L7 | Find an earlier chat by its words | Results as you type | Yes | there | there (`src/search.js`) | none | N |
| L8 | Unread mark | A dot on a chat with something new | Yes | there | there (`src/hub/index.js`, `markRead`) | none | V |
| L9 | The pull request on the row | Open, checks failed, ready or merged | Yes, for chats that made one | missing | partly: only on a project's tasks (`src/ui/projects.js`, `prWord`) | A S, D S | V |
| L10 | Go to the next or last chat by key | The chat changes, your hands stay on the keys | Yes | - | missing: no such action (`src/ui/keys.js`) | D S | D |
| L11 | Two chats side by side, or one in its own window | Both are live at once | Yes on the desktop; no on a phone, the screen is too small | - | missing: one window, one chat (`src/main.js`, `createWindow`); a side chat is the only second column | D L | D, N |

