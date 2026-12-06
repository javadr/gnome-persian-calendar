// اجرا: node tests/personal-events.test.mjs   (فقط منطق خالص؛ بدون gnome-shell)
import assert from 'node:assert/strict';
import * as Tarikh from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/Tarikh.js';
import { parsePersonal, occursOn, personalDate, repeatKey, normalizeInput } from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/events/personalEvents.js';

const day = (y, m, d) => { const o = new Tarikh.TarikhObject(); o.persian = [y, m, d]; return o; };

// parsing
assert.deepEqual(parsePersonal('9/15 تولد'), { kind: 'yearly', year: null, month: 9, day: 15, time: null, lead: null, pin: false, title: 'تولد' });
assert.equal(parsePersonal('1405/9/15 14:30 جلسه').time, '14:30');
assert.equal(parsePersonal('9/15 25:99 x').title, '25:99 x');       // invalid time stays in the title
for (const bad of ['', 'x', '13/1 a', '9/32 a', '*/0 a', 'w7 a', '+0@1405/1/1 a', '9/15']) assert.equal(parsePersonal(bad), null, bad);

// recurrence
const sat = day(1405, 9, 15); // dayOfWeek is stable relative to this day
assert.ok(occursOn(parsePersonal('9/15 a'), sat) && !occursOn(parsePersonal('9/16 a'), sat));
assert.ok(occursOn(parsePersonal('1405/9/15 a'), sat) && !occursOn(parsePersonal('1404/9/15 a'), sat));
assert.ok(occursOn(parsePersonal('*/15 a'), sat) && occursOn(parsePersonal('*/15 a'), day(1405, 10, 15)));
assert.ok(occursOn(parsePersonal('w' + sat.dayOfWeek + ' a'), day(1405, 9, 22)) && !occursOn(parsePersonal('w' + sat.dayOfWeek + ' a'), day(1405, 9, 23)));
const every = parsePersonal('+14@1405/9/1 a');
assert.ok(occursOn(every, day(1405, 9, 1)) && occursOn(every, day(1405, 9, 15)) && !occursOn(every, day(1405, 9, 14)) && !occursOn(every, day(1405, 8, 17)));

// round trip: the string built by the UI parses back to the same repeat
for (const key of ['yearly', 'once', 'monthly', 'weekly', 'every:14', 'every:30']) {
  assert.equal(repeatKey(parsePersonal(personalDate(key, [1405, 9, 15], sat.dayOfWeek) + ' t')), key);
}
console.log('ok');

// lead time + input normalisation
assert.equal(parsePersonal('9/15 14:30 @1h x').lead, 60);
assert.equal(parsePersonal('9/15 @2d x').lead, 2880);
assert.equal(parsePersonal('9/15 @30 x').lead, 30);
assert.equal(parsePersonal('9/15 x').lead, null);
assert.equal(parsePersonal('9/15 @5').title, '@5');                  // a bare token is a title, not a lead
assert.equal(normalizeInput('۱۴:۳۰ @۱h جلسه ۲'), '14:30 @1h جلسه ۲');
assert.equal(normalizeInput('جلسه ۱۲:۳۰ بعد'), 'جلسه ۱۲:۳۰ بعد');
console.log('ok lead');

// ICS import
import { parseIcs } from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/events/icsImport.js';
const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261206', 'SUMMARY:Birthday\\, Ali', 'RRULE:FREQ=YEARLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART:20261206T093000', 'SUMMARY:Stand', ' up', 'RRULE:FREQ=WEEKLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART:20261207', 'SUMMARY:Gym', 'RRULE:FREQ=WEEKLY;INTERVAL=2', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART:bad', 'SUMMARY:skipped', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
assert.deepEqual(parseIcs(ics), ['9/15 Birthday, Ali', 'w1 9:30 Standup', '+14@1405/9/16 Gym']);
assert.ok(parseIcs(ics).every((i) => parsePersonal(i)));
console.log('ok ics');

// Qibla (reference bearings from public qibla tables, ±2°)
import { qiblaBearing, qiblaText } from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/qibla.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 2, a + ' vs ' + b);
near(qiblaBearing(35.6892, 51.389), 217);   // Tehran
near(qiblaBearing(40.7128, -74.006), 58.5); // New York
near(qiblaBearing(51.5074, -0.1278), 119);  // London
assert.equal(qiblaText(35.6892, 51.389), '↙ جنوب غربی (218°)');
console.log('ok qibla');

// Fasting markers
import Fasting from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/events/fastingEvents.js';
const fast = (y, m, d) => { const o = new Tarikh.TarikhObject(); o.islamic = [y, m, d]; const e = new Fasting(Tarikh, o).events[m][d]; return e && e[0][0]; };
assert.match(fast(1447, 9, 5)[0], /روز 5 ماه رمضان/);
assert.match(fast(1447, 3, 14)[0], /ایام‌البیض/);
assert.equal(fast(1447, 10, 1), undefined);               // Eid al-Fitr
assert.equal(fast(1447, 12, 13), undefined);              // tashreeq
const quietDays = [];
for (let d = 1; d <= 12; d++) { const e = fast(1447, 2, d); if (e) quietDays.push(e[4]); }
assert.ok(quietDays.length >= 2 && quietDays.every(Boolean), 'Mon/Thu only, quiet');
console.log('ok fasting');

// Pin / countdown
import { setPin, daysUntil } from '../extension/gnome_46-51/shamsi-calendar@javadr.github.io/events/personalEvents.js';
assert.equal(parsePersonal('9/15 # تولد').pin, true);
assert.equal(parsePersonal('9/15 # تولد').title, 'تولد');
assert.equal(parsePersonal('9/15 14:30 @1h # تولد').title, 'تولد');
assert.equal(parsePersonal('9/15 تولد').pin, false);
assert.equal(setPin('14:30 @1h x', true), '14:30 @1h # x');
assert.equal(setPin('# x', true), '# x');
assert.equal(setPin('14:30 # x', false), '14:30 x');
assert.equal(setPin('x', false), 'x');
assert.equal(daysUntil(parsePersonal('9/17 a'), sat), 2);
assert.equal(daysUntil(parsePersonal('9/15 a'), sat), 0);
assert.equal(daysUntil(parsePersonal('1/1 a'), sat), 105);          // Nowruz 1406, 1405 has 365 days: 15 Azar → 1 Farvardin
assert.equal(daysUntil(parsePersonal('1404/1/1 a'), sat), null);    // already past
console.log('ok pin');

// monthly day 31 clamps to the month's last day; ICS titles that look like syntax are neutralised
const m31 = parsePersonal('*/31 a');
assert.ok(occursOn(m31, day(1405, 7, 30)) && !occursOn(m31, day(1405, 7, 29)));   // Mehr has 30 days
assert.ok(occursOn(m31, day(1405, 1, 31)) && occursOn(m31, day(1405, 12, 29)));   // 1405 is not leap
const bad = parseIcs('BEGIN:VEVENT\nDTSTART:20261206\nSUMMARY:# 14:30 @5 x\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261206\nSUMMARY:@5 y\nEND:VEVENT')
  .map(parsePersonal);
assert.ok(bad.every((p) => p && !p.pin && p.lead === null && p.time === null), JSON.stringify(bad));
console.log('ok fixes');
