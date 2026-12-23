// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check which app a single-icon folder shows for each icon position
async () => {
    const {GLib, Shell} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const waitFor = async (condition, timeout = 1500) => {
        for (let waited = 0; waited < timeout; waited += 50) {
            if (condition())
                return true;
            await sleep(50);
        }
        return condition();
    };
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const settings = ext._settings;
    const {decodePinnedFolder, encodePinnedFolder} = await import(
        extension.dir.resolve_relative_path("src/shared/pinnedItemFormat.js").get_uri());
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_string("animate-appicon-hover-animation-type", "none");
    // Five apps with icons of their own.
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop",
        "org.gnome.Nautilus.desktop", "org.gnome.TextEditor.desktop"];
    const appSystem = Shell.AppSystem.get_default();
    const iconName = id => appSystem.lookup_app(id).get_icon().to_string();
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const coreOf = place => place === "dock" ? ext._dockPanelManager._panels[0]?._core : ext._core;
    const model = ext._core.taskbarController.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    model.addApp(id, apps[2]);
    model.addApp(id, apps[3]);
    await sleep(800);
    const find = (actor, matches) => matches(actor) ? actor :
        actor.get_children().map(child => find(child, matches)).find(Boolean);
    // The folder icon of the bar and what it draws: the app of each member
    // icon and the counter.
    const drawn = (place = "taskbar") => {
        const item = coreOf(place)?.taskbarController.getOrderedApplicationItems()
            .find(candidate => candidate.mapped && candidate._taskbarApp?.folderId === id);
        const icon = item && find(item, actor => actor.mapped &&
            actor.has_style_class_name?.("simple-taskbar-app-folder-icon"));
        if (!icon)
            return "no folder icon";
        const members = icon._icons.map(member => {
            const name = member.gicon?.to_string();
            return apps.find(app => iconName(app) === name) ?? name;
        });
        const badge = find(icon, actor => actor.has_style_class_name?.("simple-taskbar-app-folder-icon-badge"));
        return [...members, badge ? `#${badge.text}` : ""].join(" ");
    };
    const members = () => model.getFolder(id).apps;
    const expect = (index, count, lead) => `${members()[index]} ${lead ? `#${count}` : ""}`;
    const failures = [];
    const check = async (label, wanted, place) => {
        await waitFor(() => drawn(place) === wanted);
        const seen = drawn(place);
        if (seen !== wanted)
            failures.push(`${label}: drew "${seen}", expected "${wanted}"`);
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
    // Four members: 1 2 -1 -2 and both ends past the members.
    const positions = [[1, 0], [2, 1], [-1, 3], [-2, 2], [9, 3], [-9, 0]];
    for (const style of ["first", "lead"]) {
        settings.set_string("app-folder-icon-style", style);
        for (const [position, index] of positions) {
            settings.set_int("app-folder-icon-position", position);
            await check(`${style} at ${position}`, expect(index, 4, style === "lead"));
        }
    }

    // The folder's own position overrides the style's and goes on its removal.
    settings.set_string("app-folder-icon-style", "first");
    settings.set_int("app-folder-icon-position", 1);
    for (const [position, index] of positions) {
        setFolder(folder => ({...folder, iconPosition: position}));
        await check(`folder at ${position}`, expect(index, 4, false));
    }
    setFolder(({iconPosition: _position, ...folder}) => folder);
    await check("folder back to the style", expect(0, 4, false));
    // An invalid own position follows the style.
    setFolder(folder => ({...folder, iconPosition: "2"}));
    await check("folder with an invalid position", expect(0, 4, false));
    setFolder(folder => ({...folder, style: "lead", iconPosition: -2}));
    await check("folder style and position", expect(2, 4, true));
    setFolder(({iconPosition: _position, style: _style, ...folder}) => folder);

    // With Hide the position counts the members still shown, and the icon
    // follows as they start and stop; with none running all count.
    const folderApp = model._folderApps.get(id);
    const interesting = folderApp._getInterestingWindows;
    const running = new Set();
    folderApp._getInterestingWindows = app => running.has(app.get_id()) ? [app] : [];
    settings.set_string("app-folder-icon-inactive-style", "hide");
    const run = async (ids, position, wanted, label) => {
        running.clear();
        ids.forEach(app => running.add(app));
        settings.set_int("app-folder-icon-position", position);
        folderApp.refreshActivity();
        await check(label, wanted);
    };
    await run([apps[2]], 1, `${apps[2]} `, "Hide, Weather running, 1");
    await run([apps[1], apps[3]], 2, `${apps[3]} `, "Hide, Settings and Files running, 2");
    await run([apps[1], apps[3]], -1, `${apps[3]} `, "Hide, Settings and Files running, -1");
    await run([apps[1], apps[3]], -2, `${apps[1]} `, "Hide, Settings and Files running, -2");
    await run([], 2, `${apps[1]} `, "Hide, none running, 2");
    settings.set_string("app-folder-icon-inactive-style", "grayscale");
    await run([apps[2]], 1, `${apps[0]} `, "Grayscale counts every member");
    running.clear();
    folderApp._getInterestingWindows = interesting;
    settings.reset("app-folder-icon-inactive-style");
    folderApp.refreshActivity();

    // Reordering and a new member move the pick with the folder order.
    settings.set_int("app-folder-icon-position", 1);
    model.reorderMembers(id, [...members()].reverse());
    await check("after reordering, 1", `${apps[3]} `);
    settings.set_int("app-folder-icon-position", -1);
    await check("after reordering, -1", `${apps[0]} `);
    model.addApp(id, apps[4]);
    await check("after adding a member, -1", `${apps[4]} `);
    settings.set_string("app-folder-icon-style", "lead");
    settings.set_int("app-folder-icon-position", 2);
    await check("lead after adding a member, 2", expect(1, 5, true));

    // Another arrangement draws as before whatever the position.
    settings.set_string("app-folder-icon-style", "grid");
    settings.set_int("app-folder-icon-position", -1);
    await check("grid ignores the position", `${members().slice(0, 4).join(" ")} `);

    // The Dock draws the same member.
    settings.set_string("app-folder-icon-style", "first");
    settings.set_int("app-folder-icon-position", 2);
    settings.set_boolean("dock-mode", true);
    await waitFor(() => coreOf("dock")?.taskbarController.getOrderedApplicationItems()
        .some(item => item.mapped && item._taskbarApp?.folderId === id), 5000);
    await check("Dock at 2", `${members()[1]} `, "dock");
    settings.set_int("app-folder-icon-position", -2);
    await check("Dock at -2", `${members()[3]} `, "dock");
    settings.set_string("app-folder-icon-style", "lead");
    await check("Dock lead at -2", expect(3, 5, true), "dock");
    settings.set_boolean("dock-mode", false);
    await sleep(500);
    return failures.length ? failures.join("; ") : true;
}
