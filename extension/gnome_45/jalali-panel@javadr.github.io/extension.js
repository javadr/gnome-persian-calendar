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

import { Str, getPrayTimeSetting, lucide } from './otherFunctions.js';
import { tip } from './tooltip.js';
import PrayTimes from './PrayTimes.js';
import * as Tarikh from './Tarikh.js';
import * as Calendar from './calendar.js';
import * as Events from './Events.js';
import * as tahvil from './tahvil.js';
import * as sound from './sound.js';
import * as systemCalendar from './systemCalendar.js';
import { patchDateMenuEvents, rtlShellMessages } from './shellEvents.js';
import { parsePersonal, occursOn, daysUntil } from './events/personalEvents.js';
const player = sound.player;

let _unRtl, _unpatchDateMenu, _mainLable, _indicator, _prayTimeIs, messageTray, _timers;

function _labelSchemaName(schema, events1 = null) {
  let dateObj = new Tarikh.TarikhObject();
  if (events1 === null) events1 = new Events.Events(dateObj, schema).getEvents()[1];
  return (events1) ? 'holiday-color' : 'not-holiday-color';
}

const Indicator = GObject.registerClass(
  class Indicator extends PanelMenu.Button {

    _init(_arg) {
      this.schema = _arg.settings;
      this.uuid = _arg.uuid;
      this.path = _arg.path;
      super._init(({ left: 1.0, center: 0.5, right: 0.0 }[this.schema.get_string('window-position')]), 'تقویم هجری شمسی'/*, false*/);
      this.themeID = '-thm' + this.schema.get_int('theme-id');
      this.NewPrayTimes = new PrayTimes();


      messageTray = new MessageTray.MessageTray({ style_class: 'shcalendar-system-tray shcalendar-font' });
      _mainLable = new St.Label({
        style_class: 'shcalendar-font',
        y_expand: true,
        y_align: Clutter.ActorAlign.CENTER
      });

      this.add_actor(_mainLable);

      // some codes for coloring label
      if (this.schema.get_boolean('custom-color')) {
        _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
      }

      let dateObj = new Tarikh.TarikhObject();
      let isHoliday = new Events.Events(dateObj, this.schema).getEvents()[1];
      let that = this;
      this.schema_not_holiday_color_change_signal = this.schema.connect('changed::not-holiday-color', () => {
        if (this.schema.get_boolean('custom-color') && !isHoliday) {
          _mainLable.set_style('color: ' + this.schema.get_string('not-holiday-color'));
        }
      }
      );
      this.schema_holiday_color_change_signal = this.schema.connect('changed::holiday-color', () => {
        if (this.schema.get_boolean('custom-color') && isHoliday) {
          _mainLable.set_style('color: ' + this.schema.get_string('holiday-color'));
        }
      }
      );

      this.schema_custom_color_signal = this.schema.connect('changed::custom-color', () => {
        if (this.schema.get_boolean('custom-color')) {
          _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
        } else {
          _mainLable.set_style('');
        }
      }
      );

      this.schema_widget_format_signal = this.schema.connect('changed::widget-format', () => {
        this.updateDate(true, true)
      }
      );

      this.schema_theme_id_signal = this.schema.connect('changed::theme-id', _arg.restartExtension
      );

      this.schema_widget_position_signal = this.schema.connect('changed::widget-position', _arg.restartExtension
      );

      this.schema_window_position_signal = this.schema.connect('changed::window-position', _arg.restartExtension
      );

      // /////////////////////////////
      // // some codes for fonts
      // let font = this.schema.get_string('font-name').split(' ');
      // font.pop(); // remove size
      // font = font.join(' ');
      // if (this.schema.get_boolean('custom-font')) {
      //   _mainLable.set_style('font-family: ' + font);
      // }
      // this.schema.connect('changed::font', (schema, key) => {
      //     if (this.schema.get_boolean('custom-font')) {
      //       let font = this.schema.get_string('font-name').split(' ');
      //       font.pop(); // remove size
      //       font = font.join(' ');
      //       _mainLable.set_style('font-family: ' + font);
      //     }
      //   }
      // );
      // this.schema.connect('changed::custom-font', (schema, key) => {
      //     if (this.schema.get_boolean('custom-font')) {
      //       let font = this.schema.get_string('font-name').split(' ');
      //       font.pop(); // remove size
      //       font = font.join(' ');
      //       _mainLable.set_style('font-family: ' + font);
      //     } else {
      //       _mainLable.set_style('font-family: ');
      //     }
      //   }
      // );
      // /////////////////////////////

      this._todayJD = '';

      let vbox = new St.BoxLayout({ vertical: true, style_class: 'shcalendar-font' });
      let calendar = new PopupMenu.PopupBaseMenuItem({
        activate: false,
        hover: false,
        can_focus: false,
        style_class: 'shcalendar shcalendar-font'
      });
      calendar.actor.add_child(vbox);

      this.menu.addMenuItem(calendar);

      this._calendar = new Calendar.Calendar(this.schema);
      vbox.add_actor(this._calendar.actor);

      let actionButtons = new St.BoxLayout({
        vertical: false,
        style_class: 'shcalendar shcalendar' + this.themeID + ' shcalendar-font shcalendar-bottom-menu shcalendar-bottom-menu' + this.themeID
      });
      vbox.add_actor(actionButtons);





      // Footer: flat monochrome icons for the two actions that are not about dates; both are also in the right-click menu
      const fg = this.themeID === '-thm1' ? '#2c2c2c' : '#eeeeee';
      const toggleTheme = () => {
        this.schema.set_int('theme-id', (this.themeID === '-thm0') ? 1 : 0);
      };
      // the icon shows the theme the button switches to
      const themeIcon = this.themeID === '-thm1' ? 'moon' : 'sun';
      const themeLabel = this.themeID === '-thm1' ? 'تم تاریک' : 'تم روشن';
      const footerButton = (name, label, onClick) => {
        const button = new St.Button({
          child: new St.Icon({ gicon: lucide(name, fg), icon_size: 20 }),
          reactive: true,
          can_focus: true,
          track_hover: true,
          accessible_name: label,
          style_class: 'shcalendar-options-button shcalendar-options-button' + this.themeID
        });
        button.connect('clicked', onClick);
        tip(button, label);
        actionButtons.add(button);
      };
      footerButton('settings', 'تنظیمات', _arg.openPreferences);
      footerButton(themeIcon, themeLabel, toggleTheme);

      // Right-click on the panel label: same actions plus copy-date
      this._ctxMenu = new PopupMenu.PopupMenu(this, 0.5, St.Side.TOP);
      Main.uiGroup.add_child(this._ctxMenu.actor);
      this._ctxMenu.actor.hide();
      Main.panel.menuManager.addMenu(this._ctxMenu);
      const ctxItem = (name, label, onActivate) => {
        const item = new PopupMenu.PopupImageMenuItem(label, lucide(name, '#eeeeee'));
        item.connect('activate', onActivate);
        // Persian items: icon on the right, text right-aligned beside it
        const box = item.actor ?? item;
        box.remove_child(item._icon); box.add_child(item._icon);
        item.label.set({ x_expand: true, x_align: Clutter.ActorAlign.END });
        this._ctxMenu.addMenuItem(item);
      };
      ctxItem('copy', 'کپی تاریخ امروز', () => St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._dateText ?? ''));
      ctxItem(themeIcon, themeLabel, toggleTheme);
      this._ctxMenu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
      ctxItem('settings', 'تنظیمات', _arg.openPreferences);
      // PanelMenu.Button's own 'event' handler would toggle the calendar popup, so intercept the secondary button first
      // GNOME 49+ toggles the calendar from a Clutter.ClickGesture on any button; restrict it to the primary one
      if (this._clickGesture) this._clickGesture.required_button = Clutter.BUTTON_PRIMARY;
      this.connect('event', (_actor, event) => {
        if (event.type() !== Clutter.EventType.BUTTON_PRESS || event.get_button() !== Clutter.BUTTON_SECONDARY) return Clutter.EVENT_PROPAGATE;
        this.menu.close();
        this._ctxMenu.toggle();
        return Clutter.EVENT_STOP;
      });







      this.menu.connect('open-state-changed', (menu, isOpen) => {
        if (isOpen) {
          that._calendar._selectedDateObj.setNow();
          that._calendar._picker = null;
          that._calendar._update();
          that._calendar.actor.grab_key_focus();
          // gnome_45 has no bottom bar label, so the first-run hint is not shown here
        }
      });

      // prayer Time Loop
      _timers.push(GLib.timeout_add_seconds(
        GLib.PRIORITY_DEFAULT,
        60 - (new Date().getSeconds()),
        () => {
          // console.log(':::timer1')
          _timers.push(GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            60,
            () => {
              // console.log(':::timer2')
              this.checkPrayTime();
              return GLib.SOURCE_CONTINUE;
            }
          ))
          this.checkPrayTime();
          return GLib.SOURCE_REMOVE;
        }
      ));
    }

    updateDate(skip_notification = false, force = false) {

      let _dateObj = new Tarikh.TarikhObject();

      // if today is "today" just return, don't change anything!
      if (!force && this._todayJD === _dateObj.julianDay) return true;

      // set todayJulianDay as "today"
      this._todayJD = _dateObj.julianDay;

      // set indicator label and popupmenu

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
        let notifyTxt = "";
        for (let evObj of events[0]) {
          notifyTxt += Str.numbersFormat(evObj.symbol + ' ' + evObj.event + ((evObj.holiday) ? ' (تعطیل)' : '') + '\n');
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

    // "Dhuhr Azan 12:30" next to the date in the bar; if no time is left today, the first time tomorrow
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
            // Last night of Ramadan: tomorrow's imsak is no longer Ramadan, so we go back to the normal display
            const tm = new Tarikh.TarikhObject(now.getTime() + 86400000).islamicMonth === 9;
            ramadan = ramadan && tm;
            next = pick(times, -1, ramadan ? undefined : Object.keys(PT.persianMap));
          }
          if (next && ramadan) {
            const left = next[1] + (tomorrow ? 1440 : 0) - nowMin;
            suffix = '  ·  ' + Str.numbersFormat((next[0] === 'maghrib' ? 'افطار ' : 'اِمساک ') + times[next[0]] + ' (' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' مانده)');
          } else if (next) suffix = '  ·  ' + Str.numbersFormat(PT.persianMap[next[0]] + ' ' + times[next[0]]);
        } catch (e) {
          console.error('jalali-panel-calendar next prayer: ' + e);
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

    // Personal event reminders: timed ones from `reminder-minutes` minutes before (or the event's own @N) until the start,
    // Without a time only if they have @N (start = 09:00); each occurrence only once
    // "N days to X": next holiday, Nowruz (Esfand only), pinned events (nearest 3) and any other personal event within 7 days.
    // Posted once per day (first minute tick) and kept in the notification list.
    checkUpcoming() {
      const today = new Tarikh.TarikhObject();
      if (this._upcomingJd === today.julianDay) return;
      this._upcomingJd = today.julianDay;
      const when = (n, title) => Str.numbersFormat(n === 0 ? 'امروز: ' + title : n === 1 ? 'فردا: ' + title : n + ' روز تا ' + title);
      const lines = [this._calendar._nextHolidayText(today)];
      const nowruz = daysUntil(parsePersonal('1/1 x'), today, 60);
      if (nowruz !== null && nowruz > 0 && today.persianMonth === 12) lines.push(when(nowruz, 'نوروز'));
      lines.push(...this._calendar._pinnedLines(today));
      for (const p of this.schema.get_strv('personal-events').map(parsePersonal).filter((p) => p && !p.pin)) {
        const n = daysUntil(p, today, 7);
        if (n !== null) lines.push(when(n, p.title));
      }
      const out = [...new Set(lines.filter(Boolean))];
      out.forEach((l) => notify('رویداد پیش‌رو', l)); // one entry per line; collapsed notifications show only one line
    }

    // Personal event reminders: timed ones from `reminder-minutes` minutes before (or the event's own @N) until the start,
    // Without a time only if they have @N (start = 09:00); each occurrence only once
    // "N days until X": next holiday and 📌-marked events; once a day (first tick of the day) in the notification list
    checkUpcoming() {
      const today = new Tarikh.TarikhObject();
      if (this._upcomingJd === today.julianDay) return;
      this._upcomingJd = today.julianDay;
      const lines = [this._calendar._nextHolidayText(today), ...this._calendar._pinnedLines(today)].filter(Boolean);
      if (lines.length) notify('رویدادهای پیش‌رو', lines.join('\n'));
    }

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
          const when = left === 0 ? 'اکنون' : left >= 1440 ? Math.round(left / 1440) + ' روز دیگر' : left >= 60 ? Math.round(left / 60) + ' ساعت دیگر' : left + ' دقیقه دیگر';
          notify('★ ' + Str.numbersFormat(p.title), Str.numbersFormat((p.time ?? '') + ' (' + when + ')'));
        }
      }
    }

    checkPrayTime() {
      let now = new Date();
      if (/*now.getSeconds() !== 0 || */!this.schema.get_boolean('praytime-play-and-notify')) return;
      let _prayTimes = {};
      {
        let coords = [this.schema.get_double('praytime-lat'), this.schema.get_double('praytime-lng')];
        let PT = this.NewPrayTimes;
        PT.setMethod(this.schema.get_string('praytime-calc-method-main'));
        _prayTimes['main'] = PT.getTimes(now, coords);
        PT.setMethod(this.schema.get_string('praytime-calc-method-ehtiyat'));
        _prayTimes['ehtiyat'] = PT.getTimes(now, coords);
      }
      let nowHM;
      {
        let [H, M] = [now.getHours(), now.getMinutes()];
        if (H < 10) H = "0" + H;
        if (M < 10) M = "0" + M;
        nowHM = "" + H + ':' + M;
      }
      let _prayTimeIs_nextValue = '';
      for (let tName in this.NewPrayTimes.persianMap) {
        const settings = getPrayTimeSetting(tName, this.schema);
        let timeStr;
        if (settings.CalcMethod === 'main') {// 'main' method:
          timeStr = _prayTimes['main'][tName];
        } else {// 'ehtiyat' method:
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

        // "N minutes to the Azan…" notification: sent ahead of time, only for prayer times that have a notification or sound themselves
        const pre = this.schema.get_int('praytime-pre-notify');
        // Modulo 1440 for times after midnight (e.g. the legal midnight 00:10 when it is 23:55)
        if (pre > 0 && (Str.timeStrToMinutes(timeStr, false) - (now.getHours() * 60 + now.getMinutes()) + 1440) % 1440 === pre) {
          const ramadan = Tarikh.gregorian_to_islamic(now.getFullYear(), now.getMonth() + 1, now.getDate())[1] === 9;
          if (
            settings.TextNotify === 'always' ||
            (settings.ShowTime === 'ramazan' && ramadan) ||
            !(settings.PlaySound === 'never' || (settings.PlaySound === 'ramazan' && !ramadan))
          ) notify(Str.numbersFormat(pre + ' دقیقه به ' + this.NewPrayTimes.persianMap[tName] + ' به اُفق ' + this.schema.get_string('praytime-city') + ' / ساعت ' + timeStr));
        }

        if (timeStr !== nowHM) {// now: is_not pray_time
          continue;// Exit
        }
        _prayTimeIs_nextValue = tName;// now: is pray_time

        if (_prayTimeIs === tName) {// now: is pray_time, But play_or_show is run
          continue;// Exit: do not repeat sound_or_notify in pray_time
        }

        // now: is pray_time and play_or_show is not run

        let islamic = Tarikh.gregorian_to_islamic(now.getFullYear(), now.getMonth() + 1, now.getDate());
        // Schema Times Setting value="ShowTime,TextNotify,PlaySound,CalcMethod,SoundId"
        if (
          settings.TextNotify === 'always' ||
          (settings.ShowTime === 'ramazan' && islamic[1] === 9)
        ) notify(
          this.NewPrayTimes.persianMap[tName] + ' به اُفق ' + this.schema.get_string('praytime-city') +
          ' / ساعت ' + Str.numbersFormat(_prayTimes['main'][tName]) + (
            (_prayTimes['main'][tName] === timeStr) ?
              '' : ' _ احتیاط ' + Str.numbersFormat(timeStr)
          )
        );
        if (
          settings.PlaySound === 'never' ||
          (settings.PlaySound === 'ramazan' && islamic[1] !== 9)
        ) continue;
        if (settings.SoundId === '_custom_') {
          settings.SoundUri = this.schema.get_string('praytime-' + tName + '-sound-uri');
        } else {
          settings.SoundUri = this.path + '/' + sound.soundsDir + '/' + sound.sounds[settings.SoundId][1];
        }

        if (player !== null && this.schema.get_int('praytime-mute-jd') !== new Tarikh.TarikhObject().julianDay) { // "mute today"
          player.setVolume(this.schema.get_double('praytime-play-valume'));
          player.setUri(settings.SoundUri);
          player.play();
        }
        if (this.schema.get_boolean('custom-color')) {
          _mainLable.set_style('color: ' + this.schema.get_string('pray-time-color'));
        }

        break;
      }

      _prayTimeIs = _prayTimeIs_nextValue;

      if (_prayTimeIs === '' && (player !== null && !player.isPlaying())) {
        if (this.schema.get_boolean('custom-color')) {
          _mainLable.set_style('color: ' + this.schema.get_string(_labelSchemaName(this.schema)));
        }
      }


    }

  }
);

