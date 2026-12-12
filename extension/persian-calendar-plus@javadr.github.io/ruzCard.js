import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Pango from 'gi://Pango';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { Str, getPrayTimeSetting, lucide } from './otherFunctions.js';
import { tip } from './tooltip.js';
import { T, isRtl } from './i18n.js';
import * as Tarikh from './Tarikh.js';
import * as Events from './Events.js';

// Palette per theme id (-thm0 dark, -thm1 light). Accent = tile turquoise, signal = saffron; text contrast >= 4.5:1 on the surface
const PALETTE = {
  '-thm0': { surface: '#242424', content: '#eeeeee', muted: '#a0a0a0', accent: '#3cc9bb', signal: '#ffb347', line: '#3a3a3a' },
  '-thm1': { surface: '#fafafa', content: '#2c2c2c', muted: '#666666', accent: '#0b7a75', signal: '#a85500', line: '#d8d8d8' },
};

// Day-first glance card (right-click menu): today's date in three calendars, the next prayer, one merged timeline of
// prayers + timed personal events with a "now" line, the nearest countdown, and the footer actions.
// Returns { item, refresh }: `item` goes into a PopupMenu, `refresh()` rebuilds it (call when the menu opens).
export function createRuzCard({ schema, themeId, prayTimes, nextHolidayText, pinnedLines, actions }) {
  const c = PALETTE[themeId] ?? PALETTE['-thm0'];
  const rtl = isRtl();
  const start = rtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
  const num = (s) => Str.numbersFormat(s);
  const pad = (n) => String(n).padStart(2, '0');

  const item = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
  const root = new St.BoxLayout({
    orientation: Clutter.Orientation.VERTICAL, x_expand: true,
    style: `width: 20em; spacing: 0.6em; padding: 0.4em 0.6em; background-color: ${c.surface}; color: ${c.content}; border-radius: 1em;`,
  });
  item.add_child(root);

  // Long event titles must not widen the card: one line, cut with …, full text in the tooltip
  const clip = (w, full) => { w.clutter_text.set_ellipsize(Pango.EllipsizeMode.END); tip(w, full); return w; };
  const label = (text, style = '', extra = {}) => new St.Label({ text, style: `color: ${c.content}; ${ta} ${style}`, x_align: start, ...extra });
  // Persian: children are added in reverse so the first one sits at the right edge (St.BoxLayout does not mirror by itself)
  const put = (box, ...kids) => { (rtl ? kids.reverse() : kids).forEach((k) => k && box.add_child(k)); return box; };
  const ta = rtl ? 'text-align: right;' : '';
  const rule = () => new St.Widget({ style: `height: 1px; background-color: ${c.line};`, x_expand: true });

  // One row: time column + text, mirrored in Persian
  const row = (time, text, { color = c.content, bold = false, bar = null, hint = '' } = {}) => {
    const r = new St.BoxLayout({ x_expand: true, style: `spacing: 0.8em; ${bar ? `border-${rtl ? 'right' : 'left'}: 2px solid ${bar}; padding-${rtl ? 'right' : 'left'}: 0.5em;` : ''}` });
    const t = new St.Label({ text: num(time), style: `color: ${c.muted}; min-width: 3em;` });
    const x = clip(new St.Label({ text: num(text), x_expand: true, reactive: true, track_hover: true, style: `color: ${color}; font-weight: ${bold ? 'bold' : 'normal'}; min-width: 0; ${ta}` }), num(text));
    return put(r, t, x, hint ? new St.Label({ text: num(hint), style: `color: ${c.signal};` }) : null);
  };

  const timeline = (now, today) => {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const items = [];
    // Prayers (main method), honoring the per-time "show" setting
    const PT = prayTimes;
    PT.setMethod(schema.get_string('praytime-calc-method-main'));
    const times = PT.getTimes(now, [schema.get_double('praytime-lat'), schema.get_double('praytime-lng')]);
    for (const k in PT.persianMap) {
      const s = getPrayTimeSetting(k, schema);
      if (s.ShowTime === 'never' || (s.ShowTime === 'ramazan' && today.islamicMonth !== 9)) continue;
      const m = Str.timeStrToMinutes(times[k], false);
      if (Number.isFinite(m)) items.push({ m, time: times[k], text: PT.persianMap[k], prayer: true });
    }
    // Events: "HH:MM title" personal events join the timeline, the rest are listed above it as all-day lines
    const allDay = [];
    for (const ev of new Events.Events(today, schema).getEvents()[0]) {
      const t = /^(\d{1,2}):(\d{2}) (.*)$/.exec(ev.event);
      if (ev.personal && t) items.push({ m: +t[1] * 60 + +t[2], time: pad(+t[1]) + ':' + t[2], text: t[3], personal: true });
      else allDay.push(ev);
    }
    items.sort((a, b) => a.m - b.m);
    const next = items.find((i) => i.prayer && i.m > nowMin);
    return { items, allDay, next, nowMin };
  };

  const refresh = () => {
    root.destroy_all_children();
    const now = new Date();
    const today = new Tarikh.TarikhObject();
    const { items, allDay, next, nowMin } = timeline(now, today);

    // Header: big day numeral, then month/year/weekday and the other two calendars
    const head = new St.BoxLayout({ x_expand: true, style: 'spacing: 0.8em;' });
    const dayNum = (new St.Label({ text: num(String(today.persianDay)), style: `font-size: 3.2em; font-weight: 200; color: ${c.accent};`, y_align: Clutter.ActorAlign.CENTER }));
    const names = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, y_align: Clutter.ActorAlign.CENTER, x_expand: true });
    names.add_child(label(num(Str.dateStrFormat('%WW', 0, today.persianMonth, today.persianYear, today.dayOfWeek, 'persian')), 'font-weight: bold;'));
    names.add_child(label(num(Str.dateStrFormat('%MM %Y', 0, today.persianMonth, today.persianYear, today.dayOfWeek, 'persian'))));
    const sub = `font-size: 0.85em; color: ${c.muted};`;
    names.add_child(label(num(Str.dateStrFormat('%d %mm %Y', today.gregorianDay, today.gregorianMonth, today.gregorianYear, today.dayOfWeek, 'gregorian')), sub));
    names.add_child(label(num(Str.dateStrFormat('%d %MM %Y', today.islamicDay, today.islamicMonth, today.islamicYear, today.dayOfWeek, 'islamic')), sub));
    // Week number (same Tuesday rule as the grid) and day of the year
    const y = today.persianYear, m = today.persianMonth, d = today.persianDay;
    const doy = (m < 7 ? (m - 1) * 31 : 186 + (m - 7) * 30) + d;
    const yLen = (yr) => Tarikh.is_persian_leap(yr) ? 366 : 365;
    let tue = doy + 3 - today.dayOfWeek; // this row's Tuesday
    if (tue > yLen(y)) tue = 1; else if (tue < 1) tue += yLen(y - 1);
    names.add_child(label(num(T('هفته ') + (Math.floor((tue - 1) / 7) + 1) + ' · ' + T('روز ') + doy + T(' از سال')), sub));
    put(head, dayNum, names);
    root.add_child(head);

    // Next prayer with countdown
    if (next) {
      const left = next.m - nowMin;
      root.add_child(rule());
      root.add_child(row(next.time, next.text, { color: c.accent, bold: true, hint: Math.floor(left / 60) + ':' + pad(left % 60) }));
    }

    // All-day events (holidays in the signal color)
    if (allDay.length) {
      root.add_child(rule());
      for (const ev of allDay.slice(0, 4)) root.add_child(row(ev.symbol, ev.event.replace(/\s*[(（][^)）]*[)）]/g, ''), { color: ev.holiday ? c.signal : c.content }));
    }

    // Timeline with the now line
    if (items.length) {
      root.add_child(rule());
      let nowDrawn = false;
      const nowLine = () => {
        const l = new St.BoxLayout({ x_expand: true, style: 'spacing: 0.5em;', y_align: Clutter.ActorAlign.CENTER });
        return put(l, new St.Label({ text: num(pad(now.getHours()) + ':' + pad(now.getMinutes())), style: `color: ${c.signal}; font-weight: bold; min-width: 3em;` }),
          new St.Widget({ style: `height: 2px; background-color: ${c.signal};`, x_expand: true, y_align: Clutter.ActorAlign.CENTER }));
      };
      for (const i of items) {
        if (!nowDrawn && i.m > nowMin) { root.add_child(nowLine()); nowDrawn = true; }
        root.add_child(row(i.time, i.text, { bar: i.personal ? c.accent : null, color: i.m < nowMin ? c.muted : c.content }));
      }
      if (!nowDrawn) root.add_child(nowLine());
    }

    // Nearest countdowns: next holiday + pinned events
    const countdowns = [nextHolidayText(today), ...pinnedLines(today)].filter(Boolean);
    if (countdowns.length) {
      root.add_child(rule());
      for (const t of countdowns) root.add_child(clip(label('📌 ' + t, `color: ${c.muted}; min-width: 0;`, { reactive: true, track_hover: true }), t));
    }

    // Footer: the old menu actions as flat Lucide icon buttons + open the full calendar
    root.add_child(rule());
    const foot = new St.BoxLayout({ x_expand: true, style: 'spacing: 0.4em;' });
    const btns = [];
    for (const [name, text, fn] of actions) {
      const b = new St.Button({
        child: new St.Icon({ gicon: lucide(name, c.content), icon_size: 20 }),
        reactive: true, can_focus: true, track_hover: true, accessible_name: text,
        style: 'padding: 0.4em; border-radius: 0.6em; min-width: 20px; min-height: 20px;',
      });
      b.connect('clicked', fn);
      tip(b, text);
      btns.push(b);
    }
    put(foot, ...btns, new St.Widget({ x_expand: true })); // spacer: buttons hug the start edge
    root.add_child(foot);
  };

  return { item, refresh };
}
