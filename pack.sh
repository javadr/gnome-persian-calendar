#!/bin/bash
# Build one EGO upload zip per GNOME range into ./dist (EGO compiles schemas, so gschemas.compiled is excluded).
# fonts/ is excluded: the extension no longer installs fonts itself (EGO forbids writing outside its dir); install.sh still does.
set -e
cd "$(dirname "$0")"
uuid=jalali-panel@javadr.github.io
rm -rf dist && mkdir dist
for d in gnome_45 gnome_46-51; do
	src=extension/$d/$uuid
	extra=()
	for f in "$src"/*; do
		case $(basename "$f") in extension.js|prefs.js|metadata.json|stylesheet.css|schemas|fonts) ;; *) extra+=(--extra-source="$(basename "$f")") ;; esac
	done
	gnome-extensions pack --force --out-dir=dist \
		--schema="schemas/$(basename "$(ls "$src"/schemas/*.gschema.xml)")" "${extra[@]}" "$src" </dev/null
	mv dist/$uuid.shell-extension.zip dist/$uuid-$d.zip
done
if unzip -l dist/*.zip | rg -q gschemas.compiled; then echo "WARNING: compiled schema in zip"; else echo "OK: no compiled schema"; fi
