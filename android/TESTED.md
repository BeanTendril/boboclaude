# What was checked, how, and what was not

Dec 27, 2026, on the app's code of commit `40fa32f`, merged with the finished PC side (`c7aeda5`). Steps, cards and background work came after it on the same day: the rows marked **new**, the unit tests, the mock tests
(old and new ones), the real PC side, R8 and the pictures were run on that newer code. The rows "by hand" were not run again, except the build.

The to-do box, the memory line and the clock on the live line came later that day: unit, mock, R8, pictures and the real PC side were run again. The real PC side steps do not look at those three. In the first of these mock runs `m11` failed once while it opened its chat; alone (3 times) and in the whole suite (twice) it passed after that, and the cause is not known.
## Visuals, files and the preview (Dec 27, 2026)

The app's code as in commit `2256bc5`, on the virtual device `emulator-5586`. The tables below this section are from before this work: where they say stand-ins for visuals, files, artifacts and previews, those are built now.

| What | How | Result |
|---|---|---|
| Debug and release APK | `gradlew assembleDebug assembleRelease` | builds |
| Visuals, files and artifacts against the real PC side | `gateway-files.cjs` | 10 of 10, on the build before the "Loading" change to pages |
| Chat, preview attacks, visual screens | `e2e.cjs` | every test passed at least once, but never all of them in one run |
| The same chat driven by tapping | `smoke.cjs`, debug build, not shrunk | 6 of 6 |
| Light, dark, large letters, Hungarian, landscape | `e2e.cjs --shots` | 172 pictures taken, **not looked at** |

**A page that stayed blank** was not stuck: each page gets a new process, and the whole screen waited until it and its WebView had started (seconds on the virtual device). Now the bar and "Loading..." come first.
In about 10 openings the page showed every time.

**Not run:** unit tests, lint (the last full run had failed on one lint error, fixed since and not run again), the shrunk build, `gateway.cjs`, a real phone.
**Not verified:** the change to the test `v4_picturesAndPreviews`, which failed when run alone: it scrolled past the SVG and so cancelled its drawing.

## Earlier: the chat client

**No real phone has been used.** Everything on "a phone" below is a virtual device: Android 16 (API 36), 1080 x 2400, `tasmeer-test2`.

**No real phone has been used.** Everything on "a phone" below is a virtual device: Android 16 (API 36), 1080 x 2400.

- **Unit**: `gradlew testDebugUnitTest`, 64 tests on the PC, no Android.
- **Mock**: `mock-host/e2e.cjs`, 51 tests (24 of them `m...`) in the debug app on the virtual device against the pretend PC. The names in brackets are the tests.
- **Real PC side**: `mock-host/gateway.cjs`, 20 steps by tapping and reading the screen, against `server/mobile` of this repository with a real hub, a fake Claude Code and made-up chats.
- **Unit**: `gradlew testDebugUnitTest`, 37 tests on the PC, no Android.
- **Mock**: `mock-host/e2e.cjs`, 27 tests in the debug app on the virtual device against the pretend PC. The names in brackets are the tests.
- **Real PC side**: `mock-host/gateway.cjs`, 21 steps by tapping and reading the screen, against `server/mobile` of this repository with a real hub, a fake Claude Code and made-up chats.
- **By hand**: a command or a look, no test that stays.

