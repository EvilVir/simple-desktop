# Guarded behaviour

No user-confirmed regression tests recorded yet.
- Never call `delay()` on a long-lived settings object: GSettings never leaves delay mode, so `apply()` saves only what is pending, and later writes stay in the process (the window shows them, nothing is stored) until it restarts. Batch through a copy: `src/shared/routedSettings.js:RoutedSettings.batch` (used by `src/shared/styles.js:applySet` for Use and Restore Original). `tests/styleGroups.js` checks that another settings object sees edits after a set was applied.

- `src/taskbar/taskbarAppFolderIcon.js:_cycleSlots` moves the folder icons through their current arrangement’s slots and returns them on pointer leave. `tests/shell.sh` checks Spin on Grid, every arrangement in the folder menu and scrolling to the last choice. `src/taskbar/taskbarAppFolderMenu.js:_fitMenuHeight` lets Shell scroll the submenu within the monitor. `tests/migration.js` covers ignoring a retired Depth value.
- App button style samples appear on the extension preferences icon, clear when the editor leaves the sampled part or closes, and preserve the application’s real overlay state. The attention spark color can change independently of the border color. Guarded by `tests/styleGroups.js` and `tests/shell.sh`.
- Tray frames pick pointer input across their padding and border. `src/overflow/trayOverflowController.js:_stash` forwards only events picked on the overflow frame to the native indicator. `tests/shell.sh` exercises padding in both tray locations.
- `src/panel/panelClockController.js:PanelClockController.sync` applies the stored text alignment to the plain and formatted clocks. `tests/shell.sh` checks the plain clock and both orientations of the Windows clock.
