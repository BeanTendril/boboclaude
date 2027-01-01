# The Android client's contract (mobile API 1)

Dec 26, 2026. The one description of what the phone app and the PC say to each other. Code follows this page; whoever has to
change something here changes the page in the same commit and says so.

## 1. Who owns what

- **One process owns the chats:** the desktop app's main process (`src/main.js`), with the one hub (`src/hub/index.js`). Runs, the
  message queue, `prefs.json`, accounts, auto-switch and chat keys stay there. The phone is a second client of that hub, so
  `runs` and `prefs.queue` already keep two clients from starting two runs in one chat. Never a second hub on the same data
  folder (so never `server/main.js` next to the desktop on it).
- **The mobile gateway** (`server/mobile/`) runs inside that process, only when switched on. It listens on 127.0.0.1.
- **The hub's `view` belongs to the desktop window.** The gateway never calls the handlers `open`, `more`, `act`, never sends to the chat
  `new` and never touches `prefs.draft`. It reads chats by itself, per connection.
- Claude logins, tokens, account folders and API keys never go to the phone.
- Shown on the phone: Claude Code chats (`claude:`) and the app's own chats (`mixed:`). Others are left out of version 1.

### Host mode
| | |
|---|---|
| Settings | `<userData>/mobile-host.json`: `{ "enabled": true, "port": 7879, "publicHost": "tasmeer.example.com" }`. No file, or `enabled` not true: nothing listens and the desktop behaves exactly as before |
| `Tasmeer Multi.exe --host` | starts the hub and the gateway without a window (needs `enabled`) |
| a normal start while it runs | `second-instance`: the window opens in that same process |
| closing the window in host mode | the window goes, the hub and its runs go on |
| `Tasmeer Multi.exe --stop-host` | reaches the running process by `second-instance`: polite `closing()` + `shutdown()`, then quits. A desktop without host mode stays |
| exit codes | 0; 2: `--host` while not `enabled`; 1: `--host` and the gateway could not start (a port in use). A normal start then is the plain desktop. The reason is in `<userData>/mobile-host.log` |
| Settings > Connect phone... | the desktop window does the same without commands (`src/phonesetup.js`): switch on, a pairing code, the six digits, remove. Served by `src/main.js` only, never by the hub, so no phone or web page can pair one |
| a change of the settings | counts at the next start of the process |
| pair, confirm, devices | `server/mobile-cli.js` (`pair`, `devices`, `devices confirm <id>`, `devices remove <id>`, `status`), run by `resources\app\server\mobile-cli.cmd`: the app's own exe with `ELECTRON_RUN_AS_NODE=1` (a shell does not wait for that exe by itself); it uses `server/auth.js` on the same data folder |

## 2. Transport

Outside: HTTPS and WSS at a reverse proxy with a valid certificate. The gateway checks:
- `Host` is `publicHost` or loopback; anything else 400.
- `/m/*` refuses every request that carries an `Origin` header: the app is not a web page, and a web page always sends one.
- The client's address is the last `X-Forwarded-For` entry, believed only when the peer is loopback. Limits count per address: 5 wrong
  pairing codes in 15 minutes lock that address for 15 minutes; 20 failed proofs shut it out for 60 s; at most 10 unproved sockets
  per address and 50 in all; an unproved socket may send 4 KB and has 15 s. At 50 the oldest unproved one goes, not the newcomer. A stranger must not be able to lock the paired phone out.
- Only the paths below exist. None of the web client's pages or calls (`server/rpc.js` ALLOWED) are served.

| Path | |
|---|---|
| `GET /m/health` | `{ ok: true, api: 1 }`, nothing more |
| `POST /m/pair` | JSON `{ code, name, cn }`, `cn` required (16-64 of `A-Za-z0-9_-`). 200 `{ deviceId, key, pending: true, sn }`; 403 `{ error: wrong\|expired\|locked\|busy\|bad }` |
| `GET /m/ws` | the socket |
| `GET /m/file/<ticket>` | one file, by a ticket from `file-ticket` (one device, 60 s, `Range` allowed) |
| `POST /m/upload/<ticket>` | raw bytes, by a ticket from `upload-ticket`; answer `{ id }` |

