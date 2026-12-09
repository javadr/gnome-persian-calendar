// System calendar events (Evolution / GNOME Calendar / online accounts), read-only,
// Through the same D-Bus service GNOME Shell's own calendar uses.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const NAME = 'org.gnome.Shell.CalendarServer';
const PATH = '/org/gnome/Shell/CalendarServer';

let proxy = null, signalId = 0, debounceId = 0, onChange = null;
let range = null;
const cache = new Map(); // id -> { summary, start, end } (seconds)

function schedule() {
  if (debounceId) return;
  debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
    debounceId = 0;
    onChange?.();
    return GLib.SOURCE_REMOVE;
  });
}

function request() {
  if (!proxy || !range) return;
  proxy.call('SetTimeRange', new GLib.Variant('(xxb)', [range[0], range[1], false]),
    Gio.DBusCallFlags.NONE, -1, null, (p, res) => {
      try { p.call_finish(res); } catch (e) { console.error('gnome-persian-calendar SetTimeRange: ' + e); }
    });
}

export function start(callback) {
  onChange = callback;
  if (proxy) return;
  Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_LOAD_PROPERTIES, null,
    NAME, PATH, NAME, null, (src, res) => {
      try {
        proxy = Gio.DBusProxy.new_for_bus_finish(res);
      } catch (e) {
        console.error('gnome-persian-calendar system calendar unavailable: ' + e);
        return;
      }
      signalId = proxy.connect('g-signal', (p, sender, signal, params) => {
        try {
          if (signal === 'EventsAddedOrUpdated') {
            for (const [id, summary, begin, end] of params.deepUnpack()[0]) cache.set(id, { summary, start: Number(begin), end: Number(end) });
          } else if (signal === 'EventsRemoved') {
            for (const id of params.deepUnpack()[0]) cache.delete(id);
          } else return;
          schedule();
        } catch (e) {
          console.error('gnome-persian-calendar system calendar signal: ' + e);
        }
      });
      request();
    });
}

export function stop() {
  if (debounceId) GLib.Source.remove(debounceId);
  debounceId = 0;
  if (proxy && signalId) proxy.disconnect(signalId);
  proxy = null; signalId = 0; onChange = null; range = null;
  cache.clear();
}

// Displayed range (Unix seconds); a new request is sent only when the range changes
export function setRange(beginSec, endSec) {
  if (range && range[0] === beginSec && range[1] === endSec) return;
  range = [beginSec, endSec];
  request();
}

// Titles of the events of a Gregorian day (month 1..12)
export function eventsForDay(y, m, d) {
  const t0 = new Date(y, m - 1, d).getTime() / 1000;
  const t1 = new Date(y, m - 1, d + 1).getTime() / 1000;
  const out = [];
  for (const { summary, start, end } of cache.values()) {
    if (!(start < t1 && (end > t0 || start === t0))) continue;
    const allDay = start === t0 && (end - start) % 86400 === 0;
    const hhmm = new Date(start * 1000).toTimeString().slice(0, 5);
    out.push((allDay || start < t0 ? '' : hhmm + ' ') + summary);
  }
  return out;
}
