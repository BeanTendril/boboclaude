# Working together on one PC

Invite somebody to one folder of your PC. You both see the same chats and the same to-do list, and everything runs on your PC (the host). The guest's side only relays, like your phone does. To be the guest on their PC, they invite you: nothing runs on yours.

## Set it up (the host)
1. Give the PC an address: **Settings > Phone... > Set up** (guests use the same address, under `/m/g/`).
2. In **Settings > Work together...** choose the folder and how long they may come in (1 hour to 30 days, or no end), and press **Copy an invite link**. A link works once, for a day.
3. When they open it and type a name, press **Let in**: their time starts then. You can change it at any time in the same place; the new time counts from that moment. When it is over they are out at once, and stay in the list so you can give them more.

The guest joins in Bobo Claude under **Work together... > Join somebody else** (link and name), or opens the link in any browser.

## Local and Remote
Once you joined somebody, two tabs stand at the top left: **Local** is your own PC, **Remote** is theirs (with several PCs, each has a tab with its project's name). It is the same window; only the chats change. Your theme, settings and accounts stay yours, and your own chats go on working behind it. What is about a chat but not listed below (files, terminal, changes, renaming, side chats) does not work on Remote, and never reaches a chat of the wrong PC.

## What a guest can do
- See every chat in that folder (old ones too). In Bobo Claude they see it as you do, with the steps: commands, file names and paths. The browser page shows words and only counts the steps.
- Write in those chats. It goes as if you wrote it from your phone: on the chat's account, in its mode, and into the reply that runs. Their name stands on it.
- Stop a reply, and start a new chat in the folder: it runs with the account, model and mode of the newest chat there (in an empty folder it asks before each action).
- Add, change, tick and remove to-dos, and run the ticked ones.

## What a guest cannot do
- Open another folder's chats, your settings, accounts or paired phones.
- Answer Claude's questions and permission requests: those come to you.
- Change a chat's account, model or mode, or see which account it is.
- Send files yet.

**Invite only people you trust.** In a chat with Bypass permissions Claude does what a guest asks without asking you: any command on your PC, and reading your other chats and files. Switch the chat to Ask or Edit if you want to be asked.

A guest's messages use up the limits of the chat's account. The terms of Claude and ChatGPT plans do not let you make your account available to others; whether to do so is your decision. Setting the chat to an API key account avoids it.

Both PCs need version 1.4.7 or newer for the Remote tab.

## Behind your own proxy
Send `/m/` to the app as for the phone (docs/android-host.md), with WebSocket upgrade. Do not cache it.
