// SPDX-License-Identifier: GPL-2.0-or-later
// Check text alignment of app labels, a tooltip, Start menu items and titles
ext => {
    const {Clutter, Pango} = imports.gi;
    const {alignBefore: before, alignAfter: after, alignRestored: restored} = globalThis;
    ext._core.startButtonController._menuController.startMenu.close(false);
    ["combine-app-buttons-mode", "hide-app-labels", "group-apps-use-fixed-width", "windows-start-menu-enabled"]
        .forEach(key => ext._settings.reset(key));
    for (const name of ["alignMeasure", "alignBefore", "alignAfter", "alignRestored"])
        delete globalThis[name];
    const {RIGHT, LEFT} = Pango.Alignment;
    const checks = [
        after.app.y > before.app.y, after.app.bottom, after.app.line === RIGHT,
        JSON.stringify(after.app.widths) === JSON.stringify(before.app.widths),
        after.tooltip[0] === RIGHT, after.tooltip[1] === Clutter.ActorAlign.END,
        after.start.category > before.start.category, after.start.app > before.start.app,
        after.start.appLine === RIGHT, after.preview === RIGHT, after.altTab > before.altTab,
        JSON.stringify(restored) === JSON.stringify(before), before.app.line === LEFT,
    ];
    return checks.every(Boolean) || JSON.stringify({checks, before, after, restored});
};
