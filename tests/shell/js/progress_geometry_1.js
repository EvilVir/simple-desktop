// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Puts a progress bar on a taskbar launcher and on a member of an open
// folder popup, with the bars hidden. global.progressBoxes() gives the
// icon and the track of each, in screen pixels.
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    settings.set_boolean("show-progress-bars", false);
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    global.progressFolder = model.createFolder(apps[1], apps[2]);
    await sleep(800);
    for (const app of apps.slice(0, 2)) {
        ext._overlayModel._handleLauncherUpdate("progress-test", new GLib.Variant("(sa{sv})", [
            `application://${app}`,
            {"progress": new GLib.Variant("d", 0.5), "progress-visible": new GLib.Variant("b", true)},
        ]));
    }
    const find = (actor, matches) => matches(actor) ? actor :
        actor.get_children().map(child => find(child, matches)).find(Boolean);
    const folder = find(global.stage, actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
    taskbar.toggleAppFolderPopup(folder, folder);
    await sleep(500);
    const member = taskbar._appFolderPopupController._surface?.members
        .map(entry => entry.item).find(item => item._taskbarApp.get_id() === apps[1]);
    const launcher = taskbar.getOrderedApplicationItems().find(item => item._taskbarApp?.get_id() === apps[0]);
    global.progressItems = [launcher, member];
    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(value => Math.round(value));
    };
    global.progressBoxes = () => global.progressItems
        .map(item => [...box(item._taskbarIconContainer), ...box(item._taskbarProgressBarTrack)].join(" ")).join(" ");
    return Boolean(launcher && member) || `launcher ${Boolean(launcher)}, member ${Boolean(member)}`;
};
