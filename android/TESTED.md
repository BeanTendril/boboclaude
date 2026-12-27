# What was checked, how, and what was not

Dec 27, 2026, on the app's code of commit `40fa32f` (after it only the check scripts and these pages changed), merged with the finished PC side (`c7aeda5`).

**No real phone has been used.** Everything on "a phone" below is a virtual device: Android 16 (API 36), 1080 x 2400, `tasmeer-test2`.

- **Unit**: `gradlew testDebugUnitTest`, 37 tests on the PC, no Android.
- **Mock**: `mock-host/e2e.cjs`, 27 tests in the debug app on the virtual device against the pretend PC. The names in brackets are the tests.
- **Real PC side**: `mock-host/gateway.cjs`, 21 steps by tapping and reading the screen, against `server/mobile` of this repository with a real hub, a fake Claude Code and made-up chats.
- **By hand**: a command or a look, no test that stays.

| What | How | Result |
|---|---|---|
| Build with the one documented command, from `clean` | by hand | passes; 33 unit tests, lint 0 errors and 27 warnings |
| Signed release APK: signature, install, start | by hand | v2 signature, `CN=Tasmeer Multi`, certificate `e98d68ac...6461`; installs, starts, no crash |
| The build shrunk by R8 works | `smoke.cjs`, mock | 4 of 4: pairs, lists, sends once, nothing of the chat in the log. It is the debug app shrunk the same way: the release itself refuses the mock's plain HTTP |
| Proof and the six digits as the PC makes them | unit, mock, real PC side | passes, with values made by `server/auth.js` |
| Wrong address, wrong code | mock (a1) | said in words |
| Pair, compare, confirm on the PC | mock (a2), real PC side | passes |
| The key is not readable in the app's files | mock (a2) | passes |
| Release refuses plain HTTP and a self-made certificate | by hand on Dec 26, on `791ddda`. Since then `Net.kt` changed: the certificate part is in the HTTPS run below, plain HTTP was not tried again | refused, no request got through |
| Chat list, search inside chats | mock (b1); the list also real PC side | passes |
| Open a chat, every kind of entry | mock (b2) | passes; steps, visuals and files are plain stand-ins |
| Older messages while scrolling up | mock (b3) | 130 of 130, none twice |
| A long chat opens at its end | real PC side | passes |
| Send, the answer word by word | mock (c1) | passes. On the real PC side the fake Claude answers at once, so there only the running step and the finished answer were seen |
| Line drops during an answer | mock (c2) | goes on, nothing twice |
| The PC's answer to a send is lost | mock (c3, f1), unit | sent once |
| Offline, write, come back | mock (c4), real PC side (PC program ended and started again) | goes out once |
| App killed right after sending | mock (k1, k2) | sent once |
| Dead line noticed when the app comes to the front | mock (g2) | passes |
| `uncertain`, refused, sent again | mock (d1-d3, f3), unit | asks; "again" is a new message with its files uploaded again |
| Words of a message with a file from the PC (`bad-request`) | mock (d4) | reason shown, "Take back" puts the text into the box |
| Stop | mock (e1), real PC side, also in the middle of a step | passes |
| Waiting message, take back | mock (e1), real PC side | passes, but see "Open" 1 |
| Message sent into a running answer | mock (e1), real PC side | stays on the screen until Claude has read it |
| Permission allowed from the phone | mock (e2), real PC side | passes |
| Question from Claude | real PC side | shown; answering it on the phone is not built yet, it says to answer on the PC |
| Attachment | mock (g1, 300 kB byte for byte), real PC side (through Android's file picker) | arrives whole |
| Account and model of a chat | mock (e3) | passes |
| New chat: folder, account, model | mock (f1), real PC side | starts in that folder, on that account and model |
| One locked Claude account (`not-allowed`) | mock (e4, f2), real PC side | the PC's sentence is shown, the picker stays on the real account, the text is kept |
| Switch line, also `preferred` | mock (b2) | passes |
| 5-hour and weekly limits with reset | real PC side, pictures | passes |
| Device removed on the PC; Forget this PC | mock (z1, z2); removal also real PC side | the phone is out at once, everything of the PC is deleted from it |
| Light, dark, 200% text, Hungarian, landscape | 50 pictures; the changed screens looked at today, all of them on Dec 26 | no cut or overlapping text seen |

## HTTPS and WSS (Dec 27, 2026)

`node gateway.cjs --https` ([README.md](README.md)): debug app on a virtual device, HTTPS and WSS, the shipped Caddyfile in Caddy 2.11.9, the real gateway and hub, a fake Claude Code. **27 of 27 steps passed**:

- everything of the run without `--https` (21 steps, also passed): pairing with the six digits, list, chat, sending, permission allowed and refused, stop, a message into a running answer, a file from the phone, a visual, a file down to the phone, new chat, limits, account lock, removed device;
- the proxy gone in the middle of an answer and back: the answer came, the waiting message went out once;
- the PC app ended behind a running proxy (502) and started again;
- refused with the certificate sentence, and no request got through: unknown authority, expired, another name, wrong host name;
- the release build refuses the authority the debug build accepts.

Found and repaired (`NetTest`): a 502 was told as "something else answers", a handshake cut off as "the certificate is not valid", and a file could wait a minute on a dead kept connection.

The gateway's own tests crash Node's file watching when the Temp path is a short one (`NAME~1`); with the long path 111 of 116 pass and 5 are skipped.

## Not checked

- **A real phone**, and any Android version but 16. The app says it runs from Android 9 (API 28) on.
- A certificate from a public authority: the HTTPS run uses a throwaway one, on one PC, over `adb reverse`. No router, no real domain, no certificate renewal.
- Over HTTPS: live text word by word (the fake Claude Code answers at once), the packaged PC app in host mode, and `tasmeer-host.ps1` start, stop and status.
- Mobile data, a change from Wi-Fi to mobile data, and the battery's sleep.
- Android's photo picker (the file picker was used), and files near the 25 MB limit.
- TalkBack was not listened to; labels are set, and the tests find the buttons by them.
- Real Claude, GPT and Gemini chats: only the fake Claude Code.
- An update over an installed older release.
- These tests do not run on GitHub: `.github/` was outside this task.

## Open

1. The PC sends no `queue` event when a message goes into a running answer (`sent-in`), though the contract counts it as waiting. The app shows the message, but "Take back" appears only when the
   chat is opened again. The PC side has to send the event; the app is ready for it.
2. On Android 16 the keyboard sometimes keeps the Back key after it has closed (`Back callback invoked on a hidden IME` in the log; seen 3 times, only in long runs). It is the system's fault and Back then does nothing
   in a sheet. Every sheet has a Close button because of it.
3. Steps, plans, questions, visuals, artifacts and previews are stand-ins, see the seam in [README.md](README.md).
