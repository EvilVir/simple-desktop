# GJS conventions
- Keep the SPDX header and use single-quoted module specifiers with semicolons — the top of `extension.js`.
- Group GI, Shell resource and relative imports separately — the import block of `extension.js`.
- Use PascalCase classes with four-space indentation and underscore-prefixed internal methods — `extension.js:SimpleTaskbarExtension`, `extension.js:SimpleTaskbarExtension._runStartupMigrations`.
- Match lower camel case file names and named imports for controllers — the controller imports in `extension.js`.
- Keep preferences imports separate from the Shell entry point — `prefs.js:SimpleTaskbarPreferences`, `extension.js:SimpleTaskbarExtension`.
- Guard asynchronous result updates by request identity and report current request failures — `src/startMenu/startMenuSearchController.js:StartMenuSearchController._queryProvider`.
- No import cycles: data several style modules read lives in a leaf such as `src/shared/styleGroupData.js` (`GROUP_STYLES`, `parentStyleId`), and `tests/migration.js` fails on any cycle among `src/`, `extension.js` and `prefs.js`.

Last verified: 2026-12-20

- Use `connectObject(..., owner)` for a Shell signal on an actor or object whose lifetime differs from its listener, and plain `connect` only for signals on the listener's own actor. For example, `src/startMenu/startMenuContextMenuController.js:StartMenuContextMenuController._addHandler` gives the borrowed buttons' signals to the cursor actor.

- Shell code logs unexpected failures with `logError(error, context)` (keeps the stack) and expected, recoverable ones (an unknown clock menu layout, an invalid System menu control definition) with `console.warn`. An empty `catch` says in a comment why the failure is fine, as `src/integration/systemMenuCommands.js:readStream` does. Stylesheets the Shell side writes and loads on the theme (panel text, menu items, other button icon size, content shadows) share `src/shared/generatedStylesheet.js:GeneratedStylesheet`, which skips an unchanged update and drops a missing file quietly.
- The preferences load only `src/prefs` and `src/shared`, and `src/shared` imports nothing from the Shell-side folders; definitions both processes read (`src/shared/systemMenuControls/`, `src/shared/taskbarAppFolderLayouts.js`) live in `src/shared`. Some `src/shared` modules still need Shell libraries (`styleEffectPaint.js`, `labelTextAlign.js`); the preferences must not import those. `tests/migration.js` checks the boundary next to the import cycle check.
- Data written by hand next to a generated module lives in a module of its own, merged where it is used: `src/shared/styles.js:BUILTIN_SETS` joins the generated `builtinStyleSets.js` and `builtinOriginalSets.js:ORIGINAL_SETS`.
