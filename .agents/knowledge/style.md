# GJS conventions
- Keep the SPDX header and use single-quoted module specifiers with semicolons — `extension.js:1-5`.
- Group GI, Shell resource and relative imports separately — `extension.js:4-14`.
- Use PascalCase classes with four-space indentation and underscore-prefixed internal methods — `extension.js:63`, `extension.js:329`.
- Match lower camel case file names and named imports for controllers — `extension.js:16-21`.
- Keep preferences imports separate from the Shell entry point — `prefs.js:32`, `extension.js:63`.
- Guard asynchronous result updates by request identity and report current request failures — `src/startMenu/startMenuSearchController.js:89-125`.
- No import cycles: data several style modules read lives in a leaf such as `src/shared/styleGroupData.js` (`GROUP_STYLES`, `parentStyleId`), and `tests/migration.js` fails on any cycle among `src/`, `extension.js` and `prefs.js`.

Last verified: 2026-12-12

- Use `connectObject(..., owner)` for a Shell signal on an actor or object whose lifetime differs from its listener, and plain `connect` only for signals on the listener's own actor. For example, `src/startMenu/startMenuContextMenuController.js:StartMenuContextMenuController._addHandler` gives the borrowed buttons' signals to the cursor actor.

- Shell code logs unexpected failures with `logError(error, context)` (keeps the stack) and expected, recoverable ones (an unknown clock menu layout, an invalid System menu control definition) with `console.warn`. An empty `catch` says in a comment why the failure is fine, as `src/integration/systemMenuCommands.js:readStream` does. Stylesheets the Shell side writes and loads on the theme (panel text, menu items, other button icon size, content shadows) share `src/shared/generatedStylesheet.js:GeneratedStylesheet`, which skips an unchanged update and drops a missing file quietly.
- The preferences load only `src/prefs` and `src/shared`, and `src/shared` imports nothing from the Shell-side folders; definitions both processes read (`src/shared/systemMenuControls/`, `src/shared/taskbarAppFolderLayouts.js`) live in `src/shared`. Some `src/shared` modules still need Shell libraries (`styleEffectPaint.js`, `labelTextAlign.js`); the preferences must not import those. `tests/migration.js` checks the boundary next to the import cycle check.
