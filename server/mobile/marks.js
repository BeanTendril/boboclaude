// What happened to a chat that its history file does not hold (Dec 26, 2026): it moved to another account, or a reply failed. The window hears it once,
// as an event; a phone may be away just then, so it is kept in <userData>/mobile-marks.json and shown at its time in the chat, the same after a restart.
const path = require('path');
const { writePrivate, readJson } = require('../auth');

const PER_CHAT = 40; const CHATS = 300;
function createMarks({ dataDir, log }) {
  const file = path.join(dataDir, 'mobile-marks.json'); const read = readJson(file, {});
  const all = new Map(Object.entries(read && typeof read === 'object' ? read : {}).filter(([, l]) => Array.isArray(l)));
  return {
    of: (key) => all.get(key) || [],
    put(key, item) { // the same id again replaces it (a switch that waited, and then went on)
      const list = all.get(key) || []; const i = list.findIndex((x) => x.id === item.id); if (i >= 0 && JSON.stringify(list[i]) === JSON.stringify(item)) return false;
      const next = i >= 0 ? list.map((x, n) => (n === i ? item : x)) : [...list, item].slice(-PER_CHAT);
      all.delete(key); all.set(key, next); while (all.size > CHATS) all.delete(all.keys().next().value);
      try { writePrivate(file, Object.fromEntries(all)); } catch (e) { log('mobile-marks.json not saved: ' + e.message); } return true;
    },
  };
}
module.exports = { createMarks };
