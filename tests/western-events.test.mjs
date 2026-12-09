// Run: node tests/western-events.test.mjs
import assert from 'node:assert/strict';
import * as Tarikh from '../extension/gnome_46-51/jalali-panel@javadr.github.io/Tarikh.js';
import { easter, COMMON_NA, COMMON_DACH } from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/westernCalendar.js';
import de from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/germanEvents.js';
import us from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/usEvents.js';
import ca from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/canadianEvents.js';
import at from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/austrianEvents.js';

const obj = (y) => { const o = new Tarikh.TarikhObject(); o.gregorian = [y, 6, 1]; return o; };
const find = (E, y, m, d, re) => (new E(Tarikh, obj(y)).events[m][d]?.[0] ?? []).some(([t]) => re.test(t));

assert.deepEqual(easter(2026), [4, 5]);
assert.deepEqual(easter(2025), [4, 20]);
assert.ok(find(us, 2026, 11, 26, /Thanksgiving/));      // 4th Thursday
assert.ok(find(us, 2026, 11, 3, /Election/));           // Tuesday after 1st Monday (Nov 2)
assert.ok(!find(us, 2025, 11, 4, /Election/));          // odd year
assert.ok(find(us, 2026, 5, 25, /Memorial/));
assert.ok(find(ca, 2026, 5, 18, /Victoria/));           // Monday before May 25
assert.ok(find(ca, 2026, 10, 12, /Thanksgiving/));      // 2nd Monday
assert.ok(find(de, 2026, 4, 3, /Karfreitag/));
assert.ok(find(de, 2026, 5, 14, /Himmelfahrt/));
assert.ok(find(de, 2026, 11, 29, /1. Advent/));
assert.ok(find(de, 2026, 11, 18, /Buß/));
assert.ok(find(de, 2026, 11, 22, /Totensonntag/));
assert.ok(find(de, 2026, 11, 15, /Volkstrauertag/));
// Shared rules give both countries the same text on the same day (Events.js collapses them into "US·CA" / "DE·AT")
const day = (E, y, m, d) => (new E(Tarikh, obj(y)).events[m][d]?.[0] ?? []).map(([t, h]) => t + h);
for (const [A, B, n] of [[us, ca, 'NA'], [de, at, 'DACH']]) {
  const shared = (n === 'NA' ? COMMON_NA : COMMON_DACH).length;
  let hits = 0;
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) { const a = day(A, 2026, m, d); hits += a.filter((x) => day(B, 2026, m, d).includes(x)).length; }
  assert.ok(hits >= shared, n + ' shared events must appear identically in both countries');
}
assert.ok(find(at, 2026, 4, 3, /Karfreitag/) && !day(at, 2026, 4, 3)[0].endsWith('true')); // Good Friday stays country-specific
console.log('ok western');
