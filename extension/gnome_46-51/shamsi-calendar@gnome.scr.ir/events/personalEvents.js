// رویدادهای شخصی: "M/D عنوان" (هر سال) یا "Y/M/D عنوان" (فقط همان سال)، تاریخ شمسی
export default class evList {
  constructor(Tarikh, todayObj, list) {
    this.type = 'persian';
    this.symbol = '★';
    this.personal = true;
    this.events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
    for (const s of list) {
      const m = /^(?:(\d+)\/)?(\d+)\/(\d+) (.+)$/.exec(s);
      if (!m) continue;
      const [, y, mo, d, title] = m;
      if ((y && +y !== todayObj.persianYear) || mo < 1 || mo > 12 || d < 1 || d > 31) continue;
      (this.events[+mo][+d] ??= [[], false])[0].push([title, false, 0]);
    }
  }
}
