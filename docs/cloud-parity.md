# What the Claude app has, and what we have

A list of what a person can do and see when they work on code in the Claude app, and whether it is useful for the local chats in
Tasmeer Multi. It steers the last work on our Android app and then the desktop.
It says what a thing does for the person. It is not a drawing of the Claude app: our look is [DESIGN.md](../DESIGN.md), our rules are
[PRODUCT.md](PRODUCT.md), and no text, icon, picture or layout of the Claude app belongs in our work.

**What was compared.** Desktop: this repository at `6a129e9`. Android: the local branch `tm/android-app-base-connection-951969` at `b22bb37`.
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

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| L1 | A list of chats with their state | A row per chat: title, where it runs, time, a mark for its state | Yes: the first thing you look at | there (`ui/ChatListScreen.kt`) | there (`src/ui/sidebar.js`) | none | D, V |
| L2 | Chats that wait for you stand out | They can be told apart from those that work or are done | Yes: rule 5 of PRODUCT.md | there: a section on top with its count (`ui/ChatListScreen.kt`) | there (`src/app.js`) | none | V, P |
| L3 | Show only one state | Buttons with a number: waiting, working, finished | Yes: with many chats, the quick way to "what is done?" | missing | partly: filters for engine, star and archive, not for state (`src/app.js`, `inFilter`) | A S, D S | V |
| L4 | The question itself in the list, with a button to allow | You read what is asked and answer without opening the chat | Yes: saves the most taps on a phone. Only for a short question or a whole command, else it opens the chat | missing; the contract's `Chat` has no question in it | partly: one word says what kind it is (`src/app.js`, `need-why`) | A M, D M | V |
| L5 | Group and sort the list | Chats under headings of your choice | Yes | partly: fixed sections, folder name on the card (`ui/ChatListScreen.kt`) | there: folders, own order, newest first (`src/app.js`, `src/hub/index.js`) | A S | D |
| L6 | Rename, pin, archive, delete | A menu on the chat; the row moves or goes | Yes. Delete stays on the PC: it cannot be undone | missing: a pin is shown, not set; needs new calls | there (`src/hub/index.js`, `chatMenu`) | A M | D, W |
| L7 | Find an earlier chat by its words | Results as you type | Yes | there (`ui/ChatListScreen.kt`) | there (`src/search.js`) | none | N |
| L8 | Unread mark | A dot on a chat with something new | Yes | there (`ui/ChatListScreen.kt`) | there (`src/hub/index.js`, `markRead`) | none | V |
| L9 | The pull request on the row | Open, checks failed, ready or merged | Yes, for chats that made one | missing | partly: only on a project's tasks (`src/ui/projects.js`, `prWord`) | A S, D S | V |
| L10 | Go to the next or last chat by key | The chat changes, your hands stay on the keys | Yes | - | missing: no such action (`src/ui/keys.js`) | D S | D |
| L11 | Two chats side by side, or one in its own window | Both are live at once | Yes on the desktop; no on a phone, the screen is too small | - | missing: one window, one chat (`src/main.js`, `createWindow`); a side chat is the only second column | D L | D, N |

### Starting a chat

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| C1 | Choose folder, model, effort and what it may do before the first message | The choices stand by the box, with the last ones filled in | Yes | there (`ui/NewChatScreen.kt`) | there (`src/ui/picker.js`) | none | D |
| C2 | A copy of the project for this chat (worktree) | A switch; the chat's own branch is shown | Yes: two chats do not write over each other | missing; needs a new field | there (`src/worktrees.js`, `src/wtchat.js`) | A S | D |
| C3 | Choose the branch it starts from | A list of branches | Yes | missing | missing: always the current commit (`src/worktrees.js`) | A S, D S | D |
| C4 | Take ignored files, such as local settings, into the copy | The copy runs at once | Yes | - | partly: only through the project's own setup script (`src/worktrees.js`) | D S | D |
| C5 | Saved ways to start | Pick one; folder and settings are filled in | Yes | missing | there: recipes (`src/recipes.js`, `src/memui.js`) | A S | D |
| C6 | Start in a folder no chat has used yet | A folder picker | With a change: a phone may not look through the PC's disks, so the PC keeps a list of allowed folders | missing on purpose (contract, section 3) | there (`src/main.js`, `pickFolder`) | A M | R |
| C7 | A link that opens a new chat with its words filled in | The new-chat screen, ready to check | With a change: it fills the box and never sends | missing | missing (`src/main.js` takes no links) | A S, D S | M |
| C8 | A start that fails gives your words back | The text is in the box again, with the reason | Yes: rule 2 of PRODUCT.md | there (`core/Outbox.kt`) | there (`src/hub/index.js`) | none | W |
| C9 | Go on with a chat that began in the terminal | It is in the list like any other | Yes: our chats are the real ones | there (`ui/ChatListScreen.kt`) | there (`src/history.js`) | none | D |

