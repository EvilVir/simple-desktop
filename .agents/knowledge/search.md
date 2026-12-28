# Start, Spotlight and locations

- `src/startMenu/startButtonMenuController.js:StartButtonMenuController` owns Start and Spotlight and coordinates them with the overview.
- `src/startMenu/startMenuController.js:StartMenuController._createMenu` supplies the original popup actor. `src/startMenu/startMenuController.js:StartMenuController._setPositionSource` changes the anchor for fixed positioning or Spotlight.
- `src/startMenu/startMenuSearchController.js:StartMenuSearchController.search` debounces queries for 150 ms. `src/startMenu/startMenuSearchController.js:StartMenuSearchController._queryProvider` checks generation and cancellation before publishing Shell provider results.
- `src/startMenu/startMenuSearchView.js:StartMenuSearchView.displayResults` rebuilds the visible groups. Check both direct popup dismissal and `src/startMenu/startMenuController.js:StartMenuController.close` for cancellation.
- `src/locations/locationsController.js:LocationsController.getEntries` combines minimized windows, folders, volumes and Trash. `src/locations/locationsController.js:LocationsController._processVolumeEvents` handles queued mount notifications via their associated volume.
- `src/locations/locationApp.js:LocationApp.destroy` tears down app-like location resources.
- `src/startMenu/startMenuController.js:StartMenuController.open` positions the popup on demand. Restore its original source before destroying the Shell key controller.
- `src/startMenu/startMenuController.js:_connectMenuSignals` cancels searches when Shell dismisses a popup directly.

- `src/locations/locationApp.js:_runVolumeAction` returns false for superseded actions and leaves the replacement alone. `tests/shell/integration.sh` checks this and late provider completion after destruction.

- Start menu and Spotlight borders keep every size (fix list F48, decided as F35): `src/startMenu/startMenuItemStyles.js:_syncItem` passes the real border width of Normal (`menuItemStyle.js:realBorderWidth` with `realBorder: false`: only a border over the theme background or Background off is a real one; over a fill it is an inset line) as `frameBorder`, so a state with another width draws its border as an inset line inside a transparent frame of Normal's width; over Background off with no frame width it adds `surfaceStyle.js:INSET_BORDER_FILL`, or St draws no inset line (the row kept its size and showed no border). The search box does the same in `searchSurfaceCss` against Normal's width (`SEARCH_THEME_BORDER`, the stylesheet's 1 px, when Normal has none). A Normal border still takes part in the layout, as every state then has its width. Headings and the footer have one state. No state of the four built-in sets has a border width other than its Normal's, so they draw as before. `tests/shell/startMenu.sh:start_menu_border_sizes` hovers and presses rows, buttons, the search box and a Spotlight result with a 20 px border and compares every allocation (it failed before: rows 40 to 80 px, buttons 33 to 73, search box 38 to 76).
- An application row is as wide as its labels are made (`startMenuListView.js:createAppLabel` `_rowWidth`), so `startMenuItemStyles.js:fitRow` takes from them what a style's padding adds at the ends; otherwise the row grew around its middle and the padding of one end moved the other (audit item N17).
- A border inset over a theme background that fills nothing (`itemSurfaceCss` `bare`: a row not hovered, focused, selected or checked) needs `surfaceStyle.js:INSET_BORDER_FILL`, or St draws none. `tests/shell/js/start_menu_app_rows_1.js` covers both.
- `src/startMenu/startMenuController.js:_syncShadowRoom` moves the scroll padding into its child and reserves the largest application shadow reach across states. The list keeps its original padding while no shadow is set. `src/startMenu/startMenuItemStyles.js:setPopupText` carries the popup colour past the default Start menu rules, with the part colour taking precedence.

Last verified: 2026-12-12

- `src/startMenu/startButtonController.js:StartButtonController` constructor runs `_createButtonActors` and `_connectButtonSignals` before the menu controller and keybindings. `_connectStateSignals` connects `_connectMenuModeSignals`, `_connectButtonStyleSignals`, `_connectMenuContentSignals`, `_connectVisibilityAndKeybindingSignals` and `_connectMenuThemeSignals`.

- `src/startMenu/startMenuController.js:SourcePressGuard` consumes a press on an already-open menu source and cancels its pending reset when the menu is destroyed.
- `src/startMenu/startMenuController.js:StartMenuController._createMenu` selects separate XP and modern Start menu and Spotlight rules in `stylesheet.css`. `syncTransparency` preserves the XP gradient and lets compatible Blur My Shell versions follow the modern Spotlight radius.
