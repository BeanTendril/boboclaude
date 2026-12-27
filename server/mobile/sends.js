// Sending once (Dec 26, 2026; docs/mobile-protocol.md, "Sending once"). The phone names each message with a clientId and asks again when it heard
// no answer; the message must go out one time. Written to <userData>/mobile-sends.json before anything starts, with the result after it. The words
// themselves are not kept there, only their hash: enough to find the message in the chat when the PC went off in between.
const path = require('path');
const crypto = require('crypto');
const { writePrivate, readJson } = require('../auth');

const KEEP_MS = 7 * 24 * 3600e3;
const tidy = (t) => String(t || '').replace(/\r\n/g, '\n').trim();
const shaOf = (text) => crypto.createHash('sha256').update(tidy(text)).digest('hex');

function createSends({ dataDir, now = Date.now, find }) { // find(record) -> 'sent' | 'queued' | null: is the message in its chat or its queue?
  const file = path.join(dataDir, 'mobile-sends.json');
  const read = readJson(file, {}); const all = new Map(Object.entries(read && typeof read === 'object' ? read : {}).filter(([, r]) => r && now() - r.at < KEEP_MS));
  const save = () => { for (const [k, r] of all) if (now() - r.at >= KEEP_MS) all.delete(k); writePrivate(file, Object.fromEntries(all)); };
  const busy = new Map(); // clientId -> the answer still under way
  async function settle(clientId, shown, go) {
    const was = all.get(clientId);
    if (was && was.status) return { status: was.status, key: was.key, ...(was.reason ? { reason: was.reason } : {}) };
    if (was) { // started, and the PC went off before it was noted how it ended
      const status = was.key ? await find(was) : null; if (!status) return { status: 'uncertain', key: was.key || '' };
      was.status = status; save(); return { status, key: was.key };
    }
    const rec = { key: '', at: now(), sha: shaOf(shown) }; all.set(clientId, rec); save();
    let r; try { r = await go((key) => { rec.key = key; save(); }); } catch (e) { all.delete(clientId); save(); throw e; } // `go` throws only before anything was started
    Object.assign(rec, { key: r.key, status: r.status, ...(r.reason ? { reason: r.reason } : {}) }); save();
    return { status: r.status, key: r.key, ...(r.reason ? { reason: r.reason } : {}) };
  }
  return {
    // shown: the message as the chat shows it; go(keyIs) starts it and says { status, key, reason? }, after telling keyIs(key) which chat it goes to
    once(clientId, shown, go) { let p = busy.get(clientId); if (!p) { p = settle(clientId, shown, go).finally(() => busy.delete(clientId)); busy.set(clientId, p); } return p; },
    // the phone's own messages of a chat, found again among its items: -> Map(item id -> clientId)
    match(key, items) {
      const out = new Map(); const left = [...all].filter(([, r]) => r.key === key); if (!left.length) return out;
      for (const it of items) { if (it.type !== 'user') continue; const sha = shaOf(it.text); const i = left.findIndex(([, r]) => r.sha === sha && it.at >= r.at - 5000); if (i >= 0) out.set(it.id, left.splice(i, 1)[0][0]); }
      return out;
    },
  };
}
module.exports = { createSends, shaOf, tidy };
