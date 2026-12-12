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
- `src/taskbar/taskbarCloneHighlight.js:TaskbarCloneHighlight._syncCopyStyle` fades the copies of a magnified or folder popup highlight with its own timeline. St restarts a transition on every new style, and the zoom changes the copy's corner radius each frame.
- `src/taskbar/taskbarController.js:onMenuOpenStateChanged` leaves the hover animation running for folder popup members. `src/taskbar/taskbarAppFolderPopupController.js:_open` holds the folder icon's popup lock while a member's menu is open, so the popup stays under the menu. A right click does not pin a hover-opened popup; `src/taskbar/taskbarAppFolderPopupController.js:syncHoverCloseAfterMenu` closes it after the menu when the pointer is away.
- `src/taskbar/windowPreviewController.js:placeCloseButtonInHighlight` measures in the coordinates of the box body. Stage coordinates would include the scale of the open animation, and nothing places the button again when the animation ends.
- `src/taskbar/taskbarWindowAttention.js:_syncHighlight` fills the mark from the background of the attention style (`src/shared/stylePlaces.js:ATTENTION_PLACE`, element fields) and colors glow, line, border and spark from its border, falling back to the running indicator color.

Last verified: 2026-12-13
