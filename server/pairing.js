// Trusting and removing phones at the computer, one way for both hosts (Dec 27, 2026; it stood in server/cli.js): the Linux server's command and the
// desktop's (server/mobile-cli.js). `me` is the command the person typed, for the words that say what to type next.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never');
const CHECK_HELP = 'The same six digits must show on the phone. If they do not, someone else may be pairing: say no.';

// After the code: wait for the phone, show its check code, and ask (Dec 18, 2026).
async function waitForPhone(auth, me, input = process.stdin) {
  const rl = require('readline').createInterface({ input, output: process.stdout });
  console.log(`Waiting for the phone... (Ctrl+C to stop; you can confirm later with: ${me} devices confirm <id>)`);
  try {
    for (const end = Date.now() + 10 * 60e3 + 5 * 60e3; Date.now() < end; await sleep(700)) {
      const p = auth.pending()[0]; if (!p) continue;
      console.log(`"${p.name}" is pairing. Check code: ${p.check}`); console.log(CHECK_HELP);
      const yes = await new Promise((r) => rl.question('Does the phone show the same code? [y/N] ', (a) => r(/^y/i.test(String(a).trim()))));
      if (yes && auth.confirm(p.id)) console.log(`Trusted ${p.name}. It can connect now.`);
      else { auth.remove(p.id); console.log(`Refused ${p.name}. It cannot connect.`); }
      return;
    }
    console.log(`No phone paired. Run ${me} pair for a new code.`);
  } finally { rl.close(); }
}

function devices(auth, args, me) {
  if (args[0] === 'remove') {
    const id = String(args[1] || ''); const d = auth.devices().find((x) => x.id === id) || auth.pending().find((x) => x.id === id);
    if (!d) { console.log(`No paired device ${id}.`); process.exitCode = 1; return; }
    auth.remove(id); console.log(`Removed ${d.name}. It needs a new pairing code to come back.`); return;
  }
  if (args[0] === 'confirm') {
    const id = String(args[1] || ''); const p = auth.pending().find((x) => x.id === id);
    if (!p) { console.log(`No phone is waiting with id ${id}. Run ${me} devices.`); process.exitCode = 1; return; }
    auth.confirm(id); console.log(`Trusted ${p.name}. It can connect now.`); return;
  }
  const waiting = auth.pending();
  for (const p of waiting) console.log(`${p.id}  ${p.name}  WAITING for you: check code ${p.check}  (the phone must show the same; then: devices confirm ${p.id}, or devices remove ${p.id})`);
  const list = auth.devices();
  if (!list.length && waiting.length) return;
  if (!list.length) { console.log(`No devices paired yet. Run ${me} pair.`); return; }
  for (const d of list) console.log(`${d.id}  ${d.name}  paired ${when(d.pairedAt)}, last used ${when(d.lastSeen)}`);
}

module.exports = { waitForPhone, devices, when };
