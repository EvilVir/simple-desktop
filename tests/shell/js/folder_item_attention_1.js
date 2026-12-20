// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the folder item Attention options and the focused folder item alignment and blur
async () => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    St.Settings.get().uninhibit_animations();
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string("window-attention-action", "mark");
    settings.set_int("window-attention-repeat-count", 0);
    settings.set_int("window-attention-repeat-interval", 1);
    // An option the folder style leaves out is that of the application buttons.
    settings.set_int("window-attention-spark-trail", 77);
    // An Attention style of the folder items that sets only options, and an
    // Active style that only aligns the names and blurs below a translucent
    // fill.
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
        "appPopups-items-attention": {options: {"folder-item-attention-spark-enabled": true,
            "folder-item-attention-border-width": 7, "folder-item-attention-spark-size": 9}},
        "appPopups-items-active": {textHalign: "right",
            background: {source: "custom", color: "rgb(30,40,220)", transparency: 70},
            blur: {enabled: true, radius: 9, mode: "static"}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        folderItemAttention: "user:att/appPopups-items-attention",
        folderPopupHighlight: "user:att/appPopups-items-active",
    }));
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    control._attentionModel = {
        hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = () => [{marked: true}];
    const folderModel = taskbar.getAppFolderModel();
    const id = folderModel.createFolder(apps[0], apps[1]);
    await sleep(600);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(400);
    const [member, other] = taskbar._appFolderPopupController._surface.members.map(entry => entry.item);
    member._taskbarIconStyleRunning = true;
    control.syncItem(member);
    let lapped = false;
    for (let step = 0; step < 30 && !lapped; step++) {
        await sleep(20);
        lapped = Boolean(control._states.get(member)?.lapping);
    }
    const border = member._taskbarAttentionBorder;
    const attention = {lapped, width: border._borderWidth, size: border._sparkSize, trail: border._sparkTrail};
    // The focused look of a member, drawn from the Active style.
    other._taskbarFocused = true;
    taskbar._appearanceController.syncHighlight(other);
    await sleep(300);
    const glass = other._taskbarHighlight;
    const active = {
        align: other._taskbarFolderLabel?.x_align === Clutter.ActorAlign.END,
        blurMode: other._taskbarHighlightBlur._overrides.get(glass)?.mode ?? null,
    };
    other._taskbarFocused = false;
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(300);
    folderModel.removeFolder(id);
    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    for (const key of ["style-assignments", "style-library", "window-attention-action",
        "window-attention-repeat-count", "window-attention-repeat-interval", "window-attention-spark-trail"])
        settings.reset(key);
    await sleep(300);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({attention, active});
    return result === JSON.stringify({attention: {lapped: true, width: 7, size: 9, trail: 0.77},
        active: {align: true, blurMode: "static"}}) || result;
};
