// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Set up the check that the clock text of the bar reads on the bar in every
// mode card under every built-in set (N34)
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
    const OPPOSITE = {
        darkAcrylic: "lightAcrylic",
        lightAcrylic: "darkAcrylic",
        originalDark: "originalLight",
        originalLight: "originalDark",
    };
    const apply = async id => {
        const ref = styles.builtinSetRef(id);
        styles.applySet(settings(), ref, styles.librarySet(styles.parseLibrary(settings().get_string("style-library")), ref));
        await sleep(1200);
    };
    // The mode a card chooses, as panelModeGroup.js:applyMode does: the
    // Dock card is the GNOME panel with the Dock.
    const current = () => settings().get_boolean("dock-mode") && !settings().get_boolean("macos-dock-theme-enabled")
        ? "dock" : settings().get_string("active-panel-mode");
    const mode = async name => {
        if (current() === name)
            return;
        if (name === "dock") {
            modes.setPanelMode(settings(), "default-panel");
            settings().set_boolean("dock-mode", true);
            modes.initializeDockAxisProfiles(settings());
        } else {
            modes.setPanelMode(settings(), name);
            if (name !== "macos-dock")
                settings().set_boolean("dock-mode", false);
        }
        await sleep(2200);
    };
    // Every setting at its default, as after a fresh install: no set, no
    // stored profile of any mode.
    const fresh = async () => {
        await mode("taskbar");
        // One key at a time: GSettings takes at most 255 keys in one change.
        const target = settings();
        for (const key of target.settings_schema.list_keys()) {
            if (target.get_user_value(key))
                target.reset(key);
        }
        await sleep(2500);
    };
    const state = global.testBarTheme = {};
    // Goes to the mode with the set in use, from a fresh profile, or from a
    // profile of the mode stored under the set of the opposite theme.
    state.prepare = async (id, name, path) => {
        await fresh();
        if (path === "opposite") {
            await apply(OPPOSITE[id]);
            await mode(name);
            await mode(name === "taskbar" ? "dock" : "taskbar");
        }
        await apply(id);
        await mode(name);
        Main.overview.hide();
        await sleep(800);
        return true;
    };
    // The clock button: mostly bar, with the clock text inside.
    state.clock = () => {
        const button = Main.panel.statusArea.dateMenu;
        if (!button?._clockDisplay?.mapped || button._clockDisplay.width < 4)
            return "none";
        const [x, y] = button.get_transformed_position();
        const [width, height] = button.get_transformed_size();
        return [x, y, width, height].map(Math.round).join(" ");
    };
    // The set in use reads as unchanged after the switches: the library
    // stores no changes for it (styles.js:builtinSetChanges), so the editor
    // shows no Restore button and no changed mark (N37).
    state.unchanged = async id => {
        await sleep(1500);
        const raw = settings().get_string("style-library");
        const sets = raw ? JSON.parse(raw).sets ?? {} : {};
        const changed = Object.entries(sets).filter(([ref, set]) => ref.includes(id) && set);
        return changed.length === 0 || JSON.stringify(changed).slice(0, 400);
    };
    // The stored settings, not those the styles override.
    const raw = key => {
        const stored = extension.stateObj.getSettings();
        return stored.get_value(key).deepUnpack();
    };
    // Each mode keeps its own panel height and button padding under a set
    // in use as it does without one: only the theme of the set comes back
    // after a switch, not the settings the set captured.
    state.heights = async id => {
        await fresh();
        if (id)
            await apply(id);
        settings().set_boolean("panel-height-follow-icon-size", false);
        settings().set_int("panel-height", 45);
        settings().set_int("panel-button-padding", 6);
        await sleep(1500);
        const read = () => `${raw("panel-height")} ${raw("panel-button-padding")}`;
        const seen = [read()];
        for (const name of ["default-panel", "taskbar", "default-panel", "taskbar"]) {
            await mode(name);
            seen.push(read());
        }
        return seen.join(" / ");
    };
    // A theme picked by hand on the bar of the set in use (an option of its
    // bar style, as the Theme row writes it) survives a switch and back.
    state.handTheme = async () => {
        await fresh();
        await apply("originalDark");
        const ref = styles.builtinSetRef("originalDark");
        const library = styles.parseLibrary(settings().get_string("style-library"));
        const set = styles.librarySet(library, ref);
        const bar = set.styles["taskbar-bar-normal"] ?? {name: ""};
        const picked = {...set, styles: {...set.styles, "taskbar-bar-normal": {...bar,
            options: {...bar.options ?? {}, "panel-theme": "light", "panel-theme-follow-system": false}}}};
        const next = styles.putSet(library, ref, picked);
        settings().set_string("style-library", styles.serializeLibrary(next));
        settings().set_value("style-assignments",
            new GLib.Variant("a{ss}", styles.setAssignments(ref, styles.librarySet(next, ref))));
        await sleep(1200);
        await mode("default-panel");
        await mode("taskbar");
        Main.overview.hide();
        await sleep(800);
        return true;
    };
    // A position change with axis profiles on keeps the theme of the set
    // in use: the vertical profile was saved under Original Light.
    state.axis = async () => {
        await fresh();
        await apply("originalLight");
        modes.setPanelAxisProfilesEnabled(settings(), "taskbar", true);
        const position = async where => {
            modes.setPanelPosition(settings(), where);
            await sleep(2200);
        };
        await position("left");
        await position("bottom");
        await apply("originalDark");
        // The Dock keys live in the Dock schema of the settings in use.
        const themes = () => `${raw("panel-theme")} ${settings().get_string("dock-panel-theme")}`;
        await position("left");
        const left = themes();
        await position("bottom");
        return `${left} / ${themes()}`;
    };
    state.finish = async () => {
        await fresh();
        return true;
    };
    Main.overview.hide();
    return true;
};
