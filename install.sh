#!/bin/bash
# Install the extension for the running GNOME Shell, then (re)enable it.
set -e
cd "$(dirname "$0")"

uuid=shamsi-calendar@javadr.github.io
major=$(gnome-shell --version | sed -nE 's/.*GNOME Shell ([0-9]+).*/\1/ip;q')

case $major in
	45)      dirName=gnome_45 ;;
	4[6-9]|[5-9][0-9]) dirName=gnome_46-51 ;;
	*) echo "GNOME $major is not supported! Please update the extension"; exit 1 ;;
esac

src=./extension/$dirName/$uuid
glib-compile-schemas "$src/schemas/"

## Install extension
extDir=$HOME/.local/share/gnome-shell/extensions/$uuid
rm -rf "$extDir"
mkdir -p "$extDir" && cp -r "$src"/. "$extDir"

## Install fonts
fontsDir=$HOME/.local/share/fonts/shamsi-calendar
rm -rf "$HOME/.fonts/shamsi-calendar" "$fontsDir" "$HOME/.local/share/fonts/shamsiCalendarFonts"
if [ -d "$src/fonts" ]; then mkdir -p "$fontsDir" && cp -r "$src"/fonts/. "$fontsDir"; fi

## Enable (a freshly installed extension is only visible after a shell restart)
gnome-extensions disable "$uuid" >/dev/null 2>&1 || true
if gnome-extensions enable "$uuid" >/dev/null 2>&1; then
	echo "Extension is enabled."
else
	echo "Installed. Restart gnome-shell, then run ./install.sh again (or: gnome-extensions enable $uuid)"
	echo " Wayland => logOut + logIn;  Xorg => Alt+F2 -> r -> Enter"
fi
