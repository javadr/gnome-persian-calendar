// Personal events: "<date> [HH:MM] title", Jalali date. The date part is one of:
//   M/D      every year      Y/M/D      that day only
//   */D      every month     wN         every week (N: 0=Saturday … 6=Friday)
//   +N@Y/M/D every N days, starting from that day
// After the date there can be an optional "HH:MM" time and after that an optional "@N" reminder lead
// (N minutes, or with suffix h for hours and d for days; e.g. @30, @2h, @1d). An event without a time but with @ counts as 09:00.
// After them an optional "# " marker means "countdown below the calendar" (📌).
import * as Tarikh from '../Tarikh.js';
import { T } from '../i18n.js';

export const REPEATS = ['yearly', 'once', 'monthly', 'weekly', 'every:14', 'every:30'];

const num = (s) => parseInt(s, 10);

// Repeat rule from the date part; null if invalid
function parseDate(str) {
  let m;
  if ((m = /^(?:(\d+)\/)?(\d+)\/(\d+)$/.exec(str))) {
    const [mo, d] = [num(m[2]), num(m[3])];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return m[1] ? { kind: 'once', year: num(m[1]), month: mo, day: d } : { kind: 'yearly', year: null, month: mo, day: d };
  }
  if ((m = /^\*\/(\d+)$/.exec(str))) {
    const d = num(m[1]);
    return d >= 1 && d <= 31 ? { kind: 'monthly', day: d } : null;
  }
  if ((m = /^w([0-6])$/.exec(str))) return { kind: 'weekly', weekday: num(m[1]) };
  if ((m = /^\+(\d+)@(\d+)\/(\d+)\/(\d+)$/.exec(str))) {
    const [n, y, mo, d] = [num(m[1]), num(m[2]), num(m[3]), num(m[4])];
    if (n < 1 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { kind: 'every', n, anchor: Tarikh.persian_to_julianDay(y, mo, d), anchorText: y + '/' + mo + '/' + d };
  }
  return null;
}

export function parsePersonal(item) {
  const sp = item.indexOf(' ');
  const rule = sp > 0 ? parseDate(item.slice(0, sp)) : null;
  if (!rule) return null;
  let title = item.slice(sp + 1);
  let time = null;
  const t = /^(\d{1,2}):(\d{2}) /.exec(title);
  if (t && num(t[1]) <= 23 && num(t[2]) <= 59) {
    time = t[1] + ':' + t[2];
    title = title.slice(t[0].length);
  }
  let lead = null;
  const l = /^@(\d+)([mhd]?) /.exec(title);
  if (l) {
    lead = num(l[1]) * { '': 1, m: 1, h: 60, d: 1440 }[l[2]];
    title = title.slice(l[0].length);
  }
  const pin = title.startsWith('# ');
  if (pin) title = title.slice(2);
  return title ? { ...rule, time, lead, pin, title } : null;
}

// Converts Persian digits of the time and @reminder at the start of the input text back to Latin
export const normalizeInput = (text) => text.replace(/^(?:[۰-۹\d]{1,2}:[۰-۹\d]{2}(?= ))?(?: ?@[۰-۹\d]+[mhd]?(?= ))?/,
  (t) => t.replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));

// Puts the "# " marker after the time and @reminder in the input text (pin=true) or removes it
export const setPin = (text, pin) => text.replace(/^((?:\d{1,2}:\d{2} )?(?:@\d+[mhd]? )?)(?:# )?/, (_, head) => head + (pin ? '# ' : ''));

// Days until the first occurrence from `from` (a TarikhObject) onward; null if none within `max` days. Does not modify `from`.
export function daysUntil(p, from, max = 400) {
  const day = new Tarikh.TarikhObject();
  for (let i = 0; i <= max; i++) {
    day.julianDay = from.julianDay + i;
    if (occursOn(p, day)) return i;
  }
  return null;
}

// Does this event occur on `day` (a TarikhObject)?
export function occursOn(p, day) {
  switch (p.kind) {
    case 'yearly': return day.persianMonth === p.month && day.persianDay === p.day;
    case 'once': return day.persianYear === p.year && day.persianMonth === p.month && day.persianDay === p.day;
    // Day 31 (or 30 in Esfand) in a shorter month falls on that month's last day
    case 'monthly': return day.persianDay === Math.min(p.day, Tarikh.daysOfMonth_persian(day.persianYear, day.persianMonth));
    case 'weekly': return day.dayOfWeek === p.weekday;
    case 'every': { const k = day.julianDay - p.anchor; return k >= 0 && k % p.n === 0; }
  }
  return false;
}

// Repeat type key (one of REPEATS or "every:N") from the parsed event
export const repeatKey = (p) => p.kind === 'every' ? 'every:' + p.n : p.kind;

export function repeatLabel(key) {
  return { yearly: T('↻ هر سال'), once: T('۱× فقط این روز'), monthly: T('↻ هر ماه'), weekly: T('↻ هر هفته') }[key] ?? T('↻ هر ') + key.slice(6) + T(' روز');
}

// Date part to save: repeat type + selected day ([y, m, d] Jalali and dow = weekday)
export function personalDate(key, [y, m, d], dow) {
  switch (key) {
    case 'once': return y + '/' + m + '/' + d;
    case 'monthly': return '*/' + d;
    case 'weekly': return 'w' + dow;
    case 'yearly': return m + '/' + d;
  }
  return '+' + key.slice(6) + '@' + y + '/' + m + '/' + d;
}

// Persian "when" text for the settings list
export function describePersonal(p) {
  const text = {
    yearly: () => T('هر سال ') + p.day + ' ' + Tarikh.mName.shamsi[p.month],
    once: () => p.year + '/' + p.month + '/' + p.day,
    monthly: () => T('هر ماه، روز ') + p.day,
    weekly: () => T('هر ') + Tarikh.roozeHafteh[p.weekday],
    every: () => T('هر ') + p.n + T(' روز از ') + p.anchorText,
  }[p.kind]();
  const lead = p.lead === null ? '' : T(' — یادآوری ') + (p.lead % 1440 === 0 && p.lead ? p.lead / 1440 + T(' روز') : p.lead % 60 === 0 && p.lead ? p.lead / 60 + T(' ساعت') : p.lead + T(' دقیقه')) + T(' قبل');
  return text + (p.time ? ' — ' + p.time : '') + lead;
}

export default class evList {
  constructor(Tarikh, todayObj, list) {
    this.type = 'persian';
    this.symbol = '★';
    this.personal = true;
    this.colorKey = 'personal-color';
    this.events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
    for (const raw of list) {
      const p = parsePersonal(raw);
      if (!p || !occursOn(p, todayObj)) continue;
      (this.events[todayObj.persianMonth][todayObj.persianDay] ??= [[], false])[0].push([(p.time ? p.time + ' ' : '') + p.title, false, 0, raw]);
    }
  }
}
