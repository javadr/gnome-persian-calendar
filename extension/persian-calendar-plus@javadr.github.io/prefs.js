import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gdk from 'gi://Gdk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { Str, getPrayTimeSetting, lucide, preloadIcons } from './otherFunctions.js';
import PrayTimes from './PrayTimes.js';
import * as Tarikh from './Tarikh.js';
import * as Events from './Events.js';
import { parsePersonal, describePersonal } from './events/personalEvents.js';
import { parseIcs } from './events/icsImport.js';
import * as Cities from './cities.js';
import * as sound from './sound.js';
import { T, L, initLang, isRtl } from './i18n.js';

export default class JalaliPanelPreferences extends ExtensionPreferences {
  async fillPreferencesWindow(window) {
    await preloadIcons();
    // Direction follows the settings language, whatever the system locale is.
    const settings = this.getSettings();
    initLang(settings, true);
    Gtk.Widget.set_default_direction(isRtl() ? Gtk.TextDirection.RTL : Gtk.TextDirection.LTR);
    window.set_default_size(680, 640);
    window.set_search_enabled(true);
    new App(window, settings, this.path, this.metadata);
  }
}

// Settings keys of each page, used by the reset buttons.
const PAGE_KEYS = {
  bar: ['widget-format', 'widget-position', 'pray-time-color', 'holiday-color', 'not-holiday-color', 'custom-color', 'startup-notification', 'show-next-prayer', 'ramadan-mode', 'show-event-badge'],
  window: ['settings-language', 'calendar-language', 'numbers-language', 'window-position', 'dark-theme-id', 'light-theme-id', 'default-tab', 'bottom-bar-text',
    'persian-display-format', 'persian-display', 'islamic-display-format', 'islamic-display',
    'gregorian-display-format', 'gregorian-display'],
  events: ['show-persian-events', 'show-islamic-events', 'show-gregorian-events', 'show-old-events', 'show-germany-events', 'show-us-events', 'show-canada-events', 'show-austria-events', 'show-cs-events', 'show-fasting', 'show-system-events', 'reminder-minutes', 'personal-color', 'system-color'],
  week: ['week-start', 'none-work-0', 'none-work-1', 'none-work-2', 'none-work-3', 'none-work-4', 'none-work-5', 'none-work-6',
    'reverse-direction', 'rotaton-to-vertical', 'show-week-number'],
  pray: ['praytime-calc-method-main', 'praytime-calc-method-ehtiyat', 'praytime-ehtiyat-show', 'praytime-lat', 'praytime-lng',
    'praytime-city', 'praytime-state', 'praytime-play-and-notify', 'praytime-pre-notify'],
};

