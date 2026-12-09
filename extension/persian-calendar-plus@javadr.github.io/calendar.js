import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Pango from 'gi://Pango';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { Str, getPrayTimeSetting, lucide } from './otherFunctions.js';
import { tip } from './tooltip.js';
import { T, L, isRtl } from './i18n.js';
import PrayTimes from './PrayTimes.js';
import * as Tarikh from './Tarikh.js';
import * as Events from './Events.js';
import * as systemCalendar from './systemCalendar.js';
import * as tahvil from './tahvil.js';
import { buildSunTimeline } from './sunTimeline.js';
import { qiblaText } from './qibla.js';
import { REPEATS, daysUntil, normalizeInput, parsePersonal, personalDate, repeatKey, repeatLabel, setPin } from './events/personalEvents.js';

// Text direction: keep the symbol (US/DE/CA) and Latin phrases in parentheses from being reordered inside right-to-left text
const evText = (o) => '\u200F' + (/^[A-Z]{2}(·[A-Z]{2})*$/.test(o.symbol) ? '• ' : '') + o.symbol + '\u200F ' + o.event.replace(/\([A-Za-z][^)]*\)/g, '\u2066$&\u2069');



// Clutter does not inherit the text direction from the parent, so set it on the whole tree
// Containers flagged _ltrLayout keep an LTR layout (children placed explicitly by column), while their contents still get `dir`
const applyDir = (actor, dir) => {
  actor.set_text_direction(actor._ltrLayout ? Clutter.TextDirection.LTR : dir);
  actor.get_children().forEach((c) => applyDir(c, dir));
};

export class Calendar {

  constructor(Schema, cssThemeID, setBottomBarText = (text = '') => { }) {
    this.schema = Schema;
    this.cssThemeID = cssThemeID;
    this.setBottomBarText = setBottomBarText;

    this.actorRight = new St.Widget({
      style_class: 'shcalendar-actor-right',
      layout_manager: new Clutter.GridLayout(),
      reactive: true
    });
    this.actorRight._ltrLayout = true;
    this.actorLeft = new St.Widget({
      style_class: 'shcalendar-actor-left shcalendar-actor-left' + this.cssThemeID,
      layout_manager: new Clutter.GridLayout(),
      y_expand: true,
      reactive: true
    });

    this.actor = new St.Widget({
      style_class: 'shcalendar shcalendar' + this.cssThemeID + ' shcalendar-top-div',
      layout_manager: new Clutter.GridLayout(),
      reactive: true
    });
    // actorRight = month grid, actorLeft = date box + tabs. RTL: grid on the right; LTR (English): grid on the left, mirroring margins
    const ltr = !isRtl();
    this.actor.layout_manager.attach(this.actorLeft, ltr ? 1 : 0, 0, 1, 1);
    this.actor.layout_manager.attach(this.actorRight, ltr ? 0 : 1, 0, 1, 1);
    if (ltr) this.actorRight.style = 'margin: 1em 0 0.5em 1em;';

    this.actorRight.connect('scroll-event', this._onScroll);
    this.actor.can_focus = true;
    this.actor.connect('key-press-event', this._onKeyPress);

    this._watchAccessibility();

    this._rtl = isRtl(); // follows the calendar language, not the system locale
    // The grid and tab row are always laid out LTR (_ltrLayout) and columns are mirrored by hand,
    // so the result does not depend on how Clutter picks the layout direction. _gridRtl is the _colPosition argument.
    this._gridRtl = !this._rtl;
    this._textAlign = this._rtl ? 'right' : 'left';
    this._buildHeader();

    this._selectedDateObj = new Tarikh.TarikhObject();
    this._selectedTab = this.schema.get_string('default-tab');
    this._pevRepeat = 'yearly';
    this._pevPin = false;
    this._picker = null;
    if (this.schema.get_boolean('show-system-events')) {
      systemCalendar.start(() => { if (this.actor.mapped) this._update(); });
    }
  }

  // High contrast and large text are read from GNOME settings and applied live
  _watchAccessibility = () => {
    try {
      const a11y = new Gio.Settings({ schema: 'org.gnome.desktop.a11y.interface' });
      const iface = new Gio.Settings({ schema: 'org.gnome.desktop.interface' });
      const apply = () => {
        const toggle = (cls, on) => on ? this.actor.add_style_class_name(cls) : this.actor.remove_style_class_name(cls);
        toggle('shcalendar-hc', a11y.get_boolean('high-contrast'));
        toggle('shcalendar-large-text', iface.get_double('text-scaling-factor') > 1.25);
      };
      apply();
      const ids = [[a11y, a11y.connect('changed::high-contrast', apply)], [iface, iface.connect('changed::text-scaling-factor', apply)]];
      this.actor.connect('destroy', () => ids.forEach(([s, id]) => s.disconnect(id)));
    } catch (e) {
      console.error('gnome-persian-calendar accessibility settings: ' + e);
    }
  }

