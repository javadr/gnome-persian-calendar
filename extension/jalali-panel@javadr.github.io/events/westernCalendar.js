// Shared helpers for the Western calendars (Germany, USA, Canada): fixed dates, "the nth weekday of a month", and Easter-relative days.
// Weekdays as in Tarikh: 0=Saturday, 1=Sunday, 2=Monday, 3=Tuesday, 4=Wednesday, 5=Thursday, 6=Friday.
export const SAT = 0, SUN = 1, MON = 2, TUE = 3, WED = 4, THU = 5, FRI = 6;

// Western Easter (Gauss/Meeus algorithm) → [month, day]
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

// Builder: rules = [ [type, ...args, title, holiday?], ... ] → events[month][day] = [[ [title, holiday?, shadi] ], dayIsHoliday?]
//   ['fix', m, d]            fixed date
//   ['nth', m, n, dow]       nth dow of month m
//   ['last', m, dow]         last dow of month m
//   ['onOrBefore', m, d, dow] last dow up to (and including) m/d
//   ['easter', offset]       offset days relative to Easter
//   ['fn', (year, T) => [m, d] | null]
//   ['evenYears', rule]      even years only (US elections)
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

// Rules shared by two countries: identical date, holiday flag and (country-neutral) text, so Events.js shows each once as "US·CA" / "DE·AT".
// Anything with country-specific wording or a different holiday flag stays in that country's own file.
export const COMMON_NA = [ // United States + Canada
  ['fix', 1, 1, 'سال نو (New Year\'s Day) — ۱ ژانویه؛ تعطیل رسمی (فدرال)', true],
  ['fix', 2, 2, 'روز مارموت (Groundhog Day) — ۲ فوریه؛ طبق باور عامیانه، اگر مارموت از لانه بیرون بیاید و سایه‌اش را ببیند، شش هفته‌ی دیگر هم زمستان ادامه دارد', false],
  ['fix', 2, 14, 'روز عشاق (Valentine\'s Day) — ۱۴ فوریه؛ گل، شکلات و کارت هدیه می‌دهند. شبیه «سپندارمذگان» ایرانی، روز عشق و زمین', false],
  ['easter', 0, 'عید پاک (Easter) — به یاد رستاخیز عیسی، مهم‌ترین جشن مسیحی؛ یکشنبه؛ تخم‌مرغ رنگی و شکلات', false],
  ['fix', 4, 22, 'روز زمین (Earth Day) — ۲۲ آوریل؛ روز جهانی حفاظت از محیط زیست که نخستین‌بار در آمریکا (۱۹۷۰) برگزار شد', false],
  ['nth', 5, 2, SUN, 'روز مادر (Mother\'s Day) — دومین یکشنبه‌ی مه. در ایران «روز زن و مادر» با زادروز حضرت فاطمه (۲۰ جمادی‌الثانی) برگزار می‌شود', false],
  ['nth', 6, 3, SUN, 'روز پدر (Father\'s Day) — سومین یکشنبه‌ی ژوئن. در ایران روز پدر همزمان با زادروز امام علی (۱۳ رجب) است', false],
  ['fix', 10, 31, 'هالووین (Halloween) — ۳۱ اکتبر؛ کودکان لباس‌های ترسناک می‌پوشند و از در خانه‌ها شیرینی می‌گیرند (Trick-or-Treat)؛ شبیه رسم قاشق‌زنی چهارشنبه‌سوری', false],
  ['nth', 11, 1, SUN, 'پایان ساعت تابستانی (DST) — ساعت یک ساعت عقب می‌رود؛ نخستین یکشنبه‌ی نوامبر، ساعت ۲ بامداد به ۱ برمی‌گردد', false],
  ['fix', 12, 24, 'شب کریسمس (Christmas Eve) — ۲۴ دسامبر؛ شام و دورهمی خانوادگی؛ تعطیل رسمی نیست، ولی بسیاری زودتر تعطیل می‌کنند', false],
  ['fix', 12, 25, 'کریسمس (Christmas Day) — ۲۵ دسامبر؛ جشن میلاد عیسی مسیح؛ تعطیل فدرال و هدیه دادن زیر درخت کاج', true],
  ['fix', 12, 31, 'شب سال نو (New Year\'s Eve) — ۳۱ دسامبر؛ شمارش معکوس و آتش‌بازی', false],
];

