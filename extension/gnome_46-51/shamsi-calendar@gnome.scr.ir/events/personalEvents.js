// رویدادهای شخصی: "<تاریخ> [HH:MM] عنوان"، تاریخ شمسی. بخش «تاریخ» یکی از این‌هاست:
//   M/D      هر سال          Y/M/D      فقط همان روز
//   */D      هر ماه          wN         هر هفته (N: ۰=شنبه … ۶=جمعه)
//   +N@Y/M/D هر N روز، از آن روز به بعد
// بعد از تاریخ می‌تواند ساعت اختیاری "HH:MM" و بعد از آن زمان یادآوری اختیاری "@N" بیاید
// (N دقیقه، یا با پسوند h ساعت و d روز؛ مثلاً @30 ، @2h ، @1d). رویداد بدون ساعت با @ ساعت ۹ صبح حساب می‌شود.
// بعد از آن‌ها نشانه‌ی اختیاری "# " یعنی «شمارش معکوس زیر تقویم» (📌).
import * as Tarikh from '../Tarikh.js';

export const REPEATS = ['yearly', 'once', 'monthly', 'weekly', 'every:14', 'every:30'];

const num = (s) => parseInt(s, 10);

// قاعده‌ی تکرار از روی بخش تاریخ؛ null اگر نامعتبر باشد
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

// ارقام فارسیِ ساعت و @یادآوری در ابتدای متن ورودی را به لاتین برمی‌گرداند
export const normalizeInput = (text) => text.replace(/^(?:[۰-۹\d]{1,2}:[۰-۹\d]{2}(?= ))?(?: ?@[۰-۹\d]+[mhd]?(?= ))?/,
  (t) => t.replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));

// نشانه‌ی «# » را بعد از ساعت و @یادآوری در متن ورودی می‌گذارد (pin=true) یا برمی‌دارد
export const setPin = (text, pin) => text.replace(/^((?:\d{1,2}:\d{2} )?(?:@\d+[mhd]? )?)(?:# )?/, (_, head) => head + (pin ? '# ' : ''));

// چند روز تا اولین رخداد از `from` (TarikhObject) به بعد؛ null اگر در `max` روز نباشد. `from` را تغییر نمی‌دهد.
export function daysUntil(p, from, max = 400) {
  const day = new Tarikh.TarikhObject();
  for (let i = 0; i <= max; i++) {
    day.julianDay = from.julianDay + i;
    if (occursOn(p, day)) return i;
  }
  return null;
}

// آیا این رویداد در روز `day` (یک TarikhObject) رخ می‌دهد؟
export function occursOn(p, day) {
  switch (p.kind) {
    case 'yearly': return day.persianMonth === p.month && day.persianDay === p.day;
    case 'once': return day.persianYear === p.year && day.persianMonth === p.month && day.persianDay === p.day;
    // روز ۳۱ (یا ۳۰ در اسفند) در ماه کوتاه‌تر روی آخرین روز همان ماه می‌افتد
    case 'monthly': return day.persianDay === Math.min(p.day, Tarikh.daysOfMonth_persian(day.persianYear, day.persianMonth));
    case 'weekly': return day.dayOfWeek === p.weekday;
    case 'every': { const k = day.julianDay - p.anchor; return k >= 0 && k % p.n === 0; }
  }
  return false;
}

// کلید نوع تکرار (یکی از REPEATS یا "every:N") از روی رویداد تجزیه‌شده
export const repeatKey = (p) => p.kind === 'every' ? 'every:' + p.n : p.kind;

export function repeatLabel(key) {
  return { yearly: '↻ هر سال', once: '۱× فقط این روز', monthly: '↻ هر ماه', weekly: '↻ هر هفته' }[key] ?? '↻ هر ' + key.slice(6) + ' روز';
}

// بخش تاریخ برای ذخیره: نوع تکرار + روز انتخاب‌شده ([y, m, d] شمسی و dow = روز هفته)
export function personalDate(key, [y, m, d], dow) {
  switch (key) {
    case 'once': return y + '/' + m + '/' + d;
    case 'monthly': return '*/' + d;
    case 'weekly': return 'w' + dow;
    case 'yearly': return m + '/' + d;
  }
  return '+' + key.slice(6) + '@' + y + '/' + m + '/' + d;
}

// متن فارسی «چه زمانی» برای فهرست تنظیمات
export function describePersonal(p) {
  const week = ['شنبه', 'یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
  const text = {
    yearly: () => 'هر سال ' + p.day + ' ' + Tarikh.mName.shamsi[p.month],
    once: () => p.year + '/' + p.month + '/' + p.day,
    monthly: () => 'هر ماه، روز ' + p.day,
    weekly: () => 'هر ' + week[p.weekday],
    every: () => 'هر ' + p.n + ' روز از ' + p.anchorText,
  }[p.kind]();
  const lead = p.lead === null ? '' : ' — یادآوری ' + (p.lead % 1440 === 0 && p.lead ? p.lead / 1440 + ' روز' : p.lead % 60 === 0 && p.lead ? p.lead / 60 + ' ساعت' : p.lead + ' دقیقه') + ' قبل';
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
