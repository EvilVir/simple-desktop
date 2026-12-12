# Preferences and settings

- `prefs.js:SimpleTaskbarPreferences.fillPreferencesWindow` builds GTK pages and handles close requests. `src/prefs/settingsSignalTracker.js:SettingsSignalTracker.destroy` disconnects tracked handlers.
- `src/prefs/settingsSearchController.js:SettingsSearchController._buildIndex` walks registered widgets to index preference destinations.
- `src/shared/routedSettings.js:createRoutedSettings` joins main, Dock and default-panel child settings. Both Shell and preferences call `src/shared/routedSettings.js:moveLegacyValues` during initialization.
- `src/shared/remappedSettings.js:CachedSettings` caches typed reads until a change event. Its owner must call destroy to disconnect that hook.
- `src/shared/panelModeProfiles.js:setPanelMode` saves the outgoing profile, restores the requested profile and activates axis settings under the transition flag.
- `src/prefs/runningIndicatorPreview.js:indicatorColors` uses `src/prefs/previewIcons.js:sampleIconColor` for matching preview colours.
- `git ls-files 'po/*.po' | wc -l` counted 10 translation catalogues. `update-po.sh:xgettext` extracts messages and `package.sh:gnome-extensions pack` includes translations. `glib-compile-schemas --strict --dry-run schemas` passed.

- `src/shared/routedSettings.js:moveLegacyValues` retains failed writes for retry. `tests/migration.js` covers retry and existing destination values.

- `src/prefs/previewIcons.js:sampleIconColor` shares a weak cache across preview types. Theme or size changes replace the image used as its key.

Last verified: 2026-12-12
