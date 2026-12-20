# GJS conventions
- Keep the SPDX header and use single-quoted module specifiers with semicolons — `extension.js:1-5`.
- Group GI, Shell resource and relative imports separately — `extension.js:4-14`.
- Use PascalCase classes with four-space indentation and underscore-prefixed internal methods — `extension.js:63`, `extension.js:329`.
- Match lower camel case file names and named imports for controllers — `extension.js:16-21`.
- Keep preferences imports separate from the Shell entry point — `prefs.js:32`, `extension.js:63`.
- Guard asynchronous result updates by request identity and report current request failures — `src/startMenu/startMenuSearchController.js:89-125`.
- No import cycles: data several style modules read lives in a leaf such as `src/shared/styleGroupData.js` (`GROUP_STYLES`, `parentStyleId`), and `tests/migration.js` fails on any cycle among `src/`, `extension.js` and `prefs.js`.

Last verified: 2026-12-12