**Pairing** is `server/auth.js`, whose limits now count per address (Dec 26, 2026): a one-time code from the PC (10 minutes), then both sides show the same 6 digits (`checkCode(cn, sn)`: SHA-256 of
`"tm-pair-check-1\n" + cn + "\n" + sn`, first 4 bytes big-endian mod 1000000, padded, written `123 456`), and the person confirms on the PC.
**Proof:** `sig = base64url(HMAC-SHA256(base64url-decoded key, "tm-auth-1\n" + nonce + "\n" + deviceId))`, no padding.

### Socket messages (JSON text)
```
server -> { t:'hello', nonce, api:1 }
phone  -> { t:'auth', device, sig, app:'1.0.0' }
server -> { t:'ready', epoch, host }                  epoch names this run of the host
phone  -> { t:'call', id, m, a }                      a is one object
server -> { t:'ret', id, ok:true, v } | { t:'ret', id, ok:false, e:{ code, message } }
server -> { t:'ev', ch, d }
phone  -> { t:'ping', at }   server -> { t:'pong', at }     every 25 s; two missed: reconnect
```
Close codes: 4401 key no good and 4403 removed (both: pair again), 4425 waiting for the confirmation on the PC, 4429 too many tries, 4408 try
again, 4413 too slow (reconnect and sync). Any other close: reconnect after 1, 2, 4 ... 30 s with jitter, at once when the network returns.
Error codes: `bad-request`, `not-found`, `not-allowed`, `busy`, `too-big`, `rate`, `failed`. `rate`: more than 40 calls a second (80 at once).

**Every phone gets events.** No device is "in charge" and nothing is replayed: after each `ready` the phone calls `sync` and replaces what it
shows. Every event is therefore either a whole picture or an upsert by id, and may be applied twice.
A removed device: its sockets close at once, its tickets die, and each call, event and file request checks that the device still exists.

## 3. Calls (the whole allowlist)

| Call | `a` | `v` |
|---|---|---|
| `sync` | `{ open?: key }` | `{ chats: [Chat], accounts: [Account], folders: [Folder], open?: ChatPage }`; also subscribes to `open`. `chats`: the newest 100, and older ones that are pinned or not idle; `chats` brings the rest. No `open` in the answer: that chat is gone |
| `chats` | `{ query?, before?, limit?, archived? }` | `{ chats, more }` newest first, at most 100; `archived: true`: the archived ones in place of the others; `before` is the `updatedAt` of the last one; `query` searches titles and text |
| `chat-open` | `{ key }` | `ChatPage`; this connection now follows that chat, and only that one |
| `chat-more` | `{ key, before }` | `{ items, more, before }`; only for the open chat. A page is at most 100 items or 512 KB |
| `chat-close` | `{}` | `{}` |
| `chat-new` | `{ clientId, folderId, accountId, model?, effort?, mode?, text, attachments? }` | `SendResult` |
| `send` | `{ clientId, key, text, attachments? }` | `SendResult` |
| `stop` | `{ key }` | `{}` the reply and its background work, as Stop on the PC |
| `unqueue` | `{ key, id }` | `{ removed }` |
| `my-todo` | `{ key }` | `MyTodo`: the person's own to-do list, the one in the window's side panel (Jan 1, 2027). Not the chat's `todo`, which is the AI's |
| `my-todo-set` | `{ key, op, id?, text?, prompt?, on?, mode? }` `op`: `add`, `edit`, `on`, `remove`, `mode`. One change, never the whole list, so lines added elsewhere stay | `MyTodo` |
| `my-todo-prompt` | `{ key, id }` Claude writes the prompt and the PC stores it; up to three minutes | `MyTodo` |
| `my-todo-run` | `{ key }` sends the ticked ones that have a prompt to the chat | `{}` |
| `answer` | `{ key, askId, decision: allow\|deny, answers?, message? }` | `{ ok }`; `ok:false`: answered already |
| `set-chat` | `{ key, accountId?, model?, effort?, mode? }` | `{ chat }`; `mode` (also of `chat-new`): `ask`, `plan`, `edit`, `full` |
| `projects` | `{}` | `{ projects }`; from then on the event `projects` brings all of them after each change |
| `project` | `{ op, id, args }` | see "Projects" |
| `settings` | `{}` | `{ rows }`, see "The PC's settings" |
| `setting` | `{ id, value, was? }` | `{ rows }`; `busy`: a text that is not `was` any more |
| `chat-organise` | `{ key, title?, pinned?, archived? }` | `{ chat }`; `busy`: a chat that is not `idle` is not archived |
| `commands` | `{ key }` | `{ commands: [{ name, kind: 'skill'\|'command', text, atStart, desc }] }` |
| `compact` | `{ key }` | `{}` Claude makes room: `busy` while it works, `not-allowed` where `memory.compact` is false |
| `usage-refresh` | `{}` | `{}` at most once a minute |
| `artifacts` | `{ key? }` | `{ artifacts: [Artifact] }` |
| `changes` | `{ key, view?: 'uncommitted'\|'branch'\|'last' }` | `{ state, message?, view, branch, files: [Change], add, del, more }` |
| `change-file` | `{ key, view?, id }` | `Change & { hunks: [{ lines: [Line] }], missing, cut?, note? }` |
| `helper` | `{ key, id, before? }` | `{ id, type, title, state, startedAt?, endedAt?, items: [Item], more, before }`; `id`: of a `Task`, or `helper` of a step |
| `helper-stop` | `{ key, id }` | `{ ok }` that one only; `ok:false`: it does not run any more, or Claude Code did not take it |
| `file-ticket` | `{ key, fileId }` | `{ path, name, mime, size }` |
| `upload-ticket` | `{ name, size, mime }` | `{ path }`; at most 25 MB each, 10 per message |
| `devices` / `device-remove` | `{}` / `{ id }` | `{ devices: [{ id, name, pairedAt, lastSeen, current }] }` / `{ removed }` |

