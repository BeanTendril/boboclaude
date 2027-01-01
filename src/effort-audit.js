'use strict';
const fs = require('fs');
const path = require('path');
const version = require('../package.json').version;
const levels = new Set(['minimal','low','medium','high','xhigh','max','none']);
const valid = v => typeof v === 'string' && levels.has(v);
function create(root, confirm) {
  const file = name => path.join(root(), 'effort-' + name);
  const recent = [];
  let previous = null;
  function log(row) {
    const event = { at: new Date().toISOString(), version, ...row };
    recent.push(event);
    if (recent.length > 500) recent.shift();
    try { fs.appendFileSync(file('history.jsonl'), JSON.stringify(event) + '\n'); }
    catch (e) { console.error('Effort history unavailable:', e.message); }
  }
  function load() {
    try { previous = JSON.parse(fs.readFileSync(file('state.json'), 'utf8')); } catch { previous = {}; }
    try {
      const f = file('history.jsonl'), size = fs.statSync(f).size;
      const data = Buffer.alloc(Math.min(size, 256 * 1024));
      const fd = fs.openSync(f, 'r');
      try { fs.readSync(fd, data, 0, data.length, size - data.length); } finally { fs.closeSync(fd); }
      for (const line of data.toString().trim().split('\n').slice(-500)) {
        try { recent.push(JSON.parse(line)); } catch {}
      }
    } catch {}
  }
  function snapshot(prefs, projects, reason, restore = false) {
    if (!previous) return;
    const state = {};
    const track = (key, obj, field = 'effort') => {
      if (!obj) return;
      const before = previous[key];
      const lost = restore && valid(before) && !obj[field];
      const invalid = obj[field] && !valid(obj[field]);
      if (lost || invalid) obj[field] = 'medium';
      const after = obj[field] || '';
      state[key] = after;
      if (before !== after) log({ key, before: before ?? null, after, reason: lost ? 'missing on startup → Medium' : invalid ? 'invalid → Medium' : reason });
    };
    prefs.defaultEffort ||= {};
    for (const engine of ['claude','codex']) track('default:'+engine, prefs.defaultEffort, engine);
    track('new', prefs.draft);
    for (const [k,p] of Object.entries(prefs.chat || {})) track(k,p);
    for (const p of projects) {
      const key = 'workers:'+p.id;
      if (restore && valid(previous[key]) && !p.worker) p.worker = {};
      track(key, p.worker || {});
    }
    for (const k of Object.keys(previous)) if (!(k in state)) {
      if (restore && valid(previous[k]) && /^(claude|codex|mixed):/.test(k)) {
        prefs.chat[k] = { effort: 'medium' };
        track(k, prefs.chat[k]);
      } else log({ key:k, before:previous[k], after:null, reason:'record removed' });
    }
    if (JSON.stringify(previous) === JSON.stringify(state)) return;
    try {
      fs.writeFileSync(file('state.tmp'), JSON.stringify(state));
      fs.renameSync(file('state.tmp'), file('state.json'));
      previous = state;
    } catch (e) { console.error('Effort snapshot unavailable:', e.message); }
  }
  function allow(row, preview) {
    let ok = true;
    if (row.effective === 'max') {
      ok = false;
      try {
        ok = confirm({ type:'warning', title:'Tasmeer Multi • Max', message:'Max thinking for this message?',
          detail:[row.title || row.key, row.model || row.engine, row.source, 'Max can use your limit faster. Approval applies once.', String(preview).slice(0,180)].join('\n'),
          buttons:['Cancel','Send once on Max'], defaultId:0, cancelId:0, noLink:true }) === true;
      } catch {}
    }
    const { title, ...safe } = row;
    log({ ...safe, reason: ok ? (row.effective === 'max' ? 'Max approved once' : 'dispatch') : 'Max blocked' });
    return ok;
  }
  function history(key, pid) {
    return recent.filter(x => x.key === key || x.key?.startsWith('default:') || (pid && x.key === 'workers:'+pid)).slice(-12).reverse().map(x =>
      [new Date(x.at).toLocaleString(), 'v'+x.version, x.key.startsWith('default:') ? x.key : '', x.source,
        x.effective || ((x.before || 'default')+' → '+(x.after || 'default')), x.reason].filter(Boolean).join(' · ')).join('\n') || 'No recent changes.';
  }
  return { log, load, snapshot, allow, history };
}
module.exports = { create, valid };

