// "Your limit is back" (Dec 28, 2026): which limits came back between two readings of an account, and how long to hold
// the word so that nobody is woken: it goes between 6 in the morning and 10 at night, this computer's time.
const FROM = 6; const TILL = 22;
// a window that was nearly used up and now has most of itself again
function cameBack(before, after) {
  const had = (before && before.windows) || [];
  return ((after && after.windows) || []).filter((w) => w.used < 50 && had.some((o) => o.label === w.label && o.used >= 90)).map((w) => w.label);
}
function holdFor(now = Date.now()) {
  const d = new Date(now); const h = d.getHours();
  if (h >= FROM && h < TILL) return 0;
  d.setDate(d.getDate() + (h >= TILL ? 1 : 0)); d.setHours(FROM, 0, 0, 0);
  return d.getTime() - now;
}
module.exports = { cameBack, holdFor };