**One account only.** With `only: true` in the PC's `claude-preference.json` every Claude reply runs on that account: `Chat.accountId` shows it, and `set-chat` and `chat-new` with
another Claude account answer `not-allowed` with its name. GPT accounts are not concerned.

`mode` is `ask` or `edit` (default `edit`); `full` cannot be given from the phone. An existing chat keeps its own mode.
No terminal, no folder browsing, no paths, no push, commit, sign-in, key, import or developer call.

**Rename, pin, archive** (Dec 27, 2026). `chat-organise` is the PC's own change, so both lists are one and other phones hear it by `chats` (an archived chat comes there under `removed`).
A name is one line of at most 120 characters. An archived chat answers to no other call than this one with `archived: false`, which takes it back; archiving also unpins it. A pin or an
archive takes the chat out of its folder in the PC's list, as there. There is no deleting, and the PC shows no Undo for what a phone did.

**Commands and skills** (Dec 27, 2026). `commands` is what the PC's "/" menu has for the account that answers this chat next: ask again when that account changes. A pick puts `text` in the box and
the person sends it as any message; `atStart`: it works only as the first word. `desc` is one line, without the place of any file. Left out: GPT's own prompt files (only the PC's box can fill them in),
commands that would not reach Claude as one because it has first to hear what GPT did, and the @ search for project files (the PC's owner wants no file browsing from the internet).

**Sending once.** `clientId` is a UUID the phone makes when the person presses send, and keeps with the unsent text until a `SendResult` arrives.
`SendResult = { status: 'sent'|'sent-in'|'queued'|'refused'|'uncertain', key, reason? }`. The host writes `clientId` to
`<userData>/mobile-sends.json` before it starts anything and the result after it; the same `clientId` again gives the same answer and starts nothing, also while the
first is still under way and after a restart (kept 7 days). If the host died in between, it looks for the message in the chat and its queue; not found: `uncertain`, and the phone asks the person.
A new chat has its real key (`mixed:...`) in the `SendResult` already; `chat-key` is kept for later and never sent in API 1.

## 4. Data

```ts
Chat    { key, title, folder /* name only */, engine, accountId, model, effort, mode, updatedAt, unread, pinned, archived? /* only when it is */,
          state: 'idle'|'working'|'waiting'|'queued'|'background',         // waiting: for the person
          helpers?: [string],                                              // the helper agents that work in it now, by name; a project has its lead chat's
          ask?: { id, kind, tool?, text, options?: [label], look? } }      // what it waits for
Account { id, label, engine, signedIn, models: [{ id, label }], efforts: [string],
          limits: [{ id: '5h'|'week'|string, label, usedPct /* 0-100 or null */, resetsAt /* ms or 0 */ }], checkedAt }
Folder  { id, name }                                                       // folders of existing chats, nothing else
ChatPage{ chat: Chat, items: [Item], more, before, live: Live|null, queue: [Queued], background: [Task], memory?: Memory|null, todo?: Todo|null }
Memory  { usedPct, tokens, window, compact /* `compact` works now */ }     // how full the chat's memory is; null: not known
Todo    { items: [{ text, state: 'done'|'now'|'next' }], more, at }       // what is left to do; null: the chat keeps no list. more: items not sent (over 100)
Queued  { id, text, at, by }                                               // also a message sent into this reply that Claude has not read yet
Task    { id, type, title, state: 'running'|'ok'|'error'|'stopped', startedAt, endedAt? }
FileRef { id, name, mime, size, kind: 'image'|'svg'|'html'|'visual'|'pdf'|'text'|'other', missing? }
Artifact{ id, key, chatTitle, file: FileRef, title, summary, at }

Item = { id, at, type, ... }      // id: unique in the chat and the same after reopening, reconnecting and restarting
  user      { text, files: [FileRef], clientId?, from? }                   // from: the name of the chat that sent it; then these are not the person's words
  assistant { text }                                                       // Markdown
  step      { kind, name, detail, state: 'running'|'ok'|'error'|'interrupted'|'unknown', exitCode?, endedAt?, output?, parent?, helper? }
  plan      { text, state: 'open'|'approved'|'rejected'|'unknown' }
  question  { questions: [{ question, header, multi, options: [{ label, description }] }],
              state: 'open'|'answered'|'skipped'|'unknown', answers? /* { [question text]: the answer's text } */ }
  files     { files: [FileRef], caption }
  visual    { visual: Visual|null, file: FileRef, summary }                // null: not valid, show summary and the file
  switch    { from, to, why: 'limit'|'low'|'preferred' /* the PC's owner prefers that account */, resumed: 'resent'|'carried'|'waiting'|'no' }  // told once; `resumed` may change
  note      { text }   error { text }

Live { runId, phase: 'starting'|'thinking'|'writing'|'preparing'|'tool'|'waiting', accountId, account, startedAt,
       text /* the answer so far */, steps: [step Item], ask: Ask|null }
Ask  { id, kind: 'permission'|'question'|'plan', tool, detail, plan?, questions?, full?: Full, missing? /* characters that did not fit; none: this is all of it */ }
Full { command?, file?: { path, inside, exists, hidden? }, hunks?: [{ lines: [Line] }], fields?: [{ name, value }] }   // of a permission: everything the tool is given
Line = [' '|'+'|'-', number before | null, number after | null, text]
```
- `kind` of a step: `read edit search web shell build test agent browser file other`. `build` and `test` only when the command itself says so. The phone words it.
- A step's id is `t:` + the tool call's id, live and from history alike, so the two merge. `state` comes from the tool's own result; `exitCode` only when the runner gave one.
  `output`: at most the last 2000 characters. `interrupted`: the person stopped it or said no to it, or its reply was over (a later message of the person follows) before a
  result came. With no result and nothing that tells: `running` while a reply of this app that began before it runs, else `unknown` (a terminal may be at work in the chat).
- A command or an agent sent to the background has only started when its result comes: it is `running` while the host's `background` lists it, then what its notice says
  (`ok`, `error`, `interrupted`), and `unknown` when neither tells.
- GPT: a running turn calls its steps `item_0`, `item_1` ... and begins again at each turn; the history file has other ids. So `live` alone shows a GPT step that runs, and it
  joins `items` under its lasting id when its result is in.
- `detail` of a step on a file has the last two parts of its path only. A `switch` from history alone (`carried`) comes from the app's own "carry on" message.
- **Seeing all of what you allow** (Dec 27, 2026). `full` holds the whole command, or the file with its old and new lines, and in `fields` every other thing the tool is given, so nothing
  is left out in silence: over 60 000 characters in all, `missing` counts the rest, and the phone must say so next to the button. `detail` alone is honest too (the whole command, or the
  file, with "[N more characters]" at its end). `file.path` is relative inside the chat's folder; outside it (`inside: false`, also through a link) it is the whole path: the one place
  where a path of the PC is shown, as that is what the person must see. `exists`: a `Write` replaces a file; `hidden`: its old lines are not shown (a login or a key, too big, no text).
  Numbers are null when the place in the file is not known. Characters that hide or turn text are written `<U+202E>`.
- `memory` (Dec 27, 2026) is what Claude Code or Codex itself wrote last, never a guess: show it from 80%, as the PC does. `compact` sends Claude Code's `/compact`: it is a short reply of its own
  (`live`), after it the number is small or null. It cannot be taken back, so ask once. `compact: false`: GPT answers next (Codex makes room by itself), or Claude has first to hear what GPT did.
- `todo` (Dec 27, 2026) is the chat's own list, from the calls that keep it (Claude's tasks or to-do list, GPT's plan), in the chat's order; the one touched last counts. Nothing is made up: a
- `MyTodo` (Jan 1, 2027): `{ mode: one or agents, items: [{ id, text, prompt, on, by? }] }`. What a run finished leaves the list by itself; the rest stays. A PC app from before these calls answers `not-allowed`, and the phone then says the PC app needs an update.
  list that was last touched far back in a very long chat may be null. When a reply was stopped, `now` stays where it was: read it together with `Chat.state`.
- `thinking` text is never sent: the phase is all the phone gets.

- **Answering from the list.** With `options` the ask is one short question: `text` is the whole question, and a press sends `answer { key, askId: ask.id, decision: 'allow', answers: { [text]: label } }`.
  With `look: true` it must be opened: several or long questions, a plan, and every permission. A permission has only the tool's name there, never a part of the command, and must not
  get a button in the list.

### Events
| `ch` | `d` | to |
|---|---|---|
| `chats` | `{ upsert: [Chat], removed: [key] }` | everyone |
| `accounts` | `{ accounts }` | everyone |
| `chat-key` | `{ from, to }` | everyone (never sent in API 1) |
| `items` | `{ key, upsert: [Item] }` | who has the chat open |
| `reset` | `{ key }` history changed under it (rewind): open it again | who has the chat open |
| `live` | `{ key, live, background, memory?, todo? }` at most 5 a second | who has the chat open |
| `queue` | `{ key, queue }` all that waits, also when a message went into the running reply (`sent-in`), when Claude has read it, and when it was taken back | who has the chat open |
| `my-todo` | `{ key }` the person's own to-do list changed: read it again | who has the chat open |

### Notifications (Dec 27, 2026)
While it runs the app keeps its own connection open; for a phone whose app is not running see "Notifications" below. In the background it calls `chat-close` first; from then on only `chats` and `accounts` come, and that is enough. Measured with the
tests' stand-in for Claude: a reply that ends and a question after it are three `chats` events of about 300 bytes, and steady work in between sends none. `accounts` (about 1 KB) comes when
a limit changes, and otherwise at most every 15 s while a reply runs. So there is no quiet mode.
- **Needs you:** `state` is `waiting`. `ask.id` names the ask: tell it once, also after a reconnect, and take the notification back when the chat comes without this `ask` (answered on the PC or
  another phone). `ask.options` may be buttons of the notification, by the same rule as in the list; with `look` it only opens the chat.
- **Done:** `unread` becomes true, or `state` goes from `working`, `waiting` or `queued` to `idle` or `background` while `unread` is true. A reply that failed or was stopped counts as done too: open the chat
  to see how it ended. A reply that ends while its chat is open in the PC's window and that window has the focus is not `unread`, also when
  nobody sits there. The change of `state` still comes, so the app may offer to tell that one too. Take the notification back when `unread` is false again.
- **After a lost connection** nothing is replayed: `sync` (without `open`) has every chat that waits, and the newest 100. Compare `ask.id` and `unread` with what was told before.
- The host pings each connection every 25 s (WebSocket ping; the library answers by itself), which also keeps proxies from closing it. The app's own `ping` is how it notices a dead one.
- Back in front: `sync { open }`.

## 5. Files

A file id is made by the host and means "this file of this chat". The host finds it again only among the chat's own `files`, `visual` and attachment items; a path never comes
from the phone and never goes to it. The files under a message are the ones the app itself attached, by its own record (`<userData>/mobile-attached.jsonl`, hashes only; what is
older than the first start of host mode is read by its words): text that looks like the app's list of files is only text, shown and sent on as typed (line ends and outer spaces
tidied). The very words of a message with a file from the PC are refused (`bad-request`). It resolves the real path, serves regular files only, at most 50 MB, never login, key or app data files, with `nosniff` and
`Content-Disposition: attachment`. A file that is gone, or that the phone may not have, has `missing: true` and size 0; its name and summary stay.
Never served: network and device paths, second streams (`a.txt:x`), links that lead to one of these, and in the app's data folder anything but `attachments`, and all under a folder `.tasmeer-android` (the signing key).
An artifact is a file or visual a chat showed (`send_user_file`): the link to its chat is the chat's history itself.