  _buildHeader = () => {

    this.actorRight.destroy_all_children();

    // Top line of the calendar '« year month »'
    this._topBox = new St.BoxLayout();
    this.actorRight.layout_manager.attach(this._topBox, 0, 0, 8, 1);

    let rightButton = null;
    let icon = null;
    let style = 'shcalendar-top-button shcalendar-top-button' + this.cssThemeID;
    const iconColor = this.cssThemeID === '-thm1' ? '#2c2c2c' : '#eeeeee';
    if (this._rtl) {
      icon = new St.Icon({ gicon: lucide('chevrons-right', iconColor) });
      rightButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      rightButton.connect('clicked', this._onPrevYearButtonClicked); tip(rightButton, T('سال قبل'));
    } else {
      icon = new St.Icon({ gicon: lucide('chevrons-left', iconColor) });
      rightButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      rightButton.connect('clicked', this._onNextYearButtonClicked); tip(rightButton, T('سال بعد'));
    }
    icon.set_icon_size(16);
    this._topBox.add_child(rightButton);

    if (this._rtl) {
      icon = new St.Icon({ gicon: lucide('chevron-right', iconColor) });
      rightButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      rightButton.connect('clicked', this._onPrevMonthButtonClicked); tip(rightButton, T('ماه قبل'));
    } else {
      icon = new St.Icon({ gicon: lucide('chevron-left', iconColor) });
      rightButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      rightButton.connect('clicked', this._onNextMonthButtonClicked); tip(rightButton, T('ماه بعد'));
    }
    icon.set_icon_size(16);
    this._topBox.add_child(rightButton);

    this._monthLabel = new St.Label({
      style_class: 'shcalendar-month-label shcalendar-month-label' + this.cssThemeID,
      x_align: Clutter.ActorAlign.CENTER,
      x_expand: true
    });
    this._monthLabel.reactive = true;
    this._monthLabel.track_hover = true;
    this._monthLabel.connect('button-press-event', () => {
      this._picker = (this._picker === null) ? 'month' : (this._picker === 'month' ? 'year' : null);
      this._update();
      return Clutter.EVENT_STOP;
    });
    this._topBox.add_child(this._monthLabel);

    const todayIcon = new St.Icon({ gicon: lucide('calendar-check', iconColor) });
    todayIcon.set_icon_size(16);
    const todayBtn = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: todayIcon, accessible_name: T('امروز') });
    tip(todayBtn, T('امروز'));
    this._todayBtn = todayBtn;
    todayBtn.connect('clicked', () => {
      this._selectedDateObj.setNow();
      this._picker = null;
      this._update();
    });
    this._topBox.add_child(todayBtn);

    const searchIcon = new St.Icon({ gicon: lucide('search', iconColor) });
    searchIcon.set_icon_size(16);
    const searchBtn = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: searchIcon });
    tip(searchBtn, T('جست‌وجو'));
    searchBtn.connect('clicked', () => {
      this._picker = (this._picker === 'search') ? null : 'search';
      this._update();
    });
    this._topBox.add_child(searchBtn);

    let leftButton = null;
    if (this._rtl) {
      icon = new St.Icon({ gicon: lucide('chevron-left', iconColor) });
      leftButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      leftButton.connect('clicked', this._onNextMonthButtonClicked); tip(leftButton, T('ماه بعد'));
    } else {
      icon = new St.Icon({ gicon: lucide('chevron-right', iconColor) });
      leftButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      leftButton.connect('clicked', this._onPrevMonthButtonClicked); tip(leftButton, T('ماه قبل'));
    }
    icon.set_icon_size(16);
    this._topBox.add_child(leftButton);

    if (this._rtl) {
      icon = new St.Icon({ gicon: lucide('chevrons-left', iconColor) });
      leftButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      leftButton.connect('clicked', this._onNextYearButtonClicked); tip(leftButton, T('سال بعد'));
    } else {
      icon = new St.Icon({ gicon: lucide('chevrons-right', iconColor) });
      leftButton = new St.Button({ style_class: style, y_align: Clutter.ActorAlign.CENTER, child: icon });
      leftButton.connect('clicked', this._onPrevYearButtonClicked); tip(leftButton, T('سال قبل'));
    }
    icon.set_icon_size(16);
    this._topBox.add_child(leftButton);

    // All the children after this are days, and get removed when we update the calendar
    this._firstDayIndex = this.actorRight.get_children().length;
  }

  _onScroll = (actor, event) => {
    switch (event.get_scroll_direction()) {
      case Clutter.ScrollDirection.UP:
      case Clutter.ScrollDirection.LEFT:
        this._onNextMonthButtonClicked();
        break;
      case Clutter.ScrollDirection.DOWN:
      case Clutter.ScrollDirection.RIGHT:
        this._onPrevMonthButtonClicked();
        break;
    }
  }

  // ←/→ day, ↑/↓ week, PageUp/PageDown month, Home today (we do not interfere if a text input has focus)
  _onKeyPress = (actor, event) => {
    if (event.get_source() instanceof Clutter.Text) return Clutter.EVENT_PROPAGATE;
    // The on-screen direction comes from the same grid layout logic (_colPosition / _rotate)
    const s = this._colPosition(this._gridRtl, this.schema) === 0 ? 1 : -1; // direction in which the day increases across columns
    const rotated = this.schema.get_boolean('rotaton-to-vertical');
    const mirror = 1; // the grid layout is always LTR
    const right = rotated ? -7 * mirror : s * mirror; // day change for the Right key
    const down = rotated ? -s : 7; // day change for the Down key
    let delta = 0;
    switch (event.get_key_symbol()) {
      case Clutter.KEY_Left: delta = -right; break;
      case Clutter.KEY_Right: delta = right; break;
      case Clutter.KEY_Up: delta = -down; break;
      case Clutter.KEY_Down: delta = down; break;
      case Clutter.KEY_Page_Up: this._onPrevMonthButtonClicked(); return Clutter.EVENT_STOP;
      case Clutter.KEY_Page_Down: this._onNextMonthButtonClicked(); return Clutter.EVENT_STOP;
      case Clutter.KEY_Home:
        this._selectedDateObj = new Tarikh.TarikhObject();
        this._picker = null;
        this._update();
        return Clutter.EVENT_STOP;
      default: return Clutter.EVENT_PROPAGATE;
    }
    if (this._picker) return Clutter.EVENT_PROPAGATE;
    this._selectedDateObj.julianDay += delta;
    this._update();
    return Clutter.EVENT_STOP;
  }

  // Moon phase (approximate, from the moon's age): 🌑🌒🌓🌔🌕🌖🌗🌘 and the illumination percentage
  _moonPhase = (jd) => {
    const age = (((jd - 2451550.1) / 29.530588853) % 1 + 1) % 1;
    const icons = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
    const lit = Math.round((1 - Math.cos(2 * Math.PI * age)) * 50);
    return icons[Math.round(age * 8) % 8] + ' ' + Str.numbersFormat(lit) + T('٪');
  }

  _onPrevMonthButtonClicked = () => {
    let [y, m, d] = this._selectedDateObj.persian;
    if (m === 1) {
      m = 12;
      y--;
      let dom = Tarikh.daysOfMonth_persian(y, 12);
      if (d > dom) d = dom;
    } else {
      m--;
    }
    this._selectedDateObj.persian = [y, m, d];
    this._update();
  }

  _onNextMonthButtonClicked = () => {
    let [y, m, d] = this._selectedDateObj.persian;
    if (m === 6 && d === 31) d = 30
    else if (m === 11 && d === 30 && !Tarikh.is_persian_leap(y)) d = 29
    else if (m === 12) {
      y++;
      m = 0;
    }
    this._selectedDateObj.persian = [y, m + 1, d];
    this._update();
  }

  _onPrevYearButtonClicked = () => {
    let [y, m, d] = this._selectedDateObj.persian;
    if (m === 12 && d === 30) d = 29;
    this._selectedDateObj.persian = [y - 1, m, d];
    this._update();
  }

  _onNextYearButtonClicked = () => {
    let [y, m, d] = this._selectedDateObj.persian;
    if (m === 12 && d === 30) d = 29;
    this._selectedDateObj.persian = [y + 1, m, d];
    this._update();
  }

  // Nowruz countdown line (days left plus the equinox time): next Nowruz and its equinox time; computed once a day
  _nowruzText = (nowObj) => {
    if (this._nowruzCache?.jd === nowObj.julianDay) return this._nowruzCache.text;
    const n = daysUntil(parsePersonal('1/1 x'), nowObj, 400);
    let text = '';
    // Only in Esfand (or on Nowruz itself); other months stay quiet, see the pin/personal-event countdowns instead
    if (n !== null && (nowObj.persianMonth === 12 || n === 0)) {
      const year = nowObj.persianYear + (n === 0 ? 0 : 1);
      const data = tahvil.tahvilData(year).data;
      const title = T('نوروز ') + year;
      text = Str.numbersFormat((n === 0 ? T('امروز: ') + title : n === 1 ? T('فردا: ') + title : n + T(' روز تا ') + title) +
        (data ? T(' · تحویل ') + (data[0] === 1 ? '' : data[0] + T(' اسفند ')) + data[1] + ':' + String(data[2]).padStart(2, '0') : ''));
    }
    this._nowruzCache = { jd: nowObj.julianDay, text };
    return text;
  }

  // "N days until <holiday>" line: first official holiday from today up to 13 months ahead; computed and cached once a day
  _nextHolidayText = (nowObj) => {
    if (this._holidayCache?.jd === nowObj.julianDay) return this._holidayCache.text;
    let text = '';
    const day = new Tarikh.TarikhObject();
    for (let i = 0; i < 400 && !text; i++) {
      day.julianDay = nowObj.julianDay + i;
      const ev = new Events.Events(day, this.schema).getEvents()[0].find((e) => e.holiday);
      if (!ev) continue;
      const short = ev.event.replace(/\s*[(（][^)）]*[)）]/g, '').replace(/\s+/g, ' ').trim();
      text = Str.numbersFormat(i === 0 ? T('امروز تعطیل است: ') + short : i === 1 ? T('فردا تعطیل است: ') + short : i + T(' روز تا ') + short);
    }
    this._holidayCache = { jd: nowObj.julianDay, text };
    return text;
  }

  // "N days until <personal event>" lines: 📌-marked personal events, nearest first (max 3); computed once a day (and when the list changes)
  _pinnedLines = (nowObj) => {
    const list = this.schema.get_strv('personal-events');
    const sig = nowObj.julianDay + '|' + list.join('\n');
    if (this._pinCache?.sig === sig) return this._pinCache.lines;
    const lines = list.map(parsePersonal).filter((p) => p?.pin)
      .map((p) => [daysUntil(p, nowObj), p.title]).filter(([n]) => n !== null)
      .sort((a, b) => a[0] - b[0]).slice(0, 3)
      .map(([n, title]) => Str.numbersFormat(n === 0 ? T('امروز: ') + title : n === 1 ? T('فردا: ') + title : n + T(' روز تا ') + title));
    this._pinCache = { sig, lines };
    return lines;
  }

  // Event search from the start of the selected Jalali year to the end of the next one; clicking a result jumps to that day
  // shortcut: only these two years are searched (each year builds the event list about 365 times)
  _searchEvents = (query) => {
    const norm = (s) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
    const q = norm(query).toLowerCase();
    const found = [];
    if (!q) return found;
    const year = this._selectedDateObj.persianYear;
    const end = Tarikh.persian_to_julianDay(year + 2, 1, 1);
    const day = new Tarikh.TarikhObject();
    for (let jd = Tarikh.persian_to_julianDay(year, 1, 1); jd < end && found.length < 12; jd++) {
      day.julianDay = jd;
      for (const ev of new Events.Events(day, this.schema).getEvents()[0]) {
        if (norm(ev.event).toLowerCase().includes(q)) { found.push({ jd, text: norm(ev.event), symbol: ev.symbol, y: day.persianYear, m: day.persianMonth, d: day.persianDay, gm: day.gregorianMonth, gd: day.gregorianDay }); break; }
      }
    }
    return found;
  }

  _renderSearch = () => {
    const children = this.actorRight.get_children();
    for (let i = this._firstDayIndex; i < children.length; i++) children[i].destroy();
    this._monthLabel.text = T('جست‌وجوی مناسبت‌ها');
    const box = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 4px;' });
    const entry = new St.Entry({ hint_text: T('نام مناسبت…'), x_expand: true, style_class: 'shcalendar-font', text: this._lastQuery ?? '' });
    const results = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 2px;' });
    const run = () => {
      this._lastQuery = entry.text;
      results.destroy_all_children();
      const found = this._searchEvents(entry.text);
      if (!found.length && entry.text.trim()) results.add_child(new St.Label({ text: T('موردی پیدا نشد'), style_class: 'shcalendar-font' }));
      for (const r of found) {
        const text = Str.numbersFormat(r.d + ' ' + Tarikh.mName.shamsi[r.m] + ' ' + r.y + ' (' + r.gd + ' ' + Tarikh.mName.miladi[r.gm] + ') — ' + r.symbol + ' ' + r.text);
        const btn = new St.Button({
          label: text.length > 48 ? text.slice(0, 47) + '…' : text,
          x_align: Clutter.ActorAlign.START,
          style_class: 'shcalendar-day-button shcalendar-day-button' + this.cssThemeID + ' shcalendar-notactive-day' + this.cssThemeID
        });
        btn.connect('clicked', () => {
          this._selectedDateObj.julianDay = r.jd;
          this._picker = null;
          this._update();
        });
        results.add_child(btn);
      }
    };
    entry.clutter_text.connect('activate', run);
    // Search as you type, debounced because each search builds ~730 days of events
    let timer = 0;
    entry.clutter_text.connect('text-changed', () => {
      if (timer) GLib.source_remove(timer);
      timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => { timer = 0; run(); return GLib.SOURCE_REMOVE; });
    });
    entry.connect('destroy', () => { if (timer) GLib.source_remove(timer); });
    box.add_child(entry);
    box.add_child(results);
    this.actorRight.layout_manager.attach(box, 0, 2, 7, 5);
    entry.grab_key_focus();
    if (entry.text) run();
  }

  // Month / year picker instead of the day grid: click the title, then year → month → close
  _renderPicker = () => {
    if (this._picker === 'search') return this._renderSearch();
    const children = this.actorRight.get_children();
    for (let i = this._firstDayIndex; i < children.length; i++) children[i].destroy();
    const [y, m, d] = this._selectedDateObj.persian;
    const items = (this._picker === 'month')
      ? Tarikh.mName.shamsi.slice(1, 13).map((name, i) => [name, i + 1])
      : Array.from({ length: 12 }, (_, i) => [Str.numbersFormat(y - 5 + i), y - 5 + i]);
    this._monthLabel.text = (this._picker === 'month') ? T('ماه را انتخاب کنید  ▾') : T('سال را انتخاب کنید  ▾');
    items.forEach(([text, value], i) => {
      const current = (this._picker === 'month') ? value === m : value === y;
      const btn = new St.Button({
        label: text,
        x_expand: true,
        style_class: 'shcalendar-day-button shcalendar-day-button' + this.cssThemeID +
          (current ? ' shcalendar-active-day' + this.cssThemeID : ' shcalendar-notactive-day' + this.cssThemeID)
      });
      btn.connect('clicked', () => {
        const ny = (this._picker === 'year') ? value : y;
        const nm = (this._picker === 'month') ? value : m;
        this._selectedDateObj.persian = [ny, nm, Math.min(d, Tarikh.daysOfMonth_persian(ny, nm))];
        this._picker = (this._picker === 'year') ? 'month' : null;
        this._update();
      });
      this.actorRight.layout_manager.attach(btn, i % 3, 2 + Math.floor(i / 3), 1, 1);
    });
  }

  _update = () => {
    this._renderAll();
    applyDir(this.actor, this._rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR);
  };

  _renderAll = () => {
    if (this._picker) return this._renderPicker();
    let weekStart = parseInt(this.schema.get_string('week-start'));
    let dateDisplay = {
      persian: this.schema.get_boolean('persian-display'),
      islamic: this.schema.get_boolean('islamic-display'),
      gregorian: this.schema.get_boolean('gregorian-display')
    };
    // Remove everything but the topBox and the weekday labels
    let children = this.actorRight.get_children();

    for (let i = this._firstDayIndex; i < children.length; i++) {
      children[i].destroy();
    }

    // Add weekday labels...
    const weekdayAbbr = L.ui === 'en' ? ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : ['شنبه', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'جمعه'];
    for (let i = weekStart; i < (weekStart + 7); i++) {
      let label = new St.Label({
        style_class: 'shcalendar-day-heading shcalendar-day-heading' + this.cssThemeID + (this._rtl ? ' shcalendar-rtl' : ''),
        text: weekdayAbbr[i % 7]
      });
      {
        let [left, top, width, height] = this._rotate(
          this._weekOff() + Math.abs(this._colPosition(this._gridRtl, this.schema) - ((7 + i - weekStart) % 7)),
          1, 1, 1,
          this.schema
        );
        this.actorRight.layout_manager.attach(label, left, top, width, height);
      }
    }


    this.actorLeft.destroy_all_children();
    let selectedDateStyleClass = '';
    let nowObj = new Tarikh.TarikhObject();
    // dimmed and inert while the selected day is already today
    const onToday = this._selectedDateObj.julianDay === nowObj.julianDay;
    this._todayBtn.reactive = !onToday;
    this._todayBtn.set_style(onToday ? 'opacity: 0.2;' : '');


    this._monthLabel.text = '« ' + Tarikh.mName.shamsi[this._selectedDateObj.persianMonth] + ' ' +
      Str.numbersFormat(this._selectedDateObj.persianYear) +
      " »\n" +
      Str.numbersFormat(
        Str.dateStrFormat(
          '%MM %Y',
          this._selectedDateObj.islamicDay,
          this._selectedDateObj.islamicMonth,
          this._selectedDateObj.islamicYear,
          this._selectedDateObj.dayOfWeek,
          'islamic'
        )
      ) +
      ' | ' +
      Str.dateStrFormat(
        '%MM %Y',
        this._selectedDateObj.gregorianDay,
        this._selectedDateObj.gregorianMonth,
        this._selectedDateObj.gregorianYear,
        this._selectedDateObj.dayOfWeek,
        'gregorian'
      );



    if (this.schema.get_boolean('show-system-events')) {
      const [gy, gm, gd] = Tarikh.julianDay_to_gregorian(this._selectedDateObj.julianDay - this._selectedDateObj.persianDay + 1);
      systemCalendar.setRange(new Date(gy, gm - 1, gd - 7).getTime() / 1000, new Date(gy, gm - 1, gd + 45).getTime() / 1000);
    }

    // Start at the beginning of the week before the start of the month
    let iterObj = new Tarikh.TarikhObject();
    iterObj.julianDay = this._selectedDateObj.julianDay;
    iterObj.persianDay = 1;
    iterObj.dayOfWeek = weekStart;


    let row = 2;

    let selectedMonthEvents = [];
    let selectedDateEvents = [[], false];
    let afterSelectedDateEvents = [[], false];

    while (true) {
      // find events and holidays
      let events = new Events.Events(iterObj, this.schema).getEvents();
      let eventStatus = {
        persian: {
          hasEvent: false,
          isHoliday: false
        },
        islamic: {
          hasEvent: false,
          isHoliday: false
        },
        gregorian: {
          hasEvent: false,
          isHoliday: false
        }
      };
      for (let evObj of events[0]) {
        if (evObj.quiet) continue;
        eventStatus[evObj.type].hasEvent = true;
        if (evObj.holiday) eventStatus[evObj.type].isHoliday = true;
      }

      let alpha = '';
      if (iterObj.persianMonth !== this._selectedDateObj.persianMonth) {
        alpha = '-alpha';
      } else {
        selectedMonthEvents.push(events);
      }

      let shamsiLabel = new St.Label({
        text: ((dateDisplay.persian) ? Str.numbersFormat(iterObj.persianDay) : ' '),
        style_class: 'shcalendar-pdate-day-txt'
      });
      if (eventStatus.persian.hasEvent) shamsiLabel.style_class += ' shcalendar-underline';
      const colored = (alpha === '' && !eventStatus.persian.isHoliday) ? events[0].find((e) => e.colorKey) : null;
      shamsiLabel.style_class += (eventStatus.persian.isHoliday ? ' shcalendar-txt-bold shcalendar-txt-red'
        : colored ? ' shcalendar-txt-bold' : ' shcalendar-txt-pdate-color') + alpha + this.cssThemeID;
      if (colored) shamsiLabel.set_style('color: ' + this.schema.get_string(colored.colorKey));

      let ghamariLabel = new St.Label({
        text: ((dateDisplay.islamic) ? Str.numbersFormat(iterObj.islamicDay) : ' '),
        style_class: 'shcalendar-hdate-day-txt'
      });
      if (eventStatus.islamic.hasEvent) ghamariLabel.style_class += ' shcalendar-underline';
      ghamariLabel.style_class += ((eventStatus.islamic.isHoliday) ? ' shcalendar-txt-bold shcalendar-txt-red' : ' shcalendar-txt-hdate-color') + alpha + this.cssThemeID;

      let miladiLabel = new St.Label({
        text: ((dateDisplay.gregorian) ? iterObj.gregorianDay.toString() : ' '),
        style_class: 'shcalendar-gdate-day-txt'
      });
      if (eventStatus.gregorian.hasEvent) miladiLabel.style_class += ' shcalendar-underline';
      miladiLabel.style_class += ((eventStatus.gregorian.isHoliday) ? ' shcalendar-txt-bold shcalendar-txt-red' : ' shcalendar-txt-gdate-color') + alpha + this.cssThemeID;

      let datesOfDay = new St.Widget({
        style_class: '',
        layout_manager: new Clutter.GridLayout(),
        reactive: true
      });
      datesOfDay.layout_manager.attach(shamsiLabel, 0, 0, 2, 2);
      datesOfDay.layout_manager.attach(ghamariLabel, 2, 0, 1, 1);
      datesOfDay.layout_manager.attach(miladiLabel, 2, 1, 1, 1);


      let dayButton = new St.Button({ child: datesOfDay });
      let iterObj_julianDay = iterObj.julianDay;
      dayButton.connect('clicked', () => {
        this._selectedDateObj.julianDay = iterObj_julianDay;
        this._update();
      });


      let styleClass = 'shcalendar-day-button shcalendar-day-button' + this.cssThemeID;

      {
        let bgColorStyle = '';
        if (events[1] && iterObj.julianDay === nowObj.julianDay) {// Holiday + Today
          bgColorStyle = ' shcalendar-bg-orange' + this.cssThemeID + ' ';
        } else if (iterObj.julianDay === nowObj.julianDay) {// Today
          bgColorStyle = ' shcalendar-bg-green' + this.cssThemeID + ' ';
        } else if (events[1]) {// Holiday
          bgColorStyle = ' shcalendar-bg-red' + this.cssThemeID + ' ';
        }
        styleClass += bgColorStyle;
        if (iterObj.julianDay === this._selectedDateObj.julianDay) selectedDateStyleClass = (bgColorStyle === '') ? ' shcalendar-bg-grey' + this.cssThemeID + ' ' : bgColorStyle;
      }

      if (iterObj.persianMonth !== this._selectedDateObj.persianMonth) {
        styleClass += ' shcalendar-other-month-day' + this.cssThemeID;
      } else if (iterObj.julianDay === this._selectedDateObj.julianDay) {
        styleClass += ' shcalendar-active-day' + this.cssThemeID;
        selectedDateEvents = events;
      } else {
        styleClass += ' shcalendar-notactive-day' + this.cssThemeID;
      }

      if (iterObj.julianDay === (this._selectedDateObj.julianDay + 1)) {
        afterSelectedDateEvents = events;
      }

      dayButton.style_class = styleClass;







      {
        let [left, top, width, height] = this._rotate(
          this._weekOff() + Math.abs(this._colPosition(this._gridRtl, this.schema) - ((7 + iterObj.dayOfWeek - weekStart) % 7)),
          row,
          1,
          1,
          this.schema
        );
        this.actorRight.layout_manager.attach(dayButton, left, top, width, height);
      }

      // Week number (same rule as pcalendar.sty: week 1 holds the year's first Tuesday).
      // Every 7-day row has exactly one Tuesday (dayOfWeek 3, Saturday = 0), so number the row by it.
      if (iterObj.dayOfWeek === 3 && this.schema.get_boolean('show-week-number')) {
        const m = iterObj.persianMonth, d = iterObj.persianDay;
        const doy = (m < 7) ? (m - 1) * 31 + d : 186 + (m - 7) * 30 + d;
        const weekLabel = new St.Label({
          text: Str.numbersFormat(Math.floor((doy - 1) / 7) + 1),
          style_class: 'shcalendar-day-heading shcalendar-day-heading' + this.cssThemeID + ' shcalendar-week-number',
          y_align: Clutter.ActorAlign.CENTER
        });
        const [wl, wt, ww, wh] = this._rotate(this._weekOff() ? 0 : 7, row, 1, 1, this.schema);
        this.actorRight.layout_manager.attach(weekLabel, wl, wt, ww, wh);
      }


      iterObj.julianDay++;//add 1 Day


      if (iterObj.dayOfWeek === weekStart) {
        // We stop on the first "first day of the week" after the month we are displaying
        if (iterObj.persianMonth > this._selectedDateObj.persianMonth || iterObj.persianYear > this._selectedDateObj.persianYear) {
          break;
        }
        row++;
      }
    }

    // ── January
    const nextHoliday = this._nextHolidayText(nowObj);
    if (nextHoliday) {
      const [hl, ht, hw, hh] = this._extraLine(row, 0);
      // Width equal to the calendar width, right-aligned text; truncated if too long so the calendar does not widen
      const holidayLabel = new St.Label({
        text: '🗓 ' + nextHoliday,
        x_expand: true,
        x_align: Clutter.ActorAlign.FILL,
        style: 'font-size: 0.9em; padding-top: 0.4em; text-align: ' + this._textAlign + ';',
        style_class: 'shcalendar-txt-red' + this.cssThemeID
      });
      holidayLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
      this.actorRight.layout_manager.attach(holidayLabel, hl, ht, hw, hh);
    }

    const nowruz = this._nowruzText(nowObj);
    if (nowruz) {
      const [nl, nt, nw, nh] = this._extraLine(row, nextHoliday ? 1 : 0);
      const nowruzLabel = new St.Label({
        text: '🌱 ' + nowruz,
        x_expand: true,
        x_align: Clutter.ActorAlign.FILL,
        style: 'font-size: 0.9em; text-align: ' + this._textAlign + ';',
        style_class: 'shcalendar-txt-orange' + this.cssThemeID
      });
      nowruzLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
      this.actorRight.layout_manager.attach(nowruzLabel, nl, nt, nw, nh);
    }

    let pinIdx = (nextHoliday ? 1 : 0) + (nowruz ? 1 : 0);
    for (const text of this._pinnedLines(nowObj)) {
      const [pl, pt, pw, ph] = this._extraLine(row, pinIdx++);
      const pinLabel = new St.Label({
        text,
        x_expand: true,
        x_align: Clutter.ActorAlign.FILL,
        style: 'font-size: 0.9em; text-align: ' + this._textAlign + '; color: ' + this.schema.get_string('personal-color')
      });
      pinLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
      const pinBox = new St.BoxLayout({ x_expand: true, style: 'padding-top: 0.2em; spacing: 5px;' });
      pinBox.add_child(pinLabel);
      pinBox.add_child(new St.Icon({ gicon: lucide('pin', this.schema.get_string('personal-color')), icon_size: 13, y_align: Clutter.ActorAlign.CENTER }));
      this.actorRight.layout_manager.attach(pinBox, pl, pt, pw, ph);
    }

    if (afterSelectedDateEvents === undefined) {// Example: 1404/12/29
      let _iterObj = new Tarikh.TarikhObject();
      _iterObj.julianDay = this._selectedDateObj.julianDay + 1;
      afterSelectedDateEvents = new Events.Events(_iterObj, this.schema).getEvents();
    }



    let _datesBox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'shcalendar-dates-show ' + selectedDateStyleClass });
    this.actorLeft.layout_manager.attach(_datesBox, 0, 0, 1, 1);

    let rooz = this._selectedDateObj.julianDay - nowObj.julianDay;
    if (rooz === 0) {
      rooz = T('امروز');
    } else if (rooz < 0) {
      rooz = (-1 * rooz) + T(' روز قبل');
    } else {
      rooz = rooz + T(' روز بعد');
    }
    let dateLabel = new St.Label({
      text: Str.numbersFormat(
        Str.dateStrFormat(
          '%WW',
          this._selectedDateObj.persianDay,
          this._selectedDateObj.persianMonth,
          this._selectedDateObj.persianYear,
          this._selectedDateObj.dayOfWeek,
          'persian'
        ) + '   ( ' + rooz + ' )'
      ),
      x_align: Clutter.ActorAlign.CENTER,
      x_expand: true,
      style_class: 'shcalendar-dates-show-label shcalendar-txt-pdate-color' + this.cssThemeID
    });
    _datesBox.add_child(dateLabel);


    // add persian date
    if (dateDisplay.persian) {
      let dateLabel = new St.Label({
        text: Str.numbersFormat(
          Str.dateStrFormat(
            this.schema.get_string('persian-display-format'),
            this._selectedDateObj.persianDay,
            this._selectedDateObj.persianMonth,
            this._selectedDateObj.persianYear,
            this._selectedDateObj.dayOfWeek,
            'persian'
          )
        ) + T(' هجری شمسی'),
        x_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        style_class: 'shcalendar-dates-show-label shcalendar-txt-pdate-color' + this.cssThemeID
      });
      _datesBox.add_child(dateLabel);
    }

    // add islamic date
    if (dateDisplay.islamic) {
      let dateLabel = new St.Label({
        text: Str.numbersFormat(
          Str.dateStrFormat(
            this.schema.get_string('islamic-display-format'),
            this._selectedDateObj.islamicDay,
            this._selectedDateObj.islamicMonth,
            this._selectedDateObj.islamicYear,
            this._selectedDateObj.dayOfWeek,
            'islamic'
          )
        ) + T(' هجری قمری  ') + this._moonPhase(this._selectedDateObj.julianDay),
        x_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        style_class: 'shcalendar-dates-show-label shcalendar-txt-hdate-color' + this.cssThemeID
      });
      _datesBox.add_child(dateLabel);
    }

    // add gregorian date
    if (dateDisplay.gregorian) {
      let dateLabel = new St.Label({
        text: Str.dateStrFormat(
          this.schema.get_string('gregorian-display-format'),
          this._selectedDateObj.gregorianDay,
          this._selectedDateObj.gregorianMonth,
          this._selectedDateObj.gregorianYear,
          this._selectedDateObj.dayOfWeek,
          'gregorian'
        ) + T(' میلادی'),
        x_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        style_class: 'shcalendar-dates-show-label shcalendar-txt-gdate-color' + this.cssThemeID
      });
      _datesBox.add_child(dateLabel);
    }
    let evTopPosition = 0;



    /* 'Tehran','Jafari','MWL','ISNA','Egypt','Makkah','Karachi' */
    const azanMethods = [
      this.schema.get_string('praytime-calc-method-ehtiyat'),
      this.schema.get_string('praytime-calc-method-main')
    ]
    const NewPrayTimes = new PrayTimes();
    let _prayTimes = {};
    for (let method of azanMethods) {
      let PT = NewPrayTimes;
      PT.setMethod(method);
      _prayTimes[method] = PT.getTimes(
        this._selectedDateObj.gregorian,
        [
          this.schema.get_double('praytime-lat'),
          this.schema.get_double('praytime-lng')
        ]
      );
    }
    let date = new Date();
    let nowToMinutes = Str.timeStrToMinutes(date.getHours() + ':' + date.getMinutes());

    //
    let isAfterSunset = false;
    for (let tName in _prayTimes[azanMethods[0]]) {
      if (tName !== 'sunset' || date.getHours() == 0) continue
      let oghat = { method: [], timeStr: [], minutes: [] };
      for (let i in azanMethods) {
        oghat.method[i] = parseInt(i);
        oghat.timeStr[i] = _prayTimes[azanMethods[i]][tName];
        oghat.minutes[i] = Str.timeStrToMinutes(oghat.timeStr[i]);
      }
      if (nowToMinutes >= Math.min(...oghat.minutes)) isAfterSunset = true;
    }
    //

    let afterSelectedDateShadiState = afterSelectedDateEvents[0].map((v) => v.shadi);
    let eventsTabColorClass = '';
    if (nowObj.julianDay === this._selectedDateObj.julianDay) {
      let selectedDateShadiState = selectedDateEvents[0].map((v) => v.shadi);
      let eventsShadiState = (isAfterSunset) ? [...selectedDateShadiState, ...afterSelectedDateShadiState] : selectedDateShadiState;
      if (eventsShadiState.includes(-1)) {
        eventsTabColorClass = ' shcalendar-txt-bold shcalendar-txt-red' + this.cssThemeID;
      } else if (eventsShadiState.includes(1)) {
        eventsTabColorClass = ' shcalendar-txt-bold shcalendar-txt-blue' + this.cssThemeID;
      }
    }
    //

    let _eventsBox3 = new St.BoxLayout({
      style: 'margin-bottom: 5px;'
    });
    _eventsBox3._ltrLayout = true;
    _eventsBox3.add_child(new St.Button({
      label: '',
      style_class: 'shcalendar-tab-space shcalendar-tab-space' + this.cssThemeID,
      x_expand: true
    }));
    let tabs = {
      dateConvert: T("تبدیل تاریخ"),
      prayTimes: T("اوقات شرعی"),
      events: ((eventsTabColorClass !== '') ? '* ' : '') + T("مناسبت‌ها")
    };
    const tabIcons = { dateConvert: 'arrow-left-right', prayTimes: 'moon', events: 'calendar-days' };
    const tabIconColor = this.cssThemeID === '-thm1' ? '#2c2c2c' : '#eeeeee';
    const tabKeys = Object.keys(tabs);
    if (!this._rtl) { tabKeys.reverse(); _eventsBox3.remove_all_children(); } // LTR: events first, left-aligned
    for (let i of tabKeys) {
      const tabIcon = new St.Icon({ gicon: lucide(tabIcons[i], tabIconColor), icon_size: 14, y_align: Clutter.ActorAlign.CENTER });
      const tabBox = new St.BoxLayout({ style: 'spacing: 5px;' });
      tabBox._ltrLayout = true;
      tabBox.add_child(new St.Label({ text: tabs[i], y_align: Clutter.ActorAlign.CENTER }));
      if (this._rtl) tabBox.add_child(tabIcon); else tabBox.insert_child_at_index(tabIcon, 0);
      let tabBtn = new St.Button({
        child: tabBox,
        style_class: 'shcalendar-tab shcalendar-tab' + this.cssThemeID +
          ((this._selectedTab === i) ? ' shcalendar-selected-tab shcalendar-selected-tab' + this.cssThemeID : '') +
          ((i === 'events') ? eventsTabColorClass : '')//
      });
      tabBtn.connect('clicked', () => {
        this._selectedTab = i;
        this._update();
      });
      _eventsBox3.add_child(tabBtn);
    }
    if (!this._rtl) _eventsBox3.add_child(new St.Widget({ x_expand: true }));
    this.actorLeft.layout_manager.attach(_eventsBox3, 0, ++evTopPosition, 1, 1);









    let _scrollBox = new St.ScrollView({
      overlay_scrollbars: true,
      enable_mouse_scrolling: true,
      hscrollbar_policy: 2,
      style_class: 'shcalendar-events-scrollable',
      y_expand: true
    });
    this.actorLeft.layout_manager.attach(_scrollBox, 0, ++evTopPosition, 1, 1);
    let ehtiyatShow = this.schema.get_boolean('praytime-ehtiyat-show');

    if (this._selectedTab === 'events') {



      let _eventsBox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style_class: 'shcalendar-events-layout' });
      _scrollBox.add_child(_eventsBox);

      if (
        isAfterSunset &&
        nowObj.julianDay === this._selectedDateObj.julianDay &&
        afterSelectedDateShadiState.some((v) => v !== 0)
      ) {
        let evLabelA = new St.Label({
          text: Str.numbersFormat(T('یادآوری مهم‌ترین‌ها برای فردا:')),
          x_align: Clutter.ActorAlign.CENTER,
          x_expand: true,
          style_class: 'shcalendar-event-label shcalendar-txt-bold shcalendar-txt-orange' + this.cssThemeID
        });
        evLabelA.clutter_text.line_wrap = true;
        evLabelA.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        evLabelA.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        _eventsBox.add_child(evLabelA);
        for (let evObj of afterSelectedDateEvents[0]) {
          if (evObj.shadi === 0) continue;
          let evLabel = new St.Label({
            text: Str.numbersFormat(evText(evObj)),
            x_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            style_class: 'shcalendar-event-label ' + ((evObj.holiday) ? 'shcalendar-event-label-nonwork' + this.cssThemeID : 'shcalendar-event-label-work' + this.cssThemeID)
          });
          evLabel.clutter_text.line_wrap = true;
          evLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
          evLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
          _eventsBox.add_child(evLabel);
        }
        let evLabelB = new St.Label({
          text: "-------------------------\n" + Str.numbersFormat((selectedDateEvents[0].length === 0) ? T('امروز:\n          مناسبت خاصی نداشت!') : T('مناسبت‌های امروز که گذشت:')),
          x_align: Clutter.ActorAlign.CENTER,
          x_expand: true,
          style_class: 'shcalendar-event-label shcalendar-txt-bold ' + ((selectedDateEvents[0].length === 0) ? 'shcalendar-txt-grey' : 'shcalendar-txt-green') + this.cssThemeID
        });
        evLabelB.clutter_text.line_wrap = true;
        evLabelB.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        evLabelB.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        _eventsBox.add_child(evLabelB);
      }

      let startEdit = null; // set once the add-entry input is built
      for (let evObj of selectedDateEvents[0]) {
        let evLabel = new St.Label({
          text: Str.numbersFormat(evText(evObj)),
          x_align: Clutter.ActorAlign.FILL,
          x_expand: true,
          style_class: 'shcalendar-event-label ' + ((evObj.holiday) ? 'shcalendar-event-label-nonwork' + this.cssThemeID : 'shcalendar-event-label-work' + this.cssThemeID)
        });
        evLabel.clutter_text.line_wrap = true;
        evLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        evLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        if (evObj.colorKey) evLabel.set_style('color: ' + this.schema.get_string(evObj.colorKey));
        if (!evObj.raw) { _eventsBox.add_child(evLabel); continue; }
        // Personal event: ✎ edit (the text moves to the input below) and ✕ delete
        const raw = evObj.raw;
        const row = new St.BoxLayout({ x_expand: true });
        const iconColor = this.cssThemeID === '-thm1' ? '#2c2c2c' : '#eeeeee';
        const mini = (name, cb) => {
          const ic = new St.Icon({ gicon: lucide(name, iconColor) });
          ic.set_icon_size(14);
          const b = new St.Button({ child: ic, style: 'padding: 2px 5px;', style_class: 'shcalendar-tab shcalendar-tab' + this.cssThemeID });
          b.connect('clicked', cb);
          tip(b, name === 'x' ? T('حذف') : T('ویرایش'));
          return b;
        };
        row.add_child(mini('x', () => {
          this.schema.set_strv('personal-events', this.schema.get_strv('personal-events').filter((x) => x !== raw));
          this._update();
        }));
        row.add_child(mini('pencil', () => startEdit(raw)));
        evLabel.set_style((evLabel.style ?? '') + ' min-width: 0;'); // room for the buttons
        row.add_child(evLabel);
        _eventsBox.add_child(row);
      }

      // Quick add of a personal event for the selected day
      const addRow = new St.BoxLayout({ x_expand: true });
      const addEntry = new St.Entry({ hint_text: T('افزودن رویداد…'), x_expand: true, style_class: 'shcalendar-font', style: this._rtl ? 'border-radius: 0 0 1.4em 0;' : 'border-radius: 0 0 0 1.4em;' });
      const yearlyBtn = new St.Button({
        label: Str.numbersFormat(repeatLabel(this._pevRepeat)),
        style_class: 'shcalendar-tab shcalendar-tab' + this.cssThemeID
      });
      const pinIcon = () => lucide('pin', this._pevPin ? this.schema.get_string('personal-color') : (this.cssThemeID === '-thm1' ? '#2c2c2c' : '#eeeeee'));
      const pinBtn = new St.Button({
        child: new St.Icon({ gicon: pinIcon(), icon_size: 14 }),
        style: this._rtl ? 'border-radius: 0 0 0 1.4em;' : 'border-radius: 0 0 1.4em 0;', // the last child sits at the popup's left edge in RTL
        style_class: 'shcalendar-tab shcalendar-tab' + this.cssThemeID
      });
      tip(pinBtn, T('سنجاق'));
      pinBtn.connect('clicked', () => {
        this._pevPin = !this._pevPin;
        pinBtn.child.gicon = pinIcon();
      });
      yearlyBtn.connect('clicked', () => {
        // Repeat type cycle: every year → this day only → every month → every week → every 14 days → every 30 days
        this._pevRepeat = REPEATS[(REPEATS.indexOf(this._pevRepeat) + 1) % REPEATS.length];
        yearlyBtn.label = Str.numbersFormat(repeatLabel(this._pevRepeat));
      });
      addEntry.clutter_text.connect('activate', () => {
        let title = addEntry.text.replace(/\s+/g, ' ').trim();
        if (!title) return;
        // Time and reminder lead at the start of the input (e.g. "14:30 @1h title"); Persian digits are accepted too
        title = setPin(normalizeInput(title), this._pevPin);
        const [y, m, d] = this._selectedDateObj.persian;
        const list = this.schema.get_strv('personal-events');
        const item = personalDate(this._pevRepeat, [y, m, d], this._selectedDateObj.dayOfWeek) + ' ' + title;
        const at = editing ? list.indexOf(editing) : -1;
        if (at >= 0) list[at] = item; else list.push(item);
        editing = null;
        this.schema.set_strv('personal-events', list);
        this._update();
      });
      let editing = null;
      startEdit = (raw) => {
        editing = raw;
        addEntry.text = setPin(raw.slice(raw.indexOf(' ') + 1), false);
        const p = parsePersonal(raw);
        this._pevPin = !!p?.pin;
        pinBtn.child.gicon = pinIcon();
        if (p) {
          this._pevRepeat = repeatKey(p);
          if (!REPEATS.includes(this._pevRepeat)) REPEATS.push(this._pevRepeat); // custom "every N days"
        }
        yearlyBtn.label = Str.numbersFormat(repeatLabel(this._pevRepeat));
        addEntry.hint_text = T('ویرایش — Enter برای ذخیره (روی روز انتخاب‌شده)');
        addEntry.grab_key_focus();
      };
      addRow.add_child(addEntry);
      addRow.add_child(yearlyBtn);
      addRow.add_child(pinBtn);
      addRow.y_align = Clutter.ActorAlign.END;
      this.actorLeft.layout_manager.attach(addRow, 0, ++evTopPosition, 1, 1); // stuck to the bottom edge


    } else if (this._selectedTab === 'prayTimes') {

      // add praytimes box for selected date
      let _prayBox_v = new St.BoxLayout({
        style_class: 'shcalendar-praytimes-container',
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        x_align: Clutter.ActorAlign.CENTER
      });

      let i = 0;


      let headRow;

      {
        const light = this.cssThemeID === '-thm1', mute = light ? '#6b6b73' : '#9a9aa4';
        // Checkbox-like switch; bottom row: "muezzin" (right) and "mute today"
        const toggle = (label, on, onColor, cb) => {
          const b = new St.Button({ child: new St.Label({ text: (this._rtl ? '\u200F' : '') + (on ? '☑' : '☐') + ' ' + label, style: 'font-size: 11px; color: ' + (on ? onColor : mute) }), style: 'padding: 0 8px;' });
          b.connect('clicked', cb);
          return b;
        };
        const playAzan = this.schema.get_boolean('praytime-play-and-notify');
        // "Mute today": only today's Azan sound is silenced (the text notification stays); it resets automatically tomorrow
        const mutedToday = this.schema.get_int('praytime-mute-jd') === nowObj.julianDay;
        const toggles = new St.BoxLayout({ x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 6px;' });
        toggles.add_child(toggle(T('بی‌صدا امروز'), mutedToday, '#b50', () => { this.schema.set_int('praytime-mute-jd', mutedToday ? 0 : nowObj.julianDay); this._update(); }));
        toggles.add_child(toggle(T('اذان‌گو'), playAzan, '#05e', () => { this.schema.set_boolean('praytime-play-and-notify', !playAzan); this._update(); }));
        _prayBox_v.add_child(toggles);
        // Heading: city and Qibla direction (from the coordinates in settings)
        headRow = new St.BoxLayout({ x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 10px;' });
        headRow.add_child(new St.Label({ text: T('به اُفق ') + this.schema.get_string('praytime-city'), style: 'font-size: 11px; color: #b50' }));
        headRow.add_child(new St.Label({ text: Str.numbersFormat(T('قبله: ') + qiblaText(this.schema.get_double('praytime-lat'), this.schema.get_double('praytime-lng'))), style: 'font-size: 11px; color: ' + mute }));
      }

      // Sun timeline instead of the table: main time = the main method; the "precaution" time (minimum for imsak/sunrise/sunset/midnight, maximum for the rest) beside it
      const mainT = (tName) => _prayTimes[azanMethods[1]][tName];
      const ehtiyatT = (tName) => {
        const mins = azanMethods.map((m) => Str.timeStrToMinutes(_prayTimes[m][tName]));
        const m = ['imsak', 'sunrise', 'sunset', 'midnight'].includes(tName) ? Math.min(...mins) : Math.max(...mins);
        return _prayTimes[azanMethods[mins.indexOf(m)]][tName];
      };
      const sunItems = [];
      for (let tName in _prayTimes[azanMethods[0]]) {
        const settings = getPrayTimeSetting(tName, this.schema);
        if (settings.ShowTime === 'never' || (settings.ShowTime === 'ramazan' && this._selectedDateObj.islamicMonth !== 9)) continue;
        const timeStr = mainT(tName), eh = ehtiyatT(tName);
        sunItems.push({ name: NewPrayTimes.persianMap[tName], minutes: Str.timeStrToMinutes(timeStr), timeStr, extra: ehtiyatShow && eh !== timeStr ? eh : '' });
      }
      const anchors = {};
      for (const t of ['fajr', 'sunrise', 'dhuhr', 'sunset', 'maghrib', 'midnight']) anchors[t] = Str.timeStrToMinutes(mainT(t));
      _prayBox_v.insert_child_at_index(buildSunTimeline({
        items: sunItems, anchors,
        now: nowObj.julianDay === this._selectedDateObj.julianDay ? nowToMinutes : null,
        light: this.cssThemeID === '-thm1'
      }), 0); // above the controls
      _prayBox_v.insert_child_at_index(headRow, 0);

      // this.setBottomBarText(bottomBarText);

      _scrollBox.add_child(_prayBox_v);

      {
        // const persianDate = nowObj.persian;
        // const iranTZO = (
        //   persianDate[1] > 6 ||
        //   (persianDate[1] === 6 && persianDate[2] === 31) ||
        //   (persianDate[1] === 1 && persianDate[2] === 1)
        // ) ? -210 : -270;
        const iranTZO = -210; // from Year: 1402
        if ((new Date().getTimezoneOffset()) !== iranTZO) {
          _prayBox_v.add_child(new St.Label({
            text: T('منطقه‌زمانی سیستم، ایران نیست!'),
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            style: 'text-align: ' + this._textAlign + '; color: #a22'
          }));
        }
      }

    } else if (this._selectedTab === 'dateConvert') {
      let _eventsBox = new St.BoxLayout();
      _scrollBox.add_child(_eventsBox);

      {
        const ConverterTypes = {
          fromPersian: 0,
          fromGregorian: 1,
          fromIslamic: 2
        };
        let _activeConverter = ConverterTypes.fromPersian;
        let convertedDatesVbox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
        let converterYear = new St.Entry({
          name: 'year',
          hint_text: T('سال'),
          can_focus: true,
          x_expand: true,
          style_class: 'shcalendar-converter-entry shcalendar-converter-entry' + this.cssThemeID
        });
        let converterMonth = new St.Entry({
          name: 'month',
          hint_text: T('ماه'),
          can_focus: true,
          x_expand: true,
          style_class: 'shcalendar-converter-entry shcalendar-converter-entry' + this.cssThemeID
        });
        let converterDay = new St.Entry({
          name: 'day',
          hint_text: T('روز'),
          can_focus: true,
          x_expand: true,
          style_class: 'shcalendar-converter-entry shcalendar-converter-entry' + this.cssThemeID
        });

        const enNum = (faNum_) => {
          let faNum = "" + faNum_;
          let fa = {
            '۰': '0',
            '۱': '1',
            '۲': '2',
            '۳': '3',
            '۴': '4',
            '۵': '5',
            '۶': '6',
            '۷': '7',
            '۸': '8',
            '۹': '9'
          };

          let out = "";
          for (let i in faNum) {
            out += (fa[faNum[i]] !== undefined) ? fa[faNum[i]] : faNum[i];
          }

          return out;
        }



        const _onModifyConverter = () => {
          // erase old date
          let convertedDatesChildren = convertedDatesVbox.get_children();
          for (let i = 0; i < convertedDatesChildren.length; i++) {
            convertedDatesChildren[i].destroy();
          }

          let year = converterYear.get_text();
          let month = converterMonth.get_text();
          let day = converterDay.get_text();

          if (!day || !month || !year) return;

          [year, month, day] = [parseInt(enNum(year)), parseInt(enNum(month)), parseInt(enNum(day))];

          let cDateObj = new Tarikh.TarikhObject();
          let checkInputDate = false;

          switch (_activeConverter) {
            case ConverterTypes.fromGregorian:
              checkInputDate = Tarikh.check_gregorian(year, month, day, false);
              if (checkInputDate) cDateObj.gregorian = [year, month, day];
              break;
            case ConverterTypes.fromPersian:
              checkInputDate = Tarikh.check_persian(year, month, day, false);
              if (checkInputDate) cDateObj.persian = [year, month, day];
              break;
            case ConverterTypes.fromIslamic:
              checkInputDate = Tarikh.check_islamic(year, month, day, false);
              if (checkInputDate) cDateObj.islamic = [year, month, day];
              break;
            default:
              return;
          }

          if (!checkInputDate) {
            let button = new St.Button({
              label: T('تاریـخ وارد‌شده، صحیح نیست!\nاین تاریخ در تقویم وجود ندارد.'),
              x_expand: true,
              style_class: 'shcalendar-date-label' + this.cssThemeID
            });
            convertedDatesVbox.add_child(button);
            return;
          }

          // add persian date
          if (_activeConverter !== ConverterTypes.fromPersian) {
            let button = new St.Button({
              label: Str.numbersFormat(
                Str.dateStrFormat(
                  this.schema.get_string('persian-display-format'),
                  cDateObj.persianDay,
                  cDateObj.persianMonth,
                  cDateObj.persianYear,
                  cDateObj.dayOfWeek,
                  'persian'
                )
              ) + T(' هجری شمسی'),
              x_expand: true,
              style_class: 'shcalendar-date-label' + this.cssThemeID + (this._rtl ? ' shcalendar-rtl' : '')
            });
            convertedDatesVbox.add_child(button);
            button.connect('clicked', () => {
              St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, button.label)
            });
          }

          // add islamic date
          if (_activeConverter !== ConverterTypes.fromIslamic) {
            let button = new St.Button({
              label: Str.numbersFormat(
                Str.dateStrFormat(
                  this.schema.get_string('islamic-display-format'),
                  cDateObj.islamicDay,
                  cDateObj.islamicMonth,
                  cDateObj.islamicYear,
                  cDateObj.dayOfWeek,
                  'islamic'
                )
              ) + T(' هجری قمری'),
              x_expand: true,
              style_class: 'shcalendar-date-label' + this.cssThemeID + (this._rtl ? ' shcalendar-rtl' : '')
            });
            convertedDatesVbox.add_child(button);
            button.connect('clicked', () => {
              St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, button.label)
            });
          }

          // add gregorian date
          if (_activeConverter !== ConverterTypes.fromGregorian) {
            let button = new St.Button({
              label: (
                Str.dateStrFormat(
                  this.schema.get_string('gregorian-display-format'),
                  cDateObj.gregorianDay,
                  cDateObj.gregorianMonth,
                  cDateObj.gregorianYear,
                  cDateObj.dayOfWeek,
                  'gregorian'
                )
              ) + T(' میلادی'),
              x_expand: true,
              style_class: 'shcalendar-date-label' + this.cssThemeID + ' shcalendar-ltr'
            });
            convertedDatesVbox.add_child(button);
            button.connect('clicked', () => {
              St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, button.label)
            });
          }

          if (this._selectedDateObj.julianDay !== cDateObj.julianDay) {
            // Distance from this date to the calendar's selected day, in days and weeks
            const diff = Math.abs(cDateObj.julianDay - this._selectedDateObj.julianDay);
            const weeks = Math.floor(diff / 7);
            convertedDatesVbox.add_child(new St.Label({
              text: Str.numbersFormat(T('فاصله با روز انتخاب‌شده: ') + diff + T(' روز') + (weeks ? ' (' + weeks + T(' هفته') + (diff % 7 ? T(' و ') + (diff % 7) + T(' روز') : '') + ')' : '')),
              x_align: Clutter.ActorAlign.CENTER,
              style_class: 'shcalendar-date-label' + this.cssThemeID
            }));
            let btn = new St.Button({ label: T('رفتن تقویم به این تاریخ ↑'), style_class: 'shcalendar-custom-btn shcalendar-custom-btn' + this.cssThemeID });
            btn.connect('clicked', () => {
              this._selectedDateObj.julianDay = cDateObj.julianDay;
              this._update();
            });
            convertedDatesVbox.add_child(btn);
          }

        }

        const _toggleConverter = (button) => {
          // skip because it is already active
          if (_activeConverter === button.TypeID) {
            return;
          }

          // first remove active classes then highlight the clicked button
          let tabBox = button.get_parent();
          let tabBoxChildren = tabBox.get_children();

          for (let i = 0; i < tabBoxChildren.length; i++) {
            let tabButton = tabBoxChildren[i];
            tabButton.remove_style_class_name('active');
          }

          button.add_style_class_name('active');
          _activeConverter = button.TypeID;

          _onModifyConverter()
        }

        converterYear.clutter_text.connect('text-changed', () => _onModifyConverter());
        converterMonth.clutter_text.connect('text-changed', () => _onModifyConverter());
        converterDay.clutter_text.connect('text-changed', () => _onModifyConverter());

        let converterVbox = new St.BoxLayout({ style_class: 'shcalendar-font', orientation: Clutter.Orientation.VERTICAL, x_expand: true });

        let middleBox = new St.BoxLayout({ style_class: 'shcalendar-converter-box', x_expand: true });

        _activeConverter = ConverterTypes.fromPersian;

        let fromPersian = new St.Button({
          reactive: true,
          can_focus: true,
          track_hover: true,
          x_expand: true,
          label: T('از هـ.شمسی'),
          accessible_name: 'fromPersian',
          style_class: 'shcalendar-converter-button shcalendar-converter-button' + this.cssThemeID + ' fromPersian active'
        });
        fromPersian.connect('clicked', _toggleConverter);
        fromPersian.TypeID = ConverterTypes.fromPersian;

        let fromIslamic = new St.Button({
          reactive: true,
          can_focus: true,
          track_hover: true,
          x_expand: true,
          label: T('از هـ.قمری'),
          accessible_name: 'fromIslamic',
          style_class: 'shcalendar-converter-button shcalendar-converter-button' + this.cssThemeID
        });
        fromIslamic.connect('clicked', _toggleConverter);
        fromIslamic.TypeID = ConverterTypes.fromIslamic;

        let fromGregorian = new St.Button({
          reactive: true,
          can_focus: true,
          track_hover: true,
          x_expand: true,
          label: T('از میلادی'),
          accessible_name: 'fromGregorian',
          style_class: 'shcalendar-converter-button shcalendar-converter-button' + this.cssThemeID + ' fromGregorian'
        });
        fromGregorian.connect('clicked', _toggleConverter);
        fromGregorian.TypeID = ConverterTypes.fromGregorian;

        middleBox.add_child(fromGregorian);// Left
        middleBox.add_child(fromIslamic);// Center
        middleBox.add_child(fromPersian);// Right

        converterVbox.add_child(middleBox);

        let converterHbox = new St.BoxLayout({ style_class: 'shcalendar-converter-box' });

        converterHbox.add_child(converterYear);

        converterHbox.add_child(converterMonth);

        converterHbox.add_child(converterDay);

        converterVbox.add_child(converterHbox);

        converterVbox.add_child(convertedDatesVbox);

        // Day arithmetic: N days after (or before, with a minus sign) the selected day
        const addEntry = new St.Entry({
          hint_text: T('N روز بعد/قبل از روز انتخاب‌شده (مثلاً ۹۰ یا -۳۰)'),
          can_focus: true,
          x_expand: true,
          style_class: 'shcalendar-converter-entry shcalendar-converter-entry' + this.cssThemeID
        });
        const addOut = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
        addEntry.clutter_text.connect('text-changed', () => {
          addOut.destroy_all_children();
          const n = parseInt(enNum(addEntry.get_text().replace('−', '-')));
          if (!Number.isFinite(n) || Math.abs(n) > 3650000) return;
          const target = new Tarikh.TarikhObject();
          target.julianDay = this._selectedDateObj.julianDay + n;
          const btn = new St.Button({
            label: Str.numbersFormat(
              Str.dateStrFormat('%WW %d %MM %Y', target.persianDay, target.persianMonth, target.persianYear, target.dayOfWeek, 'persian')
            ) + '\n' + Str.numbersFormat(
              Str.dateStrFormat('%d %MM %Y', target.islamicDay, target.islamicMonth, target.islamicYear, target.dayOfWeek, 'islamic')
            ) + T(' هجری قمری\n') + Str.dateStrFormat('%d %MM %Y', target.gregorianDay, target.gregorianMonth, target.gregorianYear, target.dayOfWeek, 'gregorian'),
            x_expand: true,
            style_class: 'shcalendar-date-label' + this.cssThemeID + (this._rtl ? ' shcalendar-rtl' : '')
          });
          btn.connect('clicked', () => {
            this._selectedDateObj.julianDay = target.julianDay;
            this._update();
          });
          addOut.add_child(btn);
        });
        converterVbox.add_child(addEntry);
        converterVbox.add_child(addOut);



        _eventsBox.add_child(converterVbox);
      }

    }

    /*
        if (player !== null && player.isPlaying()) {
          let btn = new St.Button({ label: T('توقف پخش صدا'), style_class: 'shcalendar-praytimes-azan shcalendar-praytimes-azan' + this.cssThemeID });
          btn.connect('clicked', () => {
            player.pause();
            this._update();
          });
          this.actorLeft.layout_manager.attach(btn, 0, ++evTopPosition, 1, 1);
        }
    */

    if (this.schema.get_boolean('bottom-bar-text') && this._selectedTab !== 'prayTimes') {
      let bottomBarText = '';

      for (let tName in _prayTimes[azanMethods[0]]) {
        // Schema Times Setting value="ShowTime,TextNotify,PlaySound,CalcMethod,SoundId"
        const settings = getPrayTimeSetting(tName, this.schema);
        if (
          settings.ShowTime === 'never' ||
          (settings.ShowTime === 'ramazan' && this._selectedDateObj.islamicMonth !== 9)
        ) continue;
        // settings.SoundUri = this.schema.get_string('praytime-' + tName + '-sound-uri');

        let oghat = { method: [], timeStr: [], minutes: [] };
        for (let i in azanMethods) {
          oghat.method[i] = parseInt(i);
          oghat.timeStr[i] = _prayTimes[azanMethods[i]][tName];
          oghat.minutes[i] = Str.timeStrToMinutes(oghat.timeStr[i]);
        }

        let ehtiyat = (
          tName === 'imsak' ||
          tName === 'sunrise' ||
          tName === 'sunset' ||
          tName === 'midnight'
        ) ? Math.min(...oghat.minutes) : Math.max(...oghat.minutes);

        if (nowObj.julianDay === this._selectedDateObj.julianDay) {
          if (bottomBarText == '' && nowToMinutes <= ehtiyat) {
            bottomBarText += ((nowToMinutes >= ehtiyat) ? '✓' : ' ') +
              NewPrayTimes.persianMap[tName] + T(' => ساعت: ') +
              Str.numbersFormat(oghat.timeStr[1]) +
              ((!ehtiyatShow || oghat.minutes[1] === ehtiyat) ?
                '' : T(' ، احتیاط: ') + Str.numbersFormat(oghat.timeStr[0]))
              + T(' (به اُفق ') + this.schema.get_string('praytime-city') + ')';
          }
        }
      }

      this.setBottomBarText(bottomBarText);
    } else {
      this.setBottomBarText('');
    }

  }



  // Lines below the grid (next holiday, 📌 items): in the vertical grid layout a "row" becomes a column and rows 3..9 are used, so we start from row 10
  // English (LTR): the week-number column sits on the left, so day columns shift right by one
  _weekOff = () => (!this._rtl && !this.schema.get_boolean('rotaton-to-vertical')) ? 1 : 0;

  _extraLine = (row, i) => this.schema.get_boolean('rotaton-to-vertical') ? [0, 10 + i, 7, 1] : [0, row + 1 + i, 7 + this._weekOff(), 1]

  _rotate = (a, b, x, y, Schema) => {
    return (Schema.get_boolean('rotaton-to-vertical')) ? [7 - b, 8 - a + 1, y, x] : [a, b, x, y];
  }

  _colPosition = (rtl, Schema) => {
    return ((
      Schema.get_boolean('reverse-direction') && rtl ||
      !Schema.get_boolean('reverse-direction') && !rtl
    ) ? 6 : 0);
  }

}
