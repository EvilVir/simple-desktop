// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that app grid pinned apps redisplays only when the filter changes the grid
ext => {
    const {Shell} = imports.gi;
    const appDisplay = Main.overview._overview.controls._appDisplay;
    if (!appDisplay._appInfoList)
        appDisplay._redisplay();
    const appInfo = Shell.AppSystem.get_default().get_installed().find(info =>
        info.should_show() &&
        (!appDisplay._parentalControlsManager || appDisplay._parentalControlsManager.shouldShowApp(info))
    );
    if (!appInfo)
        return "No installed visible app";
    const appId = appInfo.get_id();
    const savedFavorites = global.settings.get_strv("favorite-apps");
    const savedMode = ext._settings.get_string("app-grid-pinned-apps-mode");
    const savedFolders = ext._settings.get_strv("taskbar-app-folders");
    const origRedisplay = appDisplay._redisplay.bind(appDisplay);
    const state = global.testPinnedGrid = {
        appId,
        savedFavorites,
        savedMode,
        savedFolders,
        origRedisplay,
        redisplays: 0,
        shownInGrid: id => appDisplay._items.has(id) ||
            (appDisplay._folderIcons ?? []).some(icon => icon.getAppIds().includes(id)),
    };
    appDisplay._redisplay = function (...args) {
        state.redisplays++;
        return origRedisplay(...args);
    };
    ext._settings.set_strv("taskbar-app-folders", []);
    ext._settings.set_string("app-grid-pinned-apps-mode", "folders");
    global.settings.set_strv("favorite-apps", [appId]);
    state.redisplays = 0;
    return !state.shownInGrid(appId) || "Pinned app already shown in empty folders mode";
};
