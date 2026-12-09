// System calendar events for the same day (read-only)
export default class evList {
  constructor(Tarikh, todayObj, systemCalendar) {
    this.type = 'persian';
    this.symbol = '◈';
    this.colorKey = 'system-color';
    this.events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
    const titles = systemCalendar.eventsForDay(todayObj.gregorianYear, todayObj.gregorianMonth, todayObj.gregorianDay);
    if (titles.length) this.events[todayObj.persianMonth][todayObj.persianDay] = [titles.map((t) => [t, false, 0]), false];
  }
}
