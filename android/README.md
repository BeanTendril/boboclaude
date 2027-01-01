# Tasmeer Multi for Android

The phone client of Tasmeer Multi on your Windows PC: the same local chats, opened and continued from the phone. The chats, the runs and the
accounts stay on the PC. What the two say to each other is in [docs/mobile-protocol.md](../docs/mobile-protocol.md), the look in
[DESIGN.md](../DESIGN.md).

Kotlin and Jetpack Compose, application id `app.tasmeer.multi`, Android 9 (API 28) and later. Texts in English and Hungarian.

## Build

You need a JDK 17 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `local.properties`) with the platform `android-37.0`.
Everything else, with its pinned version, is in `gradle/libs.versions.toml`.

```
powershell -ExecutionPolicy Bypass -File make-key.ps1      once: the key for the release APK
gradlew.bat assembleDebug assembleRelease testDebugUnitTest lintDebug
```

| | |
|---|---|
| Release APK | `app/build/outputs/apk/release/app-release.apk` - this one goes on the phone |
| Debug APK | `app/build/outputs/apk/debug/app-debug.apk` - may also talk plain HTTP to 127.0.0.1 and 10.0.2.2, for the mock host |

**The key** is in `%USERPROFILE%\.tasmeer-android\` (`release.jks` and `signing.properties` with its password), never in the repo. Keep a copy of that
folder: a phone takes an update only when it is signed with the same key. Without a key `assembleRelease` stops and says what is missing.
`android/signing.properties`, which git ignores, is used first when it exists. For an update, raise `versionCode` in `app/build.gradle.kts`: phones refuse a release whose `versionCode` is not higher.

## How it is built

| Package | What |
|---|---|
| `core/` | no Android in it, tested on the PC: the contract's data (`Model`), pairing and proof (`Proof`), the connection (`Link`), putting events together (`Merge`), sending once (`Outbox`), answering once (`Answers`) |
| `data/` | `Repo` owns everything the screens show, on one thread; `Net` is HTTPS and WSS; `Vault` closes the key with the Android Keystore; `Disk` is the app's few files |
| `ui/` | the screens, `Theme` (the tokens of DESIGN.md), `Parts` (seat token, buttons, limits), `Markdown` |
| `ui/items/ItemViews.kt` | **the registry:** which entry is drawn by what |

- **Sending once.** A message is on the phone's storage, with its `clientId`, before it leaves, and stays there until the PC gives a `SendResult`. After a
  lost connection or a killed app the same `clientId` goes out again, and the PC starts nothing twice. `uncertain` asks the person. A message
  older than six days is never sent again by itself, because the PC forgets a `clientId` after seven.
- **Connection.** Only while the app is in front, and for a minute after. After each `ready` one `sync` replaces the whole picture; what comes while it is under way is applied after it.
- **Updates** (Jan 1, 2027). Release builds only. `core/Update.kt` picks `BoboClaude-<version>-android.apk` from the newest GitHub release by the version in the file's name, `data/Updater.kt` downloads, checks and
  hands it to Android's `PackageInstaller`, `ui/UpdateStrip.kt` shows it. What is checked: `docs/SECURITY.md`, "Updates".
- **On the phone's storage:** the address, the closed key, unsent messages with their files, and drafts, all in the folder Android does not back up. Files opened from a chat
  are in the cache. Chats are never stored. Nothing is logged.

## Files, drawings and pages

- **Charts and flow charts** (`ui/visual/`) are drawn with Compose from the checked `tmviz` data; `Tmviz.kt` reads it once more and says no to what breaks a rule. A series is told apart by colour,
  by the shape of its marks and by its line; every value is also in a list, for TalkBack and for whoever wants the numbers. "Ask about this" only fills the message box.
- **An HTML file** opens in `PageActivity`, in the process `:page`. The manifest takes the network away from that process (`<deny-permission>`, Android 11 and later); inside it `LockedWeb` answers
  only for the one page, refuses every other load, link, form and window, and puts a policy on the page. No storage, no files, no bridge. The process ends with the screen.
  On Android 9 and 10 a process cannot lose the network, so there a page is not shown; it can still be opened with another app or saved.
- **An SVG** is drawn to a picture in the process `:drawing`, which has no network either: no script, nothing from outside.
- **Files** come by ticket, one download for each file however often it is asked for, with progress and cancel, up to 50 MB, and stay in the cache folder `files/` (200 MB, the oldest go first).
  The folder is emptied when the PC is forgotten or takes this phone out. Another app gets one file, to read, through the `FileProvider`; an installer is never offered for opening.

## The seam: where steps, visuals and artifacts go

What the chat calls, and where each kind of entry is drawn. The activity part (`ui/activity/`, next section) and visuals, artifacts and previews are built. New files beside them are free to use.

| File | Function | Called for |
|---|---|---|
| `ui/activity/Steps.kt` | `StepRowView(row, folds, toggled)` | one line of a group of steps, from `stepRows()`; `StepsEntry(steps, actions)` in `Activity.kt` is the same outside of a chat's list |
| `ui/activity/Activity.kt` | `PlanEntry(item, actions)`, `QuestionEntry(item, actions)`, `SwitchEntry(item)` | a plan, a question or an account switch in the history |
| | `LiveEntry(live, account, actions)` | the line of the running answer; its words and steps are drawn above it |
| `ui/activity/Asks.kt` | `AskEntry(ask, actions)`, `ClosedEntry(closed, why)` | the answer waits: permission, question or plan; the line in place of a card that closed by itself |
| `ui/activity/Activity.kt` | `BackgroundEntry(tasks, actions)` | background work of the chat |
| `ui/visual/Visual.kt` | `VisualEntry(item, actions)` | a visual; `item.visual` is the `tmviz` JSON as it came, or null |
| | `FilesEntry(item, actions)`, `FileRefs(files, actions)` | files a chat showed; files at a message of the person |
| `ui/artifacts/Artifacts.kt` | `ArtifactsScreen(repo, chat, openChat, onBack)` | the files of one chat, or of all when `chat` is null; each one leads back to its chat |
| `preview/Preview.kt` | `Preview.show(context, ref, file, key, summary)` | a tapped file, already in the app's cache: opens the right screen for its kind |

**What an entry may do** is `ItemActions` in `ui/items/ItemViews.kt`, and nothing else: `answer(askId, allow, answers, message)` with `sent` (what became of the answers), `file(ref)` (loads into the cache; throws `CallError` or
`NoAnswer`), `open(ref)`, `suggest(text)` (into the message box, never sent), `stop()`, `loading` (how much of each file is here) and `cancel(ref)`.

Good to know:
- An entry is a row of a lazy list: what should outlive scrolling away goes into `rememberSaveable(item.id)`. In the list everything takes its own height; nothing inside may scroll up and down without a fixed height.
- `answers` of an `Ask` is an object from the question's text to the picked label, or to a list of labels. `QuestionItem.answers` is an object from the question's text to the answer's text; it is kept as raw JSON, so another shape breaks nothing.
- Colours, type and parts come from `tm`, `Type`, `Icons` and `Parts.kt`. Texts go into `values` and `values-hu`; lint stops the build when one is missing.
- The processes `:page` and `:drawing` get their own `App` object. `App.repo` is made on first use: do not touch it there.
- What the PC puts in: `docs/mobile-protocol.md`, section 4, and for visuals `docs/visuals.md` with its examples in `test/fixtures/tmviz/`. `item.visual` is the checked copy: titles
  and labels are always there, a time is milliseconds since 1970 in UTC. A file with `missing: true` cannot be opened; its name and summary still are to be shown.
- A step's `state` is `running`, `ok`, `error`, `interrupted` or `unknown`; `unknown` means nobody can tell, so do not draw it as done. A question's is `open`, `answered`, `skipped` or `unknown`.
- Who owns what: steps, plans, questions, the live line, asks and background work are `ui/activity/`; visuals and files are `ui/visual/`, the artifact list `ui/artifacts/`, an opened file `preview/`.
  The two parts share only `ItemViews.kt`, the texts and the mock's data; neither needs a change in `core/` or `data/`.
- `mock-host/activity.cjs` moves a chat on one event at a time, for tests: `POST /act?do=chats`, then `start`, `end`, `ask`, `pc-answers`, `task`, `stream` and the others there.
- `mock-host/data.cjs` has a chat with one of each kind of entry, "Every kind of entry in one chat". Add your cases there.

## Steps, cards and background work

`ui/activity/Trail.kt` holds the rules without any drawing, tested on the PC in `ActivityTest`:

- **A step is there once.** The live picture drops a step the moment it ends and the history brings it a little later: `Trail` keeps it in between, as it was. A plan, a question or a shown file is not
  shown as a step too, and an open plan or question of the history is not shown beside its card.
- **Groups.** Steps that follow each other are one group. It starts folded and opens or folds only by a tap; each of its lines is a line of the chat's list, so hundreds of them cost only what is in sight.
- **States** differ by shape and by a word, not only by colour. `unknown` is a question mark, never "done".
- **A permission** can be allowed only when all of it is on the phone (`Ask.whole`) and its beginning and its end were on the screen. `Ask.full` holds everything the tool is given; a PC that does not send it cuts the command at 200
  characters without a word, so a `detail` of that length can be denied on the phone and allowed only on the PC. The same when `missing` counts something. A shorter `detail` can be allowed, and the card says that it may be shortened.
  A long one scrolls in a box of its own height and opens on the full screen. The buttons of every card take no press for the first 0.7 s, so that a tap meant for something else allows nothing.
- **A card that closes by itself** leaves a line. "Answered on the PC or another phone" only while the same reply still runs and this phone gave no answer; else "No longer waits for an answer".
- **The place of what is read** (`Place`): while the person is further up, the list hangs on the lowest line in sight that does not grow. The words of an answer keep their line when they become an entry. After a break
  the pages read before stay (`Merge.page`).

## Try it without a PC

`mock-host/` is a pretend PC with made-up chats. Pairing and proof in it are the PC's real `server/auth.js`. It streams slowly, drops connections, loses answers and removes the phone.

```
cd mock-host
npm ci
powershell -ExecutionPolicy Bypass -File emulator.ps1 start       the virtual device "tasmeer-test2" on port 5586, without a window
node e2e.cjs                                                      all tests on it, about two minutes; it empties the app there; needs gradlew assembleDebug assembleDebugAndroidTest first
node e2e.cjs a2 c3 k1 k2                                          only some; a2 pairs an empty app
node e2e.cjs a2 --shots                                           pictures of every main screen into mock-host/shots/
powershell -ExecutionPolicy Bypass -File emulator.ps1 stop
```

`emulator.ps1 start` makes the virtual device the first time, from the system image `system-images/android-36/default/x86_64` of the Android SDK. The scripts install and empty the app, so they
stop when anything but `tasmeer-test2` answers on that port. Do not use Gradle's `connectedDebugAndroidTest`: it runs on every connected device, a real phone too, and removes the app from it at the end.

The release is shrunk by R8, which the tests above do not see: `gradlew assembleDebug -Ptm.minify`, then `node smoke.cjs` drives such a build from outside.

Against the PC's real gateway: `node gateway.cjs [folder of a copy of this repository that has server/mobile]`, with the debug APK. It makes a PC up in the Temp folder with the fake Claude Code of the PC's own tests: no real chat or account is touched. It takes about four minutes. `node gateway-files.cjs` does the same for visuals, pictures, files and the way back from an artifact to its chat.

The same over HTTPS and WSS, through the shipped `deploy/windows/Caddyfile` in a real Caddy, with certificates the phone must refuse and the release build at the end:
`$env:TM_PHONE = 'tasmeer-test7:5590'; .\emulator.ps1 start; ..\gradlew -p .. assembleDebug assembleRelease; node gateway.cjs --https`, then `.\emulator.ps1 stop`.
It needs Caddy (`CADDY`, or `C:\Program Files\Caddy\caddy.exe`), openssl (Git for Windows has it; `OPENSSL`), the release key, and free ports 18443 and 17879 on this PC. It changes nothing on this PC:
the name, the port 443 and the throwaway authority live on the test phone.

What was checked how, and what was not: [TESTED.md](TESTED.md).

Two people or programs at once: `$env:TM_PHONE = 'tasmeer-test3:5588'` and `$env:TM_MOCK_PORT = '7911'` give the scripts a virtual device and a port of their own. Three of them run the tests in parts, side by side:
`e2e.cjs a2 m0`, `e2e.cjs a2 m1` and `e2e.cjs a b c d e f g k z`. `--shots=dark,large` takes only these pictures.

By hand: `node mock-host.cjs`, `adb -s emulator-5586 reverse tcp:7899 tcp:7899`, the address `http://127.0.0.1:7899` in the debug app, and a code from `curl -X POST http://127.0.0.1:7900/pair`;
`/confirm` confirms it. The other switches are at the top of `mock-host.cjs`.
