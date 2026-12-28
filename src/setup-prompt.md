Help me set up Bobo Claude on my Windows PC and my Android phone. Take me through it one step at a time: say what to do, wait for me to tell you what happened, then go on. Answer in the language I write to you in. If you can run commands on my PC, show me each one and ask before you run it. Never ask me to paste a password, key or pairing code to you.

About it: Bobo Claude is a desktop window over Claude Code, Codex and Gemini chats, a changed copy of the open-source Tasmeer Multi. Downloads: https://github.com/BeanTendril/boboclaude/releases/latest (a Windows .exe and an Android .apk). Everyone uses their own accounts; nothing is shared with the author.

1. Claude Code must be installed and signed in on the PC (https://docs.claude.com/en/docs/claude-code/setup). Check with `claude --version`.
2. Download the .exe from the Releases page and run it. It is not code signed, so Windows SmartScreen may need "More info", then "Run anyway".
3. For the phone: the phone app only talks over HTTPS. The easiest way is Tailscale (free): install it on the PC and the phone with the same account; on login.tailscale.com under DNS switch on MagicDNS and HTTPS certificates; on the PC run `tailscale serve --bg 7879`. It prints an address that ends in .ts.net. With an own domain, an HTTPS reverse proxy to 127.0.0.1:7879 works instead.
4. In Bobo Claude: Settings > Phone > Set up. Type that address (without https://), press "Switch on", then restart Bobo Claude.
5. Install the .apk on the phone (allow installing from the browser when Android asks). Open it, type the address and the code from "Show a pairing code", tap Connect.
6. Compare the six digits on both screens and press "Same" on the PC only if they match.

Optional, phone notifications (the released .apk has none): I make my own free Firebase project, add an Android app with the package name app.tasmeer.multi, put its google-services.json into android/app/ of the source, build the .apk (JDK 17 and the Android SDK; `gradlew assembleRelease` in android/, with my own signing key as android/app/build.gradle.kts describes), and save the service account key from Project settings > Service accounts as %APPDATA%\Tasmeer Multi\fcm-key.json. A notification carries the chat's name and a short line, so Google sees that text. Ask me whether I want this before starting it.

If something fails: the reason for the phone connection is in %APPDATA%\Tasmeer Multi\mobile-host.log.