class App {
  constructor(window, schema, path, meta = {}) {
    this.window = window;
    this.schema = schema;
    this.el = {};
    this.NewPrayTimes = new PrayTimes();
    const _dateObj = new Tarikh.TarikhObject();
    let sensitiveFunc;

    const showFormats = [
      '%WW', '%d', '%d %MM', '%WW %d', '%WW %d %MM', '%WW %d %MM %Y', '%WW %d %MM %y',
      '%WW %d / %MM / %Y', '%WW %d / %m / %Y', '%WW %d / %MM / %y', '%WW %d / %m / %y',
      '%d / %MM / %Y', '%d / %MM / %y', '%d %MM %Y', '%d %MM %y',
      '%WW %d / %m / %Y (%MM)', '%d / %m / %Y (%MM)',
    ];
    // [id, preview of today] pairs for a date-format combo
    const formatItems = (calendar) => showFormats.map((f) => {
      const text = Str.dateStrFormat(f, _dateObj[calendar + 'Day'], _dateObj[calendar + 'Month'], _dateObj[calendar + 'Year'], _dateObj.dayOfWeek, calendar);
      return [f, calendar === 'gregorian' ? text : Str.numbersFormat(text)];
    });

    // icons list: https://github.com/StorageB/icons/blob/main/GNOME48Adwaita/icons.md
    const page = {};
    [
      ['bar', T('ابزارک نوار'), 'user-home-symbolic'],
      ['window', T('پنجره تقویم'), 'preferences-desktop-appearance-symbolic'],
      ['events', T('مناسبت‌ها'), 'view-list-symbolic'],
      ['week', T('هفته'), 'x-office-calendar-symbolic'],
      ['pray', T('اوقات شرعی'), 'audio-speakers-symbolic'],
      ['reset', T('بازنشانی'), 'view-refresh-symbolic'],
      ['about', T('درباره'), 'help-about-symbolic'],
    ].forEach(([id, title, icon]) => {
      page[id] = new Adw.PreferencesPage({ title, icon_name: icon });
      window.add(page[id]);
    });

    // ───────── Top bar widget ─────────
    let g = this._group(page.bar, T('ابزارک تاریخ'), T('متن نمایشی تاریخ در نوار اصلی گنوم'));
    this._combo(g, 'widget-position', T('موقعیت ابزارک'), [['right', T('سمت راست')], ['center', T('وسط نوار')], ['left', T('سمت چپ')]]);
    this._combo(g, 'widget-format', T('قالب متن'), formatItems('persian'));
    this._switch(g, 'show-next-prayer', T('نمایش اذان بعدی در نوار'), T('نام و ساعت وقت شرعی بعدی کنار تاریخ نمایش داده شود'));
    this._switch(g, 'show-event-badge', T('نشانه‌ی رویداد امروز'), T('اگر امروز رویداد شخصی یا رویداد تقویم سیستم دارید، ★ و تعداد آن کنار تاریخ نمایش داده شود'));
    this._switch(g, 'ramadan-mode', T('حالت رمضان'), T('در ماه رمضان به‌جای اذان بعدی، زمان مانده تا افطار (و بعد از آن تا اِمساک) نمایش داده شود'));
    this._switch(g, 'startup-notification', T('اعلان هنگام راه‌اندازی'), T('همیشه یک اعلان متنی هنگام ورود به میزکار یا بازنشانی افزونه نمایش داده شود'));

    g = this._group(page.bar, T('رنگ متن'));
    this._switch(g, 'custom-color', T('رنگ سفارشی متن'));
    [
      ['pray-time-color', T('هنگام اوقات شرعی')],
      ['holiday-color', T('روز تعطیل')],
      ['not-holiday-color', T('روز عادی')],
    ].forEach(([key, title]) => {
      const row = this._color(g, key, title);
      this.schema.bind('custom-color', row, 'sensitive', Gio.SettingsBindFlags.GET);
    });

    // ───────── Calendar window ─────────
    g = this._group(page.window, T('زبان'), T('زبان تنظیمات و پنجره‌ی تقویم را جدا انتخاب کنید؛ تغییر زبان تنظیمات پس از باز کردن دوباره‌ی این پنجره اعمال می‌شود'));
    const langs = [['fa', T('فارسی')], ['en', T('انگلیسی')]];
    this._combo(g, 'settings-language', T('زبان تنظیمات'), langs);
    this._combo(g, 'calendar-language', T('زبان تقویم'), langs);
    this._combo(g, 'numbers-language', T('ارقام'), langs);

    g = this._group(page.window, T('ظاهر'));
    const themes = [[0, T('خاکستری')], [1, T('سفید')]];
    this._combo(g, 'dark-theme-id', T('قالب در حالت تاریک'), themes, { type: 'int' });
    this._combo(g, 'light-theme-id', T('قالب در حالت روشن'), themes, { type: 'int' });

    g = this._group(page.window, T('رفتار'));
    this._combo(g, 'window-position', T('مکان پنجره'), [['right', T('سمت راست')], ['center', T('وسط')], ['left', T('سمت چپ')]]);
    this._combo(g, 'default-tab', T('زبانه‌ی فعّال پیشفرض'), [['events', T('مناسبت‌ها')], ['prayTimes', T('اوقات شرعی')], ['dateConvert', T('تبدیل تاریخ')]]);
    this._switch(g, 'bottom-bar-text', T('نوار پایین پنجره'), T('نمایش برخی موارد و متون خاص در پایین پنجره تقویم'));

    g = this._group(page.window, T('تقویم‌های جدول'));
    [
      ['persian', T('هجری شمسی')],
      ['islamic', T('هجری قمری')],
      ['gregorian', T('میلادی')],
    ].forEach(([cal, title]) => {
      const exp = new Adw.ExpanderRow({ title, show_enable_switch: true });
      this.schema.bind(cal + '-display', exp, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);
      g.add(exp);
      const grp = { add: (row) => exp.add_row(row) };
      this._combo(grp, cal + '-display-format', T('قالب'), formatItems(cal));
    });

    // ───────── Events ─────────
    g = this._group(page.events, T('مناسبت‌های نمایش‌داده‌شده'));
    this._switch(g, 'show-persian-events', T('هجری شمسی'), T('مناسبت‌های رسمی کشور')).add_suffix(this._infoBtn('persian'));
    this._switch(g, 'show-islamic-events', T('هجری قمری'), T('مناسبت‌های رسمی کشور')).add_suffix(this._infoBtn('islamic'));
    this._switch(g, 'show-gregorian-events', T('میلادی (جهانی)'), T('مناسبت‌های رسمی کشور')).add_suffix(this._infoBtn('gregorian'));
    this._switch(g, 'show-old-events', T('ایران باستان'), T('مناسبت‌های غیر رسمی')).add_suffix(this._infoBtn('old'));
    this._switch(g, 'show-cs-events', T('علوم کامپیوتر (CS)'), T('تاریخ رایانه و هوش مصنوعی: اختراع‌ها، زادروز پیشگامان، رویدادها و روزهای جهانی')).add_suffix(this._infoBtn('cs'));
    this._switch(g, 'show-us-events', T('ایالات متحده (US)'), T('تعطیلات فدرال، آیین‌ها و ساعت تابستانی')).add_suffix(this._infoBtn('us'));
    this._switch(g, 'show-canada-events', T('کانادا (CA)'), T('تعطیلات فدرال و استانی و آیین‌های ملی')).add_suffix(this._infoBtn('canada'));
    this._switch(g, 'show-germany-events', T('آلمان (DE)'), T('تعطیلات سراسری و ایالتی، ایام کلیسایی و کارناوال')).add_suffix(this._infoBtn('germany'));
    this._switch(g, 'show-austria-events', T('اتریش (AT)'), T('تعطیلات سراسری و ایالتی، ایام کلیسایی و فاشینگ')).add_suffix(this._infoBtn('austria'));
    this._switch(g, 'show-fasting', T('روزه (☽)'), T('روزهای ماه رمضان، ایام‌البیض (۱۳ تا ۱۵ هر ماه قمری) و دوشنبه/پنج‌شنبه‌ی مستحب'));
    this._switch(g, 'show-system-events', T('تقویم سیستم (◈)'), T('رویدادهای GNOME Calendar / Evolution و حساب‌های آنلاین، فقط‌خواندنی'));

    g = this._group(page.events, T('رنگ مناسبت‌ها'), T('رنگ متن رویداد و عدد روز در جدول'));
    this._color(g, 'personal-color', T('رویدادهای شخصی ★'));
    this._color(g, 'system-color', T('تقویم سیستم ◈'));

    g = this._group(page.events, T('خروجی تقویم'), T('مناسبت‌های فعال (و شخصی) امسال و سال بعد را به‌صورت فایل .ics برای گوشی یا تقویم‌های دیگر ذخیره کنید'));
    const exportBtn = new Gtk.Button({ label: T('ذخیره‌ی فایل ICS') });
    exportBtn.connect('clicked', () => this._exportIcs(window));
    this._buttonRow(g, T('خروجی ICS'), T('همه‌ی مناسبت‌هایی که در بالا فعال کرده‌اید'), exportBtn);
    const importBtn = new Gtk.Button({ label: T('وارد کردن فایل ICS') });
    importBtn.connect('clicked', () => this._importIcs(window));
    this._buttonRow(g, T('ورودی ICS'), T('رویدادهای فایل .ics (گوگل، اپل، …) به رویدادهای شخصی اضافه می‌شود؛ فقط روز شروع و تکرارِ ساده خوانده می‌شود'), importBtn);

    g = this._group(page.events, T('رویدادهای شخصی'), T('برای افزودن، در پنجره‌ی تقویم روی تب «مناسبت‌ها» بنویسید. ★ = شخصی. یادآوریِ اختصاصی هر رویداد: «۱۴:۳۰ @۱d عنوان» (d روز، h ساعت، m دقیقه)'));
    this._combo(g, 'reminder-minutes', T('یادآوری رویداد ساعت‌دار'), [
      ['-1', T('خاموش')], ['0', T('در لحظه‌ی شروع')], ['5', T('۵ دقیقه قبل')], ['10', T('۱۰ دقیقه قبل')],
      ['15', T('۱۵ دقیقه قبل')], ['30', T('۳۰ دقیقه قبل')], ['60', T('۱ ساعت قبل')]], { type: 'int' });
    const backupBtn = new Gtk.Button({ label: T('ذخیره'), valign: Gtk.Align.CENTER });
    backupBtn.connect('clicked', () => this._backupPersonal(window));
    const restoreBtn = new Gtk.Button({ label: T('بازیابی'), valign: Gtk.Align.CENTER });
    restoreBtn.connect('clicked', () => this._restorePersonal(window));
    const backupRow = new Adw.ActionRow({ title: T('پشتیبان‌گیری'), subtitle: T('ذخیره و بازیابی رویدادهای شخصی (فایل JSON)') });
    backupRow.add_suffix(backupBtn);
    backupRow.add_suffix(restoreBtn);
    g.add(backupRow);
    let pevRows = [];
    const renderPersonal = () => {
      pevRows.forEach((r) => g.remove(r));
      pevRows = this.schema.get_strv('personal-events').map((item, idx) => {
        const p = parsePersonal(item);
        const row = new Adw.ActionRow({ title: GLib.markup_escape_text(p ? p.title : item, -1), subtitle: p ? Str.numbersFormat(describePersonal(p)) : item });
        const del = new Gtk.Button({ icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'], tooltip_text: T('حذف') });
        del.connect('clicked', () => {
          const list = this.schema.get_strv('personal-events');
          list.splice(idx, 1);
          this.schema.set_strv('personal-events', list);
        });
        row.add_suffix(del);
        g.add(row);
        return row;
      });
    };
    this.schema.connect('changed::personal-events', renderPersonal);
    renderPersonal();

    // ───────── Week ─────────
    const weekDays = [T('شنبه'), T('یک‌شنبه'), T('دوشنبه'), T('سه‌شنبه'), T('چهارشنبه'), T('پنج‌شنبه'), T('جمعه')];
    g = this._group(page.week, T('روزهای هفته'));
    this._combo(g, 'week-start', T('آغاز هفته'), weekDays.map((d, i) => [String(i), d]));

    g = this._group(page.week, T('روزهای تعطیل در هفته'));
    const row = new Adw.ActionRow({ title: T('تعطیل') });
    const box = new Gtk.Box({ valign: Gtk.Align.CENTER, css_classes: ['linked'] });
    [T('ش'), T('ی'), T('د'), T('س'), T('چ'), T('پ'), T('ج')].forEach((short, i) => {
      const btn = new Gtk.ToggleButton({ label: short, tooltip_text: weekDays[i] });
      this.schema.bind('none-work-' + i, btn, 'active', Gio.SettingsBindFlags.DEFAULT);
      this.el['none-work-' + i] = btn;
      box.append(btn);
    });
    row.add_suffix(box);
    g.add(row);

    g = this._group(page.week, T('چیدمان جدول'));
    this._switch(g, 'show-week-number', T('نمایش شماره هفته'));
    this._switch(g, 'reverse-direction', T('ترتیب چیدمان برعکس'));
    this._switch(g, 'rotaton-to-vertical', T('عمودی‌شدن جدول تقویم'));

    // ───────── Prayer times ─────────
    const soundsUri = path + '/' + sound.soundsDir + '/';
    const sounds = {
      ...sound.sounds,
      '_custom_': [T('انتخاب فایل سفارشی ←'), '_custom_'],
    };
    const methods = Object.keys(this.NewPrayTimes.methods).map((i) => [i, L.ui === 'en' ? this.NewPrayTimes.methods[i].name : this.NewPrayTimes.methods[i].faTitle]);

    const locGroup = this._group(page.pray, T('مکان'),
      T('حتماً نتایج نرم‌افزار را با اذان محلّی شهرتان مطابقت دهید و همیشه جوانب احتیاط را رعایت فرمایید!'));
    this.el['praytime-city'] = new Adw.EntryRow({ title: T('نام نمایشی مکان'), text: this.schema.get_string('praytime-city') });
    this.el['praytime-city'].connect('changed', () => {
      this.schema.set_string('praytime-city', this.el['praytime-city'].text);
    });
    locGroup.add(this.el['praytime-city']);
    [['praytime-lat', T('عرض جغرافیایی'), 90], ['praytime-lng', T('طول جغرافیایی'), 180]].forEach(([key, title, limit]) => {
      const row = new Adw.EntryRow({ title, text: this.schema.get_double(key).toString(), input_purpose: Gtk.InputPurpose.NUMBER });
      row.connect('changed', () => {
        const v = parseFloat(row.text);
        const ok = !isNaN(v) && Math.abs(v) <= limit;
        if (ok) row.remove_css_class('error'); else row.add_css_class('error');
        if (!ok) return;
        this.schema.set_double(key, v);
        this.el['praytime-city'].set_text('_سفارشی_');
        this.schema.set_string('praytime-city', '_سفارشی_');
      });
      this.el[key] = row;
      locGroup.add(row);
    });
    const chaneLocation = (cityData) => {
      this.el['praytime-lat'].set_text(cityData[1].toString());
      this.schema.set_double('praytime-lat', cityData[1]);
      this.el['praytime-lng'].set_text(cityData[2].toString());
      this.schema.set_double('praytime-lng', cityData[2]);
      this.el['praytime-city'].set_text(cityData[0]);
      this.schema.set_string('praytime-city', cityData[0]);
    };

    const methodGroup = this._group(page.pray, T('روش محاسبه'));
    this._combo(methodGroup, 'praytime-calc-method-main', T('روش محاسبه‌ی اصلی'), methods);
    this._combo(methodGroup, 'praytime-calc-method-ehtiyat', T('احتیاط بین روش اصلی و روش'), methods);
    this._switch(methodGroup, 'praytime-ehtiyat-show', T('نمایش احتیاط'));

    const azanGroup = this._group(page.pray, T('اذان'),
      T('فایل‌های صوتی با پسوند ogg. پشتیبانی می‌شوند. برای شنیده‌شدن صداها، در تنظیمات گنوم (Settings ← Sound) هر دو گزینه‌ی Volume Levels و Alert Sound را بررسی کنید: صدا نباید ساکت باشد و Alert Sound نباید none باشد.'));
    this._switch(azanGroup, 'praytime-play-and-notify', T('اعلان و پخش اذان'));
    this._combo(azanGroup, 'praytime-pre-notify', T('اعلان پیش از اذان'), [
      ['0', T('خاموش')], ['5', T('۵ دقیقه قبل')], ['10', T('۱۰ دقیقه قبل')], ['15', T('۱۵ دقیقه قبل')], ['30', T('۳۰ دقیقه قبل')]], { type: 'int' });

    // Advanced settings, city list and sound test dialogs.
    let prayTimeSetting = new Gtk.Button({ label: T('تنظیمات پیشرفته') });
    prayTimeSetting.connect('clicked', () => {

      let dialog = new Gtk.Dialog({
        title: T('تنظیمات پیشرفته‌ی اوقات شرعی'),
        transient_for: window,
        use_header_bar: true,
        modal: true,
        default_width: 50
      });

      dialog.add_button(T('بازنشانی تنظیمات این بخش'), 1);



      let gridAzanAdvanceSettings = new Gtk.Grid({
        row_spacing: 4,
        column_spacing: 1,
        margin_top: 14,
        margin_bottom: 14,
        margin_start: 14,
        margin_end: 14
      });

      [
        T('وقت'),
        T('نمایش'),
        T('اعلان متنی'),
        T('پخش صدا'),
        T('طبق روش'),
        T('صدای اذان'),
        T('(*.ogg) فایل')
      ].forEach((title, col) => {
        gridAzanAdvanceSettings.attach(new Gtk.Label({ use_markup: true, label: '<span foreground="#05c" weight="bold">' + title + '</span>' }), col, 0, 1, 1);
      });


      let row = 0;
      for (let tName in this.NewPrayTimes.persianMap) {
        row++;
        const title = this.NewPrayTimes.persianMap[tName];
        const {
          ShowTime,
          TextNotify,
          PlaySound,
          CalcMethod,
          SoundId
        } = getPrayTimeSetting(tName, this.schema);
        const SoundUri = this.schema.get_string('praytime-' + tName + '-sound-uri');

        // SoundUri
        this.el['praytime-' + tName + '-sound-uri'] = new Gtk.Button({ label: T('  →  غیرفعال  '), sensitive: (SoundId === '_custom_'), margin_bottom: 0/**/ });

        this.el['praytime-' + tName + '-sound-uri'].connect('clicked', () => {
          let fChNative = new Gtk.FileChooserNative({
            title: T('انتخاب یک فایل صوتی'),
            transient_for: this.el['praytime-' + tName + '-sound-uri'].get_root(),
            modal: true,
            action: Gtk.FileChooserAction.OPEN,
            select_multiple: false
          });
          {
            let audioFilter = new Gtk.FileFilter;
            audioFilter.add_mime_type('audio/ogg');// 'audio/*' 'audio/mpeg'
            fChNative.set_filter(audioFilter);
          }
          fChNative.connect('response', (native, response) => {
            if (response !== Gtk.ResponseType.ACCEPT) {
              return;
            }
            let fileURI = native.get_file().get_path();
            this.schema.set_string('praytime-' + tName + '-sound-uri', fileURI);
            fileURI = fileURI.slice(0, fileURI.lastIndexOf('.'));
            fileURI = fileURI.slice(fileURI.lastIndexOf('/') + 1);
            if (fileURI.length > 8) fileURI = fileURI.slice(0, 8) + '...';
            this.btnIconLabel(this.el['praytime-' + tName + '-sound-uri'], fileURI);
          });
          fChNative.show();
        });

        // SoundId
        let fileName = '';
        this.el['praytime-' + tName + '-setting_SoundId'] = new Gtk.ComboBoxText({ margin_bottom: 2 });
        for (let i in sounds) {
          this.el['praytime-' + tName + '-setting_SoundId'].append(i, T(sounds[i][0]));
        }
        this.el['praytime-' + tName + '-setting_SoundId'].set_active_id(SoundId);
        this.el['praytime-' + tName + '-setting_SoundId'].connect('changed', () => {
          let newSoundId = this.el['praytime-' + tName + '-setting_SoundId'].get_active_id().toString();
          this.setPrayTimeSetting(tName, 'SoundId', newSoundId);
          //this.el['praytime-' + tName + '-sound-uri'].set_sensitive(newSoundId === '_custom_');

          if (newSoundId === '_custom_') {
            //selectedSoundUri = '';
            this.el['praytime-' + tName + '-sound-uri'].set_sensitive(true);
            if (SoundUri === '' || SoundUri === 'Music') {
              this.btnIconLabel(this.el['praytime-' + tName + '-sound-uri'], '');
            } else {
              fileName = SoundUri.slice(0, SoundUri.lastIndexOf('.'));
              fileName = fileName.slice(fileName.lastIndexOf('/') + 1);
              if (fileName.length > 8) fileName = fileName.slice(0, 8) + '...';
              this.btnIconLabel(this.el['praytime-' + tName + '-sound-uri'], fileName);
            }
          } else {
            //selectedSoundUri = soundsUri + sounds[newSoundId][1];
            this.el['praytime-' + tName + '-sound-uri'].set_sensitive(false);
            this.el['praytime-' + tName + '-sound-uri'].set_label(T('  →  غیرفعال  '));
          }
        });

        if (this.el['praytime-' + tName + '-setting_SoundId'].get_active_id().toString() === '_custom_') {
          if (SoundUri === '' || SoundUri === 'Music') {
            this.btnIconLabel(this.el['praytime-' + tName + '-sound-uri'], '');
          } else {
            fileName = SoundUri.slice(0, SoundUri.lastIndexOf('.'));
            fileName = fileName.slice(fileName.lastIndexOf('/') + 1);
            if (fileName.length > 8) fileName = fileName.slice(0, 8) + '...';
            this.btnIconLabel(this.el['praytime-' + tName + '-sound-uri'], fileName);
          }
        } else {
          this.el['praytime-' + tName + '-sound-uri'].set_label(T('  →  غیرفعال  '));
        }

        // CalcMethod
        let list = {
          main: T("اصلی"),
          ehtiyat: T("احتیاط")
        };
        this.el['praytime-' + tName + '-setting_CalcMethod'] = new Gtk.ComboBoxText({ margin_bottom: 2 });
        for (let i in list) {
          this.el['praytime-' + tName + '-setting_CalcMethod'].append(i, list[i]);
        }
        this.el['praytime-' + tName + '-setting_CalcMethod'].set_active_id(CalcMethod);
        this.el['praytime-' + tName + '-setting_CalcMethod'].connect('changed', () => {
          this.setPrayTimeSetting(tName, 'CalcMethod', this.el['praytime-' + tName + '-setting_CalcMethod'].get_active_id());
        });

        // PlaySound & TextNotify & ShowTime
        list = {
          always: T("همیشه"),
          ramazan: T("رمضان"),
          never: T("هیچگاه")
        };

        //PlaySound
        this.el['praytime-' + tName + '-setting_PlaySound'] = new Gtk.ComboBoxText({ margin_bottom: 2 });
        for (let i in list) {
          this.el['praytime-' + tName + '-setting_PlaySound'].append(i, list[i]);
        }
        this.el['praytime-' + tName + '-setting_PlaySound'].set_active_id(PlaySound);
        sensitiveFunc = (playSound, tName_) => {
          let active = (playSound !== 'never');
          let els = ['praytime-' + tName_ + '-setting_SoundId', 'praytime-' + tName_ + '-setting_CalcMethod'];
          els.forEach((el) => this.el[el].set_sensitive(active));
          //
          let newSoundId = this.el['praytime-' + tName_ + '-setting_SoundId'].get_active_id().toString();
          this.el['praytime-' + tName_ + '-sound-uri'].set_sensitive(active && newSoundId === '_custom_');
        }
        sensitiveFunc(PlaySound, tName);
        this.el['praytime-' + tName + '-setting_PlaySound'].connect('changed', () => {
          let playSound = this.el['praytime-' + tName + '-setting_PlaySound'].get_active_id();
          this.setPrayTimeSetting(tName, 'PlaySound', playSound);
          sensitiveFunc(playSound, tName);
        });

        //TextNotify
        this.el['praytime-' + tName + '-setting_TextNotify'] = new Gtk.ComboBoxText({
          margin_bottom: 2,
          margin_start: 4,
          margin_end: 4
        });
        for (let i in list) {
          this.el['praytime-' + tName + '-setting_TextNotify'].append(i, list[i]);
        }
        this.el['praytime-' + tName + '-setting_TextNotify'].set_active_id(TextNotify);
        this.el['praytime-' + tName + '-setting_TextNotify'].connect('changed', () => {
          this.setPrayTimeSetting(tName, 'TextNotify', this.el['praytime-' + tName + '-setting_TextNotify'].get_active_id());
        });

        //ShowTime
        this.el['praytime-' + tName + '-setting_ShowTime'] = new Gtk.ComboBoxText({ margin_bottom: 2 });
        for (let i in list) {
          this.el['praytime-' + tName + '-setting_ShowTime'].append(i, list[i]);
        }
        this.el['praytime-' + tName + '-setting_ShowTime'].set_active_id(ShowTime);
        this.el['praytime-' + tName + '-setting_ShowTime'].connect('changed', () => {
          this.setPrayTimeSetting(tName, 'ShowTime', this.el['praytime-' + tName + '-setting_ShowTime'].get_active_id());
        });

        // Label
        let label = new Gtk.Label({ use_markup: true, label: '<span foreground="#080" weight="bold">' + title + ': ' + '</span>' })



        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-sound-uri'], 6, row, 1, 1);
        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-setting_SoundId'], 5, row, 1, 1);
        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-setting_CalcMethod'], 4, row, 1, 1);
        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-setting_PlaySound'], 3, row, 1, 1);
        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-setting_TextNotify'], 2, row, 1, 1);
        gridAzanAdvanceSettings.attach(this.el['praytime-' + tName + '-setting_ShowTime'], 1, row, 1, 1);
        gridAzanAdvanceSettings.attach(label, 0, row, 1, 1);

      }

      dialog.get_content_area().append(gridAzanAdvanceSettings);

      dialog.connect('response', (dialog, id) => {
        if (id == 1) {
          this._resetPrayTimesAdvanceSettings();
        } else {
          //dialog.get_content_area().remove(gridAzanAdvanceSettings);
          //dialog.destroy();
        }
        return;
      });

      dialog.present();
    });

    let selectCity = new Gtk.Button({ label: T('انتخاب شهر از فهرست') });
    selectCity.connect('clicked', () => {
      let _stateId = this.schema.get_int('praytime-state');
      let _cityData = [this.schema.get_string('praytime-city'), 0, 0];

      let dialog = new Gtk.Dialog({
        title: T('انتخاب شهر از فهرست'),
        transient_for: window,
        use_header_bar: true,
        modal: true,
        default_width: 50
      });

      dialog.add_button(T('بازنشانی'), 1);//Reset Button

      this.el['praytime-state'] = new Gtk.ComboBoxText();
      this.el['praytime-city_ComboBox'] = new Gtk.ComboBoxText();

      let stateAndCitySubmit = new Gtk.Button({ label: T('\nذخیره\n'), margin_top: 14 });

      for (let i in Cities.cities) {
        this.el['praytime-state'].append(
          i,
          Str.numbersFormat(
            Str.dateStrFormat(
              Cities.cities[i][0],
              _dateObj.persianDay,
              _dateObj.persianMonth,
              _dateObj.persianYear,
              _dateObj.dayOfWeek,
              'persian'
            )
          )
        );
      }
      if (Cities.cities[_stateId] !== undefined) this.el['praytime-state'].set_active(_stateId);

      const changeStateAndCity = (stateId, cityName = null) => {
        this.el['praytime-city_ComboBox'].remove_all();
        let cityId = -1;
        let centerId = 0;
        let cities = Cities.cities[stateId];
        for (let i in cities) {
          if (i == 0) continue;
          if (cityName !== null && cityName === cities[i][0]) cityId = i - 1;
          if (cities[i][3] !== undefined) centerId = i - 1;
          this.el['praytime-city_ComboBox'].append(
            cities[i][0],
            Str.numbersFormat(
              Str.dateStrFormat(
                cities[i][0],
                _dateObj.persianDay,
                _dateObj.persianMonth,
                _dateObj.persianYear,
                _dateObj.dayOfWeek,
                'persian'
              )
            )
          );
        }

        if (cityId === -1) cityId = centerId;
        this.el['praytime-city_ComboBox'].set_active(cityId);
        _cityData = Cities.cities[stateId][cityId + 1];
      }

      this.el['praytime-city_ComboBox'].connect('changed', () => {
        _cityData = Cities.cities[_stateId][this.el['praytime-city_ComboBox'].get_active() + 1];
        stateAndCitySubmit.label = T("ذخیره");
        stateAndCitySubmit.set_sensitive(true);
      });

      changeStateAndCity(_stateId, _cityData[0]);
      this.el['praytime-state'].connect('changed', () => {
        _stateId = this.el['praytime-state'].get_active();
        changeStateAndCity(_stateId, _cityData[0]);
        stateAndCitySubmit.label = T("ذخیره");
        stateAndCitySubmit.set_sensitive(true);
      });



      let box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 10, halign: Gtk.Align.CENTER, margin_top: 14, margin_bottom: 14, margin_start: 14, margin_end: 14
      });

      // RTL: first child sits on the right, so province comes first, then city
      let boxH = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 8 });
      boxH.append(new Gtk.Label({ label: T('استان:') }));
      boxH.append(this.el['praytime-state']);
      boxH.append(new Gtk.Label({ label: T('شهر:'), margin_start: 12 }));
      boxH.append(this.el['praytime-city_ComboBox']);
      box.append(boxH);

      box.append(stateAndCitySubmit);

      box.append(new Gtk.Label({
        label: T('<span size="small">\nاگر مکان شما در فهرست بالا نیست و یا مختصات آن اشتباه است،\nمی‌توانید در صفحه‌ی اصلی، اطلاعات را به‌صورت دستی وارد نمایید.</span>'),
        use_markup: true
      }));

      dialog.get_content_area().append(box);

      stateAndCitySubmit.connect('clicked', () => {
        chaneLocation(_cityData);
        this.schema.set_int('praytime-state', _stateId);
        // this.el['praytime-timezone'].set_active(18);//index 18: Asia/Tehran
        // this.schema.set_double('praytime-timezone', 3.5);//TZ 3.5: Asia/Tehran
        stateAndCitySubmit.label = _cityData[0] + T(" :: مختصات جغرافیایی = [عرض:") + _cityData[1] + T(" , طول:") + _cityData[2] + "]";
        stateAndCitySubmit.set_sensitive(false);
      });

      dialog.connect('response', (dialog, id) => {
        if (id == 1) {
          changeStateAndCity(7);// 7: Tehran State
          this.el['praytime-state'].set_active(7);// 7: Tehran State
          // this.el['praytime-timezone'].set_active(18);//index 18: Asia/Tehran
          // this.schema.set_double('praytime-timezone', 3.5);//TZ 3.5: Asia/Tehran
        } else {
          // remove the settings box so it doesn't get destroyed;
          // this.el['praytime-state'].set_active(7);// 7: Tehran State
          // this.schema.bind('praytime-state', this.el['praytime-state'], 'active-id', Gio.SettingsBindFlags.DEFAULT);
          //dialog.get_content_area().remove(box);
          //dialog.destroy();
        }
        return;
      });

      dialog.present();
    });

    let playSounds = new Gtk.Button({ label: T('آزمایش صداها') });
    playSounds.connect('clicked', () => {


      let dialog = new Gtk.Dialog({
        title: T('آزمایش صداها'),
        transient_for: window,
        use_header_bar: true,
        modal: true,
        default_width: 50
      });


      let selectedSound = '';
      let selectedSoundUri = '';
      let selectedSoundFileName = '';

      let mStream;

      let btnFCh = new Gtk.Button({ label: T('  →  غیرفعال  '), sensitive: false });


      btnFCh.connect('clicked', () => {

        this.el['play-sound-file-test'] = new Gtk.FileChooserNative({
          title: T('انتخاب یک فایل صوتی'),
          transient_for: btnFCh.get_root(),
          modal: true,
          action: Gtk.FileChooserAction.OPEN,
          select_multiple: false
        });
        {
          let audioFilter = new Gtk.FileFilter;
          audioFilter.add_mime_type('audio/ogg');// 'audio/*' 'audio/mpeg'
          this.el['play-sound-file-test'].set_filter(audioFilter);
        }

        this.el['play-sound-file-test'].connect('response', (native, response) => {
          if (response !== Gtk.ResponseType.ACCEPT) {
            return;
          }
          let fileURI = native.get_file().get_path();
          selectedSoundUri = fileURI;
          fileURI = fileURI.slice(0, fileURI.lastIndexOf('.'));
          fileURI = fileURI.slice(fileURI.lastIndexOf('/') + 1);
          if (fileURI.length > 8) fileURI = fileURI.slice(0, 8) + '...';
          this.btnIconLabel(btnFCh, fileURI);
          selectedSoundFileName = fileURI;
        });
        this.el['play-sound-file-test'].show();
      });



      this.el['play-sound-test'] = new Gtk.ComboBoxText();
      for (let i in sounds) {
        if (selectedSound === '') {
          selectedSound = i;
          selectedSoundUri = soundsUri + sounds[selectedSound][1];
        }
        this.el['play-sound-test'].append(
          i,
          T(sounds[i][0])
        );
      }
      this.el['play-sound-test'].set_active(selectedSound);
      this.el['play-sound-test'].connect('changed', () => {
        selectedSound = this.el['play-sound-test'].get_active_id();
        if (selectedSound === '_custom_') {
          btnFCh.set_sensitive(true);
          // if (selectedSoundUri === '') {
          this.btnIconLabel(btnFCh, '');
          // } else {
          //   this.btnIconLabel(btnFCh, selectedSoundFileName);
          // }
        } else {
          selectedSoundUri = soundsUri + sounds[selectedSound][1];
          btnFCh.set_sensitive(false);
          btnFCh.set_label(T('  →  غیرفعال  '));
        }
        if (mStream && mStream.playing) {
          mStream.clear();
          mStream = null;
          if (playPauseBtn && playPauseBtn.label) {
            playPauseBtn.label = T('پخش');
          }
        }
      });

      let box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 10, halign: Gtk.Align.CENTER, margin_top: 14, margin_bottom: 14, margin_start: 14, margin_end: 14
      });

      let boxH = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 8 });
      boxH.append(new Gtk.Label({ label: T('عنوان صدا:'), margin_end: 8 }));
      boxH.append(this.el['play-sound-test']);
      boxH.append(btnFCh);
      box.append(boxH);



      /*
      // this option removed!
      let valume = this.schema.get_double('praytime-play-valume');
      let testValume = new Gtk.Scale;
      testValume.set_size_request(293, 14);
      testValume.set_range(0.0, 1.0);
      testValume.set_value(valume);
      const DEFAULT_ICONS_SIZES = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
      for (let i in DEFAULT_ICONS_SIZES) {
        testValume.add_mark(DEFAULT_ICONS_SIZES[i], Gtk.PositionType.TOP, '');
      }
      this._rtl = (Gtk.Widget.get_default_direction() == Gtk.TextDirection.RTL);
      if (this._rtl) {
        testValume.set_value_pos(Gtk.PositionType.LEFT);
        testValume.set_flippable(false);
        testValume.set_inverted(true);
      }
      testValume.connect('change-value', (scroll, value) => {
        valume = value;
      });
      boxH = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL });
      boxH.append(testValume);
      boxH.append(new Gtk.Label({ label: T('شدّت صدا:') }));
      box.append(boxH);
      */



      let playPauseBtn = new Gtk.Button({ label: T('پخش'), margin_top: 14 });
      playPauseBtn.connect('clicked', () => {
        if (mStream && mStream.playing) {
          mStream.clear();
          mStream = null;
          playPauseBtn.label = T('پخش');
        } else if (selectedSoundUri !== '') {
          let file = Gio.File.new_for_uri('file://' + selectedSoundUri);
          mStream = Gtk.MediaFile.new_for_file(file);
          if (!file || !mStream) return;
          mStream.connect("notify::prepared", () => {
            if (mStream.has_audio) {
              mStream.play();
              playPauseBtn.label = T('توقّف');
            }
          });
          mStream.connect("notify::ended", () => {
            if (mStream.ended) {
              mStream.clear();
              mStream = null;
              playPauseBtn.label = T('پخش');
            }
          });
        }
      });
      box.append(playPauseBtn);

      box.append(new Gtk.Label({
        label: T('<span size="large" color="#060">\nفایل‌های صوتی با پسوند ogg. پشتیبانی می‌شوند.</span>\n\n<span size="medium" color="#999">\nاین صفحه فقط برای شنیدن و آزمایش صداهاست.\nتغییر موارد بالا، هرگز در تنظیمات ذخیره نمی‌شود.</span>'),
        use_markup: true
      }));

      dialog.get_content_area().append(box);

      dialog.connect('response', (dialog, id) => {
        if (id != 1) {
          if (mStream && mStream.playing) {
            mStream.clear();
            mStream = null;
          }
          //dialog.get_content_area().remove(box);
          //dialog.destroy();
        }
        return;
      });

      dialog.present();
    });

    this._buttonRow(locGroup, T('انتخاب شهر از فهرست'), T('استان و شهر را از فهرست انتخاب کنید'), selectCity);
    this._buttonRow(methodGroup, T('تنظیمات پیشرفته'), T('نمایش، اعلان، پخش و صدای اذان برای هر وقت'), prayTimeSetting);
    this._buttonRow(azanGroup, T('آزمایش صداها'), T('فقط برای شنیدن است و در تنظیمات ذخیره نمی‌شود'), playSounds);

    // ───────── Reset ─────────
    g = this._group(page.reset, T('انتقال تنظیمات'), T('همه‌ی تنظیمات (شامل رویدادهای شخصی و مناسبت‌های غیرفعال) را در یک فایل JSON ذخیره کنید تا روی سیستم دیگر بازیابی شود.'));
    const saveAllBtn = new Gtk.Button({ label: T('ذخیره'), valign: Gtk.Align.CENTER });
    saveAllBtn.connect('clicked', () => this._exportSettings(window));
    const loadAllBtn = new Gtk.Button({ label: T('بازیابی'), valign: Gtk.Align.CENTER });
    loadAllBtn.connect('clicked', () => this._importSettings(window));
    const allRow = new Adw.ActionRow({ title: T('پشتیبان همه‌ی تنظیمات'), subtitle: T('بازیابی، تنظیمات فعلی را جایگزین می‌کند') });
    allRow.add_suffix(saveAllBtn);
    allRow.add_suffix(loadAllBtn);
    g.add(allRow);

    g = this._group(page.reset, T('بازنشانی'), T('تنظیمات به حالت پیشفرض اوّلیه باز می‌گردند.'));
    [
      ['bar', T('ابزارک نوار')],
      ['window', T('پنجره تقویم')],
      ['events', T('مناسبت‌ها')],
      ['week', T('هفته')],
      ['pray', T('اوقات شرعی')],
    ].forEach(([id, title]) => this._resetRow(g, title, () => this._resetConfig([id])));
    this._resetRow(g, T('تنظیمات پیشرفته‌ی اوقات شرعی'), () => this._resetPrayTimesAdvanceSettings());
    g = this._group(page.reset);
    this._resetRow(g, T('همه‌ی تنظیمات'), () => {
      this._resetConfig();
      this._resetPrayTimesAdvanceSettings();
    });

    // ───────── About ─────────
    const header = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6, halign: Gtk.Align.CENTER, margin_top: 12, margin_bottom: 6 });
    header.append(new Gtk.Image({ gicon: lucide('calendar-days', '#3584e4'), pixel_size: 72 }));
    header.append(new Gtk.Label({ label: meta.name ?? 'Persian Calendar Plus', css_classes: ['title-1'] }));
    header.append(new Gtk.Label({ label: T('نسخه‌ی ') + Str.numbersFormat(meta['version-name'] ?? meta.version ?? '?'), css_classes: ['dim-label'] }));
    header.append(new Gtk.Label({
      label: T('تقویم هجری شمسی، قمری و میلادی با مناسبت‌ها، رویدادهای شخصی و اوقات شرعی برای میزکار گنوم'),
      css_classes: ['dim-label'], wrap: true, justify: Gtk.Justification.CENTER, max_width_chars: 48
    }));
    g = this._group(page.about);
    g.add(header);

    g = this._group(page.about, T('اطلاعات'));
    [
      [T('مجوز'), T('GNU GPL نسخه‌ی ۳')],
      [T('سازگار با'), T('گنوم شل ') + Str.numbersFormat((meta['shell-version'] ?? []).join(T('، ')))],
    ].forEach(([title, value]) => {
      const row = new Adw.ActionRow({ title, subtitle: value, subtitle_selectable: true });
      g.add(row);
    });

    g = this._group(page.about, T('پیوندها'));
    [
      [T('کد منبع و دریافت'), 'https://github.com/javadr/gnome-persian-calendar'],
      [T('گزارش مشکل یا پیشنهاد'), 'https://github.com/javadr/gnome-persian-calendar/issues'],
    ].forEach(([title, url]) => {
      const row = new Adw.ActionRow({ title, subtitle: url, use_markup: false, activatable: true });
      row.add_suffix(new Gtk.Image({ gicon: lucide('external-link', '#888888') }));
      row.connect('activated', () => Gtk.show_uri(window, url, Gdk.CURRENT_TIME));
      g.add(row);
    });
  }

  // Machine-local state that must not travel between systems
  static LOCAL_KEYS = ['schema-version', 'hint-shown', 'praytime-mute-jd'];

  _exportSettings(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('ذخیره‌ی همه‌ی تنظیمات'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.SAVE
    });
    chooser.set_current_name('gnome-persian-calendar-settings.json');
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      const settings = {};
      for (const key of this.schema.settings_schema.list_keys()) {
        if (!App.LOCAL_KEYS.includes(key)) settings[key] = this.schema.get_value(key).print(true);
      }
      const json = JSON.stringify({ app: 'gnome-persian-calendar', settings }, null, 2);
      native.get_file().replace_contents(json, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
      window.add_toast(new Adw.Toast({ title: T('تنظیمات ذخیره شد') }));
    });
    this.el['export-all-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  // Unknown keys and values of the wrong type are skipped, so files from other versions load safely
  _importSettings(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('بازیابی همه‌ی تنظیمات'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.OPEN
    });
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      let applied = 0;
      try {
        const [, bytes] = native.get_file().load_contents(null);
        const data = JSON.parse(new TextDecoder().decode(bytes));
        if (!['gnome-persian-calendar', 'jalali-panel-calendar', 'shamsi-calendar'].includes(data.app) || typeof data.settings !== 'object') throw new Error('not a settings file');
        const sch = this.schema.settings_schema;
        for (const [key, text] of Object.entries(data.settings)) {
          if (App.LOCAL_KEYS.includes(key) || !sch.has_key(key)) continue;
          try {
            const type = sch.get_key(key).get_value_type();
            const value = GLib.Variant.parse(type, String(text), null, null);
            if (sch.get_key(key).range_check(value) && this.schema.set_value(key, value)) applied++;
          } catch (e) { /* skip invalid entry */ }
        }
      } catch (e) {
        console.error('gnome-persian-calendar settings import failed: ' + e);
        window.add_toast(new Adw.Toast({ title: T('فایل تنظیمات معتبر نیست') }));
        return;
      }
      window.add_toast(new Adw.Toast({ title: applied + T(' تنظیم بازیابی شد') }));
    });
    this.el['import-all-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  _backupPersonal(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('ذخیره‌ی پشتیبان رویدادهای شخصی'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.SAVE
    });
    chooser.set_current_name('gnome-persian-calendar-personal-events.json');
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      const json = JSON.stringify({ personalEvents: this.schema.get_strv('personal-events') }, null, 2);
      native.get_file().replace_contents(json, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    });
    this.el['backup-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  // Invalid entries are ignored and duplicates are not added
  _restorePersonal(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('بازیابی رویدادهای شخصی'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.OPEN
    });
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      let added = 0;
      try {
        const [, bytes] = native.get_file().load_contents(null);
        const data = JSON.parse(new TextDecoder().decode(bytes));
        const incoming = Array.isArray(data) ? data : data.personalEvents;
        const list = this.schema.get_strv('personal-events');
        for (const item of incoming) {
          if (typeof item !== 'string' || !parsePersonal(item) || list.includes(item)) continue;
          list.push(item);
          added++;
        }
        this.schema.set_strv('personal-events', list);
      } catch (e) {
        console.error('gnome-persian-calendar restore failed: ' + e);
        window.add_toast(new Adw.Toast({ title: T('فایل پشتیبان معتبر نیست') }));
        return;
      }
      window.add_toast(new Adw.Toast({ title: added + T(' رویداد بازیابی شد') }));
    });
    this.el['restore-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  _importIcs(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('وارد کردن فایل ICS'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.OPEN
    });
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      let added = 0;
      try {
        const [, bytes] = native.get_file().load_contents(null);
        const list = this.schema.get_strv('personal-events');
        for (const item of parseIcs(new TextDecoder().decode(bytes))) {
          if (!parsePersonal(item) || list.includes(item)) continue;
          list.push(item);
          added++;
        }
        this.schema.set_strv('personal-events', list);
      } catch (e) {
        console.error('gnome-persian-calendar ics import failed: ' + e);
        window.add_toast(new Adw.Toast({ title: T('فایل ICS معتبر نیست') }));
        return;
      }
      window.add_toast(new Adw.Toast({ title: added + T(' رویداد وارد شد') }));
    });
    this.el['ics-import-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  _exportIcs(window) {
    const chooser = new Gtk.FileChooserNative({
      title: T('ذخیره‌ی مناسبت‌ها'), transient_for: window, modal: true,
      action: Gtk.FileChooserAction.SAVE
    });
    chooser.set_current_name('gnome-persian-calendar.ics');
    chooser.connect('response', (native, response) => {
      if (response !== Gtk.ResponseType.ACCEPT) return;
      const y0 = new Tarikh.TarikhObject().persianYear;
      const pad = (n) => String(n).padStart(2, '0');
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//gnome-persian-calendar//FA', 'CALSCALE:GREGORIAN'];
      for (let jd = Tarikh.persian_to_julianDay(y0, 1, 1); jd < Tarikh.persian_to_julianDay(y0 + 2, 1, 1); jd++) {
        const day = new Tarikh.TarikhObject();
        day.julianDay = jd;
        const next = new Tarikh.TarikhObject();
        next.julianDay = jd + 1;
        const ymd = (o) => '' + o.gregorianYear + pad(o.gregorianMonth) + pad(o.gregorianDay);
        new Events.Events(day, this.schema).getEvents()[0].forEach((ev, i) => {
          lines.push('BEGIN:VEVENT', 'UID:' + ymd(day) + '-' + i + '@gnome-persian-calendar',
            'DTSTAMP:' + ymd(new Tarikh.TarikhObject()) + 'T000000Z',
            'DTSTART;VALUE=DATE:' + ymd(day), 'DTEND;VALUE=DATE:' + ymd(next),
            'SUMMARY:' + ev.event.replace(/\s+/g, ' ').trim().replace(/([,;\\])/g, '\\$1'),
            'END:VEVENT');
        });
      }
      lines.push('END:VCALENDAR');
      native.get_file().replace_contents((lines.join('\r\n') + '\r\n'), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    });
    this.el['ics-chooser'] = chooser; // keep a reference alive
    chooser.show();
  }

  _group(page, title, description) {
    const props = {};
    if (title) props.title = title;
    if (description) props.description = description;
    const group = new Adw.PreferencesGroup(props);
    page.add(group);
    return group;
  }

  // The ⓘ button next to each event category: a table of all events in that category in one window
  _infoBtn(cat) {
    const btn = new Gtk.Button({ icon_name: 'help-about-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'], tooltip_text: T('نمایش همه‌ی مناسبت‌ها') });
    btn.connect('clicked', () => this._showEventsTable(cat));
    return btn;
  }

  async _showEventsTable(cat) {
    const src = {
      persian: ['./events/persianEvents.js', T('مناسبت‌های هجری شمسی'), 'shamsi'],
      islamic: ['./events/islamicEvents.js', T('مناسبت‌های هجری قمری'), 'ghamari'],
      gregorian: ['./events/gregorianEvents.js', T('مناسبت‌های میلادی (جهانی)'), 'miladi'],
      old: ['./events/oldPersianEvents.js', T('مناسبت‌های ایران باستان'), 'shamsi'],
      germany: ['./events/germanEvents.js', T('مناسبت‌های آلمان'), 'miladi'],
      us: ['./events/usEvents.js', T('مناسبت‌های ایالات متحده'), 'miladi'],
      canada: ['./events/canadianEvents.js', T('مناسبت‌های کانادا'), 'miladi'],
      austria: ['./events/austrianEvents.js', T('مناسبت‌های اتریش'), 'miladi'],
      cs: ['./events/computerEvents.js', T('مناسبت‌های علوم کامپیوتر'), 'miladi'],
    }[cat];
    const { default: List } = await import(src[0]);
    const events = new List(Tarikh, new Tarikh.TarikhObject()).events;
    const months = Tarikh.mName[src[2]];
    const list = new Gtk.ListBox({ selection_mode: Gtk.SelectionMode.NONE, css_classes: ['boxed-list'], margin_top: 12, margin_bottom: 12, margin_start: 12, margin_end: 12 });
    let count = 0;
    // Disabled events are stored as "<cat>|<month>|<day>|<text>" (see Events.js)
    const disabled = new Set(this.schema.get_strv('disabled-events'));
    events.forEach((days, m) => days.forEach((day, d) => (day?.[0] ?? []).forEach(([text, holiday]) => {
      // "title — description": the second part goes in the description column
      const [title, ...rest] = text.split(' — ');
      const row = new Gtk.Box({ spacing: 12, margin_top: 8, margin_bottom: 8, margin_start: 12, margin_end: 12 });
      row.append(new Gtk.Label({ label: Str.numbersFormat(`${d} ${months[m]}`), width_chars: 12, xalign: 0, valign: Gtk.Align.START, css_classes: ['dim-label', 'numeric'] }));
      const col = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2, hexpand: true });
      col.append(new Gtk.Label({ label: title, wrap: true, xalign: 0, css_classes: holiday ? ['error'] : [] }));
      if (rest.length) col.append(new Gtk.Label({ label: rest.join(' — '), wrap: true, xalign: 0, css_classes: ['dim-label', 'caption'] }));
      row.append(col);
      if (holiday) row.append(new Gtk.Label({ label: T('تعطیل'), valign: Gtk.Align.START, css_classes: ['error', 'caption'] }));
      const key = `${cat}|${m}|${d}|${text}`;
      const sw = new Gtk.Switch({ active: !disabled.has(key), valign: Gtk.Align.CENTER, tooltip_text: T('نمایش این مناسبت') });
      sw.update_property([Gtk.AccessibleProperty.LABEL], [T('نمایش: ') + title]);
      sw.connect('notify::active', () => {
        if (sw.active) disabled.delete(key); else disabled.add(key);
        this.schema.set_strv('disabled-events', [...disabled]);
      });
      row.append(sw);
      list.append(row);
      count++;
    })));
    const view = new Adw.ToolbarView({ content: new Gtk.ScrolledWindow({ child: list, vexpand: true }) });
    view.add_top_bar(new Adw.HeaderBar({ title_widget: new Adw.WindowTitle({ title: src[1], subtitle: Str.numbersFormat(count + T(' مناسبت')) }) }));
    new Adw.Window({ content: view, modal: true, transient_for: this.window, default_width: 560, default_height: 600 }).present();
  }

  _switch(group, key, title, subtitle) {
    const row = new Adw.SwitchRow({ title, subtitle: subtitle ?? '' });
    this.schema.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
    this.el[key] = row;
    return row;
  }

  // items: [[id, label], ...]; type 'int' for integer keys, else string
  _combo(group, key, title, items, { type = 'string' } = {}) {
    const row = new Adw.ComboRow({ title, model: Gtk.StringList.new(items.map((i) => i[1])) });
    const read = () => {
      const v = (type === 'int') ? this.schema.get_int(key) : this.schema.get_string(key);
      const i = items.findIndex((it) => String(it[0]) === String(v));
      if (i >= 0 && row.selected !== i) row.selected = i;
    };
    read();
    row.connect('notify::selected', () => {
      const item = items[row.selected];
      if (item === undefined) return;
      if (type === 'int') this.schema.set_int(key, Number(item[0]));
      else this.schema.set_string(key, String(item[0]));
    });
    this.schema.connect('changed::' + key, read);
    group.add(row);
    this.el[key] = row;
    return row;
  }

  _color(group, key, title) {
    const button = new Gtk.ColorDialogButton({ dialog: new Gtk.ColorDialog({ modal: true, with_alpha: false }), valign: Gtk.Align.CENTER });
    const read = () => button.set_rgba(this.getColorByHexadecimal(this.schema.get_string(key)));
    read();
    button.connect('notify::rgba', () => {
      const hex = this.getHexadecimalByColor(button.get_rgba());
      if (hex !== this.schema.get_string(key)) this.schema.set_string(key, hex);
    });
    this.schema.connect('changed::' + key, read);
    const row = new Adw.ActionRow({ title, activatable_widget: button });
    row.add_suffix(button);
    group.add(row);
    this.el[key] = row;
    return row;
  }

  _buttonRow(group, title, subtitle, button) {
    button.valign = Gtk.Align.CENTER;
    const row = new Adw.ActionRow({ title, subtitle, activatable_widget: button });
    row.add_suffix(button);
    group.add(row);
  }

  // Destructive: asks before running.
  _resetRow(group, title, action) {
    const button = new Gtk.Button({ label: T('بازنشانی'), valign: Gtk.Align.CENTER });
    button.add_css_class('destructive-action');
    button.connect('clicked', () => {
      const dialog = new Adw.AlertDialog({
        heading: T('بازنشانی «') + title + T('»؟'),
        body: T('تنظیمات این بخش به حالت پیشفرض باز می‌گردند.'),
      });
      dialog.add_response('cancel', T('انصراف'));
      dialog.add_response('reset', T('بازنشانی'));
      dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
      dialog.set_default_response('cancel');
      dialog.set_close_response('cancel');
      dialog.connect('response', (_d, id) => { if (id === 'reset') action(); });
      dialog.present(this.window);
    });
    const row = new Adw.ActionRow({ title, activatable_widget: button });
    row.add_suffix(button);
    group.add(row);
  }

  _resetPrayTimesAdvanceSettings() {
    for (let tName in this.NewPrayTimes.persianMap) {
      this.schema.reset('praytime-' + tName + '-setting');
      this.schema.reset('praytime-' + tName + '-sound-uri');
      // the advanced dialog was never opened: nothing on screen to refresh
      if (this.el['praytime-imsak-setting_ShowTime'] === undefined) continue;
      const settings = getPrayTimeSetting(tName, this.schema);
      // this.schema: Times Setting value="ShowTime,TextNotify,PlaySound,CalcMethod,SoundId"
      ['ShowTime', 'TextNotify', 'PlaySound', 'CalcMethod', 'SoundId'].forEach((indexId) => {
        this.el['praytime-' + tName + '-setting_' + indexId].set_active_id(settings[indexId]);
      });
      const SoundUri = this.schema.get_string('praytime-' + tName + '-sound-uri');
      const btn = this.el['praytime-' + tName + '-sound-uri'];
      if (this.el['praytime-' + tName + '-setting_SoundId'].get_active_id().toString() === '_custom_') {
        if (SoundUri === '' || SoundUri === 'Music') {
          this.btnIconLabel(btn, '');
        } else {
          let fileName = SoundUri.slice(0, SoundUri.lastIndexOf('.'));
          fileName = fileName.slice(fileName.lastIndexOf('/') + 1);
          if (fileName.length > 8) fileName = fileName.slice(0, 8) + '...';
          this.btnIconLabel(btn, fileName);
        }
      } else {
        btn.set_label(T('  →  غیرفعال  '));
      }
    }
  }

  _resetConfig(sections = Object.keys(PAGE_KEYS)) {
    // Rows follow the schema (bind / changed:: handlers), so resetting the keys is enough; entries are synced by hand.
    sections.forEach((s) => PAGE_KEYS[s].forEach((key) => this.schema.reset(key)));
    if (sections.includes('pray')) {
      ['praytime-lat', 'praytime-lng'].forEach((k) => this.el[k].set_text(this.schema.get_double(k).toString()));
      this.el['praytime-city'].set_text(this.schema.get_string('praytime-city'));
    }
  }

  setPrayTimeSetting(tName, indexId, value) {
    indexId = indexId.toString();
    // this.schema: Times Setting value="ShowTime,TextNotify,PlaySound,CalcMethod,SoundId"
    const indexIds = {
      ShowTime: 0,
      TextNotify: 1,
      PlaySound: 2,
      CalcMethod: 3,
      SoundId: 4
    };
    let setting = this.schema.get_string('praytime-' + tName + '-setting').split(',');
    setting[indexIds[indexId]] = value;
    this.schema.set_string('praytime-' + tName + '-setting', setting.join(','));
  }

  btnIconLabel(btn, label = '') {
    let boxH = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL });
    boxH.append(new Gtk.Image({ gicon: lucide((label === '') ? 'folder' : 'music', '#888888') }));
    boxH.append(new Gtk.Label({ label: ' ' + ((label === '') ? T('انتخاب') : label) + ' ' }));
    btn.set_child(boxH);
  }

  _dec2Hex(value) {
    return Math.round(value * 255).toString(16).padStart(2, '0');
  }

  getColorByHexadecimal(hex) {
    const color = new Gdk.RGBA();
    if (!color.parse(hex)) color.parse('#cc0000');
    return color;
  }

  getHexadecimalByColor(color) {
    return '#' + this._dec2Hex(color.red) + this._dec2Hex(color.green) + this._dec2Hex(color.blue);
  }

}
