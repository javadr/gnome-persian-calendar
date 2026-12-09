// Fasting markers (for that day only): Ramadan days, the Ayyam al-Bid and the recommended Monday/Thursday.
// Monday/Thursday are "quiet": they appear in the event list but the day number in the grid is not struck through.
export default class evList {
  constructor(Tarikh, todayObj) {
    this.type = 'islamic';
    this.symbol = '☽';
    this.events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
    const [m, d, dow] = [todayObj.islamicMonth, todayObj.islamicDay, todayObj.dayOfWeek];
    // Fasting forbidden: Eid al-Fitr, Eid al-Adha and the Days of Tashriq
    if ((m === 10 && d === 1) || (m === 12 && d >= 10 && d <= 13)) return;
    let item = null;
    if (m === 9) item = ['روز ' + d + ' ماه رمضان (روزه واجب)', false, 0, undefined, false];
    else if (d >= 13 && d <= 15) item = ['ایام‌البیض (روزه مستحب)', false, 0, undefined, false];
    else if (dow === 2 || dow === 5) item = ['روزه مستحب ' + (dow === 2 ? 'دوشنبه' : 'پنج‌شنبه'), false, 0, undefined, true];
    if (item) this.events[m][d] = [[item], false];
  }
}
