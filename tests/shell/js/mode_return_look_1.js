// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Set up the check that the Windows 10 card and the way back to Taskbar
// leave the bar and the set in use as they were (N38)
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, history] = await Promise.all(["src/shared/styles.js", "src/shared/builtinSetHistory.js"]
        .map(path => import(extension.dir.get_child(path).get_uri())));
    const settings = () => extension.stateObj._settings;
    const state = global.testModeReturn = {};
    // The set as the library holds it and the styles in use: the library
    // text itself may be written again in another form.
    const stored = () => [
        styles.librarySet(styles.parseLibrary(settings().get_string("style-library")), state.ref),
        settings().get_value("style-assignments").deepUnpack(),
    ];
    // The built-in set of that id, or a removed one as a set of the user.
    const refOf = id => {
        const retired = history.readShippedJson("retiredBuiltinSets.json").sets[id];
        if (!retired)
            return styles.builtinSetRef(id);
        const {library, ref} = styles.addSet(styles.parseLibrary(settings().get_string("style-library")), retired);
        settings().set_string("style-library", styles.serializeLibrary(library));
        return ref;
    };
    // Applies the set as Apply does and keeps what it stored.
    state.apply = async id => {
        const ref = state.ref = refOf(id);
        styles.applySet(settings(), ref, styles.librarySet(styles.parseLibrary(settings().get_string("style-library")), ref));
        await sleep(1500);
        Main.overview.hide();
        await sleep(800);
        state.before = stored();
        return true;
    };
    // The bar and its clock button, each as x y width height.
    state.rects = () => {
        const rect = actor => {
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            return [x, y, width, height].map(Math.round).join(" ");
        };
        return `${rect(Main.panel)} ${rect(Main.panel.statusArea.dateMenu)}`;
    };
    state.unchanged = () => styles.sameValue(stored(), state.before) ||
        `The set in use or its styles changed: ${JSON.stringify(state.before)} then ${JSON.stringify(stored())}`;
    // Whether the mode is in use without the Overview, and every application
    // icon of the bar is measured, enlarged (Normalize icon sizes) and drawn
    // from an image of its size.
    state.drawn = mode => {
        if (settings().get_string("active-panel-mode") !== mode)
            return "Another mode is in use";
        if (Main.overview.visible || Main.overview.animationInProgress)
            return "The Overview shows";
        const taskbar = extension.stateObj._core?.taskbarController;
        const waiting = (taskbar?.getOrderedApplicationItems() ?? []).filter(item => {
            const icon = item._taskbarIcon;
            const normalized = taskbar._iconNormalization._icons.get(item);
            return icon?.get_first_child()?.content?.get_preferred_size()[1] !== icon?.icon_size ||
                normalized?._enabled && (!normalized._seen.size || normalized.scale !== 1 && !icon.child_transform_set);
        });
        return waiting.length === 0 || `Not drawn: ${waiting.map(item => item._taskbarApp?.get_id())}`;
    };
    state.finish = async () => {
        Main.overview.hide();
        return true;
    };
    return true;
}
