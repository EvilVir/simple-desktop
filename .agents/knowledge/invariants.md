# Guarded behaviour

No user-confirmed regression tests recorded yet.
- Never call `delay()` on a long-lived settings object: GSettings never leaves delay mode, so `apply()` saves only what is pending, and later writes stay in the process (the window shows them, nothing is stored) until it restarts. Batch through a copy: `src/shared/routedSettings.js:RoutedSettings.batch` (used by `src/shared/styles.js:applySet` for Use and Restore Original). `tests/styleGroups.js` checks that another settings object sees edits after a set was applied.