### Message box, attachments, commands

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| B1 | Send, stop, and correct it while it works | The button changes; your words show as sent and then as read | Yes | there (`ui/Composer.kt`) | there (`src/app.js`, `saidNodes`) | none | D |
| B2 | Take a waiting message back | It leaves the queue and is in the box again | Yes | there (`ui/ChatScreen.kt`) | there (`src/app.js`, `queueNodes`) | none | W |
| B3 | Attach photos and files | Chips over the box, a small picture for a photo | Yes | partly: chips with names, no small pictures, no camera button (`ui/Composer.kt`) | there (`src/app.js`, `attachments`) | A S | M, D |
| B4 | Name a project file with @ | A list of files as you type | Yes: the most exact way to say "this file" | missing; needs a call that gives names inside the chat's own folder only | missing (nothing in `src/app.js` or `src/ui/slash-core.js`) | A M, D M | D, R |
| B5 | Commands and skills with / | A list with a line about each | Yes | missing; needs the list from the PC | there (`src/ui/slash.js`) | A M | D, R |
| B6 | Speak instead of type | It listens, then the words stand in the box | Yes | missing as a button; a keyboard with a microphone does it | there (`src/voice.js`) | A S | V |
| B7 | A spoken conversation | You talk, it answers aloud | With a change: the Claude app uses its own service; we can read a finished reply aloud with the device's voice | missing | partly: reads replies aloud (`src/voice.js`) | A S, D S | D, M |
| B8 | A suggestion for the next message | Grey words in the empty box, taken with one key | With a change: off until you turn it on, because each one uses some of your limit | missing | missing (`src/app.js`) | A S, D S | D |
| B9 | See and change the keyboard shortcuts | A list, with your own keys | Yes on the desktop | - | there (`src/ui/keys.js`, `src/ui/palette.js`) | none | D, N |
| B10 | Add a second folder to a chat | The folder is listed with the chat | Yes: work often spans two projects | missing | missing: extra folders are only passed for a worktree (`src/engine.js`) | A S, D M | D |

### Streaming and live activity

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| S1 | The answer appears as it is written | Text grows at the end of the chat | Yes | there (`ui/ChatScreen.kt`) | there (`src/engine.js`, `src/app.js`) | none | R; whether word by word on the phone: not seen, needs access |
| S2 | What it is doing right now | One line: reading, editing, running, waiting | Yes | there, simple; planned to grow (`ui/activity/`) | there (`src/app.js`, `toolSay`) | none | R; how the line looks: not seen, needs access |
| S3 | How long it has been going | A clock on that line | Yes: tells "slow" from "stuck" | planned; the contract already has `startedAt` | there (`src/app.js`, `act-time`) | A S | not seen in the Claude app: needs access; ours |
| S4 | Its thinking | Muted words, folded | Yes on the desktop | missing on purpose: the contract never sends it, the phone shows only that it thinks | there (`src/app.js`, `thoughtNode`) | none | D |
| S5 | Its own list of what is left | What it plans to do, in a box at the end of the chat, while it works | Yes: the best answer to "how far is it?" | missing; needs a new field | missing in a chat (no list is read in `src/history.js`); a project's tasks have their steps (`src/ui/projects.js`) | A M, D M | N |
| S6 | A short recap when it ends, with what to do next | One or two lines and buttons | With a change: off until you turn it on, because it uses some of your limit | missing | missing (`src/engine.js` lists it as terminal only) | A S, D S | N |
| S7 | The chat was summarized to make room | A line at the place where it happened | Yes: explains why it forgot something | there: a note in the chat (`ui/items/ItemViews.kt`) | there (`src/history.js`) | none | R |
| S8 | More or less detail | A choice: folded steps, with thinking, everything | Partly: folds you open do the same; one switch for "open all" is enough | missing | missing (`src/app.js`) | A S, D S | D |