function notify(msg, details = '', icon = 'x-office-calendar') {
  let source = new MessageTray.Source('تقویم', icon);
  Main.messageTray.add(source);
  let notification = new MessageTray.Notification(source, msg, details);
  source.showNotification(notification);// new method
}

export default class JalaliPanelExtension extends Extension {

  enable() {
    _timers = [];
    _prayTimeIs = '';
    if (player !== null && player.isPlaying()) player.pause();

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
    _unRtl = rtlShellMessages();

    // update indicator Loop
    _timers.push(GLib.timeout_add_seconds(
      GLib.PRIORITY_DEFAULT,
      60 - (new Date().getSeconds()),
      () => {
        // console.log(':::timer3')
        _timers.push(GLib.timeout_add_seconds(
          GLib.PRIORITY_DEFAULT,
          60,
          () => {
            // console.log(':::timer4')
            _indicator.updateDate();
            _indicator.updateNextPrayer();
            _indicator.checkReminders();
            _indicator.checkUpcoming();
            return GLib.SOURCE_CONTINUE;
          }
        ))
        _indicator.updateDate();
        _indicator.updateNextPrayer();
        _indicator.checkReminders();
            _indicator.checkUpcoming();
        return GLib.SOURCE_REMOVE;
      }
    ));

  }

  disable() {
    _prayTimeIs = '';
    if (player !== null && player.isPlaying()) player.pause();

    _indicator?.schema.disconnect(_indicator.schema_not_holiday_color_change_signal);
    _indicator?.schema.disconnect(_indicator.schema_holiday_color_change_signal);
    _indicator?.schema.disconnect(_indicator.schema_custom_color_signal);
    _indicator?.schema.disconnect(_indicator.schema_widget_format_signal);
    _indicator?.schema.disconnect(_indicator.schema_theme_id_signal);
    _indicator?.schema.disconnect(_indicator.schema_widget_position_signal);
    _indicator?.schema.disconnect(_indicator.schema_window_position_signal);
    systemCalendar.stop();
    _unRtl?.(); _unRtl = null;
    _unpatchDateMenu?.();
    _unpatchDateMenu = null;
    _indicator?._ctxMenu?.destroy();
    _indicator?.destroy();
    // one-shot timers may already have fired; removing a dead id logs a critical
    for (const id of _timers) if (GLib.MainContext.default().find_source_by_id(id)) GLib.Source.remove(id);
    _timers = null;
    _indicator = null;
    _mainLable = null;
    _prayTimeIs = null;
    messageTray = null;

  }

}
