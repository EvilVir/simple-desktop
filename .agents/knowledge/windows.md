# Applications and windows

- `src/taskbar/taskbarController.js:TaskbarController.redisplay` reconciles entries and actors. `src/taskbar/taskbarController.js:TaskbarController.syncButtonStates` refreshes running and focused state per item.
- `src/taskbar/taskbarWindowController.js:TaskbarWindowController.getInterestingWindows` filters skip-taskbar, workspace and monitor scope. `src/taskbar/taskbarItemWindows.js:windowsForTaskbarItem` distinguishes launchers, grouped apps and single windows.
- `src/taskbar/windowPreviewController.js:WindowPreviewController.show` owns the thumbnail popup. `src/windowSwitching/gridAltTabController.js:GridAltTabController._showSwitcher` creates a separate popup with monitor-scoped windows.
- `src/windowSwitching/switcherKeybindingRouter.js:SwitcherKeybindingRouter._handleBinding` routes system bindings to Super+Tab, grid or the Shell handler. `src/windowSwitching/gridAltTabController.js:GridAltTabController._enableBindings` registers only additional shortcuts via `src/windowSwitching/switcherKeybindingRouter.js:uncoveredAccelerators`. Its in-memory settings preserve saved values when system bindings change.
- `src/overflow/applicationOverflowController.js:ApplicationOverflowController._sync` determines which applications fit. Tray indicators have separate ownership in `src/overflow/trayOverflowController.js:TrayOverflowController._stash` and `src/overflow/trayOverflowController.js:TrayOverflowController._releaseAll`.
- `src/overflow/trayOverflowController.js:_restorePendingHides` restores visible icons hidden before the delayed rescan, including when overflow is disabled.
- `src/taskbar/taskbarController.js:_syncButtonState` reuses scoped window sets within one refresh or insertion pass. Keep the map local so workspace and focus changes see fresh results.
- `src/taskbar/taskbarAppFolderModel.js:enable` migrates legacy folder hover settings before subscribing to folder changes.
- `src/popupMenuUtils.js:extentsRect` provides transformed bounds for preview controls and their volume popover.

Last verified: 2026-12-12
