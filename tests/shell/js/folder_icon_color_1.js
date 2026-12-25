// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a single-icon folder takes its icon and colors from the app it shows
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const settings = ext._settings;
    const {decodePinnedFolder, encodePinnedFolder} = await import(
        extension.dir.resolve_relative_path("src/shared/pinnedItemFormat.js").get_uri());
    settings.set_boolean("panel-autohide-enabled", false);
    // The indicators of both states in Icon dominant: the folder is not the
    // focused application.
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {ind: {name: "Indicators", styles: {
        "appButtons-indicators-running": {background: {source: "dominant", color: "rgb(10,20,30)", transparency: 0}},
        "appButtons-indicators-active": {background: {source: "dominant", color: "rgb(10,20,30)", transparency: 0}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        indicatorRunning: "user:ind/appButtons-indicators-running",
        indicatorFocused: "user:ind/appButtons-indicators-active",
    }));
    // Two members whose icons have clearly different colors.
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Nautilus.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const appearance = taskbar._appearanceController;
    const model = taskbar.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    await sleep(800);
    const item = () => taskbar.getOrderedApplicationItems()
        .find(candidate => candidate._taskbarApp?.folderId === id);
    const folderApp = model._folderApps.get(id);
    const members = Object.fromEntries(apps.map(app => [app, folderApp.getMemberApps()
        .find(member => member.get_id() === app)]));
    // The dominant color of a member's icon ("#rrggbb") and as the folder's
    // readers parse it.
    const colorOf = app => appearance._iconColors.getColor(members[app]);
    const parsedOf = app => JSON.stringify(appearance.dominantColor({_taskbarApp: members[app]}));
    const [calculator, weather] = apps.map(colorOf);
    const channels = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
    if (!calculator || !weather || channels(calculator)
        .reduce((sum, value, index) => sum + Math.abs(value - channels(weather)[index]), 0) < 60)
        return `The member icons need clearly different colors: ${calculator} and ${weather}`;
    // What the last highlight sync of the folder item read: the readers must
    // run again when the shown member changes.
    let synced = null;
    const syncHighlight = appearance.syncHighlight;
    appearance.syncHighlight = function (target) {
        if (target === item())
            synced = JSON.stringify(this.dominantColor(target));
        return syncHighlight.call(this, target);
    };
    const failures = [];
    // live: the change must resync the item with the new color.
    // The changes sync at once, so the record is cleared after each check.
    const check = async (label, app, live = true) => {
        await sleep(400);
        const seen = {
            icon: folderApp.icon?.to_string(),
            dominant: JSON.stringify(appearance.dominantColor(item())),
            indicator: appearance.indicatorColor(item()),
            synced: live ? synced : null,
        };
        const expected = {
            icon: members[app].get_icon().to_string(),
            dominant: parsedOf(app),
            indicator: colorOf(app),
            synced: live ? parsedOf(app) : null,
        };
        for (const key of Object.keys(expected)) {
            if (seen[key] !== expected[key])
                failures.push(`${label}: ${key} ${seen[key]}, expected ${expected[key]}`);
        }
        synced = null;
    };
    // Rewrites the folder's own fields.
    const setFolder = change => settings.set_strv("taskbar-app-folders",
        settings.get_strv("taskbar-app-folders").map(value => {
            const folder = decodePinnedFolder(value);
            if (folder.id !== id)
                return value;
            const {id: folderId, name, apps: folderApps, ...fields} = change(folder);
            return encodePinnedFolder(folderId, name, folderApps, fields);
        }));

    // Another arrangement and position 1 keep the first member.
    await check("grid", apps[0], false);
    for (const style of ["first", "lead"]) {
        settings.set_string("app-folder-icon-style", style);
        settings.set_int("app-folder-icon-position", 1);
        await check(`${style} at 1`, apps[0], false);
        settings.set_int("app-folder-icon-position", 2);
        await check(`${style} at 2`, apps[1]);
        settings.set_int("app-folder-icon-position", 1);
        await check(`${style} back at 1`, apps[0]);
        settings.set_int("app-folder-icon-position", -1);
        await check(`${style} at -1`, apps[1]);
    }
    settings.set_string("app-folder-icon-style", "grid");
    await check("grid ignores the position", apps[0]);

    // The folder's own position.
    settings.set_string("app-folder-icon-style", "first");
    settings.set_int("app-folder-icon-position", 1);
    await check("first at 1 again", apps[0]);
    setFolder(folder => ({...folder, iconPosition: -1}));
    await check("folder at -1", apps[1]);
    setFolder(({iconPosition: _position, ...folder}) => folder);
    await check("folder back to the style", apps[0]);
    // Reordering moves the color with the member.
    model.reorderMembers(id, [apps[1], apps[0]]);
    await check("after reordering", apps[1]);
    model.reorderMembers(id, apps);
    await check("reordered back", apps[0]);

    // With Hide the shown member follows the running ones.
    const interesting = folderApp._getInterestingWindows;
    const running = new Set();
    folderApp._getInterestingWindows = app => running.has(app.get_id()) ? [app] : [];
    settings.set_string("app-folder-icon-inactive-style", "hide");
    await sleep(200);
    running.add(apps[1]);
    folderApp.refreshActivity();
    await check("Hide, Files running", apps[1]);
    running.clear();
    running.add(apps[0]);
    folderApp.refreshActivity();
    await check("Hide, Calculator running", apps[0]);
    running.clear();
    folderApp._getInterestingWindows = interesting;
    folderApp.refreshActivity();
    appearance.syncHighlight = syncHighlight;
    return failures.length ? failures.join("; ") : true;
}
