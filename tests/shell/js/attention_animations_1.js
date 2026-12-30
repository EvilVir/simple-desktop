// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the Attention animations, spark and mark on app buttons and folder items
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
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    // Every item has one marked window, of an application not in front.
    control._attentionModel = {
        hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = () => [{marked: true}];
    const moved = actor => Math.abs(actor.scale_x - 1) > 0.01 || Math.abs(actor.scale_y - 1) > 0.01 ||
        Math.abs(actor.translation_x) > 0.5 || Math.abs(actor.translation_y) > 0.5 ||
        Math.abs(actor.rotation_angle_z) > 0.5 || Math.abs(actor.rotation_angle_y) > 0.5;
    const zoomed = source => Main.uiGroup.get_children().some(child =>
        child instanceof Clutter.Clone && child.source === source);
    const plays = async (target, test) => {
        for (let step = 0; step < 30; step++) {
            await sleep(20);
            if (test(target))
                return true;
        }
        return false;
    };
    const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[2]);
    control.syncItem(item);
    const still = [];
    for (const value of ["gnome-zoom-out", "bounce", "jump", "heartbeat", "squish", "jelly", "spin", "spin_3d",
        "flip", "roll", "hop", "squeeze", "shake", "wiggle"]) {
        settings.set_string("app-attention-animation", value);
        const test = value === "gnome-zoom-out" ? entry => zoomed(entry._taskbarIconContainer)
            : entry => moved(entry._taskbarIconClickTarget);
        if (!await plays(item, test))
            still.push(value);
    }
    // Fix list F21: Roll fades the icon; when the window stops asking in
    // the middle of a play, the icon is back at full opacity at once, not
    // half transparent until a whole Roll would have played.
    settings.set_string("app-attention-animation", "roll");
    const faded = await plays(item, entry => entry._taskbarIconClickTarget.opacity < 230);
    control._windowsForItem = () => [];
    control.syncItem(item);
    await sleep(40);
    const rollCut = {faded, opacity: item._taskbarIconClickTarget.opacity};
    control._windowsForItem = () => [{marked: true}];
    control.syncItem(item);
    settings.set_string("app-attention-animation", "none");
    await sleep(300);
    const none = !await plays(item, entry => moved(entry._taskbarIconClickTarget));

    // The style draws the mark; its border shows below the running spark, which
    // takes its color.
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
        "appButtons-buttons-attention": {
            background: {source: "custom", color: "rgb(10,200,30)"},
            border: {source: "custom", color: "rgb(200,10,10)", width: 2},
            options: {"window-attention-spark-enabled": true},
        },
        "appPopups-items-attention": {
            background: {source: "custom", color: "rgb(30,40,220)"},
            options: {"folder-item-attention-animation": "spin", "folder-item-attention-spark-enabled": true},
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        attention: "user:att/appButtons-buttons-attention",
        folderItemAttention: "user:att/appPopups-items-attention",
    }));
    await sleep(400);
    control.syncItem(item);
    const lapped = await plays(item, entry => control._states.get(entry)?.lapping &&
        entry._taskbarAttentionBorder.visible);
    const mark = item._taskbarAttentionMark;
    const markStyle = mark.get_style() ?? "";
    const app = {
        mark: mark.visible && markStyle.includes("10, 200, 30") && markStyle.includes("200, 10, 10"),
        spark: lapped && JSON.stringify(item._taskbarAttentionBorder._color) === "[200,10,10]",
    };

    // A folder popup member plays the animation of the folder items.
    const folderModel = taskbar.getAppFolderModel();
    const id = folderModel.createFolder(apps[0], apps[1]);
    await sleep(800);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(500);
    // A member in front shows no mark.
    const member = taskbar._appFolderPopupController._surface.members.map(entry => entry.item)
        .find(entry => !entry._taskbarFocused);
    member._taskbarIconStyleRunning = true;
    control.syncItem(member);
    const memberStyle = member._taskbarAttentionMark.get_style() ?? "";
    const folder = {
        spin: await plays(member, entry => Math.abs(entry._taskbarIconClickTarget.rotation_angle_z) > 0.5),
        spark: await plays(member, entry => control._states.get(entry)?.lapping),
        mark: member._taskbarAttentionMark.visible && memberStyle.includes("30, 40, 220"),
    };
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(300);
    folderModel.removeFolder(id);

    const {AttentionActorAnimation} = await import(
        `file://${Main.extensionManager.lookup("simple-taskbar@sultech").path}/src/taskbar/attentionAnimation.js`);
    const card = new St.Widget({width: 80, height: 60});
    Main.uiGroup.add_child(card);
    settings.set_string("alt-tab-attention-animation", "jelly");
    const player = new AttentionActorAnimation(settings, card, "alt-tab-attention-animation");
    player.sync(true);
    const cardPlays = await plays(card, moved);
    player.sync(false);
    const cardRests = !moved(card);
    card.destroy();

    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    for (const key of ["style-assignments", "style-library", "window-attention-action", "app-attention-animation",
        "alt-tab-attention-animation", "window-attention-repeat-count", "window-attention-repeat-interval"])
        settings.reset(key);
    await sleep(300);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({still, rollCut, none, app, folder, cardPlays, cardRests});
    return result === JSON.stringify({still: [], rollCut: {faded: true, opacity: 255}, none: true,
        app: {mark: true, spark: true}, folder: {spin: true, spark: true, mark: true}, cardPlays: true,
        cardRests: true}) || result;
};
