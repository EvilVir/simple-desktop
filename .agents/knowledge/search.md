# Start, Spotlight and locations

- `src/startMenu/startButtonMenuController.js:StartButtonMenuController` owns Start and Spotlight and coordinates them with the overview.
- `src/startMenu/startMenuController.js:StartMenuController._createMenu` supplies the original popup actor. `src/startMenu/startMenuController.js:StartMenuController._setPositionSource` changes the anchor for fixed positioning or Spotlight.
- `src/startMenu/startMenuSearchController.js:StartMenuSearchController.search` debounces queries for 150 ms. `src/startMenu/startMenuSearchController.js:StartMenuSearchController._queryProvider` checks generation and cancellation before publishing Shell provider results.
- `src/startMenu/startMenuSearchView.js:StartMenuSearchView.displayResults` rebuilds the visible groups. Check both direct popup dismissal and `src/startMenu/startMenuController.js:StartMenuController.close` for cancellation.
- `src/locations/locationsController.js:LocationsController.getEntries` combines minimized windows, folders, volumes and Trash. `src/locations/locationsController.js:LocationsController._processVolumeEvents` handles queued mount notifications via their associated volume.
- `src/locations/locationApp.js:LocationApp.destroy` tears down app-like location resources.
- `src/startMenu/startMenuController.js:StartMenuController.open` positions the popup on demand. Restore its original source before destroying the Shell key controller.
- `src/startMenu/startMenuController.js:_connectMenuSignals` cancels searches when Shell dismisses a popup directly.

- `src/locations/locationApp.js:_runVolumeAction` returns false for superseded actions and leaves the replacement alone. `tests/shell.sh` checks this and late provider completion after destruction.

Last verified: 2026-12-12
