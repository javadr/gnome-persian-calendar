// اجرا: node tests/western-events.test.mjs
import assert from 'node:assert/strict';
import * as Tarikh from '../extension/gnome_46-51/jalali-panel@javadr.github.io/Tarikh.js';
import { easter } from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/westernCalendar.js';
import de from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/germanEvents.js';
import us from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/usEvents.js';
import ca from '../extension/gnome_46-51/jalali-panel@javadr.github.io/events/canadianEvents.js';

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
console.log('ok western');
