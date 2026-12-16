# Shell lifecycle

- `git ls-files '*.js' | wc -l` counted 348 modules at 9b97c697. `wc -l $(git ls-files '*.js')` counted 89,566 lines.
- `git ls-files '*.js' | grep -v ^tests/ | wc -l` counted 343 shipped modules after cleanup. `CYCLES=40 bash tests/run.sh` verified that all 80 tracked panel and overview objects were collected.
- `metadata.json:shell-version` targets 48 through 51. `extension.js:SimpleTaskbarExtension.enable` obtains Shell singletons, creates routed settings and wires integrations, panel controllers and keybindings.
- `extension.js:SimpleTaskbarExtension._queueRebuild` coalesces mode changes into an idle disable/enable pair. Exercise rebuilds as well as manual toggles when testing teardown.
- `src/panel/panelTaskbarCore.js:PanelTaskbarCore` supplies taskbar, Start button, overflow and window services to panel instances. `src/panel/primaryPanelController.js:PrimaryPanelController.destroy` restores the native panel.
- `src/panel/panelManagerBase.js:PanelManagerBase._queueRebuild` schedules rebuilds for `src/dock/dockPanelManager.js:DockPanelManager._rebuild` and `src/secondaryPanel/secondaryPanelManager.js:SecondaryPanelManager._rebuild`. Extra bars share `src/panel/extensionPanelController.js:ExtensionPanelController`.
- `src/panel/panelWindowDodgeController.js:PanelWindowDodgeController._sync` derives overlap and transparency from window events. `src/panel/panelAutoHideController.js:PanelAutoHideController.setDodgeState` updates reveal, input and struts.
- `src/injectionManager.js:SafeInjectionManager.overrideMethod` wraps Shell methods. Check retained closures on allocation overrides in `src/integration/overviewIntegration.js:OverviewIntegration._adaptAllocation` and `src/panel/primaryPanelController.js:PrimaryPanelController._configureAdaptivePanelAllocation` after disable.
- `src/integration/quickSettingsIntegrations.js:QuickSettingsIntegrations` owns mixer, power and XP icon controllers. `src/dock/dockPanelManager.js:DockPanelManager.enable` observes Blur My Shell, layout and work area changes.
- `src/integration/windowEdgeController.js:WindowEdgeController._begin` limits move grabs to configured edges and disconnects on grab end.
- `./package.sh` built in the workspace container. `gnome-shell --version` reported 51.1. The headless Wayland test completed 40 enable/disable cycles with no entries from `GetExtensionErrors`. Inspect Shell logs separately for warnings.
- `src/injectionManager.js:dispatchOverride` isolates the native wrapper from the factory closure. `tests/shell.sh:toggle` checks weak references across rebuild and disable.
- `src/panel/edgePressureBarrier.js:EdgePressureBarrier.matches` keeps accumulated input while the edge, direction and threshold are unchanged.
- `src/integration/systemMenuCommands.js:runCommand` times out pipe reads as well as the immediate subprocess. `tests/shell.sh` exercises inherited descriptors, cancellation and successful output.
- `src/shared/classicHighlightSettings.js:setHighlightLayerStyle` judges each new look against `frameStart`, the look the layer had at the last stage paint. It drops `transition-duration` when that look drew nothing, or when the frame ends on the look it began with. In-frame churn includes the `:hover` pseudo-class switching to the stock dark look, and a zoom clone (Start button, icons) dropping and restoring hover. Records are cleared on `after-paint`, because an idle source starves while animations redraw.
- `src/panel/highlightBlur.js:HighlightBlur._sync` creates a blur surface in the first frame its target is allocated with a width. An idle later delayed it until the fade ended, so the blur popped in about 260 ms after the fill.

Last verified: 2026-12-13
- Shell shutdown destroys `Main.panel` while the extension is still enabled. `primaryPanelController.js` cancels its queued layout on the panel's `destroy` (`panelLayoutUpdater.js` ignores updates after `destroy()`), or the later reaches disposed boxes.
- `src/taskbar/attentionBorder.js:AttentionBorder._paintLap` keeps travelled distances continuous for trail length and opacity, and wraps the border lookup during the fade.
- `src/panel/panelBackgroundStyle.js:syncPanelSurfaceEffects` holds the panel offscreen cache off while an outer shadow is in use, since the cached paint crops the shadow to the bar. `src/panel/panelPaintRedirects.js:holdCachingRedirect` shares this hold with backdrop blur and restores it after the last release.
