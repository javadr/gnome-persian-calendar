// Every Persian T('…') key in the UI code has an English entry, and English mode swaps month/weekday names.
import fs from 'node:fs';
import assert from 'node:assert';
import { L, T } from '../extension/persian-calendar-plus@javadr.github.io/i18n.js';
import * as Tarikh from '../extension/persian-calendar-plus@javadr.github.io/Tarikh.js';

const dir = 'extension/persian-calendar-plus@javadr.github.io/';
L.ui = 'en';
const missing = [];
for (const f of ['calendar.js', 'extension.js', 'prefs.js', 'sound.js', 'events/personalEvents.js']) {
  for (const m of fs.readFileSync(dir + f, 'utf8').matchAll(/\bT\((['"`])((?:\\.|(?!\1)[\s\S])*)\1\)/g)) {
    const key = eval(m[1] + m[2] + m[1]);
    if (/[؀-ۿ]/.test(key) && T(key) === key) missing.push(f + ': ' + key);
  }
}
assert.deepEqual(missing, [], 'missing English entries');
L.cal = 'en';
assert.equal(Tarikh.mName.shamsi[1], 'Farvardin');
assert.equal(Tarikh.roozeHafteh[0], 'Saturday');
L.cal = 'fa';
assert.equal(Tarikh.mName.shamsi[1], 'فروردین');
console.log('ok i18n');
