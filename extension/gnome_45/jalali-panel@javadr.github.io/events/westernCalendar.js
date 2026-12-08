// ابزار مشترک تقویم‌های غربی (آلمان، آمریکا، کانادا): تاریخ‌های ثابت، «n‌امین فلان‌روزِ ماه»، و روزهای وابسته به عید پاک.
// روزهای هفته مثل Tarikh: 0=شنبه، 1=یکشنبه، 2=دوشنبه، 3=سه‌شنبه، 4=چهارشنبه، 5=پنج‌شنبه، 6=جمعه.
export const SAT = 0, SUN = 1, MON = 2, TUE = 3, WED = 4, THU = 5, FRI = 6;

// عید پاک غربی (الگوریتم گاوس/ماینوس) → [ماه، روز]
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

// سازنده: rules = [ [نوع، ...آرگومان، عنوان، تعطیل؟], ... ] → events[ماه][روز] = [[ [عنوان، تعطیل؟، shadi] ], روزِ تعطیل؟]
//   ['fix', m, d]            تاریخ ثابت
//   ['nth', m, n, dow]       n‌امین dow ماه m
//   ['last', m, dow]         آخرین dow ماه m
//   ['onOrBefore', m, d, dow] آخرین dow تا (و شامل) m/d
//   ['easter', offset]       offset روز نسبت به عید پاک
//   ['fn', (year, T) => [m, d] | null]
//   ['evenYears', rule]      فقط سال‌های زوج (انتخابات آمریکا)
export function buildEvents(T, year, rules) {
  const events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
  const fromJD = (jd) => { const g = T.julianDay_to_gregorian(jd); return [g[1], g[2]]; };
  const jd = (m, d) => T.gregorian_to_julianDay(year, m, d);
  const resolve = (r) => {
    switch (r[0]) {
      case 'fix': return [[r[1], r[2]], 3];
      case 'nth': return [fromJD(T.firstNthDayOfWeek_in_gregorianMonth(year, r[1], r[3]) + 7 * (r[2] - 1)), 4];
      case 'last': return [fromJD(T.lastNthDayOfWeek_in_gregorianMonth(year, r[1], r[2])), 3];
      case 'onOrBefore': { const j = jd(r[1], r[2]); return [fromJD(j - ((7 + ((j + 2) % 7) - r[3]) % 7)), 4]; }
      case 'easter': { const [m, d] = easter(year); return [fromJD(jd(m, d) + r[1]), 2]; }
      case 'fn': return [r[1](year, T, jd, fromJD), 2];
      case 'evenYears': return year % 2 === 0 ? resolve(r[1]) : [null, 0];
    }
    throw new Error('unknown rule ' + r[0]);
  };
  for (const r of rules) {
    const inner = r[0] === 'evenYears' ? r[1] : r;
    const [date] = resolve(r);
    if (!date) continue;
    const [title, holiday] = [inner[inner.length - 2], inner[inner.length - 1]];
    const [m, d] = date;
    const cur = events[m][d] ?? [[], false];
    cur[0].push([title, holiday, 0]);
    cur[1] = cur[1] || holiday;
    events[m][d] = cur;
  }
  return events;
}
