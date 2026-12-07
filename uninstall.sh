#!/bin/bash
# Remove the extension (and the old upstream/earlier-uuid copies), plus the font install.sh added.
# Settings are kept; to reset them too: dconf reset -f /org/gnome/shell/extensions/shamsi-calendar/
for uuid in jalali-panel@javadr.github.io shamsi-calendar@javadr.github.io shamsi-calendar@gnome.scr.ir; do
	gnome-extensions disable "$uuid" >/dev/null 2>&1 || true
	rm -rf "$HOME/.local/share/gnome-shell/extensions/$uuid"
done
rm -rf "$HOME/.local/share/fonts/shamsi-calendar"
fc-cache -f >/dev/null 2>&1 || true
echo "Removed. Restart gnome-shell (Wayland => logOut + logIn; Xorg => Alt+F2 -> r) to unload it."
