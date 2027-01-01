# Working together on one PC

Invite somebody to one folder of your PC. You both see the same chats and the same to-do list, and everything runs on your PC (the host). The guest's side only relays, like your phone does. To be the guest on their PC, they invite you: nothing runs on yours.

## Set it up (the host)
1. Give the PC an address: **Settings > Phone... > Set up** (guests use the same address, under `/m/g/`).
2. In **Settings > Work together...** choose the folder and how long they may come in (1 hour to 30 days, or no end), and press **Copy an invite link**. A link works once, for a day.
3. When they open it and type a name, press **Let in**: their time starts then. You can change it at any time in the same place; the new time counts from that moment. When it is over they are out at once, and stay in the list so you can give them more. The folder of a guest can be changed there too: the old one is closed to them at once.

The guest joins in Bobo Claude under **Work together... > Join somebody else** (link and name), or opens the link in any browser.

## Local and Remote
Once you joined somebody, two tabs stand at the top left: **Local** is your own PC, **Remote** is theirs (with several PCs, each has a tab with its project's name). It is the same window; only the chats change. Your theme and settings stay yours, the accounts, models and limits shown are the host's, and your own chats go on working behind it. What is about a chat but not listed below does not work on Remote, and never reaches a chat of the wrong PC.

## What a guest can do
Everything below is on for everybody you let in. Under **Work together... > Permissions** beside a name you switch single things off (or on again); it holds from their next click. Reading the shared chats is the one thing that is always there.

- See every chat in that folder (old ones too). In Bobo Claude they see it as you do, with the steps: commands, file names and paths. The browser page shows words and only counts the steps.
- Write in those chats. It goes as if you wrote it from your phone: on the chat's account, in its mode, and into the reply that runs. Their name stands on it.
- See the workers' chats under the chat that leads them, and the pictures a chat shows (10 MB each at most). Other files a chat shows stay on your PC.
- Send files with a message (10 MB each, up to 20).
- Answer Claude's questions, plans and permission requests. Whoever answers first, you or the guest, decides.
- Stop a reply, and start a new chat in the folder: it begins with the account, model and mode of the newest chat there (in an empty folder it asks before each action).
- Lead projects: the Tasks panel of the folder's projects, writing to workers, new projects in the folder, and what new workers run with.
- See the host's accounts by name (never by e-mail address) with their limits and models, and pick the account, model, effort and mode of a chat, up to Bypass permissions. With **Give more permissions** off, only a stricter mode.
- Use the terminal of a chat, its Changes panel (commit, push, pull request, review comments) and Rewind.
- Rename, archive, fork and delete chats. An archived chat only you can bring back.
- Pin chats for themselves: the host's list does not change.
- Add, change, tick and remove to-dos, let Claude write their prompts (on your account), and run the ticked ones.
- To-dos that a run finished leave the list by themselves, for both of you; the rest stay.

## What a guest cannot do
- Open another folder's chats, your settings or paired phones.
- Change a chat's folder, switch accounts on or off, sign in, or use limit resets.
- Use side chats, schedules and recipes, search in the text of the chats, or open files of your PC in their own apps.
- In a browser instead of Bobo Claude: anything but reading, writing and the to-do list.

**Invite only people you trust.** With everything on, a guest can run any command on your PC, by the terminal or by a chat with Bypass permissions, and so reach your other chats and files too. The shared folder is what they see, not a wall. To be asked before each command, switch off **Use the terminal**, **Give more permissions** and **Answer questions, plans and permission requests**, and set the folder's chats to Ask.

A guest's messages use up the limits of the chat's account. The terms of Claude and ChatGPT plans do not let you make your account available to others; whether to do so is your decision. Setting the chat to an API key account avoids it.

Both PCs need version 1.4.7 or newer for the Remote tab, 1.4.8 for the host's accounts and models in it, 1.4.9 for everything else above.

## Behind your own proxy
Send `/m/` to the app as for the phone (docs/android-host.md), with WebSocket upgrade. Do not cache it.
