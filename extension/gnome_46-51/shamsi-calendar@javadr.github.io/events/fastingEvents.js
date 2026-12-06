// نشانه‌های روزه (فقط برای همان روز): روزهای ماه رمضان، ایام‌البیض و دوشنبه/پنج‌شنبه‌ی مستحب.
// دوشنبه/پنج‌شنبه «ساکت» است: در فهرست مناسبت‌ها می‌آید ولی عدد روز در جدول خط نمی‌خورد.
export default class evList {
  constructor(Tarikh, todayObj) {
    this.type = 'islamic';
    this.symbol = '☽';
    this.events = [[], [], [], [], [], [], [], [], [], [], [], [], []];
    const [m, d, dow] = [todayObj.islamicMonth, todayObj.islamicDay, todayObj.dayOfWeek];
    // روزه حرام: عید فطر، عید قربان و ایام تشریق
    if ((m === 10 && d === 1) || (m === 12 && d >= 10 && d <= 13)) return;
    let item = null;
    if (m === 9) item = ['روز ' + d + ' ماه رمضان (روزه واجب)', false, 0, undefined, false];
    else if (d >= 13 && d <= 15) item = ['ایام‌البیض (روزه مستحب)', false, 0, undefined, false];
    else if (dow === 2 || dow === 5) item = ['روزه مستحب ' + (dow === 2 ? 'دوشنبه' : 'پنج‌شنبه'), false, 0, undefined, true];
    if (item) this.events[m][d] = [[item], false];
  }
}
