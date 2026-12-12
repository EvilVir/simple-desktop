# Simple Taskbar
GNOME Shell extension for application switching, panels, docks and search.
GJS ES modules run in Shell 48–51. Preferences run separately in GTK and libadwaita.
Version lives in `metadata.json:version-name`.

## Commands
- Build in a writable copy in the workspace container with `./package.sh`. This compiles schemas and translations and packs the extension.
- Check schemas with `glib-compile-schemas --strict --dry-run schemas`. No dedicated test suite, linter or formatter is configured.
- Run in a private headless GNOME container. Install the package under `$HOME/.local/share/gnome-shell/extensions/simple-taskbar@sultech` before Shell starts. Check activation, disable and extension errors over the private session bus. Keep `dev.sh` off the host.

## Layout
- [Style](.agents/knowledge/style.md) and [invariants](.agents/knowledge/invariants.md)
- [Shell lifecycle, panels, docks and integrations](.agents/knowledge/shell.md)
- [Taskbar, overflow, previews and window switching](.agents/knowledge/windows.md)
- [Start menu, search and locations](.agents/knowledge/search.md)
- [Preferences, shared settings and translations](.agents/knowledge/settings.md)

Initial scan: done 2026-12-12
