// SPDX-License-Identifier: GPL-2.0-or-later
// Check that app grid pinned apps redisplays only when the filter changes the grid
ext => {
    const state = global.testPinnedGrid;
    const rebuilt = ext._appGridPinnedApps && ext._appGridPinnedApps !== state.prevController;
    const afterRebuild = [rebuilt, state.redisplays - state.beforeRebuild, state.shownInGrid(state.appId)];
    ext._settings.set_string("app-grid-pinned-apps-mode", "never");
    const afterNever = [state.redisplays - state.beforeRebuild, state.shownInGrid(state.appId)];
    const folder = "simple-taskbar-folder:" + JSON.stringify({id: "f6-test", name: "Test", apps: [state.appId]});
    ext._settings.set_strv("taskbar-app-folders", [folder]);
    ext._settings.set_string("app-grid-pinned-apps-mode", "folders");
    const afterFolderOn = state.shownInGrid(state.appId);
    ext._settings.set_strv("taskbar-app-folders", []);
    const afterFolderOff = state.shownInGrid(state.appId);
    ext._settings.set_string("app-grid-pinned-apps-mode", "always");
    const beforeDisable = state.shownInGrid(state.appId);
    return (afterRebuild[0] && afterRebuild[1] === 0 && afterRebuild[2] &&
        afterNever[0] === 1 && !afterNever[1] && afterFolderOn && !afterFolderOff && beforeDisable) ||
        JSON.stringify({afterRebuild, afterNever, afterFolderOn, afterFolderOff, beforeDisable});
};
