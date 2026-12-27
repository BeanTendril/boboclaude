// The ponytail plugin's band, read only from what the plugin itself writes (Dec 27, 2026): the plugin does not draw in
// `claude -p`, but it still records each chat in ~/.config/ponytail/band/<project>.csv. Nothing is counted again here.
const fs = require('fs');
const path = require('path');
const os = require('os');

const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const ledgerDir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'ponytail', 'band');

// One CSV line; the plugin quotes a field that has a comma or a quote.
const fields = (line) => [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) => m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);

// The newest row of this session (key = first 8 of the session id, "-", start time), in whichever project file.
function row(dir, sessionId) {
  if (!sessionId) return {};
  const mark = String(sessionId).slice(0, 8) + '-'; let best = null; let at = -1;
  let names = []; try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.csv')); } catch { return {}; }
  for (const n of names) {
    const lines = text(path.join(dir, n)).split(/\r?\n/);
    for (const line of lines) {
      if (!line.startsWith(mark)) continue;
      const v = fields(line); const t = Number(v[0].slice(mark.length));
      if (t > at) { at = t; best = Object.fromEntries(fields(lines[0]).map((k, i) => [k, v[i]])); }
    }
  }
  return best || {};
}

// null: the plugin is not on for this account, or its band was switched off.
function read(cfgDir, dir, sessionId) {
  let on = false;
  try { on = Object.entries(JSON.parse(text(path.join(cfgDir, 'settings.json'))).enabledPlugins || {}).some(([k, v]) => k.startsWith('ponytail@') && v === true); } catch { /* no settings */ }
  if (!on || text(path.join(cfgDir, '.ponytail-band')).trim() === 'off') return null;
  const r = row(dir, sessionId);
  return {
    level: text(path.join(cfgDir, '.ponytail-active')).trim() || 'off',
    cost: Number(r.cost_usd) || 0, minutes: Number(r.agent_minutes) || 0, turns: Number(r.turns) || 0, tokens: Number(r.tokens_total) || 0,
    reuse: r.reuse_pct || '', callers: r.callers_open || '', tests: r.tests || '',
    board: fs.existsSync(path.join(dir, 'board.html')),
  };
}

module.exports = { read, ledgerDir };
