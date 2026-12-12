import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { L } from './i18n.js';

Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

// Raw icon SVGs, filled once by preloadIcons() so no synchronous file IO happens while rendering
const iconSvgs = new Map();
export const preloadIcons = async () => {
  if (iconSvgs.size) return;
  const dir = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('icons');
  const infos = await dir.enumerate_children_async('standard::name', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
  const files = await infos.next_files_async(1000, GLib.PRIORITY_DEFAULT, null);
  await Promise.all(files.map(async info => {
    const [bytes] = await dir.get_child(info.get_name()).load_contents_async(null);
    iconSvgs.set(info.get_name().replace(/\.svg$/, ''), new TextDecoder().decode(bytes));
  }));
};

// icons/<name>.svg as a GIcon with the stroke recolored (the shell cannot recolor non-symbolic SVGs)
export const lucide = (name, color = '#eeeeee') => {
  const svg = iconSvgs.get(name)?.replace(/currentColor/g, color);
  return svg ? new Gio.BytesIcon({ bytes: new GLib.Bytes(new TextEncoder().encode(svg)) }) : null;
};

export const Str = {

  numbersFormat: (str, out = L.num) => {
    let enums = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    let pnums = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    return (out === 'fa') ? replaceStr(enums, pnums, str) : replaceStr(pnums, enums, str);
  },

  dateStrFormat: (format, day, month, year, dow, calendar) => {
    let phrases = {
      gregorian: {
        monthShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
        monthLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
        weekdayShort: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        weekdayLong: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      },
      persian: {
        monthShort: ['فرو', 'ارد', 'خرد', 'تیر', 'مرد', 'شهر', 'مهر', 'آبا', 'آذر', 'دی', 'بهم', 'اسف'],
        monthLong: ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
        weekdayShort: ['شـ', 'یـ', 'د', 'سـ', 'چـ', 'پـ', 'جـ'],
        weekdayLong: ['شنبه', 'یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'],
      },
      islamic: {
        monthShort: ['محر', 'صفر', 'رب۱', 'رب۲', 'جم۱', 'جم۲', 'رجب', 'شعب', 'رمض', 'شوا', 'ذیق', 'ذیح'],
        monthLong: ['محرم', 'صفر', 'ربیع‌الاول', 'ربیع‌الثانی', 'جمادی‌الاول', 'جمادی‌الثانی', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذیقعده', 'ذیحجه'],
        weekdayShort: ['س', 'ا', 'ا', 'ث', 'ا', 'خ', 'ج'],
        weekdayLong: ['‫السبت', '‫الأحد', '‫الاثنين', '‫الثلاثاء', '‫الأربعاء', '‫الخميس', '‫الجمعة'],
      }
    };
    if (L.cal === 'en') {
      phrases.persian = {
        monthShort: ['Far', 'Ord', 'Kho', 'Tir', 'Mor', 'Sha', 'Meh', 'Aba', 'Aza', 'Dey', 'Bah', 'Esf'],
        monthLong: ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'],
        weekdayShort: phrases.gregorian.weekdayShort, weekdayLong: phrases.gregorian.weekdayLong,
      };
      phrases.islamic = {
        monthShort: ['Muh', 'Saf', 'Rb1', 'Rb2', 'Jm1', 'Jm2', 'Raj', 'Sha', 'Ram', 'Shw', 'DhQ', 'DhH'],
        monthLong: ['Muharram', 'Safar', "Rabi' I", "Rabi' II", 'Jumada I', 'Jumada II', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qi'dah", 'Dhu al-Hijjah'],
        weekdayShort: phrases.gregorian.weekdayShort, weekdayLong: phrases.gregorian.weekdayLong,
      };
    }
    let find = ['%Y', '%y', '%MM', '%mm', '%M', '%m', '%D', '%d', '%WW', '%ww'];
    let replaceArr = [
      year,
      (year + '').slice(-2),
      phrases[calendar].monthLong[month - 1],
      phrases[calendar].monthShort[month - 1],
      ('0' + (month)).slice(-2),
      month,
      ('0' + day).slice(-2),
      day,
      phrases[calendar].weekdayLong[dow],
      phrases[calendar].weekdayShort[dow],
    ];
    return replaceStr(find, replaceArr, format);
  },

  timeStrToMinutes: (timeStr, convertH0toH24 = true) => {
    let [hour, min] = timeStr.split(':');
    hour = parseInt(hour);
    if (convertH0toH24 && hour === 0) hour = 24; // fix midnight bug:0<23
    return ((hour * 60) + parseInt(min));
  }

}

const replaceStr = (search, substitute, subject) => {
  subject = subject.toString();
  for (let i in search) subject = subject.split(search[i]).join(substitute[i]);
  return subject;
}

export function getPrayTimeSetting(tName, schema) {
  // stored as "ShowTime,TextNotify,PlaySound,CalcMethod,SoundId"
  const [
    ShowTime,
    TextNotify,
    PlaySound,
    CalcMethod,
    SoundId
  ] = schema.get_string('praytime-' + tName + '-setting').split(',');
  return {
    ShowTime,
    TextNotify,
    PlaySound,
    CalcMethod,
    SoundId
  };
}
