# Working together on one PC

Invite somebody to one folder of your PC. You both see the same chats and the same to-do list, and everything runs on your PC (the host). The guest's page only relays, like your phone does. To be the guest on their PC, they invite you: nothing runs on yours.

## Set it up (the host)
1. Give the PC an address: **Settings > Phone... > Set up** (guests use the same address, under `/m/g/`).
2. In **Settings > Work together...** choose the folder and press **Copy an invite link**. A link works once, for a day.
3. When they open it and type a name, press **Let in**.

The guest opens the link in any browser, or in Bobo Claude under **Work together... > Join somebody else**.

## What a guest can do
- See every chat in that folder (old ones too), as words: what a step read or ran is only counted.
- Write in those chats. It goes as if you wrote it from your phone: on the chat's account, in its mode, and into the reply that runs. Their name stands on it.
- Add, tick and remove to-dos, and run the ticked ones.

## What a guest cannot do
- Open another folder's chats, your settings, accounts or paired phones.
- Answer Claude's questions and permission requests: those come to you.

**Invite only people you trust.** In a chat with Bypass permissions Claude does what a guest asks without asking you: any command on your PC, and reading your other chats and files. Switch the chat to Ask or Edit if you want to be asked.

A guest's messages use up the limits of the chat's account. The terms of Claude and ChatGPT plans do not let you make your account available to others; whether to do so is your decision. Setting the chat to an API key account avoids it.

## Behind your own proxy
Send `/m/` to the app as for the phone (docs/android-host.md), with WebSocket upgrade. Do not cache it.
