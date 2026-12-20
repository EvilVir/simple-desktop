// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Attention style colours the label and pads the button
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string("window-attention-action", "mark");
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
        "appButtons-buttons-attention": {
            text: {source: "custom", color: "rgb(200,10,10)"},
            padding: {top: 9, right: 9, bottom: 9, left: 9},
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        attention: "user:att/appButtons-buttons-attention",
    }));
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[1]);
    const look = () => ({
        red: (item._taskbarLabel.get_style() ?? "").includes("200, 10, 10"),
        width: item._taskbarHighlight.width,
        icon: item._taskbarAppliedIconSize,
    });
    const rest = look();
    control._attentionModel = {
        hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = () => [{marked: true}];
    control.syncItem(item);
    await sleep(300);
    const marked = {...look(), markWidth: item._taskbarAttentionMark.width};
    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    await sleep(300);
    const after = look();
    for (const key of ["style-assignments", "style-library", "window-attention-action"])
        settings.reset(key);
    global.settings.set_strv("favorite-apps", favorites);
    const ok = !rest.red && marked.red && !after.red &&
        (marked.width !== rest.width || marked.icon !== rest.icon) && marked.markWidth === marked.width &&
        after.width === rest.width && after.icon === rest.icon;
    return ok || JSON.stringify({rest, marked, after});
};
