// Import an .ics file (Google, Apple, …) as personal events; output: an array of personal-events entries
// shortcut: only the start of each event is read (end, COUNT/UNTIL and exceptions are ignored);
// A Gregorian "every year/every month" repeat is mapped to a Jalali repeat of the same day (at most 1 day drift per year).
import * as Tarikh from '../Tarikh.js';

const unescape = (t) => t.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N') ? ' ' : c).replace(/\s+/g, ' ').trim();

// DTSTART → [year, month, day, hour|null, minute] in local time
function parseStart(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?$/.exec(value);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (m[4] === undefined) return [y, mo, d, null, 0];
  if (!m[6]) return [y, mo, d, +m[4], +m[5]];
  const t = new Date(Date.UTC(y, mo - 1, d, +m[4], +m[5])); // "Z" = UTC, converted to local time
  return [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()];
}

export function parseIcs(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT') {
      const item = ev && toPersonal(ev);
      if (item) out.push(item);
      ev = null;
      continue;
    }
    if (!ev) continue;
    const i = line.indexOf(':');
    if (i < 1) continue;
    ev[line.slice(0, i).split(';')[0].toUpperCase()] = line.slice(i + 1);
  }
  return out;
}

function toPersonal(ev) {
  const start = ev.DTSTART && parseStart(ev.DTSTART.trim());
  let title = ev.SUMMARY && unescape(ev.SUMMARY);
  if (!start || !title) return null;
  const [gy, gm, gd, hh, mm] = start;
  const jd = Tarikh.gregorian_to_julianDay(gy, gm, gd);
  const [y, m, d] = Tarikh.julianDay_to_persian(jd);
  const day = new Tarikh.TarikhObject();
  day.julianDay = jd;
  const rule = Object.fromEntries((ev.RRULE ?? '').split(';').map((kv) => kv.split('=')));
  const n = parseInt(rule.INTERVAL) || 1;
  let date = y + '/' + m + '/' + d;
  if (rule.FREQ === 'YEARLY' && n === 1) date = m + '/' + d;
  else if (rule.FREQ === 'MONTHLY' && n === 1) date = '*/' + d;
  else if (rule.FREQ === 'WEEKLY' && n === 1) date = 'w' + day.dayOfWeek;
  else if (rule.FREQ === 'WEEKLY' || rule.FREQ === 'DAILY') date = '+' + (n * (rule.FREQ === 'WEEKLY' ? 7 : 1)) + '@' + date;
  // A title that starts with a time like "14:30 ", "@5 " or "# " must not be read as event syntax: we put a ZWNJ in front of it
  if (/^(?:\d{1,2}:\d{2}|@\d+[mhd]?|#) /.test(title)) title = '\u200c' + title;
  const time = hh === null ? '' : hh + ':' + String(mm).padStart(2, '0') + ' ';
  return date + ' ' + time + title;
}
