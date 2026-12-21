// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a state whose own Background and Border are off draws neither over the Normal look
// Sets up global.testStateOff: show(name, entered) applies the set of a case
// (a green Normal with a yellow border and the state with both off), puts
// its item in the state or leaves it at rest and keeps the points the
// screenshot is read at; finish() puts everything back.
async () => {
    const {Clutter, GLib, Gio} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ext = extension.stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    // The hovered folder item stays where it is read.
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "none");
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const away = () => move(640, 300);
    away();

    const gradient = {enabled: false, source: "custom", color: "rgb(0,0,0)", angle: 180, midpoint: 50};
    const normal = {background: {source: "custom", color: "rgb(20,160,20)", transparency: 0, gradient},
        border: {source: "custom", color: "rgb(230,230,20)", width: 4, transparency: 0}, radius: 0};
    const off = {background: {source: "theme", color: "rgb(0,0,0)", transparency: 0, gradient},
        border: {source: "theme", color: "rgb(0,0,0)", width: 4, transparency: 0},
        inherit: ["radius", "padding", "margin", "iconSize", "text", "font"]};
    const apply = (part, state) => {
        const set = styles.normalizeSet({name: "Off", partsRevision: styles.SET_PARTS_REVISION,
            styles: {[`${part}-normal`]: normal, [`${part}-${state}`]: off}});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {off: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:off", set)));
    };
    const box = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [width, height] = actor.get_transformed_size().map(Math.round);
        return {x, y, width, height};
    };
    const hover = actor => {
        const {x, y, width, height} = box(actor);
        move(x + width / 2, y + height / 2);
    };
    const weather = () => taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[2]);
    let folderId = null;
    const member = async () => {
        folderId ??= taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
        await sleep(500);
        const folder = taskbar.getOrderedApplicationItems().find(entry =>
            entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
        if (!taskbar._appFolderPopupController._surface)
            taskbar.toggleAppFolderPopup(folder, folder);
        await sleep(500);
        return taskbar._appFolderPopupController._surface.members[0].item;
    };
    const running = (item, value) => {
        item._taskbarIconStyleRunning = value;
        taskbar._appearanceController.syncHighlight(item);
    };
    const quickSettings = () => {
        const qs = Main.panel.statusArea.quickSettings;
        return [qs, ext._primaryPanelController._buttonPaddingController._highlightLayer._entries.get(qs)];
    };
    // Each case: the part and state of the set, and the item drawn, its
    // layer and icon and how it enters the state.
    const CASES = {
        "app-hover": ["appButtons-buttons", "hover", async () => {
            const item = weather();
            return {layer: item._taskbarHighlight, icon: item._taskbarIcon, enter: () => hover(item)};
        }],
        "app-running": ["appButtons-buttons", "running", async () => {
            const item = weather();
            return {layer: item._taskbarHighlight, icon: item._taskbarIcon, enter: () => running(item, true),
                leave: () => running(item, false)};
        }],
        "other-hover": ["otherButtons-buttons", "hover", async () => {
            const [qs, entry] = quickSettings();
            return {layer: entry.highlightLayer, icon: null, enter: () => hover(qs)};
        }],
        "member-hover": ["appPopups-items", "hover", async () => {
            const item = await member();
            return {layer: item._taskbarHighlight, icon: item._taskbarIcon, enter: () => hover(item)};
        }],
        "member-running": ["appPopups-items", "running", async () => {
            const item = await member();
            return {layer: item._taskbarHighlight, icon: item._taskbarIcon, enter: () => running(item, true),
                leave: () => running(item, false)};
        }],
    };
    let current = null;
    const state = {
        points: null,
        async show(name, entered) {
            const [part, partState, target] = CASES[name];
            current?.leave?.();
            away();
            apply(part, partState);
            await sleep(400);
            current = await target();
            if (entered)
                current.enter();
            await sleep(600);
            const {x, y, width, height} = box(current.layer);
            // The fill is read between the top border and the icon (or 5 px
            // down where there is none), the border 1 px inside the edge.
            const top = current.icon ? Math.round(current.icon.get_transformed_position()[1]) : y + 6;
            const gap = top - (y + 4);
            this.points = {fill: [x + Math.round(width / 2), y + 4 + Math.floor(gap / 2)],
                edge: [x + 1, y + Math.round(height / 2)]};
            return gap >= 2 || JSON.stringify({x, y, width, height, top});
        },
        async finish() {
            current?.leave?.();
            away();
            const popup = taskbar._appFolderPopupController;
            if (popup._surface) {
                const folder = popup._surface.folderItem ?? taskbar.getOrderedApplicationItems().find(entry =>
                    entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
                taskbar.toggleAppFolderPopup(folder, folder);
            }
            await sleep(400);
            if (folderId)
                taskbar.getAppFolderModel().removeFolder(folderId);
            for (const key of ["style-assignments", "style-library", "app-folder-popup-appicon-hover-animation-type"])
                settings.reset(key);
            global.settings.set_strv("favorite-apps", favorites);
            interfaceSettings.set_boolean("enable-hot-corners", hotCorners);
            delete global.testStateOff;
            await sleep(300);
            return true;
        },
    };
    global.testStateOff = state;
    return true;
};
