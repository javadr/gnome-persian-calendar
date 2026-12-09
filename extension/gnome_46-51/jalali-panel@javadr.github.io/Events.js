import * as Tarikh from './Tarikh.js';
import islamicEvents from './events/islamicEvents.js';
import persianEvents from './events/persianEvents.js';
import gregorianEvents from './events/gregorianEvents.js';
import oldPersianEvents from './events/oldPersianEvents.js';
import germanEvents from './events/germanEvents.js';
import usEvents from './events/usEvents.js';
import canadianEvents from './events/canadianEvents.js';
import austrianEvents from './events/austrianEvents.js';
import computerEvents from './events/computerEvents.js';
import fastingEvents from './events/fastingEvents.js';
import personalEvents from './events/personalEvents.js';
import systemEvents from './events/systemEvents.js';
import * as systemCalendar from './systemCalendar.js';

export function Events(todayObj, schema) {
  this.todayObj = todayObj;
  this.schema = schema;
  this._init();
}

Events.prototype = {

  _init: function () {
    this._eventsList = [];
    if (this.schema.get_boolean('show-islamic-events')) {
      this._eventsList.push(Object.assign(new islamicEvents(Tarikh, this.todayObj), { cat: 'islamic' }));
    }
    if (this.schema.get_boolean('show-persian-events')) {
      this._eventsList.push(Object.assign(new persianEvents(Tarikh, this.todayObj), { cat: 'persian' }));
    }
    if (this.schema.get_boolean('show-gregorian-events')) {
      this._eventsList.push(Object.assign(new gregorianEvents(Tarikh, this.todayObj), { cat: 'gregorian' }));
    }
    if (this.schema.get_boolean('show-old-events')) {
      this._eventsList.push(Object.assign(new oldPersianEvents(Tarikh, this.todayObj), { cat: 'old' }));
    }
    if (this.schema.get_boolean('show-germany-events')) {
      this._eventsList.push(Object.assign(new germanEvents(Tarikh, this.todayObj), { cat: 'germany' }));
    }
    if (this.schema.get_boolean('show-us-events')) {
      this._eventsList.push(Object.assign(new usEvents(Tarikh, this.todayObj), { cat: 'us' }));
    }
    if (this.schema.get_boolean('show-canada-events')) {
      this._eventsList.push(Object.assign(new canadianEvents(Tarikh, this.todayObj), { cat: 'canada' }));
    }
    if (this.schema.get_boolean('show-austria-events')) {
      this._eventsList.push(Object.assign(new austrianEvents(Tarikh, this.todayObj), { cat: 'austria' }));
    }
    if (this.schema.get_boolean('show-cs-events')) {
      this._eventsList.push(Object.assign(new computerEvents(Tarikh, this.todayObj), { cat: 'cs' }));
    }
    if (this.schema.get_boolean('show-fasting')) {
      this._eventsList.push(new fastingEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-system-events')) {
      this._eventsList.push(new systemEvents(Tarikh, this.todayObj, systemCalendar));
    }
    this._disabled = new Set(this.schema.get_strv('disabled-events'));
    this._eventsList.push(new personalEvents(Tarikh, this.todayObj, this.schema.get_strv('personal-events')));
  },

  getEvents: function (maxLineLength = Infinity) {
    this._maxLineLength = maxLineLength;
    this._events = [];
    this._isHoliday = this.schema.get_boolean('none-work-' + this.todayObj.dayOfWeek);
    this._eventsList.forEach(this._checkEvent, this);
    // Same text and holiday flag from several country sources (shared rules in westernCalendar.js) → one line, symbols joined as "US·CA"
    const seen = new Map();
    this._events = this._events.filter((e) => {
      if (!/^[A-Z]{2}$/.test(e.symbol)) return true;
      const k = e.event + '|' + e.holiday, first = seen.get(k);
      if (first) { first.symbol += '·' + e.symbol; return false; }
      seen.set(k, e);
      return true;
    });
    return [this._events, this._isHoliday];
  },

  _checkEvent: function (el) {
    let evArr = el.events[this.todayObj[el.type][1]][this.todayObj[el.type][2]];
    let sym = { persian: '▪', islamic: '◆', gregorian: '▫' };
    if (evArr) {
      // Per-event opt-out (prefs table): keys are "<cat>|<month>|<day>|<text>"
      const key = (e) => `${el.cat}|${this.todayObj[el.type][1]}|${this.todayObj[el.type][2]}|${e[0]}`;
      const all = evArr[0];
      const events = el.cat ? all.filter((e) => !this._disabled.has(key(e))) : all;
      for (let i in events) {
        let wTmp = events[i][0].split(' ');
        let event = '';
        let lineLength = 0;
        for (let w of wTmp) {
          let wLength = w.length + 1;
          if ((lineLength + wLength) > this._maxLineLength) {/* :max lines width */
            event += '\n     ' + w;
            lineLength = 4 + wLength;
          } else {
            event += ' ' + w;
            lineLength += wLength;
          }
        }

        this._events[this._events.length] = {
          type: el.type,
          symbol: el.symbol ?? sym[el.type],
          personal: !!el.personal,
          raw: events[i][3],
          colorKey: el.colorKey,
          quiet: !!events[i][4],
          event: event,
          shadi: events[i][2],
          holiday: events[i][1]
        };

      }
      this._isHoliday = (this._isHoliday || (events.length === all.length ? evArr[1] : events.some((e) => e[1])));
    }
  }
};
