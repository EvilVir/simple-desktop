// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Set up the check that a surface effect as the only change of a state draws
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, modes] = await Promise.all(["src/shared/styles.js", "src/shared/panelModeProfiles.js"]
        .map(path => import(extension.dir.get_child(path).get_uri())));
    const settings = () => extension.stateObj._settings;
    const find = (actor, matches) => {
        if (matches(actor))
            return actor;
        for (const child of actor.get_children()) {
            const found = find(child, matches);
            if (found)
                return found;
        }
        return null;
    };
    const shown = actor => actor?.mapped && actor.width > 4 && actor.height > 4 ? actor : null;
    const dockBar = () => extension.stateObj._dockPanelManager?._panels?.[0]?.actor ?? null;
    const appButton = root => root && find(root, actor =>
        Boolean(shown(actor)) && actor.has_style_class_name?.("simple-taskbar-app-item"));
    // The style of each part and the actor that draws it, in the mode shown.
    const PARTS = {
        buttons: ["otherButtons-buttons-normal", () => shown(Main.panel.statusArea.dateMenu)],
        appButtons: ["appButtons-buttons-normal", () => shown(appButton(dockBar()) ?? appButton(Main.panel))],
        bar: [null, () => shown(dockBar()) ?? Main.panel],
    };
    const state = global.testEffectAlone = {};
    state.mode = async mode => {
        modes.setPanelMode(settings(), mode);
        await sleep(2500);
        settings().set_boolean("dock-dodge-windows-enabled", false);
        await sleep(1000);
        return true;
    };
    state.rect = part => {
        const actor = PARTS[part][1]();
        if (!actor)
            return "none";
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(Math.round).join(" ");
    };
    // The style of the part with only a surface effect, in a set of its
    // own made the way the style editor makes one.
    state.apply = async part => {
        const id = PARTS[part][0] ?? (dockBar() ? "dock-bar-normal" : "taskbar-bar-normal");
        const set = styles.normalizeSet({name: "Effect alone", partsRevision: styles.SET_PARTS_REVISION,
            styles: {[id]: {highlightEffect: {id: "iridescent", options: {}}}}});
        settings().set_string("style-library", JSON.stringify({version: 2, sets: {alone: set}}));
        settings().set_value("style-assignments",
            new GLib.Variant("a{ss}", styles.setAssignments("user:alone", set)));
        await sleep(1500);
        return true;
    };
    state.reset = async () => {
        settings().reset("style-library");
        settings().reset("style-assignments");
        await sleep(1200);
        return true;
    };
    state.finish = async () => {
        await state.reset();
        modes.setPanelMode(settings(), "taskbar");
        await sleep(2000);
        for (const key of ["dock-dodge-windows-enabled"])
            settings().reset(key);
        return true;
    };
    Main.overview.hide();
    return true;
};
