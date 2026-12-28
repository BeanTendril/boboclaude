# Working together on one PC

Invite somebody to one folder of your PC. You both see the same chats and the same to-do list, and everything runs on your PC (the host). To be the guest on their PC, they invite you: nothing runs on yours.

## Set it up (the host)
1. Give the PC an address: **Settings > Phone... > Set up** (guests use the same address, under `/m/g/`).
2. Add an Anthropic API key account under **Accounts**, then choose it in **Settings > Work together...** and set a monthly limit. Without one, guests can read and use the to-do list only.
3. Choose the folder and press **Copy an invite link**. A link works once, for a day.
4. When they open it and type a name, press **Let in**.

The guest opens the link in any browser, or in Bobo Claude under **Work together... > Join somebody else**.

## What a guest can do
- See every chat in that folder (old ones too), as words: what a step read or ran is only counted.
- Write in those chats. The message waits until the reply that runs has ended, then runs on the key account.
- Add, tick and remove to-dos.

## What a guest cannot do
- See another folder's chats, your accounts, notes, browsers, connectors or paired phones.
- Answer a permission question: Claude asks you. A guest's message never runs in Full mode, and your own allow rules do not count for it.
- Run on your Claude or ChatGPT plan.

**Still, invite only people you trust.** Claude may read and change the files of that folder for them without asking you, and a file they had changed may run later when you run the project.

The monthly limit counts what Claude Code estimates. A reply you stop may not be counted, so set a spending limit at Anthropic too.

## Behind your own proxy
Send `/m/` to the app as for the phone (docs/android-host.md), with WebSocket upgrade. Do not cache it.
