import GObject from 'gi://GObject';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import { Str, getPrayTimeSetting, lucide, preloadIcons } from './otherFunctions.js';
import { tip } from './tooltip.js';
import { T, L, initLang, isRtl } from './i18n.js';
import PrayTimes from './PrayTimes.js';
import * as Tarikh from './Tarikh.js';
import * as Calendar from './calendar.js';
import * as Events from './Events.js';
import * as tahvil from './tahvil.js';
import { createRuzCard } from './ruzCard.js';
import * as sound from './sound.js';
import * as systemCalendar from './systemCalendar.js';
import { patchDateMenuEvents, rtlShellMessages } from './shellEvents.js';
import { parsePersonal, occursOn, daysUntil } from './events/personalEvents.js';

let _unRtl, _unpatchDateMenu, _mainLable, _indicator, _prayTimeIs, _timers;

function _labelSchemaName(schema, events1 = null) {
  let dateObj = new Tarikh.TarikhObject();
  if (events1 === null) events1 = new Events.Events(dateObj, schema).getEvents()[1];
  return (events1) ? 'holiday-color' : 'not-holiday-color';
}

const Indicator = GObject.registerClass(
  class Indicator extends PanelMenu.Button {

    _init(_arg) {
      this.schema = _arg.settings;
      initLang(this.schema);
      this.uuid = _arg.uuid;
      this.path = _arg.path;
      super._init(({ left: 1.0, center: 0.5, right: 0.0 }[this.schema.get_string('window-position')]), T('تقویم هجری شمسی'));
      this.NewPrayTimes = new PrayTimes();
      this._signals = [];
      this.interface_schema = new Gio.Settings({ schema: 'org.gnome.desktop.interface' });

      let onChangeTheme = () => {
        this._cssThemeID = '-thm' + (
          (isDarkGnomeTheme(this.interface_schema)) ?
            this.schema.get_int('dark-theme-id') : this.schema.get_int('light-theme-id')
        );
      };

      onChangeTheme();

      this._signals.push([this.interface_schema, this.interface_schema.connect('changed', () => {
        onChangeTheme();
        _arg.restartExtension();
      })]);

      _mainLable = new St.Label({
        style_class: 'shcalendar-font',
        y_expand: true,
        y_align: Clutter.ActorAlign.CENTER
      });

      this.add_child(_mainLable);

      if (this.schema.get_boolean('custom-color')) {
        _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
      }

      let dateObj = new Tarikh.TarikhObject();
      let isHoliday = new Events.Events(dateObj, this.schema).getEvents()[1];

      this.schema_all_change_signals = [
        this.schema.connect('changed::not-holiday-color', () => {
          if (this.schema.get_boolean('custom-color') && !isHoliday) {
            _mainLable.set_style('color: ' + this.schema.get_string('not-holiday-color'));
          }
        })
        ,
        this.schema.connect('changed::holiday-color', () => {
          if (this.schema.get_boolean('custom-color') && isHoliday) {
            _mainLable.set_style('color: ' + this.schema.get_string('holiday-color'));
          }
        })
        ,
        this.schema.connect('changed::custom-color', () => {
          if (this.schema.get_boolean('custom-color')) {
            _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
          } else {
            _mainLable.set_style('');
          }
        })
        ,
        this.schema.connect('changed::show-next-prayer', () => this.updateNextPrayer())
        ,
        this.schema.connect('changed::show-event-badge', () => this.updateNextPrayer())
        ,
        this.schema.connect('changed::personal-events', () => this.updateNextPrayer())
        ,
        this.schema.connect('changed::widget-format', () => {
          this.updateDate(true, true);
        })
        ,
        this.schema.connect('changed::dark-theme-id', _arg.restartExtension)
        ,
        this.schema.connect('changed::light-theme-id', _arg.restartExtension)
        ,
        this.schema.connect('changed::widget-position', _arg.restartExtension)
        ,
        this.schema.connect('changed::calendar-language', _arg.restartExtension)
        ,
        this.schema.connect('changed::numbers-language', _arg.restartExtension)
        ,
        this.schema.connect('changed::window-position', _arg.restartExtension)
      ];

      let bottomBarLabel = new St.Label({
        text: '',
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        style_class: 'shcalendar-month-heading shcalendar-month-heading' + this._cssThemeID + ' shcalendar-txt-orange' + this._cssThemeID
      });

      this._todayJD = '';

      let vbox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'shcalendar-font' });
      let calendar = new PopupMenu.PopupBaseMenuItem({
        activate: false,
        hover: false,
        can_focus: false,
        style_class: 'shcalendar shcalendar-font'
      });
      calendar.actor.add_child(vbox);

      this.menu.addMenuItem(calendar);

      this._calendar = new Calendar.Calendar(this.schema, this._cssThemeID, (text = '') => { bottomBarLabel.set_text(text); });
      vbox.add_child(this._calendar.actor);

      let actionButtons = new St.BoxLayout({
        style_class: 'shcalendar shcalendar' + this._cssThemeID + ' shcalendar-font shcalendar-bottom-menu shcalendar-bottom-menu' + this._cssThemeID
      });
      vbox.add_child(actionButtons);

      // Footer buttons (also available in the right-click menu)
      const fg = this._cssThemeID === '-thm1' ? '#2c2c2c' : '#eeeeee';
      const toggleTheme = () => {
        this.schema.set_int((isDarkGnomeTheme(this.interface_schema)) ? 'dark-theme-id' : 'light-theme-id', (this._cssThemeID === '-thm1') ? 0 : 1);
      };
      // the icon shows the theme the button switches to
      const themeIcon = this._cssThemeID === '-thm1' ? 'moon' : 'sun';
      const themeLabel = this._cssThemeID === '-thm1' ? T('تم تاریک') : T('تم روشن');
      const footerButton = (name, label, onClick) => {
        const button = new St.Button({
          child: new St.Icon({ gicon: lucide(name, fg), icon_size: 20 }),
          reactive: true,
          can_focus: true,
          track_hover: true,
          accessible_name: label,
          style_class: 'shcalendar-options-button shcalendar-options-button' + this._cssThemeID
        });
        button.connect('clicked', onClick);
        tip(button, label);
        actionButtons.add_child(button);
      };
      footerButton('settings', T('تنظیمات'), _arg.openPreferences);
      footerButton(themeIcon, themeLabel, toggleTheme);

      // Right-click on the panel label: same actions plus copy-date
      this._ctxMenu = new PopupMenu.PopupMenu(this, 0.5, St.Side.TOP);
      Main.uiGroup.add_child(this._ctxMenu.actor);
      this._ctxMenu.actor.hide();
      Main.panel.menuManager.addMenu(this._ctxMenu);
      // Right-click card, see ruzCard.js
      const ruz = createRuzCard({
        schema: this.schema,
        themeId: this._cssThemeID,
        prayTimes: this.NewPrayTimes,
        nextHolidayText: (d) => this._calendar._nextHolidayText(d),
        pinnedLines: (d) => this._calendar._pinnedLines(d),
        actions: [
          ['copy', T('کپی تاریخ امروز'), () => { St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._dateText ?? ''); this._ctxMenu.close(); }],
          [themeIcon, themeLabel, () => { this._ctxMenu.close(); toggleTheme(); }],
          ['settings', T('تنظیمات'), () => { this._ctxMenu.close(); _arg.openPreferences(); }],
          ['calendar-days', T('تقویم'), () => { this._ctxMenu.close(); this.menu.open(); }],
        ],
      });
      this._ctxMenu.addMenuItem(ruz.item);
      this._signals.push([this._ctxMenu, this._ctxMenu.connect('open-state-changed', (_m, isOpen) => { if (isOpen) ruz.refresh(); })]);
      // Handle the right button here, before PanelMenu.Button toggles the popup.
      // GNOME 49+ opens the menu from a ClickGesture, which reacts to any button.
      if (this._clickGesture) this._clickGesture.required_button = Clutter.BUTTON_PRIMARY;
      this.connect('event', (_actor, event) => {
        if (event.type() !== Clutter.EventType.BUTTON_PRESS || event.get_button() !== Clutter.BUTTON_SECONDARY) return Clutter.EVENT_PROPAGATE;
        this.menu.close();
        this._ctxMenu.toggle();
        return Clutter.EVENT_STOP;
      });

      // Open the card on hover; close it when the pointer leaves both the button and the card
      const over = (a) => { const [px, py] = global.get_pointer(); const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); return px >= x && px <= x + w && py >= y && py <= y + h; };
      let hoverId = 0, watchId = 0;
      const stop = (id) => { if (id) GLib.Source.remove(id); return 0; };
      this.connect('enter-event', () => {
        hoverId = stop(hoverId);
        if (this.menu.isOpen || this._ctxMenu.isOpen) return Clutter.EVENT_PROPAGATE;
        hoverId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
          hoverId = 0;
          if (this.menu.isOpen || !over(this)) return GLib.SOURCE_REMOVE;
          this._ctxMenu.open();
          watchId = stop(watchId);
          watchId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
            if (this._ctxMenu.isOpen && (over(this) || over(this._ctxMenu.actor))) return GLib.SOURCE_CONTINUE;
            watchId = 0;
            this._ctxMenu.close();
            return GLib.SOURCE_REMOVE;
          });
          return GLib.SOURCE_REMOVE;
        });
        return Clutter.EVENT_PROPAGATE;
      });
      this.connect('leave-event', () => { hoverId = stop(hoverId); return Clutter.EVENT_PROPAGATE; });
      this.connect('destroy', () => { hoverId = stop(hoverId); watchId = stop(watchId); });

      actionButtons.add_child(bottomBarLabel);
      // English (LTR): the text goes left, the icon buttons move to the right
      if (!isRtl()) {
        actionButtons.set_child_at_index(bottomBarLabel, 0);
        bottomBarLabel.x_align = Clutter.ActorAlign.START;
      }

      this._signals.push([this.menu, this.menu.connect('open-state-changed', (menu, isOpen) => {
        if (isOpen) {
          this._calendar._selectedDateObj.setNow();
          this._calendar._picker = null;
          this._calendar._update();
          this._calendar.actor.grab_key_focus();
          if (!this.schema.get_boolean('hint-shown')) {
            this.schema.set_boolean('hint-shown', true);
            bottomBarLabel.set_text(T('نکته: روی عنوان ماه بزنید تا ماه/سال بپرید • 🔍 جست‌وجو'));
          }
        }
      })]);

    }

    updateDate(skip_notification = false, force = false) {

      let _dateObj = new Tarikh.TarikhObject();
      if (!force && this._todayJD === _dateObj.julianDay) return true;
      this._todayJD = _dateObj.julianDay;

      let events = new Events.Events(_dateObj, this.schema).getEvents(150);
      if (this.schema.get_boolean('custom-color')) {
        _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema, events[1])));
      }

      this._dateText = Str.numbersFormat(
        Str.dateStrFormat(
          this.schema.get_string('widget-format'),
          _dateObj.persianDay,
          _dateObj.persianMonth,
          _dateObj.persianYear,
          _dateObj.dayOfWeek,
          'persian'
        )
      );
      this.updateNextPrayer();

      if (skip_notification) {
        let notifyTxt = '';
        for (let evObj of events[0]) {
          notifyTxt += Str.numbersFormat(evObj.symbol + ' ' + evObj.event + ((evObj.holiday) ? T(' (تعطیل)') : '') + '\n');
        }
        notify(
          Str.numbersFormat(
            _dateObj.persianDay + ' ' +
            Tarikh.mName.shamsi[_dateObj.persianMonth] +
            ' ' + _dateObj.persianYear
          ),
          notifyTxt
        );
      }

      return true;
    }

    // Next prayer time next to the date (tomorrow's first one after isha)
    updateNextPrayer() {
      let suffix = '';
      if (this.schema.get_boolean('show-next-prayer')) {
        try {
          const PT = this.NewPrayTimes;
          const coords = [this.schema.get_double('praytime-lat'), this.schema.get_double('praytime-lng')];
          PT.setMethod(this.schema.get_string('praytime-calc-method-main'));
          const now = new Date();
          const nowMin = now.getHours() * 60 + now.getMinutes();
          // Ramadan mode: only imsak and iftar (maghrib) with the time remaining
          let ramadan = this.schema.get_boolean('ramadan-mode') && new Tarikh.TarikhObject().islamicMonth === 9;
          const pick = (times, after, only = ramadan ? ['imsak', 'maghrib'] : Object.keys(PT.persianMap)) => only
            .map((k) => [k, Str.timeStrToMinutes(times[k])])
            .filter(([, m]) => Number.isFinite(m) && m > after)
            .sort((a, b) => a[1] - b[1])[0];
          let times = PT.getTimes(now, coords);
          let next = pick(times, nowMin);
          let tomorrow = false;
          if (!next) {
            times = PT.getTimes(new Date(now.getTime() + 86400000), coords);
            tomorrow = true;
            // Last night of Ramadan: tomorrow is not Ramadan anymore
            const tm = new Tarikh.TarikhObject(now.getTime() + 86400000).islamicMonth === 9;
            ramadan = ramadan && tm;
            next = pick(times, -1, ramadan ? undefined : Object.keys(PT.persianMap));
          }
          if (next && ramadan) {
            const left = next[1] + (tomorrow ? 1440 : 0) - nowMin;
            suffix = '  ·  ' + Str.numbersFormat((next[0] === 'maghrib' ? T('افطار ') : T('اِمساک ')) + times[next[0]] + ' (' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + T(' مانده)'));
          } else if (next) suffix = '  ·  ' + Str.numbersFormat(PT.persianMap[next[0]] + ' ' + times[next[0]]);
        } catch (e) {
          console.error('gnome-persian-calendar next prayer: ' + e);
        }
      }
      // ★N: number of today's personal and system-calendar events
      let badge = '';
      if (this.schema.get_boolean('show-event-badge')) {
        const n = new Events.Events(new Tarikh.TarikhObject(), this.schema).getEvents()[0].filter((e) => e.personal || e.colorKey === 'system-color').length;
        if (n) badge = Str.numbersFormat(' ★' + n);
      }
      _mainLable.set_text((this._dateText ?? '') + badge + suffix);
    }

    // Once a day: next holiday, Nowruz (in Esfand), pinned events and personal events within 7 days
    checkUpcoming() {
      const today = new Tarikh.TarikhObject();
      if (this._upcomingJd === today.julianDay) return;
      this._upcomingJd = today.julianDay;
      const when = (n, title) => Str.numbersFormat(n === 0 ? T('امروز: ') + title : n === 1 ? T('فردا: ') + title : n + T(' روز تا ') + title);
      const lines = [this._calendar._nextHolidayText(today)];
      const nowruz = daysUntil(parsePersonal('1/1 x'), today, 60);
      if (nowruz !== null && nowruz > 0 && today.persianMonth === 12) lines.push(when(nowruz, T('نوروز')));
      lines.push(...this._calendar._pinnedLines(today));
      for (const p of this.schema.get_strv('personal-events').map(parsePersonal).filter((p) => p && !p.pin)) {
        const n = daysUntil(p, today, 7);
        if (n !== null) lines.push(when(n, p.title));
      }
      const out = [...new Set(lines.filter(Boolean))];
      out.forEach((l) => notify(T('رویداد پیش‌رو'), l)); // collapsed notifications show only one line
    }

    // Timed events (or ones with @N, counted from 09:00) are announced `lead` minutes ahead, once per occurrence
    checkReminders() {
      const defaultLead = this.schema.get_int('reminder-minutes');
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const today = new Tarikh.TarikhObject();
      this._fired ??= new Set();
      for (const raw of this.schema.get_strv('personal-events')) {
        const p = parsePersonal(raw);
        if (!p || (!p.time && p.lead === null)) continue;
        const lead = p.lead ?? defaultLead;
        if (lead < 0) continue;
        const startMin = p.time ? Str.timeStrToMinutes(p.time, false) : 9 * 60;
        for (let i = 0; i <= Math.ceil(lead / 1440); i++) { // i days after today
          const day = new Tarikh.TarikhObject();
          day.julianDay = today.julianDay + i;
          const left = i * 1440 + startMin - nowMin; // minutes left until the start
          const key = day.julianDay + '|' + raw;
          if (!occursOn(p, day) || left < 0 || left > lead || this._fired.has(key)) continue;
          this._fired.add(key);
          const when = left === 0 ? T('اکنون') : left >= 1440 ? Math.round(left / 1440) + T(' روز دیگر') : left >= 60 ? Math.round(left / 60) + T(' ساعت دیگر') : left + T(' دقیقه دیگر');
          notify('★ ' + Str.numbersFormat(p.title), Str.numbersFormat((p.time ?? '') + ' (' + when + ')'));
        }
      }
    }

    checkPrayTime() {
      let now = new Date();
      if (!this.schema.get_boolean('praytime-play-and-notify')) return;
      let _prayTimes = {};
      {
        let coords = [this.schema.get_double('praytime-lat'), this.schema.get_double('praytime-lng')];
        let PT = this.NewPrayTimes;
        PT.setMethod(this.schema.get_string('praytime-calc-method-main'));
        _prayTimes['main'] = PT.getTimes(now, coords);
        PT.setMethod(this.schema.get_string('praytime-calc-method-ehtiyat'));
        _prayTimes['ehtiyat'] = PT.getTimes(now, coords);
      }
      const nowHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      let _prayTimeIs_nextValue = '';
      for (let tName in this.NewPrayTimes.persianMap) {
        const settings = getPrayTimeSetting(tName, this.schema);
        let timeStr;
        if (settings.CalcMethod === 'main') {
          timeStr = _prayTimes['main'][tName];
        } else {
          const methodsTime = [
            Str.timeStrToMinutes(_prayTimes['main'][tName]),
            Str.timeStrToMinutes(_prayTimes['ehtiyat'][tName])
          ];
          const timeMinutes = (
            tName === 'imsak' ||
            tName === 'sunrise' ||
            tName === 'sunset' ||
            tName === 'midnight'
          ) ? Math.min(...methodsTime) : Math.max(...methodsTime);
          timeStr = (timeMinutes === methodsTime[0]) ? _prayTimes['main'][tName] : _prayTimes['ehtiyat'][tName];
        }

        // Advance notice, only for times that notify or play a sound themselves
        const pre = this.schema.get_int('praytime-pre-notify');
        // % 1440: the time may be after midnight (00:10 seen at 23:55)
        if (pre > 0 && (Str.timeStrToMinutes(timeStr, false) - (now.getHours() * 60 + now.getMinutes()) + 1440) % 1440 === pre) {
          const ramadan = Tarikh.gregorian_to_islamic(now.getFullYear(), now.getMonth() + 1, now.getDate())[1] === 9;
          if (
            settings.TextNotify === 'always' ||
            (settings.ShowTime === 'ramazan' && ramadan) ||
            !(settings.PlaySound === 'never' || (settings.PlaySound === 'ramazan' && !ramadan))
          ) notify(Str.numbersFormat(pre + T(' دقیقه به ') + this.NewPrayTimes.persianMap[tName] + T(' به اُفق ') + this.schema.get_string('praytime-city') + T(' / ساعت ') + timeStr));
        }

        if (timeStr !== nowHM) continue;
        _prayTimeIs_nextValue = tName;
        if (_prayTimeIs === tName) continue; // already announced this minute

        let notifyIsEnable = false;
        let islamic = Tarikh.gregorian_to_islamic(now.getFullYear(), now.getMonth() + 1, now.getDate());
        if (
          settings.TextNotify === 'always' ||
          (settings.ShowTime === 'ramazan' && islamic[1] === 9)
        ) {
          notifyIsEnable = true;
          notify(
            this.NewPrayTimes.persianMap[tName] + T(' به اُفق ') + this.schema.get_string('praytime-city') +
            T(' / ساعت ') + Str.numbersFormat(_prayTimes['main'][tName]) + (
              (_prayTimes['main'][tName] === timeStr) ?
                '' : T(' _ احتیاط ') + Str.numbersFormat(timeStr)
            )
          );
        }

        if (
          settings.PlaySound === 'never' ||
          (settings.PlaySound === 'ramazan' && islamic[1] !== 9)
        ) continue;

        if (settings.SoundId === '_custom_') {
          settings.SoundUri = this.schema.get_string('praytime-' + tName + '-sound-uri');
        } else {
          settings.SoundUri = this.path + '/' + sound.soundsDir + '/' + sound.sounds[settings.SoundId][1];
        }

        // "Mute today" silences the sound only; the text notification still appears
        const muted = this.schema.get_int('praytime-mute-jd') === new Tarikh.TarikhObject().julianDay;
        if (
          (muted || !sound.player(settings.SoundUri, this.NewPrayTimes.persianMap[tName] + T(' به اُفق ') + this.schema.get_string('praytime-city'))) &&
          !notifyIsEnable
        ) notify(
          this.NewPrayTimes.persianMap[tName] + T(' به اُفق ') + this.schema.get_string('praytime-city') +
          T(' / ساعت ') + Str.numbersFormat(_prayTimes['main'][tName]) + (
            (_prayTimes['main'][tName] === timeStr) ?
              '' : T(' _ احتیاط ') + Str.numbersFormat(timeStr)
          )
        );

        if (this.schema.get_boolean('custom-color')) {
          _mainLable.set_style('color: ' + this.schema.get_string('pray-time-color'));
        }

        break;
      }

      _prayTimeIs = _prayTimeIs_nextValue;

      if (_prayTimeIs === '' && this.schema.get_boolean('custom-color'))
        _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
    }
  }
);