| What | How | Result |
|---|---|---|
| Build with the one documented command | by hand; from `clean` only on the older code | passes; 64 unit tests, lint 0 errors and 37 warnings |
| Signed release APK: signature, install, start | by hand | v2 signature, `CN=Tasmeer Multi`, certificate `e98d68ac...6461`; installs, starts, no crash |
| The build shrunk by R8 works | `smoke.cjs`, mock | 5 of 5: pairs, lists, sends once, reads a permission whole and answers it once, nothing of the chat in the log. It is the debug app shrunk the same way: the release itself refuses the mock's plain HTTP |
| Proof and the six digits as the PC makes them | unit, mock, real PC side | passes, with values made by `server/auth.js` |
| Wrong address, wrong code | mock (a1) | said in words |
| Pair, compare, confirm on the PC | mock (a2), real PC side | passes |
| The key is not readable in the app's files | mock (a2) | passes |
| Release refuses plain HTTP and a self-made certificate | by hand on Dec 26, on `791ddda`. Since then `Net.kt` changed: the certificate part is in the HTTPS run below, plain HTTP was not tried again | refused, no request got through |
| Chat list, search inside chats | mock (b1); the list also real PC side | passes |
| Open a chat, every kind of entry | mock (b2) | passes; visuals and files are plain stand-ins |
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
| **new** Steps in groups that fold, one tap to detail, output and exit code; every state with its own sign and word | mock (m01, m02), unit, pictures | passes |
| **new** The line at the answer says what goes on, by the kind of step; "Working" when nothing exact is known | mock (m03), unit | passes, English and Hungarian |
| **new** A step from its beginning to its place in the history, also over a break | mock (m04), unit | there once, in one place |
| **new** Permission: allowed, denied with a reason, a long command read to its end, a cut one refused | mock (m05-m07), unit | passes |
| **new** Held sideways the command has to come into sight before "Allow" works | mock (m20) | passes; before the fix it could be allowed unseen |
| **new** A long command on the full screen; what gets replaced or lies outside the folder stands out; an older PC's short form is called that | mock (m07, m22), pictures | passes |
| **new** A permission with `full` from the PC side that sends it (branch `tm/windows-host-and-mobile-6d5556`) | real PC side of that branch; its own output for an edit, a replaced file and 61 000 characters compared with the app's reader | shown whole, allowed |
| **new** A tap in the first moment of a card | mock (m21) | allows and denies nothing |
| **new** Question with one or several choices or own words; plan approved or sent back | mock (m08, m09), unit | passes |
| **new** Answered on the PC meanwhile; a double tap; an answer that got lost | mock (m10-m12), unit | closes and says so; answered once; can be given again |
| **new** Background work and the reply after it, also over a break | mock (m13) | passes |
| **new** Account switch: from, to, why, what became of the broken-off step | mock (m14), pictures | passes |
| **new** 600 steps, an answer coming in five times a second while reading further up | mock (m15-m18) | what is read moves by at most 1 px; no measurement of dropped frames |
| **new** Older pages that come at once fill the screen | mock (m19) | passes. It also passed before the change made for it, so the fault it is meant for was never seen |
| Question from Claude | real PC side | shown, and answered from the phone |
| Attachment | mock (g1, 300 kB byte for byte), real PC side (through Android's file picker) | arrives whole |
| Account and model of a chat | mock (e3) | passes |
| New chat: folder, account, model | mock (f1), real PC side | starts in that folder, on that account and model |
| One locked Claude account (`not-allowed`) | mock (e4, f2), real PC side | the PC's sentence is shown, the picker stays on the real account, the text is kept |
| Switch line, also `preferred` | mock (b2) | passes |
| 5-hour and weekly limits with reset | real PC side, pictures | passes |
| Device removed on the PC; Forget this PC | mock (z1, z2); removal also real PC side | the phone is out at once, everything of the PC is deleted from it |
| Light, dark, 200% text, Hungarian, landscape | 142 pictures, every one looked at: 92 of steps and cards, 50 of the other screens | no cut or overlapping text seen. An earlier set was worthless: Android's own "isn't responding" box lay over all of it. The script now closes that box and fails when one is there |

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

- **Against the real PC side:** plans, a denied permission, and background work. They ran only against the mock host.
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
3. The PC side of this branch cuts what a permission shows at 200 characters. The app cannot show the rest, so such a command can only be allowed on the PC. The PC side that sends everything (`full`, `missing`) is built
   on another branch; the app reads it already.
4. Visuals, artifacts and previews are stand-ins, see the seam in [README.md](README.md).
