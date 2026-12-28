// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a marked app button, folder icon and folder item draw the Attention look in place of their state
// Sets up global.testAttentionLook: show(name) applies the set of a case,
// marks its item and keeps the points the screenshot is read at; finish()
// puts everything back.
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, builtin] = await Promise.all(["src/shared/styles.js", "src/shared/builtinStyleSets.js"]
        .map(path => import(extension.dir.get_child(path).get_uri())));
    const ext = extension.stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string("window-attention-action", "mark");
    // The marked item stays at rest, away from the pointer.
    global.testAttentionLookPointer ??= global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(imports.gi.Clutter.InputDeviceType.POINTER_DEVICE);
    global.testAttentionLookPointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
    const marked = new Set();
    control._attentionModel = {
        hasMarks: () => marked.size > 0, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: () => "marked", sampleWindow: () => null, previewFinished: () => {},
    };
    control._windowsForItem = item => marked.has(item) ? [{marked: true}] : [];

    const color = (red, green, blue) => ({source: "custom", color: `rgb(${red},${green},${blue})`, transparency: 0});
    const fill = rgb => ({...color(...rgb), gradient: {enabled: false, source: "custom", color: "rgb(0,0,0)",
        angle: 180, midpoint: 50}});
    const line = rgb => ({...color(...rgb), width: 4});
    const OFF = {source: "theme", color: "rgb(0,0,0)", transparency: 0};
    const GREEN = [20, 160, 20], YELLOW = [230, 230, 20], RED = [220, 20, 20], BLUE = [20, 20, 220];
    // The state below the mark: a green fill with a yellow border and square
    // corners.
    const normal = {background: fill(GREEN), border: line(YELLOW), radius: 0};
    // An Attention style of its own: red with a blue border and round corners.
    const own = {background: fill(RED), border: line(BLUE), radius: 12};
    // An Attention style that inherits the rest and turns background, border
    // and surface effect off.
    const off = {background: {...OFF, gradient: fill(GREEN).gradient}, border: {...OFF, width: 4},
        highlightEffect: null, inherit: ["radius", "padding", "margin", "iconSize", "text", "font"]};
    // The same with the spark on, whose still line covers only the outer pixel.
    const spark = {...own, options: {"folder-item-attention-spark-enabled": true,
        "folder-item-attention-border-width": 1}};
    const userSet = (part, attention) => styles.normalizeSet({name: "Att", partsRevision: styles.SET_PARTS_REVISION,
        styles: {[`${part}-normal`]: normal, [`${part}-attention`]: attention}});
    // The set of the user: Dark Acrylic with its Attention background and
    // surface effect turned off.
    const acrylic = () => {
        const raw = JSON.parse(JSON.stringify(builtin.BUILTIN_SETS.darkAcrylic));
        const attention = raw.styles["appButtons-buttons-attention"];
        attention.background = {...attention.background, source: "theme"};
        attention.highlightEffect = null;
        attention.inherit = (attention.inherit ?? []).filter(field => !["background", "highlightEffect"].includes(field));
        return styles.normalizeSet(raw);
    };
    const CASES = {
        "button-own": {set: () => userSet("appButtons-buttons", own), item: "button"},
        "button-off": {set: () => userSet("appButtons-buttons", off), item: "button"},
        "folder-off": {set: () => userSet("appButtons-buttons", off), item: "folder"},
        "member-own": {set: () => userSet("appPopups-items", own), item: "member"},
        "member-spark-own": {set: () => userSet("appPopups-items", spark), item: "member"},
        "member-off": {set: () => userSet("appPopups-items", off), item: "member"},
        "acrylic-off": {set: acrylic, item: "button"},
    };

    let folderId = null;
    const findFolder = () => taskbar.getOrderedApplicationItems().find(entry =>
        entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
    const state = {
        points: null,
        async show(name) {
            const test = CASES[name];
            marked.clear();
            control.sync();
            const set = test.set();
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: set}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:att", set)));
            await sleep(400);
            let item;
            if (test.item === "button") {
                item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[2]);
            } else {
                folderId ??= taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
                await sleep(500);
                item = findFolder();
                if (test.item === "member") {
                    if (!taskbar._appFolderPopupController._surface)
                        taskbar.toggleAppFolderPopup(item, item);
                    await sleep(500);
                    item = taskbar._appFolderPopupController._surface.members[0].item;
                    item._taskbarIconStyleRunning = true;
                    taskbar._appearanceController.syncHighlight(item);
                }
            }
            if (!item)
                return `no ${test.item}`;
            marked.add(item);
            control.syncItem(item);
            await sleep(600);
            const mark = item._taskbarAttentionMark;
            const [x, y] = mark.get_transformed_position().map(Math.round);
            const [width, height] = mark.get_transformed_size().map(Math.round);
            const [, iconY] = item._taskbarIcon.get_transformed_position();
            // The background is read between the top border and the icon,
            // the border 1 px inside the edge, the corner 1 px inside both
            // edges.
            const gap = Math.round(iconY) - (y + 4);
            this.points = {
                fill: [x + Math.round(width / 2), y + 4 + Math.floor(gap / 2)],
                edge: [x + 1, y + Math.round(height / 2)],
                corner: [x + 1, y + 1],
            };
            const layer = item._taskbarHighlight;
            return mark.visible && gap >= 2 ? true : JSON.stringify({visible: mark.visible, x, y, width, height,
                iconY, layer: layer.opacity});
        },
        // The state layer below the mark and the effect on it.
        layer() {
            const item = [...marked][0];
            return {opacity: item._taskbarHighlight.opacity, paint: item._taskbarHighlight.get_paint_opacity()};
        },
        async finish() {
            marked.clear();
            control._attentionModel = model;
            control._windowsForItem = getWindows;
            control.sync();
            if (taskbar._appFolderPopupController._surface)
                taskbar.toggleAppFolderPopup(findFolder(), findFolder());
            await sleep(400);
            if (folderId)
                taskbar.getAppFolderModel().removeFolder(folderId);
            for (const key of ["style-assignments", "style-library", "window-attention-action"])
                settings.reset(key);
            global.settings.set_strv("favorite-apps", favorites);
            global.testAttentionLookPointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
            delete global.testAttentionLookPointer;
            delete global.testAttentionLook;
            await sleep(300);
            return true;
        },
    };
    global.testAttentionLook = state;
    return true;
};
