// Projects on the phone (Dec 29, 2026): what the window's Tasks panel shows and changes, without where things are on the PC.
const path = require('path'); const { CallError, bad, gone } = require('./errors');
const TASK = ['reply', 'verify', 'move', 'go-on', 'stop', 'done', 'reopen', 'remove']; const MODES = ['', 'ask', 'edit', 'full'];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// pick(accountId, engine, { model, effort }) throws when that account cannot do it; known(key) when there is no such chat
function createProjects({ client, known, pick }) {
  const there = (key) => (key && client.chat(key) ? key : '');
  const list = () => client.projects().map((p) => ({ ...p, folder: path.basename(p.folder) || p.folder, leadKey: there(p.leadKey), helpers: (client.chat(p.leadKey) || {}).helpers || [], tasks: p.tasks.map((t) => ({ ...t, key: there(t.key), copy: t.copy ? { branch: t.copy.branch } : null })) }));
  // one change leaves the others; another account has its own models and levels
  function worker(p, w) {
    if (!isObj(w)) throw bad('worker is an object.'); const was = p.worker || {}; const o = { ...was };
    for (const k of ['accountId', 'model', 'effort', 'mode']) if (w[k] !== undefined) { if (typeof w[k] !== 'string') throw bad(k + ' is a text.'); if (k === 'accountId' && w[k] !== (was[k] || '')) { o.model = ''; o.effort = ''; } o[k] = w[k]; }
    if (!MODES.includes(o.mode || '')) throw bad('There is no such mode.'); if (w.accountId || w.model || w.effort) pick(o.accountId || p.leadAccount, 'mixed', { model: o.model || undefined, effort: o.effort || undefined }); return o;
  }
  async function change(a) {
    const x = a.args === undefined ? {} : a.args; if (!isObj(x)) throw bad('args is an object.'); const done = async (...l) => { const r = await client.project(...l); if (r && r.error) throw new CallError('failed', r.error); return isObj(r) ? r : {}; };
    if (a.op === 'create') { return done('create', { name: x.name, goal: x.goal, where: x.where, folder: known(x.leadKey).cwd, leadKey: x.leadKey }); }
    const p = client.projects().find((y) => y.id === a.id); if (!p) throw gone('That project is not there any more.');
    if (a.op === 'update') return done('update', p.id, { ...Object.fromEntries(['name', 'goal', 'where', 'archived'].filter((k) => x[k] !== undefined).map((k) => [k, x[k]])), ...(x.worker !== undefined ? { worker: worker(p, x.worker) } : {}) });
    if (a.op === 'task') { if (!TASK.includes(x.what)) throw bad('No such change.'); if (!p.tasks.some((t) => t.id === x.task)) throw gone('That task is not there any more.'); return done('task', p.id, x.task, x.what, x.arg === undefined ? undefined : String(x.arg)); }
    if (a.op === 'remember' || a.op === 'forget') return done(a.op, p.id, String(x.line || '')); if (a.op === 'remove') return done('remove', p.id); throw bad('No such change.');
  }
  return { list, change };
}
module.exports = { createProjects };
