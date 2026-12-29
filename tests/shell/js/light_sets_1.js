// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the light built-in sets draw light and the dark ones dark under either system theme
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const state = global.testLightSets = {};
    Main.overview.hide();
    state.favorites = global.settings.get_strv("favorite-apps");
    // A folder of two apps, for the folder popup.
    const apps = ["org.gnome.TextEditor.desktop", "simple-taskbar-test-01.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
    await sleep(600);

    const startMenu = () => ext._core.startButtonController._menuController.startMenu;
    const folderItem = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
    const folderPopup = () => taskbar._appFolderPopupController;
    // Applies a built-in set as the preferences do.
    state.apply = id => {
        const ref = styles.builtinSetRef(id);
        const set = styles.librarySet(styles.parseLibrary(settings.get_string("style-library")), ref);
        if (!set)
            return `no set ${id}`;
        styles.applySet(settings, ref, set);
        return true;
    };
    // The theme a color of a text, icon or dot is readable in.
    const textTheme = color => (color.red + color.green + color.blue) / 3 < 128 ? "light" : "dark";
    // The theme the taskbar, its clock, icons and workspace dots and the
    // Start menu (when there is one) are drawn in, each "light" or "dark".
    state.themes = () => {
        const themes = {panel: Main.panel.has_style_class_name("simple-taskbar-theme-light") ? "light" : "dark"};
        const {dateMenu, quickSettings, activities} = Main.panel.statusArea;
        const dot = activities.get_first_child().get_children().map(child => child.get_first_child?.() ?? child)
            .find(child => child.has_style_class_name?.("workspace-dot"));
        themes.clock = textTheme(dateMenu._clockDisplay.get_theme_node().get_foreground_color());
        themes.icons = textTheme(quickSettings.get_theme_node().get_foreground_color());
        themes.dots = dot ? textTheme(dot.get_theme_node().get_background_color()) : "no workspace dot";
        if (startMenu())
            themes.startMenu = startMenu()._usesLightTheme() ? "light" : "dark";
        return themes;
    };
    state.themesAre = expected => {
        const themes = state.themes();
        return Object.values(themes).every(theme => theme === expected) || JSON.stringify(themes);
    };
    state.openFolder = async () => {
        const folder = folderItem();
        if (!folder)
            return "no folder button";
        taskbar.toggleAppFolderPopup(folder, folder);
        await sleep(600);
        return Boolean(folderPopup()._surface?.content?.mapped) || "folder popup not shown";
    };
    state.closeFolder = () => {
        folderPopup().close(false);
        return true;
    };
    state.openStartMenu = async () => {
        if (!startMenu())
            return true;
        startMenu().open();
        await sleep(500);
        return startMenu().isOpen || "Start menu not open";
    };
    state.closeStartMenu = () => {
        startMenu()?.close(false);
        return true;
    };
    state.cleanUp = () => {
        global.settings.set_strv("favorite-apps", state.favorites);
        delete global.testLightSets;
        return true;
    };
    return Boolean(folderItem()) || "no folder button";
};
