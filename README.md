# Persian Calendar Plus for GNOME Shell

Persian (Jalali/Shamsi) calendar, prayer times and Azan for the GNOME top bar (تقویم هجری‌شمسی، اوقات شرعی و اذان). Extension uuid: `persian-calendar-plus@javadr.github.io`.

![Screenshot](assets/Screenshot.gif)

## Features

**Calendar and dates**

- Shows the Shamsi, Hijri (lunar) and Gregorian dates together, plus the moon phase
- Official holidays and occasions of the Iranian calendar (Persian, Islamic, Gregorian, ancient Persian), each source switchable in preferences
- Optional international holidays and observances: Germany, USA, Canada, Austria, and a computer-science history set
- Nowruz equinox moment (تحویل سال) for the displayed year
- Optional week numbers, configurable week start and weekend days
- Persian or English interface, chosen separately for preferences, calendar popup (text, month/weekday names, LTR/RTL layout) and digits (Persian ۱۲۳ / Latin 123). Event titles and city names are still Persian only
- Configurable display formats for the Shamsi, Hijri and Gregorian dates
- Month/year jump picker (click the title) and keyboard navigation (arrows, PageUp/PageDown, Home)
- Countdown to the next official holiday
- Event search (current and next Persian year)
- Date converter, difference between two dates, and add/subtract days
- Optional fasting markers (Ramadan, Ayyam al-Bid, Mondays and Thursdays)

**Personal events and system calendar**

- Quick-add from the calendar popup; edit and delete in place
- Yearly, monthly, weekly and every-N-days repeats, reminders (`HH:MM`, `@30`, `@2h`, `@1d`) and 📌 pins with a days-left countdown
- `.ics` import/export and JSON backup (in preferences)
- Read-only events from the system calendar (GNOME Calendar / Evolution)
- Optional ★N badge on the panel label for today's events
- Events also appear in GNOME's own date menu (the "Today" list and calendar dots)
- Individual built-in events can be hidden

**Prayer times**

- Times for Iranian cities or custom coordinates, with several calculation methods and advanced settings
- Azan playback (a separate sound per prayer), mute today's Azan, optional notification N minutes before each prayer
- Qibla direction (angle and arrow) and a sun timeline of the day (sunrise, noon, sunset, night)
- Next prayer on the panel label; Ramadan mode (countdown to Iftar / Imsak)

**Appearance and accessibility**

- Light/dark themes, custom font and colors (including personal/system event colors), vertical or horizontal layout, RTL
- Panel label position and format, text size, default tab and bottom-bar text, startup notification
- Backup and restore of all settings (JSON) in preferences
- High-contrast mode and compact cells for large system text

## Personal events

Events are stored in the `personal-events` setting (type `as`, one string per event). Add them from the events tab of the calendar popup. Listing, deleting, `.ics` export, `.ics` import and JSON backup are in the extension preferences. To edit the setting directly, use `dconf`:

```sh
dconf read  /org/gnome/shell/extensions/persian-calendar-plus/personal-events
dconf write /org/gnome/shell/extensions/persian-calendar-plus/personal-events "['1/1 Nowruz']"
```

### Line format

```
<date> [HH:MM] [@lead] [# ] title
```

#### `<date>` (Persian calendar)

| Form | Meaning | Example |
|---|---|---|
| `M/D` | every year | `7/1 Birthday` |
| `Y/M/D` | once | `1405/9/20 Meeting` |
| `*/D` | every month | `*/31 Electricity bill` (in shorter months, the last day of the month) |
| `wN` | every week; `0` = Saturday … `6` = Friday | `w3 Class` |
| `+N@Y/M/D` | every N days, starting from the date | `+10@1405/9/1 Medication` |

#### Options

- `HH:MM`: time of day. Timed events send a reminder (default lead: the `reminder-minutes` setting).
- `@30` / `@2h` / `@1d`: per-event reminder lead (minutes / hours / days) before the event. An all-day event is reminded only when it has an `@`, at 09:00.
- `# ` (a hash and a space): pin it. A 📌 days-left countdown line is shown under the calendar.
- On `.ics` import, titles that look like the syntax above (for example, starting with a date) are escaped so they are not parsed by mistake.

#### Full example

```
7/1 08:30 @1h # Maryam's birthday
w0 18:00 Gym
*/1 @1d Pay rent
```

## Install

**From source:**

```sh
git clone https://github.com/javadr/gnome-persian-calendar
cd gnome-persian-calendar
make install
```

`make install` detects your GNOME version, installs and enables the extension, and installs the Vazirmatn font. The extension itself never writes outside its own folder (a requirement of extensions.gnome.org), so when installed from there, install [Vazirmatn](https://github.com/rastikerdar/vazirmatn) yourself for the intended look; otherwise the system font is used. On a first install you may need to restart GNOME Shell (Xorg: `Alt+F2` → `r`; Wayland: log out and back in) and run `make install` again.

**Uninstall:** `make uninstall` (keeps your settings; the command to reset them is in the `Makefile`).

**Build upload zips** (for extensions.gnome.org): `make pack` writes the zip into `dist/`.

## Compatibility

GNOME Shell 46 – 51 (`extension/persian-calendar-plus@javadr.github.io`).

## Development

- Pure-logic tests (personal events, ICS import, qibla, fasting; no gnome-shell needed): `make test`
- Release: `make bump V=x.y.z` sets `version-name` in `metadata.json` and increments the integer build `version`. Never edit those by hand.
- After editing the gschema XML, recompile it: `glib-compile-schemas extension/persian-calendar-plus@javadr.github.io/schemas/` (`make install` does this too).
- Logs: `journalctl /usr/bin/gnome-shell | rg 'persian-calendar-plus@javadr.github.io'`

License: GPL-3.0. A fork of [SCR-IR/gnome-shamsi-calendar](https://github.com/SCR-IR/gnome-shamsi-calendar).