// Advent: n = the nth Sunday before Christmas
const advent = (n) => (year, T, jd, fromJD) => {
  const j = jd(12, 24); const sun = j - ((7 + ((j + 2) % 7) - SUN) % 7);
  return fromJD(sun - (4 - n) * 7);
};
export const COMMON_DACH = [ // Germany + Austria
  ['fix', 2, 14, 'روز عشاق (Valentinstag) — ۱۴ فوریه؛ گل و شکلات هدیه می‌دهند', false],
  ['easter', -47, 'سه‌شنبه‌ی کارناوال (Faschingsdienstag) — آخرین روز کارناوال (فاشینگ)، درست پیش از آغاز روزه‌ی چهل‌روزه‌ی مسیحی', false],
  ['easter', -46, 'چهارشنبه‌ی خاکستر (Aschermittwoch) — پایان کارناوال و آغاز چهل روز روزه‌ی مسیحی پیش از عید پاک', false],
  ['last', 3, SUN, 'آغاز ساعت تابستانی اروپا (ساعت یک ساعت جلو می‌رود) — آخرین یکشنبه‌ی مارس؛ ساعت ۲ بامداد به ۳ می‌رسد. اختلاف ساعت آلمان و اتریش با ایران از ۲ ساعت و ۳۰ دقیقه به ۱ ساعت و ۳۰ دقیقه کاهش می‌یابد (ایران ساعت تابستانی ندارد)', false],
  ['easter', -7, 'یکشنبه‌ی نخل (Palmsonntag) — یکشنبه‌ی پیش از عید پاک؛ به یاد ورود عیسی به اورشلیم و آغاز «هفته‌ی مقدس»', false],
  ['easter', -3, 'پنجشنبه‌ی مقدس (Gründonnerstag) — به یاد شام آخر عیسی با شاگردانش', false],
  ['easter', 1, 'دوشنبه‌ی عید پاک (Ostermontag) — دومین روز عید پاک؛ تعطیل رسمی سراسری و دورهمی خانوادگی', true],
  ['nth', 5, 2, SUN, 'روز مادر (Muttertag) — دومین یکشنبه‌ی مه؛ به مادر گل و هدیه می‌دهند', false],
  ['easter', 49, 'پنتیکاست (Pfingstsonntag) — پنجاه روز پس از عید پاک؛ به یاد نزول روح‌القدس بر حواریون و زایش کلیسا؛ تعطیل رسمی', true],
  ['easter', 50, 'دوشنبه‌ی پنتیکاست (Pfingstmontag) — تعطیل رسمی سراسری؛ بسیاری سفر کوتاهی می‌روند', true],
  ['last', 10, SUN, 'پایان ساعت تابستانی اروپا (ساعت یک ساعت عقب می‌رود) — آخرین یکشنبه‌ی اکتبر؛ ساعت ۳ به ۲ بامداد برمی‌گردد. اختلاف ساعت آلمان و اتریش با ایران دوباره ۲ ساعت و ۳۰ دقیقه می‌شود', false],
  ['fn', advent(1), 'یکشنبه‌ی اول ایام انتظار (1. Advent) — آغاز ایام انتظار؛ چهار هفته‌ی انتظار برای کریسمس؛ تاج گل با چهار شمع (هر یکشنبه یکی) و بازارهای کریسمس', false],
  ['fn', advent(2), 'یکشنبه‌ی دوم ایام انتظار (2. Advent) — دومین شمع تاج ایام انتظار روشن می‌شود', false],
  ['fn', advent(3), 'یکشنبه‌ی سوم ایام انتظار (3. Advent) — سومین شمع تاج ایام انتظار روشن می‌شود', false],
  ['fn', advent(4), 'یکشنبه‌ی چهارم ایام انتظار (4. Advent) — چهارمین شمع؛ آخرین یکشنبه‌ی پیش از کریسمس', false],
];
