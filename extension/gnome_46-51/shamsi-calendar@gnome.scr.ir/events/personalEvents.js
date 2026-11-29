// رویدادهای شخصی: "M/D عنوان" (هر سال) یا "Y/M/D عنوان" (فقط همان سال)، تاریخ شمسی.
// بعد از تاریخ می‌تواند ساعت اختیاری "HH:MM" بیاید (برای یادآوری).
export const PERSONAL_RE = /^(?:(\d+)\/)?(\d+)\/(\d+) (?:(\d{1,2}:\d{2}) )?(.+)$/;

export function parsePersonal(item) {
  const m = PERSONAL_RE.exec(item);
  if (!m) return null;
  let [, y, mo, d, time, title] = m;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (time && (+time.split(':')[0] > 23 || +time.split(':')[1] > 59)) { title = time + ' ' + title; time = null; }
  return { year: y ? +y : null, month: +mo, day: +d, time: time ?? null, title };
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
      if (!p || (p.year && p.year !== todayObj.persianYear)) continue;
      (this.events[p.month][p.day] ??= [[], false])[0].push([(p.time ? p.time + ' ' : '') + p.title, false, 0, raw]);
    }
  }
}
