import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { Str } from './otherFunctions.js';
import { T } from './i18n.js';
import * as Tarikh from './Tarikh.js';
import * as Events from './Events.js';

// Shows our events in GNOME's own date menu (Today list and the dots in its calendar).
// This patches the current event source; unlocking the session creates a new one.
export function patchDateMenuEvents(schema) {
  const src = Main.panel.statusArea.dateMenu?._eventSource;
  if (!src) return () => { };

  const cache = new Map();
  const ours = (day) => {
    const key = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
    if (!cache.has(key)) {
      const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
      const list = new Events.Events(new Tarikh.TarikhObject(noon.getTime()), schema).getEvents()[0]
        .filter((e) => !e.quiet && e.symbol !== '◈') // ◈ = the system calendar itself; avoid duplicates
        .map((e) => Str.numbersFormat(e.symbol + ' ' + e.event.trim().split(' — ')[0] + (e.holiday ? T(' (تعطیل)') : '')));
      cache.set(key, list);
    }
    return cache.get(key);
  };

  const { getEvents, hasEvents } = Object.getPrototypeOf(src);
  src.getEvents = function (begin, end) {
    if (!begin || !end) return getEvents.call(this, begin, end); // GNOME also calls this before a day is selected
    const mine = [];
    const d = new Date(begin.getFullYear(), begin.getMonth(), begin.getDate());
    for (let n = 0; d < end && n < 62; n++, d.setDate(d.getDate() + 1)) {
      const next = new Date(d); next.setDate(next.getDate() + 1);
      ours(d).forEach((summary, i) => mine.push({ id: `jalali-${n}-${i}`, date: new Date(d), end: next, summary, allDay: true }));
    }
    return [...mine, ...getEvents.call(this, begin, end)];
  };
  src.hasEvents = function (day) { return ours(day).length > 0 || hasEvents.call(this, day); };
  Object.defineProperty(src, 'hasCalendars', { get: () => true, configurable: true }); // otherwise the "Today" section stays hidden without a GNOME calendar

  const refresh = () => { cache.clear(); src.emit('changed'); };
  const sig = schema.connect('changed', refresh);
  src.notify('has-calendars');
  refresh();

  return () => {
    schema.disconnect(sig);
    delete src.getEvents; delete src.hasEvents; delete src.hasCalendars;
    src.emit('changed');
  };
}

// Right-align Persian labels in GNOME's date menu, notification list and banners.
// Any label with Persian letters is aligned, not only ours.
const PERSIAN = /[\u0600-\u06FF]/;
function rtlLabels(actor) {
  if (!actor) return;
  if (actor instanceof St.Label && PERSIAN.test(actor.text)) {
    actor.x_expand = true;
    actor.x_align = Clutter.ActorAlign.FILL;
    actor.style = 'text-align: right;';
  }
  actor.get_children?.().forEach(rtlLabels);
}

export function rtlShellMessages() {
  const menu = Main.panel.statusArea.dateMenu?.menu;
  const bin = Main.messageTray?._bannerBin;
  const idles = new Set();
  const later = (a) => {
    const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
      idles.delete(id);
      rtlLabels(a);
      return GLib.SOURCE_REMOVE;
    });
    idles.add(id);
  };
  const ids = [];
  const dm = Main.panel.statusArea.dateMenu;
  // The events box is rebuilt on every day change, so align it again each time
  const evAll = () => later(dm._eventsItem);
  if (dm?._calendar && dm._eventsItem) ids.push([dm._calendar, dm._calendar.connect('selected-date-changed', evAll)], [dm._eventSource, dm._eventSource.connect('changed', evAll)]);
  if (menu) ids.push([menu, menu.connect('open-state-changed', (_m, open) => open && later(menu.actor))]);
  if (bin) ids.push([bin, bin.connect('child-added', (_b, c) => later(c))]);
  return () => {
    ids.forEach(([o, id]) => o.disconnect(id));
    idles.forEach((id) => GLib.Source.remove(id));
  };
}