### Steps, diffs, build and test results

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| T1 | Steps folded into one line | How long and how many; open it for the list | Yes | there, simple; planned to grow (`ui/activity/`) | there (`src/app.js`, `renderTools`) | none | D |
| T2 | What a step gave back | The end of the output, and a clear mark when it failed; for a build or a test, passed or failed | Yes: without it you must take its word that the tests passed | there, simple: state, exit code, last 2000 characters; planned to grow (`ui/activity/Activity.kt`) | missing: a step shows its name and target only (`src/app.js`, `renderTools`); the result reaches the hub for the phone (`src/engine.js`, `tool-done`) | D M | D |
| T3 | What the chat changed in the files | Files with counts of new and removed lines, then the lines | Yes: the main thing to check before you say yes | missing; needs a new read-only call | there (`src/ui/changes.js`, `src/changes.js`) | A L | D, R |
| T4 | A comment on a line | A small box at the line; all comments go with one message | Yes | missing | there (`src/ui/changes.js`) | A M | D, W |
| T5 | Compare with a branch of your choice | A branch menu over the changes | Yes, sometimes | missing | partly: not saved yet, this branch, last reply; no choice of branch (`src/app.html`, `src/changes.js`) | A S, D S | W |
| T6 | Colours for code | Words of the language in their own colours, in changes and in answers | Yes: code is read faster | missing (`ui/Markdown.kt`) | missing (`src/markdown.js`, `src/ui/changes.js`) | A M, D M | V |
| T7 | Open the lines that did not change | A folded stretch with its number of lines | Yes | missing | missing: the place is named, the lines cannot be opened (`src/ui/changes.js`) | A S, D S | V |
| T8 | Commit, push and open a pull request | Buttons in the changes, a title to check first | Yes on the desktop. On the phone with a change: the contract forbids it, and it leaves the PC, so it would need its own yes | missing on purpose | there (`src/reviewhub.js`, `src/gh.js`) | none | D, W |
| T9 | The checks of the pull request | How many run, passed, failed | Yes | missing | partly: a watch tells the chat what failed; no counts in the changes (`src/prwatch.js`, `src/gh.js`) | A S, D S | D, V |
| T10 | It repairs failed checks by itself | A switch, and a line that it is watching | Yes: you turn it on and can stop it | missing | there (`src/prwatch.js`) | A S | D |
| T11 | Merge by itself when all is green | A switch | No: rule 4 of PRODUCT.md, the app never merges | - | - | none | D |
| T12 | Put the chat away when its pull request is merged | It moves to the archive | With a change: off until you turn it on, with an undo | - | missing: the watch only stops (`src/prwatch.js`) | D S | D |
| T13 | A code review as a list | Findings by file; go through them, repair one or all | Yes: easier than a long answer | missing | missing: findings come as text (`src/review.js` holds your own comments) | A M, D M | D |
| T14 | Go back to an earlier message, or start a second chat from it | The chat turns back, and the files too if you want | Yes | missing; needs new calls | there (`src/rewind.js`, `src/checkpoints.js`, `src/fork.js`) | A M | R, W |

### Plans, questions, approvals

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| Q1 | Answer a question it asks | Choices to press, several at once if allowed, or your own words | Yes: until then it stands still | planned: today it is shown and answered on the PC (`ui/activity/Activity.kt`); the contract can carry the answer | there (`src/app.js`, `buildQuestions`) | A S | D, M |
| Q2 | Agree to a plan, or say what to change | The plan as a document, two buttons, a line for your words | Yes | planned: today yes or no, without words | there (`src/app.js`, `buildChoice`) | A S | Q |
| Q3 | Change the plan's text, or comment on one line of it | You write in the plan before you agree | Yes, for long plans | missing | missing (`src/app.js`, `buildChoice`) | A M, D M | N for comments; Q for changing the text, there in the terminal |
| Q4 | See the whole command before you allow it | The full text, scrolling if it is long | Yes: you cannot agree to what you cannot see | partly: gets the same shortened text from the PC (`ui/activity/Activity.kt`) | partly: **cut after 200 characters with no sign of it** (`src/engine.js`, `toolDetail`; `src/app.js`, `buildChoice`) | A S, D S | Q says it asks first; how much of the command it shows: not seen, needs access |
| Q5 | See the change before you allow an edit | The old and new lines, then yes or no | Yes: same reason | missing: only the file's name | missing: only the file's path (`src/engine.js`, `toolDetail`) | A M, D M | D, Q |
| Q6 | Say no, and why | A line for what to do instead | Yes: it goes on in the right direction | planned; the contract has `message` | there (`src/app.js`, `buildChoice`) | A S | Q for a plan; for a command: not seen, needs access; ours |
| Q7 | Allow this kind of thing for the rest of the chat | A third button next to yes and no | Yes: fewer stops. The rule must be shown, end with the chat, and be easy to take back | missing | partly: only for sites (`src/app.js`, `buildSite`) | A M, D M | D for sites and other apps, N for tools of add-ons; for commands: not seen, needs access |
| Q8 | Plan first, then work | A mode to choose; it only reads until you agree | Yes, with a change: we left it out because it swaps in its own model (`src/engine.js`, `MODES`), so the model you picked must stay | missing | missing on purpose; plans show when it makes one by itself (`src/engine.js`) | A S, D M | D, Q |
| Q9 | Let a checker decide the routine cases | It asks only when something looks wrong | Yes: a middle way between asking always and never. Only for models that have it | missing | missing: ask, edit or everything (`src/engine.js`, `MODES`) | A S, D M | D, Q |
| Q10 | A button that just appeared cannot be pressed by accident | It takes a press only after a short moment | Yes: you may be typing or scrolling when it comes | missing (`ui/activity/Activity.kt`) | missing (`src/app.js`, `askCard`) | A S, D S | N, for the questions about using the computer |
| Q11 | Ask before it uses a website | Once, for this chat, or always | Yes | there: yes or no (`ui/activity/Activity.kt`) | there (`src/app.js`, `buildSite`) | none | D |
| Q12 | Change what it may do in a chat that exists | A choice by the box | Yes. From the phone only to a stricter mode, or between ask and edit | missing: an existing chat keeps its mode (contract, section 3) | there (`src/ui/picker.js`) | A S | D, M |

