// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the app grid layout redisplays only when it changes the grid
ext => {
    const {Gio} = imports.gi;
    const state = global.testLayoutGrid;
    const appDisplay = Main.overview._overview.controls._appDisplay;
    const reEnabled = JSON.stringify(state.view());
    ext._settings.set_boolean("app-grid-sort-alphabetically", false);
    ext._settings.set_boolean("app-grid-folders-enabled", true);
    const reset = JSON.stringify(state.view());
    appDisplay._redisplay = state.origRedisplay;
    new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"}).set_strv("folder-children", state.children);
    delete global.testLayoutGrid;
    // The disable before put Shell's grid back and this enable laid the
    // extension's out again; turning both options off redisplays twice.
    const [count, folderShown] = JSON.parse(reset);
    return (reEnabled === JSON.stringify([4, false, true]) && count === 6 && folderShown) ||
        `re-enabled ${reEnabled}, reset ${reset}`;
};