function notify(title, body = '', iconName = 'x-office-calendar') {
  const source = MessageTray.getSystemSource();
  const notification = new MessageTray.Notification({ source, title, body, iconName });
  source.addNotification(notification);
}

function isDarkGnomeTheme(interface_schema) {
  return interface_schema.get_string('color-scheme') === 'prefer-dark' ||
    interface_schema.get_string('gtk-theme').toLowerCase().endsWith('-dark');
}

export default class JalaliPanelExtension extends Extension {

  async enable() {
    await preloadIcons();
    _timers = [];
    _prayTimeIs = '';

    _indicator = new Indicator({
      settings: this.getSettings(),
      path: this.dir.get_path(),
      uuid: this.uuid,
      openPreferences: () => this.openPreferences(),
      restartExtension: () => {
        this.disable();
        this.enable();
      }
    });

    let position = _indicator.schema.get_string('widget-position');
    Main.panel.addToStatusArea(
      this.uuid,
      _indicator,
      { 'left': '99999', 'center': '99999', 'right': '0' }[position],
      position
    );
    _indicator.updateDate(_indicator.schema.get_boolean('startup-notification'), true);
    _unpatchDateMenu = patchDateMenuEvents(_indicator.schema);
    _unRtl = L.ui === 'fa' ? rtlShellMessages() : () => { };

    // Minute tick, aligned to the start of the next minute
    const tick = () => {
      _indicator.updateDate();
      _indicator.updateNextPrayer();
      _indicator.checkReminders();
      _indicator.checkUpcoming();
      _indicator.checkPrayTime();
    };
    _timers.push(GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60 - new Date().getSeconds(), () => {
      _timers.push(GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
        tick();
        return GLib.SOURCE_CONTINUE;
      }));
      tick();
      return GLib.SOURCE_REMOVE;
    }));
  }

  disable() {
    _indicator?._signals.forEach(([obj, id]) => obj.disconnect(id));
    _indicator?.schema_all_change_signals.forEach(change_signal => {
      _indicator.schema.disconnect(change_signal);
    });
    systemCalendar.stop();
    _unRtl?.();
    _unRtl = null;
    _unpatchDateMenu?.();
    _unpatchDateMenu = null;
    _indicator?._ctxMenu?.destroy();
    _indicator?.destroy();

    // one-shot timers may already have fired; removing a dead id logs a critical
    for (const id of _timers) if (GLib.MainContext.default().find_source_by_id(id)) GLib.Source.remove(id);

    _mainLable = null;
    _indicator = null;
    _prayTimeIs = null;
    _timers = null;
  }

}
