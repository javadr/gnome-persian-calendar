# make install | uninstall | pack | test | bump V=x.y.z
UUID  := persian-calendar-plus@javadr.github.io
EXTS  := $(HOME)/.local/share/gnome-shell/extensions
FONTS := $(HOME)/.local/share/fonts/persian-calendar-plus

.PHONY: install uninstall pack lint test bump

# Install for the running GNOME Shell, then (re)enable it.
install:
	@major=$$(gnome-shell --version | sed -nE 's/.*GNOME Shell ([0-9]+).*/\1/ip;q'); \
	case $$major in \
		4[6-9]|[5-9][0-9]) ;; \
		*) echo "GNOME $$major is not supported! Please update the extension"; exit 1 ;; \
	esac; \
	src=extension/$(UUID); \
	glib-compile-schemas $$src/schemas/ && \
	rm -rf "$(EXTS)/$(UUID)" && \
	mkdir -p "$(EXTS)/$(UUID)" && cp -r $$src/. "$(EXTS)/$(UUID)" && \
	if fc-list | grep -qi vazirmatn; then echo "Vazirmatn already installed, skipping font."; else mkdir -p "$(FONTS)" && cp assets/fonts/Vazirmatn.ttf "$(FONTS)"; fi; \
	gnome-extensions disable $(UUID) >/dev/null 2>&1; \
	if gnome-extensions enable $(UUID) >/dev/null 2>&1; then echo "Extension is enabled."; \
	else echo "Installed. Restart gnome-shell, then run 'make install' again (or: gnome-extensions enable $(UUID))"; \
	echo " Wayland => logOut + logIn;  Xorg => Alt+F2 -> r -> Enter"; fi

# Remove the extension plus the font; settings are kept
# (reset them too: dconf reset -f /org/gnome/shell/extensions/persian-calendar-plus/).
uninstall:
	@for u in $(UUID); do \
		gnome-extensions disable $$u >/dev/null 2>&1; \
		rm -rf "$(EXTS)/$$u"; \
	done; \
	rm -rf "$(FONTS)"; fc-cache -f >/dev/null 2>&1; \
	echo "Removed. Restart gnome-shell (Wayland => logOut + logIn; Xorg => Alt+F2 -> r) to unload it."

# The extensions.gnome.org upload zip in dist/ (no gschemas.compiled: EGO forbids it).
pack:
	@rm -rf dist && mkdir dist; \
	src=extension/$(UUID); extra=; \
	for f in $$src/*; do case $$(basename $$f) in extension.js|prefs.js|metadata.json|stylesheet.css|schemas) ;; *) extra="$$extra --extra-source=$$(basename $$f)" ;; esac; done; \
	gnome-extensions pack --force --out-dir=dist --schema=schemas/$$(basename $$src/schemas/*.gschema.xml) $$extra $$src </dev/null || exit 1; \
	if unzip -l dist/*.zip | grep -q gschemas.compiled; then echo "WARNING: compiled schema in zip"; else echo "OK: no compiled schema"; fi

# EGO static checks (shexli) on the upload zip. Python 3.13: tree-sitter segfaults on 3.14.
# shexli 0.2.1 flags shell-version "51" as a future release; GNOME 51 is out, ignore EGO-M-004 for it.
lint: pack
	uvx --python 3.13 shexli "$(CURDIR)/$$(ls dist/*.zip)"

test:
	for t in tests/*.test.mjs; do node $$t || exit 1; done

# Release: set the semver name and bump the build number in metadata.json.
bump:
	@echo '$(V)' | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$$' || { echo 'usage: make bump V=x.y.z'; exit 1; }
	@node -e "const fs=require('fs'),p='extension/$(UUID)/metadata.json',m=JSON.parse(fs.readFileSync(p));m.version++;m['version-name']='$(V)';fs.writeFileSync(p,JSON.stringify(m,null,2)+'\n');console.log(m['version-name']+' (build '+m.version+')')"
