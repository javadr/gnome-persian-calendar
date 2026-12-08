import * as Tarikh from './Tarikh.js';
import islamicEvents from './events/islamicEvents.js';
import persianEvents from './events/persianEvents.js';
import gregorianEvents from './events/gregorianEvents.js';
import oldPersianEvents from './events/oldPersianEvents.js';
import germanEvents from './events/germanEvents.js';
import usEvents from './events/usEvents.js';
import canadianEvents from './events/canadianEvents.js';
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
      this._eventsList.push(new islamicEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-persian-events')) {
      this._eventsList.push(new persianEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-gregorian-events')) {
      this._eventsList.push(new gregorianEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-old-events')) {
      this._eventsList.push(new oldPersianEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-germany-events')) {
      this._eventsList.push(new germanEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-us-events')) {
      this._eventsList.push(new usEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-canada-events')) {
      this._eventsList.push(new canadianEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-fasting')) {
      this._eventsList.push(new fastingEvents(Tarikh, this.todayObj));
    }
    if (this.schema.get_boolean('show-system-events')) {
      this._eventsList.push(new systemEvents(Tarikh, this.todayObj, systemCalendar));
    }
    this._eventsList.push(new personalEvents(Tarikh, this.todayObj, this.schema.get_strv('personal-events')));
  },

  getEvents: function (maxLineLength = Infinity) {
    this._maxLineLength = maxLineLength;
    this._events = [];
    this._isHoliday = this.schema.get_boolean('none-work-' + this.todayObj.dayOfWeek);
    this._eventsList.forEach(this._checkEvent, this);
    return [this._events, this._isHoliday];
  },

  _checkEvent: function (el) {
    let evArr = el.events[this.todayObj[el.type][1]][this.todayObj[el.type][2]];
    let sym = { persian: '▪', islamic: '◆', gregorian: '▫' };
    if (evArr) {
      let events = evArr[0];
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
      this._isHoliday = (this._isHoliday || evArr[1]);
    }
  }
};
