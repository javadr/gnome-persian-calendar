// Run: node tests/fasting-tarikh.test.mjs
import assert from 'node:assert/strict';
import * as Tarikh from '../extension/gnome_46-51/jalali-panel@javadr.github.io/Tarikh.js';
import fasting from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/fastingEvents.js';

const g = (y, m, d) => { const o = new Tarikh.TarikhObject(); o.gregorian = [y, m, d]; return o; };

// conversion (Gregorian = Shamsi pairs from the commit log / Nowruz)
assert.deepEqual(g(2026, 12, 9).persian, [1405, 9, 18]);
assert.deepEqual(g(2026, 3, 21).persian, [1405, 1, 1]);
const back = new Tarikh.TarikhObject(); back.persian = [1405, 9, 18];
assert.deepEqual(back.gregorian, [2026, 12, 9]);

// fasting: scan every day of 2026 and check each rule against the day's own Hijri fields
const item = (o) => new fasting(Tarikh, o).events[o.islamicMonth][o.islamicDay]?.[0]?.[0];
const seen = { ramadan: 0, bid: 0, quiet: 0, none: 0 };
for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) {
  let o; try { o = g(2026, m, d); } catch { continue; }
  if (o.gregorianMonth !== m) continue; // skipped invalid dates (e.g. Feb 30)
  const [hm, hd, dow] = [o.islamicMonth, o.islamicDay, o.dayOfWeek], it = item(o);
  if ((hm === 10 && hd === 1) || (hm === 12 && hd >= 10 && hd <= 13)) { assert.equal(it, undefined); seen.none++; }
  else if (hm === 9) { assert.match(it[0], /رمضان/); assert.equal(it[4], false); seen.ramadan++; }
  else if (hd >= 13 && hd <= 15) { assert.match(it[0], /ایام‌البیض/); seen.bid++; }
  else if (dow === 2 || dow === 5) { assert.equal(it[4], true); seen.quiet++; }
  else assert.equal(it, undefined);
}
assert.ok(seen.ramadan && seen.bid && seen.quiet && seen.none, JSON.stringify(seen)); // every branch was exercised
console.log('ok fasting-tarikh');
