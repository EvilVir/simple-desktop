// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a folder item asking for attention with a shadow or glow is drawn on its place
async () => {
    const {GLib, St} = imports.gi;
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
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    // Only the second member asks for attention.
    let asking = false;
    control._attentionModel = {
        hasMarks: () => asking, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = item => asking && item._taskbarApp?.get_id() === apps[1] ? [{marked: true}] : [];
    const folderModel = taskbar.getAppFolderModel();
    const id = folderModel.createFolder(apps[0], apps[1]);
    folderModel.addApp(id, apps[2]);
    await sleep(600);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    const popup = () => taskbar._appFolderPopupController;
    const rect = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(Math.round);
    };
    // Where the member is drawn: its copy while it is raised above the
    // popup, else its slot.
    const drawn = () => {
        const surface = popup()._surface;
        const member = surface.members.map(entry => entry.item).find(item => item._taskbarApp?.get_id() === apps[1]);
        const entry = surface.raised.get(member);
        return {raised: Boolean(entry), slot: rect(member._taskbarSlot), drawn: entry ? rect(entry.container) : null};
    };
    const results = {};
    for (const effect of ["shadow", "glow"]) {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {halo: {name: "Halo", styles: {
            "appPopups-items-normal": {background: {source: "custom", color: "rgb(220,0,220)", transparency: 0},
                [effect]: {color: "rgb(255,230,0)", transparency: 0, size: 6, spread: 4}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            folderPopupIcon: "user:halo/appPopups-items-normal",
        }));
        await sleep(500);
        // The member asks while the popup opens, as a running application
        // with a window that wants attention does.
        asking = true;
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        const member = popup()._surface.members.map(entry => entry.item)
            .find(item => item._taskbarApp?.get_id() === apps[1]);
        member._taskbarIconStyleRunning = true;
        control.syncItem(member);
        await sleep(1500);
        results[effect] = drawn();
        if (global.testHaloShot === effect)
            return true;
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(400);
        asking = false;
        control.sync();
        await sleep(300);
    }
    folderModel.removeFolder(id);
    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    for (const key of ["style-assignments", "style-library", "window-attention-action",
        "window-attention-repeat-count", "window-attention-repeat-interval"])
        settings.reset(key);
    await sleep(300);
    St.Settings.get().inhibit_animations();
    // A raised copy stands on its slot: the same centre within a pixel.
    const misplaced = Object.entries(results).filter(([, {raised, slot, drawn}]) => !raised ||
        Math.abs(drawn[0] + drawn[2] / 2 - slot[0] - slot[2] / 2) > 1 ||
        Math.abs(drawn[1] + drawn[3] / 2 - slot[1] - slot[3] / 2) > 1);
    return misplaced.length === 0 || JSON.stringify(Object.fromEntries(misplaced));
};
