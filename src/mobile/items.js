// A chat's history and a run's events as the clean items the phone shows (Dec 27, 2026; docs/mobile-protocol.md, sections 4 and 7). Pure: what
// src/history.js read (with { full: true }) goes in, items come out. A state is only ever what a result, a notice or the run itself said; when
// nobody can tell it is 'unknown'. Claude's thinking never leaves this file.
const crypto = require('crypto');
const { isVisual, visualOf } = require('./files');

const OUTPUT = 2000; // the most of a step's output that goes to the phone, from its end
const line = (s, n) => { s = String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 3) + '...' : s; };

// ---------- what a step is ----------
const BUILD = [/^(npm|pnpm|yarn|bun) (run |run-script )?build\b/, /^(tsc|electron-builder|msbuild|xcodebuild|javac|ninja)\b/, /^(vite|next|nuxt|astro|ng|webpack|rollup|esbuild|parcel) build\b/, /^(webpack|rollup|esbuild)\b/, /^(gradlew|gradle)\b.* :?(\S+:)?(assemble|build|bundle|install)\w*/, /^(mvn|mvnw)\b.* (package|install|compile)\b/, /^dotnet (build|publish|pack|msbuild)\b/, /^(cargo|go|swift|flutter|zig) build\b/, /^cmake --build\b/, /^make( (all|build))?$/, /^python3? -m build\b/, /^docker (compose |buildx )?build\b/];
const TEST = [/^(npm|pnpm|yarn|bun) (run |run-script )?test\b/, /^npm t$/, /^(jest|vitest|mocha|ava|pytest|py\.test|ctest|phpunit|rspec|tox|nox)\b/, /^(playwright test|cypress run)\b/, /^node (-\S+ )*--test\b/, /^node (-\S+ )*(\S*[\\/])?(tests?|\S+\.test)\.[cm]?js\b/, /^python3? -m (pytest|unittest)\b/, /^(cargo|go|dotnet|swift|flutter|dart|deno|zig) test\b/, /^cargo nextest\b/, /^(gradlew|gradle)\b.* :?(\S+:)?(test|check|connected\w*test)\w*/i, /^(mvn|mvnw)\b.* (test|verify)\b/, /^make (test|check)\b/];
// 'build' or 'test' only when one of the commands on the line is one: words in quotes, in a heredoc or after echo and grep do not count.
function commandKind(cmd) {
  const bare = String(cmd || '').split('<<')[0].replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""'); let kind = 'shell';
  for (const part of bare.split(/&&|\|\||[;|\n]/)) {
    const s = part.trim().replace(/\s+/g, ' ').replace(/^(& |call |time |sudo |(\$env:)?\w+ ?=\S* )+/i, '').replace(/^(npx (-y |--yes )?|pnpm exec |bunx |uv run |poetry run |pipenv run )/, '')
      .replace(/^\S+/, (x) => x.split(/[\\/]/).pop().replace(/\.(cmd|bat|exe|ps1|sh)$/i, '')).replace(/ (-x|--exclude-task)[ =]\S+/g, ''); // Gradle: `-x test` leaves the tests out
    if (TEST.some((re) => re.test(s))) return 'test'; if (BUILD.some((re) => re.test(s))) kind = 'build';
  }
  return kind;
}
const KINDS = [[/^(Read|NotebookRead|view_image)$/, 'read'], [/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch)$/, 'edit'], [/^(Grep|Glob|LS|ToolSearch)$/, 'search'], [/^(WebSearch|WebFetch|web.search)$/i, 'web'], [/^(Bash|PowerShell|Shell|exec|exec_command|local_shell)$/i, 'shell'], [/^(Agent|Task|SendMessage|spawn_agent)$/, 'agent'], [/^mcp__tasmeer_multi__(send_message|start_chat|run_agent)$/, 'agent'], [/^mcp__tasmeer_multi__send_user_file$|^SendUserFile$/, 'file'], [/^mcp__tasmeer_multi__(list|search)_chats$/, 'search'], [/^mcp__tasmeer_multi__read_chat$/, 'read'], [/__browser_[a-z_]+$|^mcp__(claude-in-chrome|Claude_Browser|playwright|plugin_playwright_playwright)__/, 'browser']];
const isPath = (s) => /^([A-Za-z]:)?[\\/]/.test(s);
const shortPath = (p) => String(p).split(/[\\/]/).filter(Boolean).slice(-2).join('/'); // where on the PC a file lies is not the phone's business
// name and input as the tool call has them; live events give the input as one line of text (engine.js toolDetail)
function stepOf(name, input) {
  name = String(name || ''); let kind = (KINDS.find(([re]) => re.test(name)) || [0, 'other'])[1]; let inp = input;
  if (typeof inp === 'string' && /^\s*\{/.test(inp)) { try { inp = JSON.parse(inp); } catch { /* not JSON: words */ } }
  let d = '';
  if (typeof inp === 'string') { const js = kind === 'shell' && /exec_command\(\s*\{[^]*?\bcmd"?\s*:\s*("(?:[^"\\\n]|\\.)*")/.exec(inp); d = inp; if (js) { try { d = JSON.parse(js[1]); } catch { /* as it is */ } } } // Codex writes a little program around its command
  else if (inp && typeof inp === 'object') {
    const v = kind === 'search' ? [inp.pattern, inp.query, inp.path] : [inp.command, inp.cmd, inp.file_path, inp.notebook_path, inp.path, inp.pattern, inp.url, inp.query, inp.description, inp.title, inp.to, inp.chat, inp.prompt, inp.task, inp.element, inp.name, inp.text, inp.keys, inp.direction,
      Array.isArray(inp.files) ? inp.files.map(shortPath).join(', ') : '', Array.isArray(inp.tasks) ? inp.tasks.map((t) => (typeof t === 'string' ? t : t && t.task) || '').join(' | ') : ''];
    const x = v.find((y) => y !== undefined && y !== null && y !== ''); d = Array.isArray(x) ? x.join(' ') : typeof x === 'object' ? '' : x;
  }
  if (kind === 'shell') kind = commandKind(d); else if (isPath(String(d || ''))) d = String(d).split(', ').map(shortPath).join(', ');
  return { kind, name, detail: line(d, 200) };
}

// ---------- what is left to do: the list a chat keeps by its own tool calls (Dec 27, 2026) ----------
const TODO = { completed: 'done', in_progress: 'now', pending: 'next' };
// What such a call does to the list: { all } a whole new one, { add } one task (its id comes with the result), { id, ... } a change. null: another tool.
function todoOf(name, input) {
  let x = input; if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return null; } } if (!x || typeof x !== 'object') return null;
  const all = (l, word) => (Array.isArray(l) ? { all: l.filter((t) => t && typeof t === 'object' && line(t[word], 300)).map((t) => ({ text: line(t[word], 300), state: TODO[t.status] || 'next' })) } : null);
  if (name === 'TodoWrite') return all(x.todos, 'content'); if (name === 'update_plan') return all(x.plan, 'step');
  if (name === 'TaskCreate') return line(x.subject, 300) ? { add: line(x.subject, 300) } : null;
  if (name === 'TaskUpdate') return { id: String(x.taskId), ...(x.status === 'deleted' ? { gone: true } : TODO[x.status] ? { state: TODO[x.status] } : {}), ...(x.subject ? { text: line(x.subject, 300) } : {}) };
  return null;
}
// The list as it stands after the raw items it was given, oldest first; a call counts when its result is in and is no error. partial(): there are
// tasks from before these items: one of them was changed, or the first one made here is not number 1.
function createTodo() {
  const calls = new Map(); let list = []; let at = 0; let missed = false; let begun = false;
  function apply(t, made) {
    if (t.all) list = t.all;
    else if (t.add) { if (!made) return; if (!begun && Number(made) > 1) missed = true; begun = true; if (list.every((x) => !x.id || x.state === 'done')) list = []; const was = list.find((x) => x.id === made); if (was) Object.assign(was, { text: t.add, state: 'next' }); else list.push({ id: made, text: t.add, state: 'next' }); } // all was done: a new list begins
    else { const x = list.find((y) => y.id === t.id); if (!x) { missed = true; return; } if (t.gone) list = list.filter((y) => y !== x); else Object.assign(x, t); }
  }
  return {
    add(raw) { for (const r of raw || []) { if (!r) continue; if (r.todo && r.id) calls.set(r.id, r.todo); else if (r.role === 'result' && calls.has(r.id)) { const t = calls.get(r.id); calls.delete(r.id); if (r.state === 'error' || r.state === 'interrupted') continue; apply(t, r.made); at = Date.parse(r.ts || '') || at; } } },
    partial: () => missed,
    out: () => (list.length ? { items: list.slice(0, 100).map(({ text, state }) => ({ text, state })), more: Math.max(0, list.length - 100), at } : null),
  };
}

// ---------- how a step ended ----------
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && typeof x.text === 'string' ? x.text : '')).join('\n') : '');
function end(t) { // the end of an output, without colour codes and without what Claude Code adds for Claude only
  t = String(t || '').slice(-10 * OUTPUT); const cut = t.indexOf('</system-reminder>'); const from = t.indexOf('<system-reminder>'); if (cut >= 0 && (from < 0 || cut < from)) t = t.slice(cut + 18); // only the end is looked at: this runs for every step
  t = t.replace(/<system-reminder>(?:(?!<system-reminder>)[^])*?<\/system-reminder>/g, '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r\n/g, '\n').trim();
  return t.slice(-OUTPUT).replace(/^[\udc00-\udfff]/, '');
}
const done = (state, exitCode, output) => { const o = end(output); return { state, ...(Number.isInteger(exitCode) ? { exitCode } : {}), ...(o ? { output: o } : {}) }; };
const CUT = /^(Error: )?\[(Request interrupted by user|Tool call interrupted)/;
const NO = /^The user (doesn['\u2019]t want to proceed|said no to this|wants to keep planning|skipped|rejected)/; // the person said no: Claude Code's words, and this app's (hub, 'answer')
const NOT_NOW = /^The user doesn['\u2019]t want to take this action right now/;

function claudeResult(x, more) {
  const text = textOf(x.content); const r = more && typeof more === 'object' && !Array.isArray(more) ? more : {};
  if (x.is_error && NO.test(text)) return { state: 'interrupted', denied: true };
  if (x.is_error && (CUT.test(text) || NOT_NOW.test(text))) return { state: 'interrupted' };
  if (r.interrupted === true) return done('interrupted', undefined, text);
  if (x.is_error) { const m = /^(?:Error: )?Exit code (-?\d+)\s*/.exec(text); return done('error', m ? Number(m[1]) : undefined, (m ? text.slice(m[0].length) : text).replace(/<\/?tool_use_error>/g, '')); }
  // sent to the background: it has only started, a notice says later how it ended
  const task = typeof r.backgroundTaskId === 'string' ? r.backgroundTaskId : r.status === 'async_launched' ? String(r.agentId || '') : (/^Command running in background with ID: ([\w-]+)/.exec(text) || [])[1];
  if (task !== undefined || /^Async agent launched/.test(text)) return { state: 'running', background: true, ...(task ? { task } : {}) };
  if (r.success === false) return done('error', undefined, text);
  const made = r.task && r.task.id !== undefined ? String(r.task.id) : (/^Task #(\S+) created successfully/.exec(text) || [])[1]; // a task put on the chat's list
  return { ...done('ok', undefined, text), ...(typeof r.agentId === 'string' && r.agentId ? { agent: r.agentId } : {}), ...(made ? { made } : {}), ...(typeof r.task_id === 'string' && /stopped/i.test(String(r.message || '')) ? { stopped: r.task_id } : {}) };
}
const byCode = (codes) => (codes.length ? (codes.every((c) => c === 0) ? 'ok' : 'error') : '');
function codexResult(x) { // a line of a Codex chat file
  let o = x.output; if (typeof o === 'string' && /^\s*\{"(output|metadata)"/.test(o)) { try { o = JSON.parse(o); } catch { /* words */ } }
  if (o && typeof o === 'object' && !Array.isArray(o)) { const c = o.metadata && o.metadata.exit_code; const code = Number.isInteger(c) ? c : undefined; return done(code !== undefined ? byCode([code]) : o.success === true ? 'ok' : o.success === false ? 'error' : 'unknown', code, textOf(o.output || o.content)); }
  // its own few words first ("Script completed", "Wall time ...", "Process exited with code 1"), then "Output:" and what came out
  const parts = Array.isArray(o) ? o.map((p) => (p && typeof p.text === 'string' ? p.text : '')) : [String(o || '')]; const all = parts.join('\n'); const cut = /^Output:[ \t]*\n?/m.exec(all); const head = cut ? all.slice(0, cut.index) : all.split('\n')[0];
  if (/^\s*aborted/i.test(head)) return { state: 'interrupted' };
  const said = /^(?:Exit code:|Process exited with code) (-?\d+)/m.exec(head); const codes = said ? [Number(said[1])] : []; const outs = [];
  if (!said && /^Script completed/.test(head)) for (const p of parts.slice(1)) { let j = null; if (/^\s*\{/.test(p)) { try { j = JSON.parse(p); } catch { /* words */ } } if (j && Number.isInteger(j.exit_code) && typeof j.output === 'string') { codes.push(j.exit_code); outs.push(j.output); } else outs.push(p); }
  const state = byCode(codes) || (/^Script completed/.test(head) ? 'ok' : /^Script (failed|error)/.test(head) ? 'error' : 'unknown');
  return done(state, codes.length === 1 ? codes[0] : undefined, outs.length ? outs.join('\n') : cut ? all.slice(cut.index + cut[0].length) : all);
}
function codexItem(x) { // an item of `codex exec --json`
  const state = x.status === 'declined' ? 'interrupted' : Number.isInteger(x.exit_code) ? byCode([x.exit_code]) : x.status === 'failed' || x.error ? 'error' : x.status === 'completed' ? 'ok' : 'unknown';
  return done(state, x.exit_code, x.aggregated_output || (x.error && x.error.message) || textOf(x.result && x.result.content));
}
// What came back for a tool call: Claude Code's tool_result (more: its toolUseResult, when the line holds only this one result), a Codex
// *_output line, or an item of a running Codex turn. -> { state, exitCode?, output? }, and for history: background + task (it only started),
// stopped (the background task this call ended), denied (the person said no).
function resultOf(x, more) {
  if (!x || typeof x !== 'object') return { state: 'unknown' };
  return x.type === 'tool_result' ? claudeResult(x, more) : /_output$/.test(x.type || '') ? codexResult(x) : codexItem(x);
}

// ---------- the items ----------
const ENDED = { completed: 'ok', done: 'ok', failed: 'error', error: 'error', killed: 'interrupted', stopped: 'interrupted', cancelled: 'interrupted' };
const FROM_CHAT = /^\[Tasmeer Multi: (?:message|reply) from the chat "([^"\n]*)" \([^)\n]*\)[^\]\n]*\]\s*/;
const CARRIED = /^\[Tasmeer Multi: (.+?) ran out of usage partway through the last message, so this chat moved to (.+?)\. Carry on from where you stopped\./; // the hub's carryNote
const questionsOf = (list) => (list || []).map((q) => ({ question: String(q.question || ''), header: String(q.header || ''), multi: !!(q.multi || q.multiSelect), options: (q.options || []).map((o) => (typeof o === 'string' ? { label: o, description: '' } : { label: String((o && o.label) || ''), description: String((o && o.description) || '') })) }));
const answersOf = (o) => Object.fromEntries(Object.entries(o).slice(0, 20).map(([q, a]) => [q, Array.isArray(a) ? a.join(', ') : String(a)]));

// raw: all of a chat's items that the caller holds, oldest first: a call and its result may lie on two pages. fileId(path) -> FileRef.
// live: the hub's record of the reply that runs here, or null. background: the chat's tasks ({ id, state }) as the host knows them.
function fromHistory(raw, { key = '', fileId = () => null, live = null, background = null } = {}) {
  const out = []; const ids = new Set(); const calls = new Map(); const tasks = new Map(); const every = []; let open = []; let asked = null; let at = 0;
  const refs = (paths) => (paths || []).map(fileId).filter(Boolean);
  const idFor = (r) => {
    if (r.uid) return 'm:' + r.uid; // from the history file itself
    const h = 'h:' + crypto.createHash('sha1').update(JSON.stringify([key, r.src || '', r.role, r.ts || '', r.text || r.questions || r.files || ''])).digest('hex').slice(0, 20); let id = h; for (let n = 2; ids.has(id); n += 1) id = `${h}.${n}`; return id;
  };
  const put = (id, type, rest) => { if (ids.has(id)) return null; ids.add(id); const it = { id, at, type, ...rest }; out.push(it); return it; }; // a line written twice is one item
  const call = (r, it) => { if (!it) return; const c = { it, src: r.src || '', live: !!live && at >= (live.startedAt || Infinity) }; if (r.id) calls.set(r.id, c); every.push(c); open.push(c); };
  const cutOff = (src) => { for (const c of open) if (c.src === src) c.cut = true; open = open.filter((c) => !c.cut); }; // the reply these steps belonged to is over
  for (const r of raw || []) {
    if (!r) continue; at = Date.parse(r.ts || '') || at; const src = r.src || '';
    if (r.role === 'result') {
      const c = calls.get(r.id); if (!c || c.res) continue; c.res = r; c.at = at; if (r.task) tasks.set(r.task, c); open = open.filter((x) => x !== c);
      const s = r.stopped && tasks.get(r.stopped); if (s && !s.over) s.over = { state: 'interrupted', at };
    } else if (r.role === 'user') {
      if (/^\[Request interrupted by user/.test(r.text || '')) { cutOff(src); put(idFor(r), 'note', { text: 'Stopped' }); continue; }
      if (!r.midRun) cutOff(src);
      const moved = CARRIED.exec(r.text || ''); if (moved) { put(idFor(r), 'switch', { from: moved[1], to: moved[2], why: 'limit', resumed: 'carried' }); continue; }
      const s = r.attached || { text: r.text || '', paths: [] }; const other = FROM_CHAT.exec(s.text); // files only where the host attached them (attached.js), never by the words
      put(idFor(r), 'user', { text: other ? s.text.slice(other[0].length) : s.text, files: refs(s.paths), ...(other ? { from: other[1] } : r.via === 'another ChatGPT chat' ? { from: r.via } : {}) });
    } else if (r.role === 'assistant') put(idFor(r), r.model === '<synthetic>' ? 'error' : 'assistant', { text: r.text }); // Claude Code's own words: a limit, a failed request
    else if (r.role === 'tool' || r.role === 'relay') call(r, put(r.id ? 't:' + r.id : idFor(r), 'step', { ...(r.step || stepOf(r.name || (r.kind === 'start' ? 'mcp__tasmeer_multi__start_chat' : 'mcp__tasmeer_multi__send_message'), r.detail || r.to || '')), state: 'unknown' }));
    else if (r.role === 'plan') call(r, put(r.id ? 'p:' + r.id : idFor(r), 'plan', { text: r.text, state: 'unknown' }));
    else if (r.role === 'ask') { asked = put(r.id ? 'q:' + r.id : idFor(r), 'question', { questions: questionsOf(r.full || r.questions), state: 'unknown' }); call(r, asked); }
    else if (r.role === 'answered') { if (asked && !r.uid) Object.assign(asked, r.skipped ? { state: 'skipped' } : { state: 'answered', answers: Object.fromEntries(r.pairs || []) }); asked = null; } // read without { full }: no result to pair it with
    else if (r.role === 'files') {
      const base = r.id ? 'f:' + r.id : idFor(r); const charts = (r.files || []).filter(isVisual); const rest = refs((r.files || []).filter((p) => !isVisual(p))); const caption = String(r.caption || '');
      if (rest.length) put(base, 'files', { files: rest, caption });
      charts.forEach((p, i) => { const file = fileId(p); if (!file) return; const v = file.missing ? { summary: '' } : visualOf(p); put(`${base}:v${i}`, 'visual', { visual: v.visual || null, file, summary: (v.visual ? v.visual.summary : v.summary) || caption || file.name }); });
    } else if (r.role === 'note') {
      const c = r.task && (calls.get(r.toolUseId) || tasks.get(r.taskId)); const code = c && /exit code (-?\d+)/i.exec(r.text || '');
      if (c && c.res && c.res.background) c.over = { state: ENDED[r.status] || 'unknown', at, ...(code ? { exitCode: Number(code[1]) } : {}) };
      put(idFor(r), 'note', { text: r.text });
    } else if (r.role === 'stopped') { cutOff(src); put(idFor(r), 'note', { text: 'Stopped' }); }
  }
  const drop = new Set();
  for (const c of every) {
    const { it, res } = c; const running = !res && (c.live || (!!live && it.id.startsWith('t:') && (live.running || []).some((x) => x && 't:' + x.id === it.id)));
    if (it.type === 'plan') it.state = res ? (res.state === 'ok' ? 'approved' : res.denied ? 'rejected' : 'unknown') : running ? 'open' : 'unknown';
    else if (it.type === 'question') {
      if (res && res.state === 'ok') Object.assign(it, { state: 'answered', ...(res.answers ? { answers: answersOf(res.answers) } : {}) }); else if (res) it.state = res.denied ? 'skipped' : 'unknown'; else if (running) it.state = 'open';
    } else if (!res) {
      if (running && live.engine === 'codex') drop.add(it); // a running GPT turn calls its steps by other names than the file does: `live` shows this one until its result is in
      it.state = running ? 'running' : c.cut ? 'interrupted' : 'unknown';
    } else if (res.background) {
      const known = res.task && (background || []).some((t) => t && t.id === res.task && t.state === 'running');
      if (c.over) { it.state = c.over.state; it.endedAt = c.over.at; if (c.over.exitCode !== undefined) it.exitCode = c.over.exitCode; } else it.state = known ? 'running' : 'unknown';
    } else { it.state = res.state; it.endedAt = c.at; if (res.exitCode !== undefined) it.exitCode = res.exitCode; if (res.output) it.output = res.output; }
    if (it.kind === 'agent' && res && (res.agent || res.task)) it.helper = res.agent || res.task; // opens what that helper did (call `helper`)
  }
  return drop.size ? out.filter((x) => !drop.has(x)) : out;
}
module.exports = { todoOf, createTodo, fromHistory, stepOf, resultOf, OUTPUT };
