// The app's own settings on the phone (Dec 29, 2026): the PC says which there are, with their words, so a new one needs no new phone app.
// Each entry holds its own way to change; there is no other. What gives somebody access (signing in, keys, pairing, links, browsers) stays on the PC.
const { CallError, bad } = require('./errors'); const { RIGHTS } = require('../../src/guests'); const { RANGE } = require('../../src/autoswitch');
const TEXT_MAX = 100000;

function createSettings({ client }) {
  function entries() {
    const s = client.settings(); const app = client.app; const un = app('unattended'); const list = [];
    const add = (section, id, label, type, value, put, more) => { if (value !== null && value !== undefined) list.push({ row: { id, section, label, type, value, ...more }, put }); };
    const org = (kind) => (on) => app('organise', { kind, on });
    add('This PC', 'keep-awake', 'Keep this PC awake while chats work', 'switch', s.awake, org('keep-awake')); add('This PC', 'auto-cli', 'Update Claude Code and Codex by itself', 'switch', s.cli, org('auto-cli'));
    add('This PC', 'checkpoints', 'Checkpoints', 'choice', s.checkpoints.find((x) => x.on).id, (v) => app('checkpoint-mode', v), { options: s.checkpoints.map(({ id, label }) => ({ id, label })) });
    add('Chat list on the PC', 'compact-list', 'Compact list', 'switch', s.compactList, org('compact-list')); add('Chat list on the PC', 'folder-names', 'Folder names', 'switch', s.folderNames, org('folder-names'));
    add('Near a limit', 'auto-switch', 'Move a chat to another account', 'switch', s.autoSwitch, (on) => app('auto-switch', { on }));
    for (const a of s.plans) {
      const rule = (k) => (v) => app('auto-switch', { account: a.id, rule: { [k]: v } }); const pct = (k) => ({ min: RANGE[k][0], max: RANGE[k][1], unit: '%' });
      add('Near a limit', `rule:${a.id}:fiveHour`, `${a.label}: at this much of the 5-hour limit left`, 'number', a.rule.fiveHour, rule('fiveHour'), pct('fiveHour')); add('Near a limit', `rule:${a.id}:weekly`, `${a.label}: at this much of the weekly limit left`, 'number', a.rule.weekly, rule('weekly'), pct('weekly'));
      const to = s.plans.filter((x) => x.engine === a.engine && x.id !== a.id).map(({ id, label }) => ({ id, label })); if (to.length) add('Near a limit', `rule:${a.id}:to`, `${a.label}: moves to`, 'choice', to.some((x) => x.id === a.rule.to) ? a.rule.to : 'any', rule('to'), { options: [{ id: 'any', label: 'The one with most room' }, ...to] });
    }
    add('Unattended runs', 'ask-timeout', 'Minutes a question waits for you', 'number', un.askTimeoutMin, (v) => app('unattended-set', { askTimeoutMin: v }), { min: 1, max: 1440 }); add('Unattended runs', 'continue', 'Go on by itself when the limit resets', 'switch', un.continueAtReset, (v) => app('unattended-set', { continueAtReset: v }));
    add('Unattended runs', 'never', 'Never allowed, one rule on each line', 'text', un.neverAllow.map((x) => x.rule).join('\n'), (v) => app('unattended-set', { neverAllow: v.split('\n') }));
    add('Notes', 'notes', 'Notes every chat is given', 'text', app('notes').text, (v) => app('notes-set', v)); add('Notes', 'learn', 'Offer to learn from chats', 'switch', app('learn-settings').auto, (v) => app('learn-auto', v));
    for (const x of app('schedules').items) if (!x.done) add('Schedules', 'schedule:' + x.id, x.name, 'switch', !!x.on, (v) => app('schedule-pause', x.id, v), { under: x.whenText });
    for (const g of client.guests.status().guests) if (!g.pending) for (const [r, label] of RIGHTS) add('Guest: ' + g.name, `guest:${g.id}:${r}`, label, 'switch', !g.off.includes(r), (v) => client.guests.right(g.id, r, v));
    return list;
  }
  const rows = () => ({ rows: entries().map((x) => x.row) });
  const fits = (r, v) => ({ switch: () => typeof v === 'boolean', choice: () => r.options.some((o) => o.id === v), number: () => Number.isInteger(v) && v >= r.min && v <= r.max, text: () => typeof v === 'string' && v.length <= TEXT_MAX })[r.type]();
  async function set({ id, value, was }) {
    const x = entries().find((y) => y.row.id === id); if (!x) throw bad('There is no such setting.'); if (!fits(x.row, value)) throw bad('That does not fit this setting.');
    if (x.row.type === 'text' && was !== x.row.value) throw new CallError('busy', 'It was changed on the PC meanwhile. Open it again.');
    const r = await x.put(value); if (r && r.error) throw new CallError('failed', r.error); return rows();
  }
  return { rows, set };
}
module.exports = { createSettings };
