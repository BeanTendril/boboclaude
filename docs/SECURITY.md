# What we protect against

Tasmeer Multi runs on your own PC, as you. Claude Code, Codex and Gemini do the work, with the rights you give each chat (Ask, Edit, Full). This page says where the app itself has to be careful, so that a change neither opens a hole nor adds a wall nobody needs.

## Worth protecting
Your logins, API keys, chats and code, and what your accounts may do (a pull request, a message, a usage limit).

## Who could do harm, and what stops them
| From where | What could happen | What the app does |
|---|---|---|
| Text a model read somewhere (a web page, an issue, another chat, a cloud worker's answer) | It tells a chat to do something you did not ask for | Such text is passed on as quoted text, never as your words. A chat another chat started never has more rights than that chat, and your never-allow list applies to it |
| The same text on the screen | It runs as code in the window | Answers are drawn by `src/markdown.js`, which makes every tag itself; the page's policy forbids inline code; only `http(s)` links open, in your browser |
| A web page in your browser | It calls the app's local helper | The helper answers on 127.0.0.1 only, to a key made for one run, and refuses calls with an Origin or another Host |
| Another person on the phone server's machine or network | They read or steer your chats | Each phone is paired with a code and a check you confirm on the server; it signs in with its own key; it may call only the names listed in `server/rpc.js` |
| Anyone on the internet, once you switch on host mode for the phone app (off unless `mobile-host.json` says so) | They read or steer the chats on your PC | The gateway listens on 127.0.0.1, behind your own proxy; a phone is paired with a one-time code and six digits you confirm on the PC, proves its key at every connection and is cut off within a second once removed. It may call only what `server/mobile/index.js` lists, gets no login or key, and no path but one: when a tool asks to touch a file outside the chat's folder, the whole path, so that you see what you allow. It can read what changed in a chat's folder (never a login, a key or an `.env` file, and it cannot commit, push or discard), rename, pin and archive chats, and stop one helper agent. Since Dec 29, 2026 it also sets a chat's mode up to Bypass, runs projects, and changes the app's settings, the never-allow rules and what a guest may do among them: whoever holds an unlocked, paired phone can run anything on the PC, so remove a lost phone at once (Settings > Phone). It cannot name a file by its path (a list of files written into a message is only words), cannot leave the one Claude account you locked, and cannot sign in an account, read a key, pair a phone or invite a guest. Wrong codes and proofs lock out only the address they come from |
| Somebody you invited to a folder (docs/guests.md) | They read other chats, or make Claude do harm on your PC | A guest is no paired phone: one page and a few calls, for that folder's chats only, let in by you for as long as you chose and out at once when that is over or you remove them; they see the steps of those chats too (commands, paths); each call is checked against what you allow that guest (Permissions, nine switches, all on at first), and accounts' addresses are never sent. Not covered: with the terminal, a chat with full rights or the right to answer permission requests, a guest can have anything done on this PC, reading other chats included |
| The PC you joined (docs/guests.md) | It sends your window made-up chats to reach your PC | Its data is drawn as text under the window's content policy; on the Remote tab no file of yours is opened or shown, every call that is not on a short list is refused, and its chats have keys of their own, so nothing meant for it runs here (src/remote.js). Its key is in guests.json in your data folder and never goes to the window |
| Code in a project you downloaded | Its setup script runs | A project's setup script runs only after you said yes to exactly that script |
| A file a worker says it made | A click on it runs a program, or sends your Windows login to a server | A program or script is shown in its folder, never opened; a network path is not listed |
| Another account's login | A run uses the wrong one, or a key leaks | Each account has a settings folder of its own; keys go in by the environment only, are never shown again and never written to a log |

## Questions that are always yours
Claude Code's "Trust this folder?" and "Upload this repository?" (a project's cloud worker); once per project, whether its workers may run in the cloud, where nobody is asked before a command (not asked when its lead has full rights here anyway); a permission or a question in a chat you started; a push the app makes (the Changes panel, moving a worker to the cloud); a merge; deleting a chat. A worker with full rights may push its own branch and open a pull request, as any chat with full rights can.

## Not protected against
Someone who already works on your PC as you, a chat you gave full rights and told to do something harmful, and the services themselves (Anthropic, OpenAI, Google, GitHub), whose own rules apply to what your accounts send them.

## Updates (Dec 28, 2026)

An installed Windows app asks GitHub for the newest release of BeanTendril/boboclaude at start and every 3 hours, downloads it and checks it against the SHA-256 GitHub gives, and installs it only when you press **Update**. So whoever can publish a release there can change the app on your PC. The files are not code signed.

The phone app does the same for itself (Jan 1, 2027), so besides your PC it also talks to GitHub: each time it starts, then at most every 3 hours when you come back to it, now and then shortly after you leave it, and when you press **Check for updates**. The request carries nothing about you, the phone or the PC. A new version comes by itself on Wi-Fi; on mobile data it waits for your tap. Only https and GitHub's own addresses are used, also after a redirect. Before it installs, the file must have the size and the SHA-256 GitHub gives, be this app, have a higher version number and be signed with the same key as the app you have. So on the phone a stranger's release is not enough: they would need the signing key too. For this the app may ask Android to install apps, once you allow it in Android's settings. It uses that only for its own updates: an app file from a chat is still never opened. It installs when you press **Update**, or after you have been away from the app for about 10 minutes, if Android 12 or later lets it do that without a question.

## Phone notifications (Dec 27, 2026)

Off until the person puts the key of their own Firebase project at `<data folder>/fcm-key.json`. A notification carries the chat's name and a short line (a question, how a reply ended): **Google sees that text**. The key never goes to the phone, to git or into an export. A paired phone gets the project's app id and API key, which every app with Firebase carries (Dec 29, 2026).