### Changes (Dec 27, 2026)
Read only: there is no call to commit, push or discard. `Change = { id, path /* inside the project */, from? /* its name before */, status: 'M'|'A'|'D'|'R'|'T'|'same'|'gone', add, del, binary?, hidden? }`.
`view` is as in the PC's Changes list: not committed yet (the default), the whole branch, or what the last reply did. `state`: `ok`, or `no-folder`, `no-repo`, `no-git`, `error` with a `message`
for the person. `more`: files not listed. An `id` counts for its chat and view, and only while that file is in the list (`not-found`: ask for the list again). `hidden`: a login, a key,
an `.env` file, or something that leads out of the project; it is named, and `change-file` answers `not-allowed`. At most 4000 lines or 512 KB: `missing` counts the lines that are not
there, `cut` says that a line (at 2000 characters) or a new file was shortened. There is no event for changes: ask when the person opens them, and again when a reply ends.

### One helper (Dec 27, 2026)
A helper agent has a log of its own: `helper` gives it as items (the task it got as `user`, its steps, its words), the newest page first and older ones by `before`, as `chat-more`. When it is
over, its last `assistant` item is its result. `state` is that of the `Task`, or `unknown` when nobody can tell any more. A step of kind `agent` has `helper` as soon as its id is known, also in
old chats; a command left running in the background is a `Task` with no items. Not in it: thinking, and files (a helper's own files have no id). `not-found`: this chat has no such helper, or
its log is gone. There is no event for a helper's steps: ask again while it is on the screen (every 3 s is enough). `helper-stop` works on every `Task` that is `running`, helper or command: the
answer and the other tasks go on, and `live` then tells `stopped`. Claude may start a short reply of its own to say that it ended.
A helper the answer itself waits for is no `Task`: it has no `helper` id until its result is in, and only `stop` ends it, with the answer.

## 6. Visuals (`tmviz` 1)

Claude writes a file `<name>.tmviz.json` and shows it with the existing `mcp__tasmeer_multi__send_user_file`. Data only, no code:
```jsonc
{ "tmviz": 1, "title": "Build time", "summary": "What it shows, in one or two sentences (required: the fallback)",
  "chart": { "type": "bar|line|area|scatter|pie",
    "x": { "label": "Day", "type": "category|number|time" }, "y": { "label": "Seconds", "unit": "s" },
    "series": [{ "name": "CI", "points": [{ "x": "Mon", "y": 41, "note": "cold cache", "tags": { "os": "linux" } }] }] },
  "controls": [{ "type": "filter", "tag": "os", "label": "System" }, { "type": "range", "axis": "x|y", "label": "Seconds" }],
  "ask": "Why is {series} at {x} {y}?" }
```
or, in place of `chart`: `"flow": { "direction": "TB|LR", "nodes": [{ "id", "label", "shape": "box|round|diamond" }], "edges": [{ "from", "to", "label" }] }`.
Limits: 256 KB, 20 series, 5000 points, 200 nodes, 400 edges, texts 300 characters. Unknown fields are ignored, a broken rule makes `visual: null`.
For people, with every rule and three examples: [visuals.md](visuals.md). What the phone gets is the checked copy: `title` and labels are always there (`""` when not given),
`controls` is a list for a chart, a time `x` is in milliseconds since 1970 (UTC), tags are texts.
The host checks it (`src/mobile/visual.js`); the phone draws it natively. Picking a point fills `ask` in and puts it in the message box; **nothing is ever sent by a visual**.

HTML is untrusted: opened on a tap, full screen, in a WebView of its own process with no app bridge, no cookies or storage, no file or content access, every network load and
navigation refused, and a policy put in front of the page (`default-src 'none'`, inline script and style, `data:` images). SVG is drawn as a picture, no script, no outside references. If it fails: the summary and "open the file".

## 7. Who writes which files

| Part | Files |
|---|---|
| Host and gateway | `src/main.js`, `src/hub/index.js`, `server/mobile/`, `server/mobile-cli.js`, `server/auth.js`, `package.json`, `test/mobile-gateway*.test.cjs` |
| Items, step states, files, visual check | `src/mobile/` (pure functions, no Electron), `src/engine.js`, `src/history.js`, `src/mcp/`, `test/mobile-items*.test.cjs` |
| App base, network, list, chat | `android/` except the next two |
| Activity, plans, approvals, background | `android/.../ui/activity/` |
| Visuals, files, artifacts, isolation | `android/.../ui/visual/`, `android/.../ui/artifacts/`, `android/.../preview/` |
| Windows start and stop, proxy, domain | `deploy/windows/`, `docs/android-host.md` |

What `src/mobile/` gives the gateway:
```js
items.fromHistory(rawItems, { key, fileId, live, background })  -> [Item]   // fileId(path) -> FileRef; live: the hub's record of the running reply, or null; background: [Task]
items.stepOf(name, input)                           -> { kind, name, detail }   // input: the call's own, or the one line a run event has
items.resultOf(toolResult, toolUseResult?)          -> { state, exitCode?, output? }
files.create({ secret, dataDir })   -> { idOf(key, path), refOf(key, path), resolve(key, fileId, rawItems) -> { path, ref } | null, artifacts(key, title, rawItems) }
visual.parse(text)                                  -> { visual } | { error, summary }
```
`rawItems` come from `src/history.js` read with `{ full: true }`: `readBefore(engine, file, end, o)`, `readAfter(engine, file, from, o)`, `readTail(engine, file, max, o)`,
`readAll(engine, file, o)`. The hub adds `attached: { text, paths }` to a message of yours (`src/mobile/attached.js`); without it that message has no files. Without `full` the items are the window's: no results, so a finished step is `unknown`. Give `fromHistory` everything that is held of the chat, not
only what is new: a call and its result may lie on two pages. A run's `tool-done` event has the fields of `resultOf` (`state: 'running'`: it went to the background).

## Accounts on and off, and around the message box (Dec 27, 2026)

`account-off` `{ id, off }` answers `{ accounts }`: the window's own switch. An `Account` that is off carries `off: true` and is refused by `set-chat` and `chat-new`.
`chat-around` `{ key }` answers `{ branch, pony: null | { level, cost, minutes } }`: the branch of the chat's folder and ponytail's numbers, for the open chat only. The phone app shows only the branch since Jan 1, 2027; `pony` stays for older ones. The folder's path never goes to the phone.

## Notifications (Dec 27, 2026)

`push-app` `{}` answers `{ app }`: `{ appId, apiKey, projectId, senderId }` of the person's own Firebase project, or null (Dec 29, 2026); asked before each `push-token`. `push-token` `{ token }` answers `{}`: where Firebase reaches this phone. With `<data folder>/fcm-key.json` there, what the PC would tell an absent person (a chat finished, asks, hit a limit) is sent to every paired phone: `notification` title and body, `data.chat` the key. Removing a phone forgets its token.

## Projects (Dec 29, 2026)

The window's Tasks panel. `project` takes `op`: `create` (`args`: `name`, `goal?`, `where?`, `leadKey`; the folder is the lead chat's), `update` (`name`, `goal`, `where`, `archived`, `worker`), `remember` and `forget` (`line`: the words, or the rule's id), `remove`, and `task` (`task`, `what`: `reply`, `verify`, `move`, `go-on`, `stop`, `done`, `reopen`, `remove`; `arg?`). What the PC will not do comes back as `failed` with its own sentence.

`worker` is what new workers run with (`accountId`, `model`, `effort`, `mode`; empty: as the lead chat). One field changes and the others stay; another account empties `model` and `effort`. A project carries the name of its folder, never a path. The yes to working in the cloud without questions stays on the PC.

## The PC's settings (Dec 29, 2026)

`rows`: `{ id, section, label, type, value, options?, min?, max?, unit?, under? }`, `type` is `switch`, `choice`, `number` or `text`. The PC says which there are and in which words, so a new one needs no new phone app; a phone leaves out a type it does not know. They are listed in `server/mobile/settings.js`. Signing in, keys, pairing, invite links and the browsers' access are not among them.
