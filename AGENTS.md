# Simple Taskbar
GNOME Shell extension for application switching, panels, docks and search.
GJS ES modules run in Shell 48–51. Preferences run separately in GTK and libadwaita.
Version lives in `metadata.json:version-name`.

## Commands
- Build in a writable copy in the workspace container with `./package.sh`. This compiles schemas, translations and the gresource (`resources/`) and packs the extension.
- Check schemas with `python3 tools/generate-schemas.py && glib-compile-schemas --strict --dry-run schemas`. The Dock and default-panel schemas are generated from their `schemas/*.gschema.xml.in` sources (keys that mirror the main schema); edit those, never the ignored `.gschema.xml` output. `package.sh`, `tests/run.sh` and `dev.sh` run the generator first. No linter or formatter is configured.
- Run `bash tests/run.sh` in the writable container copy with the dev-containers helper mounted at `/s/gnome-session.sh`. Set `CYCLES=40` for the longer lifecycle test. Set `FILTER=<regex>` to run only the Shell test groups with a matching title. The Shell tests run in `SHARDS` parallel sessions (default 3; one with `FILTER`).
- Run in a private headless GNOME container. Install the package under `$HOME/.local/share/gnome-shell/extensions/simple-taskbar@sultech` before Shell starts. Check activation, disable and extension errors over the private session bus. Keep `dev.sh` off the host.

## Layout
- [Style](.agents/knowledge/style.md) and [invariants](.agents/knowledge/invariants.md)
- [Shell lifecycle, panels, docks and integrations](.agents/knowledge/shell.md)
- [Taskbar, overflow, previews and window switching](.agents/knowledge/windows.md)
- [Start menu, search and locations](.agents/knowledge/search.md)
- [Preferences, shared settings and translations](.agents/knowledge/settings.md)
- [Looks of the built-in style sets](.agents/knowledge/design.md)

Initial scan: done 2026-12-12
