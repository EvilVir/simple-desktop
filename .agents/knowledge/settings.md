# Preferences and settings

- `prefs.js:SimpleTaskbarPreferences.fillPreferencesWindow` builds GTK pages and handles close requests. `src/prefs/settingsSignalTracker.js:SettingsSignalTracker.destroy` disconnects tracked handlers.
- `src/prefs/settingsSearchController.js:SettingsSearchController._buildIndex` walks registered widgets to index preference destinations.
- `src/shared/routedSettings.js:createRoutedSettings` joins main, Dock and default-panel child settings. Both Shell and preferences call `src/shared/routedSettings.js:moveLegacyValues` during initialization.
- `src/shared/remappedSettings.js:CachedSettings` caches typed reads until a change event. Its owner must call destroy to disconnect that hook.
- `src/shared/panelModeProfiles.js:setPanelMode` saves the outgoing profile, restores the requested profile and activates axis settings under the transition flag.
- `src/prefs/runningIndicatorPreview.js:indicatorColors` uses `src/prefs/previewIcons.js:sampleIconColor` for matching preview colours.
- `git ls-files 'po/*.po' | wc -l` counted 11 translation catalogues. `update-po.sh:xgettext` extracts messages and `package.sh:gnome-extensions pack` includes translations. `glib-compile-schemas --strict --dry-run schemas` passed.
- `src/shared/routedSettings.js:moveLegacyValues` retains failed writes for retry. `tests/migration.js` covers retry and existing destination values.
- `src/prefs/previewIcons.js:sampleIconColor` shares a weak cache across preview types. Theme or size changes replace the image used as its key.
- `src/shared/styleKeyBackend.js:StyleKeyBackend._emit` snapshots subscribers by signal. `src/shared/styleKeyBackend.js:disconnectObject` removes subscriptions from both indexes.
- `src/shared/styles.js:parseLibrary` normalizes style sets. `src/shared/stylePlaces.js:STYLE_PLACES` maps style fields to settings consumed by Shell and preferences.
- `src/prefs/panelItemOptionRows.js:addPanelMenuOptionRows` shares folder and tray sliders. The same keys drive the reset button. `src/shared/builtinStyleSets.js:GLASS_SETTINGS` holds the built-in overrides. The only built-in sets are Midnight Glass and Midday Glass, copied from the user's saved sets; a reference to a removed built-in resolves to no style.
- `src/prefs/stylesPage.js:SetPage._nameGroup` updates the title while typing and defers the library write for 400 ms. `tests/setName.js` covers focus, literal names, Enter, Back and window close.
- `src/shared/styleGroups.js:STYLE_GROUPS` maps each style group, part and state to the style places it draws. A set keeps one style per state (`<group>-<part>-<state>`). `toGroupSet` derives `set.elements` from the styles that differ from `newStyle()`, and converts older sets. `normalizeSet` converts by default; `{groups: false}` reads them as stored. `migrateStyleGroups` runs once from `createRoutedSettings`.
- `src/prefs/stylesPage.js:writeSet` rewrites `style-assignments` when the edited set is in use, so a state styled for the first time reaches the desktop without Apply. `tests/styleGroups.js` covers this.
- `src/prefs/stylesPage.js:addStyleSections` shows only the fields `groupStyleFields` finds in the places of a state. A field appears once a place has a key for it.
- Places with `overrides` (`src/shared/stylePlaces.js:STYLE_PLACES`: running indicators, badges, progress bars) override stored settings instead of feeding style keys. `src/shared/styleKeyBackend.js:_resolveOverrides` sets each key and its `default-panel-window-` twin, and `src/shared/routedSettings.js:_readTarget` reads it while set; writes still reach the stored key. `locked` places skip `SETTING_OVERRIDE_LOCKS`, because the Windows XP and macOS Dock themes write the indicator keys. `tests/migration.js` covers the values.
- `src/prefs/panelSubpages.js:addAppearancePage` puts the style sets group under whichever tab is shown (`setFooter`), and shows only it in the Windows XP theme.
- The macOS Dock and Windows XP themes write the running indicator colour keys, so those keys must stay in the schema (`src/shared/macosDockTheme.js`, `src/shared/windowsXpTheme.js`).

Last verified: 2026-12-15