### Background work and agents

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| G1 | What works in the background | A list: helpers and commands, running or done | Yes | there, simple; planned to grow (`ui/activity/`) | there (`src/ui/details.js`) | none | D, R |
| G2 | Read what one of them did | Press it: its steps and its result | Yes | missing; needs a new call | missing: name, step and count only (`src/app.js`, live helpers) | A M, D M | D |
| G3 | Stop just one of them | A stop button on its row | Yes: today one stuck helper costs you the whole reply | missing; needs a new call | missing: Stop ends the reply and all helpers (`src/hub/index.js`, `stop`) | A S, D M | D, R |
| G4 | A question on the side | A second, short chat that does not disturb the first | Yes | missing; needs new calls | there (`src/sidechat.js`) | A M | D |
| G5 | Chats that write to each other | The message shows who sent it, with a way back | Yes | partly: shows the sender's name, no way back (`ui/items/ItemViews.kt`) | there (`src/app.js`, `renderRelay`) | A S | D |
| G6 | Work it noticed on the side | A card: start it as its own chat, or do it here | Yes, with a change: it must show which account and folder it would use | missing | missing as a card; it can start a chat itself when asked (`src/mcp/tm-tools.cjs`) | A M, D M | D |
| G7 | A project with several workers | What waits for you, works, or is ready to look at | Yes | missing: its chats are in the list, the panel is not | there (`src/ui/projects.js`, `src/projhub.js`) | A L | P, M |
| G8 | Scheduled work | A list with next time, run now, off, and what happened last | Yes | missing | there; only the last run is kept, not a history (`src/schedules.js`, `src/schedui.js`) | A M, D S | T |
| G9 | Work cut off by a crash or a restart goes on | It continues by itself, or offers to | Yes, with a change: offer it with one button. By itself it may repeat a step and use up a limit | missing: a chat is silent here too | partly: waiting messages are kept and a project's task offers "go on"; a chat is silent, although the app itself notes that its reply was cut off (`src/hub/index.js`, `src/mixed.js`, `src/projhub.js`) | A S, D M | N |
| G10 | The PC stays awake while it works | A switch | Yes: the phone needs it too | - | there (`src/awake.js`) | none | T |

