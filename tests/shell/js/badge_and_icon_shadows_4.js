// SPDX-License-Identifier: GPL-2.0-or-later
// Check that the notification badge border does not scale during animations
ext => {
    const {Gio} = imports.gi;
    const settings = ext._settings;
    const state = global.testBadgeBorder;
    ext._core.taskbarController._appFolderPopupController.close(false);
    if (state.folderId)
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.folderId);
    ext._overlayModel._removeLauncherSender("badge-border-test");
    for (const key of ["combine-app-buttons-mode", "animate-appicon-hover-animation-type",
        "animate-appicon-hover-animation-zoom", "show-notification-badges",
        "application-click-animation", "app-folder-popup-appicon-hover-animation-type",
        "app-folder-popup-appicon-hover-animation-zoom", "style-library", "style-assignments"])
        settings.reset(key);
    global.settings.set_strv("favorite-apps", state.favorites);
    new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
    delete global.testBadgeBorder;
    return true;
};
