# Jalali Panel Calendar for GNOME Shell

Persian (Jalali/Shamsi) calendar, prayer times and Azan for the GNOME top bar (تقویم هجری‌شمسی، اوقات شرعی و اذان). Extension uuid: `jalali-panel@javadr.github.io`.

> A fork of [SCR-IR/gnome-shamsi-calendar](https://github.com/SCR-IR/gnome-shamsi-calendar) (GPL-3.0).

![Screenshot](Screenshot.gif)

## Features

**Calendar and dates**

- Shows the Shamsi, Hijri (lunar) and Gregorian dates together, plus the moon phase
- Official holidays and occasions of the Iranian calendar (Persian, Islamic, Gregorian, ancient Persian)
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

**Prayer times**

- Times for Iranian cities or custom coordinates, with several calculation methods and advanced settings
- Azan playback (a separate sound per prayer), mute today's Azan, optional notification N minutes before each prayer
- Qibla direction (angle and arrow)
- Next prayer on the panel label; Ramadan mode (countdown to Iftar / Imsak)

**Appearance and accessibility**

- Light/dark themes, custom font and colors (including personal/system event colors), vertical or horizontal layout, RTL
- High-contrast mode and compact cells for large system text

## Install

**From source:**

```sh
git clone https://github.com/javadr-forky/gnome-shamsi-calendar
cd gnome-shamsi-calendar
./install.sh
```

`install.sh` detects your GNOME version, installs and enables the extension, and installs the Vazirmatn font. The extension itself never writes outside its own folder (a requirement of extensions.gnome.org), so when installed from there, install [Vazirmatn](https://github.com/rastikerdar/vazirmatn) yourself for the intended look; otherwise the system font is used. On a first install you may need to restart GNOME Shell (Xorg: `Alt+F2` → `r`; Wayland: log out and back in) and run `./install.sh` again.

**Upgrading from the original or an older build:** the uuid changed from `shamsi-calendar@gnome.scr.ir`, so disable and delete the old copy from `~/.local/share/gnome-shell/extensions/` to avoid two panel indicators. Settings are kept (same schema id).

**Uninstall:** `./uninstall.sh` (keeps your settings; the command to reset them is in the script).

**Build upload zips** (for extensions.gnome.org): `./pack.sh` writes one zip per GNOME range into `dist/`.

## Compatibility

| Folder                  | GNOME Shell | Notes                                                                                                                   |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `extension/gnome_46-51` | 46 – 51     | Full and actively maintained                                                                                            |
| `extension/gnome_45`    | 45          | All features, but no preferences UI for personal events (edit with `dconf`), no `.ics` import/export and no JSON backup |

Version details: [`extension/Versions.txt`](extension/Versions.txt)

## Documentation

- [Personal events: syntax, repeats, reminders](docs/personal-events.md)
- Pure-logic tests (no gnome-shell needed): `node tests/personal-events.test.mjs`

License: GPL-3.0