### Accounts, models, effort, limits

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| M1 | Change model and effort in a chat | A small control by the box; the next reply uses it | Yes | there (`ui/Sheets.kt`) | there (`src/ui/picker.js`) | none | D, R |
| M2 | How much of the plan is used | A ring or bars, with the time it is full again | Yes | there: a line and bars (`ui/Composer.kt`) | there, for every account (`src/ui/picker.js`) | none | D, N |
| M3 | How full the chat's memory is | A number before it is full | Yes: explains slow or forgetful answers | missing; needs a new field | there from 80% (`src/context.js`) | A S | D, R |
| M4 | What fills the chat's memory | Parts with their share: files, tools, messages | Partly: helps only people who tune their setup | missing | missing (`src/context.js`) | A S, D M | D, N |
| M5 | Make room now | One press; a line shows it was summarized | Yes | missing as a button | there from 90% (`src/app.js`, `ctx-compact`) | A S | D, R |
| M6 | Go on when the limit is back | A line with the time, and a way to cancel | Yes | missing: the contract does not say that a chat waits for a limit | there (`src/schedhub.js`) | A S | N |
| M7 | Faster answers for more money | Not clear: the release notes say the app turned it off, and the page about it names the app only for other providers | No: it costs extra and adds little here | - | - | none | N, and the [page on fast mode](https://code.claude.com/docs/en/fast-mode) |
| M8 | See and change the project's instructions and what it remembers | Two short documents with a save button | Yes: it is what makes answers fit | missing | missing in the app: notes for all chats are ours, the project's own file is not shown (`src/notes.js`) | A M, D M | D |
| M9 | See which tools and add-ons a chat has | A list with on and off | With a change: show the list first; changing it stays in Claude Code | missing | missing (`src/skills.js` handles skills only) | A S, D M | D |

### Files, visuals, artifacts

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| F1 | A file it made for you | A card with name and size; press to open or keep it | Yes | there, simple; planned to grow (`ui/visual/`) | there (`src/app.js`) | none | V |
| F2 | Pictures | Shown in the chat, bigger on a press | Yes | planned: a row with a name today (`preview/`) | there (`src/app.js`, `showPicture`) | A S | V, D |
| F3 | Look at a page or a PDF without leaving the app | It opens beside the chat; a clear word when it cannot be shown | Yes, shut in: no network, no access to the PC or the app | planned for pages (`preview/`); a PDF is not in the plan | missing: opens in another program (`src/hub/index.js`, `open-file`) | A M, D M | D, N |
| F4 | Diagrams written in the answer | A drawing in place of its code, with the code one press away | Yes | missing (`ui/Markdown.kt`) | missing (`src/markdown.js`) | A M, D M | N |
| F5 | Charts you can touch | Pick a point, filter, then ask about it | Yes: ours is data only, no code ([visuals.md](visuals.md)) | planned (`ui/visual/`) | missing: the checker is there, nothing draws it (`src/mobile/visual.js`) | A M, D M | A; ours |
| F6 | Everything a chat has made, in one place | A list with small pictures and the way back to the chat | Yes, with a change: files on your PC, never put on the web | planned (`ui/artifacts/`); the button is hidden until then | missing (`src/app.js` shows them only in the chat) | A M, D M | A |
| F7 | Try the app it is building | The running page beside the chat; it can press and look too | With a change: on the desktop it uses your own browser; from the phone it would need a safe way to the PC | missing | partly: works in your own browser, not in the window (`src/browsers/`) | A L, D L | D, V |
| F8 | Press a file's name in an answer | It opens, or a menu: open, show in folder, copy the path | Yes on the desktop | - | missing: the name is plain text with the path on hover (`src/markdown.js`, `fileLink`) | D S | D |
| F9 | Read and change a file in the app | An editor beside the chat, with a warning if the file changed meanwhile | Partly: reading helps, for writing you have an editor | missing | missing (no such part in `src/ui/`) | A M, D L | D |
| F10 | A terminal | Tabs with commands and their output | Yes on the desktop. No on the phone: the contract forbids it | - | there (`src/ui/terminal.js`) | none | D |
| F11 | Look at Word, Excel and PowerPoint files | A preview in the app | No: they open in their own program, and a second view adds little | - | - | none | N |

### Notifications

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| H1 | It is done, and you were not looking | A message from the system | Yes: the main reason to have the phone app | missing: the app is connected only while it is in front and for a minute after (`data/Repo.kt`) | there (`src/main.js`, `notify`) | A L | D, R |
| H2 | It needs you | The same, with the question | Yes: it stands still until you answer | missing | there (`src/hub/index.js`, `askNotify`) | A L, with H1 | R |
| H3 | What came out, in the message itself | The first words of the answer | Yes. On a locked phone only if you allow it | missing | partly: says only that the account finished (`src/hub/index.js`) | A S, D S | V |
| H4 | A press opens that chat | The chat, at its end | Yes | missing | there (`src/main.js`) | A S | V; not seen working: needs access |
| H5 | Choose what you are told | Switches: finished, needs you | Yes | missing | partly: Telegram and the web phone can be set up, the kinds cannot be chosen (`src/ui/reach.js`) | A S, D S | R |
| H6 | Nothing while you are looking at it | Silence | Yes | missing, comes with H1 | there (`src/hub/index.js`) | A L, with H1 | D, R |

### Errors, empty states, offline, loading

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| E1 | The connection is gone | A quiet line, and it comes back by itself | Yes on the phone; the desktop reads its own disk | there, with the reason in plain words (`ui/Parts.kt`) | - | none | R |
| E2 | Did my message arrive? | Sent, waiting, or a question to you | Yes | there: it asks you when it is not sure (`core/Outbox.kt`) | there (`src/app.js`) | none | N |
| E3 | A chat cannot be read | The reason, not an empty page | Yes | there (`ui/ChatScreen.kt`) | there (`src/app.js`) | none | D |
| E4 | Nothing there yet, or nothing found | A sentence with what to do | Yes | there (`ui/ChatListScreen.kt`) | there (`src/app.js`) | none | not seen: needs access |
| E5 | Loading | A sign that it is reading | Yes | there: words (`ui/ChatScreen.kt`) | there: words (`src/app.js`) | none | not seen: needs access |
| E6 | Read a chat without a connection | The last messages you had open, marked as old | Yes, with a change: encrypted on the phone, only chats you opened, gone when the PC is forgotten | missing: chats are never kept (`data/Disk.kt`) | - | A M | not seen: needs access |
| E7 | Find a word inside this chat | A small search line, with next and last | Yes | missing | missing: Ctrl+F goes to the search over all chats (`src/app.js`) | A M, D M | N |
| E8 | Connect the phone with a picture code | Point the camera at the PC's screen | Yes: no address to type | missing: address, code and six digits (`ui/PairScreen.kt`) | missing for this app (`server/mobile-cli.js`); the web phone's setup already draws one (`server/cli.js`) | A S, D S | R |
| E9 | Lock the app | Finger or face after a while | Yes: the phone can start work on your PC | partly: phones can be listed and removed, the app itself has no lock (`ui/SettingsScreen.kt`) | - | A S | R |

### Accessibility

| ID | Function or state | What the person sees | Fits local chats, and why | Android | Desktop | Gap | Source (read Dec 27, 2026) |
|---|---|---|---|---|---|---|---|
| X1 | It can be used with a screen reader | Names on every control; news is read out | Yes | there in the code: names, headings, news (`ui/`); not tried with a person | there in the code (`src/app.html`, `aria-live`); not tried with a person | none | N |
| X2 | Everything can be reached by keyboard | A clear ring; F6 between the parts | Yes | partly: the standard parts take a keyboard, there are no keys of our own (`ui/`); not tried | there (`src/ui/keys.js`, `src/app.css`) | A S | D, N |
| X3 | Bigger text | Everything grows and nothing is cut off | Yes | there: follows the phone's text size; the biggest sizes were not checked (`ui/Theme.kt`) | missing: no zoom and no text size (`src/main.js` takes the menu away, and its keys with it) | D S | N |
| X4 | Less motion | Things change without moving | Yes | partly: the drawing library follows the phone's setting, nothing of our own (`ui/Parts.kt`); not tried | there (`src/app.css`) | A S | not seen in the desktop or phone app: needs access; ours |
| X5 | More contrast | Lines and texts get stronger with the system's setting | Yes | missing (`ui/Theme.kt`) | partly: normal contrast is measured (`tools/contrast.cjs`), the system's setting is not followed | A S, D S | N |

## 2. Out of scope

- Running or managing chats in the cloud: starting them there, their list, moving a chat there or back, and merging what they made.
- Cloud environments: their setup scripts, secrets, network rules and saved disks.
- What needs the cloud's own servers: links that share a chat or a page with others, comments from others, pages on the web that update
  themselves, scheduled work that runs while your PC is off, and sign-in for teams and companies.
- Merging by itself (T11): PRODUCT.md, rule 4.

## 3. What to build, in order

The first ten of each list are the ones that matter most. *Planned* is in the next work package. *New* is in none yet.
"API 1" means that [the contract](mobile-protocol.md) already carries it; "new call" or "new field" means that the contract and the PC
side come first. Android is built first, so work on the PC side that both need is part of the Android item. The desktop item is then only the window.

### Android

1. **Tell me when it is done or needs me** (H1 to H6; new; the way it travels is not decided). Done when: with the app closed and the phone
   locked, a finished chat and a waiting question each give one message within a minute; a press opens that chat; the words of the answer show
   on a locked phone only if you allowed it; each kind can be turned off; nothing comes while you look at that chat. *To decide first:* a
   connection the app keeps open itself (no outside service, uses some battery) or a push service (saves battery, but a company in
   between learns that something happened). The second needs the user's own yes.
2. **Answer questions and plans on the phone** (Q1, Q2, Q6; planned, `ui/activity/`; API 1). Done when: every kind of question can be answered with
   its choices or your own words, a plan can be agreed to or sent back with a sentence, a no can carry a reason, and an answer given on the PC
   closes the card on the phone.
3. **See all of what you allow** (Q4, Q5, Q10; new; PC side: `toolDetail` in `src/engine.js` and `askOut` in `server/mobile/chats.js`; new field for the edit).
   Chats started on the phone ask, so this matters most here. Done when: the card shows the whole command, or the old and new lines of the edit;
   if something is still too long, it says how much is missing; and a button that just came takes no press for a moment.
4. **See what it does and what came out** (S2, S3, T1, T2, G1; planned, `ui/activity/`; API 1). Done when: the line says what it does and for how long,
   a failed step can be seen without opening it, a build or a test says passed or failed, and its last lines are one press away.
5. **Pictures, pages, charts and files open in the app** (F1, F2, F3, F5; planned, `ui/visual/` and `preview/`; API 1). Done when: a picture opens big, a page
   runs shut in with no network, a point in a chart can put a question in the box, and what cannot be shown says so and can be saved.
6. **What changed in the files** (T3; new; new read-only call). Done when: a chat shows its files with counts, a file shows its old and new
   lines with numbers, a very long one says that it is cut, and nothing can be changed from there. Comments on lines (T4) come after.
7. **Answer from the list, and filter by state** (L3, L4; new; new field for the question). Done when: a waiting chat shows its question, a short one
   can be answered there, a long command opens the chat instead, and one press shows only what waits, works or is done.
8. **All that was made, in one place** (F6; planned, `ui/artifacts/`; API 1). Done when: the list shows files and visuals of all chats, newest first, and each
   opens and leads back to its chat.
9. **Read or stop one helper** (G2, G3; new; new calls and the PC side). Done when: a row opens its steps and result, and Stop on it ends that one only while the
   answer goes on.
10. **Rename, pin, archive** (L6; new; new calls). Done when: a long press opens the menu, the change is on the PC at once, and archive can be taken back.
11. **Commands and skills in the box** (B5; new; new call). Done when: / lists what the PC has, and no full path reaches the phone. Left out: @ for the project's
    files (B4), as the PC's owner wants no file browsing from the internet (decided Dec 27, 2026).
12. **How full the chat's memory is, with one press to make room** (M3, M5; new; new field). Done when: a number shows from 80%, and the press asks once.
13. **What is left to do** (S5; new; new field; the PC side reads the list the chat keeps). Done when: done, now and next show in one quiet place, and no list means no box.
14. **Projects and scheduled work** (G7, G8; new; new calls). Done when: a project shows which worker waits, works or is ready, a question to you can be answered there,
    and a schedule can be run now or turned off. Making new ones stays on the PC.
15. **Go back, a second chat from here, a question on the side** (T14, G4; new; new calls). Done when: each says first what it will change, and turning back asks once.
16. **Easier to read** (T6, T7, F4, E7; new). Done when: code has colours, a diagram is drawn, unchanged lines open, and a word can be found in this chat.
17. **The pull request and the review** (L9, T9, T10, T13; new; new fields). Done when: a chat's row and its changes show the checks, and findings are a list. Merging stays yours.
18. **More ways to work** (Q7, Q8, Q9; new; the PC side is the main part). Done when: what desktop items 8 and 13 say is true on the phone too.
19. **Small ones, any time**: small pictures on attachments and a camera button (B3), pair by picture code (E8), lock the app (E9), a worktree
    for a new chat (C2), change a chat to ask or edit (Q12), "waits for the limit until 15:00" (M6), one button to go on after a restart (G9), the way back to
    the chat that wrote (G5), your folders in the list (L5), more contrast, less motion and a keyboard, each tried on a phone (X2, X4, X5).
20. **Read the last chats without a connection** (E6). Last, because it puts chats on the phone's disk: it needs its own look at safety.

### Desktop

1. **What each step gave back** (T2). The hub already gets it for the phone, and it matters in every mode. Done when: a failed step is marked without opening it,
   a build or a test says passed or failed, the end of the output opens under the step, and it is the same after a restart.
2. **See all of what you allow** (Q4, Q5, Q10). Today a command is cut after 200 characters without a word, and an edit shows only its path. New chats here start in the
   mode that asks nothing, so it is for those who chose Edit or Ask; for them it is a matter of safety. Done when: the whole command can be read, an edit shows its
   old and new lines, anything shortened says so, and a key pressed in the moment the card appears does not answer it.
3. **Go on after a crash or a restart** (G9). The app already notes that a reply was cut off, but does not show it. Done when: such a chat says so and has one button
   to go on; nothing starts by itself; and it never says so about a chat that ended well.
4. **Look at it in the window** (F3, F4, F5, F6). Done when: a page, a PDF, a chart and a diagram open beside the chat with no network and no way to the
   PC, the original program is one press away, and a list shows all that a chat has made.
5. **@ for a project file** (B4). Done when: typing @ lists files of the chat's folder within a moment, also in a big project, and the message carries the
   file's exact place.
6. **What is left to do** (S5). Done when: a chat that keeps a list shows done, now and next in one quiet place, it follows the work, and no list means no box.
7. **Read or stop one helper** (G2, G3). Done when: a helper opens its own steps and result, and Stop on it leaves the answer and the others running.
8. **Two more ways to work: plan first, and let a checker decide** (Q8, Q9). Done when: both can be chosen for a chat, the model you picked stays, a plan you agree to
   goes on in the mode you had, and a model that cannot do it says so.
9. **Find a word in this chat** (E7). Done when: a key opens it, next and last work, and it also finds what is not loaded yet.
10. **What is done, what waits, and answer from the list** (L3, L4). Done when: one press shows a single state with its number, and a short question can be
    answered in its row.
11. **Bigger text and more contrast** (X3, X5). Done when: Ctrl with plus, minus and 0 works, nothing is cut off at 200%, and the system's contrast setting is followed.
12. **Easier to read code** (T6, T7, F8). Done when: the usual languages have colours in both themes, unchanged lines open, and a file's name in an answer
    can be opened. Colours need a small library or our own few rules: decide then.
13. **Allow this for the rest of the chat** (Q7). Done when: the rule is shown in words, it ends with the chat, and it can be taken back.
14. **Reviews and pull requests** (L9, T5, T9, T12, T13). Done when: findings are a list with "repair this", checks show their numbers on the chat too, the changes can be
    compared with a branch you pick, and a merged chat can be put away by itself if you turned that on.
15. **Small ones, any time**: a second folder for a chat (B10), the project's instructions (M8), the answer's first words in the notification and a choice of kinds (H3, H5),
    next chat by key (L10), the last runs of a schedule (G8), ignored files in a worktree (C4), a picture code to connect the Android app (E8).
16. **Two chats side by side** (L11). Last: it is the biggest one, and the window holds one open chat in many places.

**Left out, with the reason:**

- Little gain: more or less detail (S8), the parts of the chat's memory (M4), managing tools and add-ons (M9), links that fill in a new chat (C7), changing single
  lines of a plan (Q3), the choice of a start branch (C3), work it noticed on the side (G6: it can already start a chat when you ask).
- They use up a limit unasked: suggestions and recaps (B8, S6).
- Something else already does it: an editor (F9), a spoken conversation (B7: the desktop reads aloud), the running app beside the chat (F7: it works in your
  own browser; from the phone it would need an open way into the PC).
- Left out on the phone only: a talk button (B6: the keyboard has one), saved ways to start (C5), folders no chat has used (C6), a second folder (B10), the choice of a
  branch to compare with (T5), the project's instructions (M8). They are set up once, and the PC is the place for it.

## 4. How this list was checked

- **Ten rows at random** (a generator with the seed 20261227 picked T12, F4, G10, Q3, B3, Q9, L8, S5, Q6, G2), read again in the source and in our code:
  **3 of 10 were wrong**, and all three are corrected. Q3 and Q6 named a source that does not say it for the app, S5 described the box in more detail
  than its source. What the rows said about our own code was right in all ten.
- Because of that, all rows of the two groups they came from (live activity, and plans, questions and approvals) were held against their sources again. Five more sources
  were too sure: S1, S2, Q4, Q7 and Q10. They now say what was not seen.
- Every gap in the first ten of both lists was looked up in the code once more. All of them are real. For G9 it showed that the app notes the break and does not show it.
- The other rows were read once. "Missing" means that the code was searched and read for it, not that the app was run.

## 5. What was not seen

Nobody signed in anywhere for this list, and no chat was opened. So these were not seen; each needs access to an account:

- The phone app's own screen of a chat that works on code: its steps, changes, plans, questions and background work. Only the shop's pictures and the text of the pages were seen.
- How the live line looks and moves, and whether text comes word by word on the phone.
- How much of a long command an approval shows, and whether you can say why not.
- The empty, loading and offline screens, and what can be read without a connection.
- How the box with its plan, the suggested work and the review list look.
- How the phone and desktop apps behave with a screen reader, big text and less motion. The release notes only name repairs.
- Sounds, and how a notification behaves when it is pressed.
