// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the bar draws the text and icons of a set alike whatever set and colour scheme came before, and the font of its text style on the clock
// Sets up global.testSetOrder. references() applies each built-in set from
// a fresh state under its own colour scheme and keeps the colour of every
// text and icon of the bar. step(n) goes on to the next set of a circuit
// that passes every ordered pair of the four sets once: it switches the
// colour scheme to the next set's while the set before is in use, applies
// the next set and returns true when the bar draws as in its reference, or
// what differs. clockFont(touched) gives the bar (or its Window touching
// state) a text style with a font size and weight and returns true when
// the Windows clock draws them. finish() puts everything back.
async () => {
    const {GLib, Gio, Meta, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = () => extension.stateObj._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const saved = {hotCorners: desktop.get_boolean("enable-hot-corners"), scheme: desktop.get_string("color-scheme")};
    desktop.set_boolean("enable-hot-corners", false);
    Main.overview.hide();

    const SET_KEYS = ["style-assignments", "style-library", "panel-theme-follow-system", "panel-theme",
        "dock-panel-theme-follow-system", "dock-panel-theme"];
    const SCHEMES = {originalDark: "prefer-dark", originalLight: "prefer-light", darkAcrylic: "prefer-dark",
        lightAcrylic: "prefer-light"};
    // Every ordered pair of the sets once: 0>1>2>3>0>2>1>3>1>0>3>2>0.
    const IDS = Object.keys(SCHEMES);
    const CIRCUIT = [0, 1, 2, 3, 0, 2, 1, 3, 1, 0, 3, 2, 0].map(index => IDS[index]);

    const scheme = async value => {
        desktop.set_string("color-scheme", value);
        await sleep(1200);
    };
    const apply = async id => {
        const ref = styles.builtinSetRef(id);
        styles.applySet(settings(), ref, styles.librarySet(styles.parseLibrary(settings().get_string("style-library")), ref));
        await sleep(1500);
    };
    const reset = async () => {
        for (const key of SET_KEYS)
            settings().reset(key);
        await sleep(800);
    };
    // The colour of every shown text and icon of the bar, by its place in
    // the tree, so the clock counts while its time changes.
    const read = () => {
        const colours = {};
        const walk = (actor, path) => {
            if (!actor.visible)
                return;
            if (actor instanceof St.Label || actor instanceof St.Icon) {
                const color = actor.get_theme_node().get_foreground_color();
                colours[path] = [color.red, color.green, color.blue, color.alpha].join(",");
            }
            actor.get_children().forEach((child, index) => walk(child, `${path}/${child.constructor.name}${index}`));
        };
        walk(Main.panel, "panel");
        return colours;
    };
    const references = {};
    let at = 0;

    global.testSetOrder = {
        async references() {
            for (const id of IDS) {
                // Reset before the scheme changes, so no stylesheet of a
                // set is loaded while the theme is loaded again.
                await reset();
                await scheme(SCHEMES[id]);
                await apply(id);
                references[id] = read();
            }
            const clock = Main.panel.statusArea.dateMenu._clockDisplay;
            return Object.values(references).every(colours => Object.keys(colours).length > 3) &&
                clock.visible || JSON.stringify(references);
        },
        async step() {
            const from = CIRCUIT[at];
            const to = CIRCUIT[++at];
            await scheme(SCHEMES[to]);
            await apply(to);
            const drawn = read();
            const wanted = references[to];
            const differs = Object.keys(wanted).filter(path => path in drawn && drawn[path] !== wanted[path])
                .map(path => `${path}: ${drawn[path]}, fresh ${wanted[path]}`);
            const shared = Object.keys(wanted).filter(path => path in drawn).length;
            return (!differs.length && shared > 3) || `${from} then ${to}: ${differs.join("; ") || `${shared} shared`}`;
        },
        // Fix list F25: the markup of the Windows clock set its own size and
        // weight over those of the text style.
        async clockFont(touched) {
            await reset();
            const id = touched ? "taskbar-bar-touched" : "taskbar-bar-normal";
            // Small enough for the stacked Windows clock, which uses markup.
            const font = {family: null, size: 8, weight: 700, italic: false};
            const set = styles.normalizeSet({name: "Font", partsRevision: styles.SET_PARTS_REVISION,
                styles: {[id]: {text: {source: "custom", color: "rgb(255,255,255)", transparency: 0}, font}}});
            settings().set_string("style-library", JSON.stringify({version: 2, sets: {font: set}}));
            settings().set_value("style-assignments",
                new GLib.Variant("a{ss}", styles.setAssignments("user:font", set)));
            // A maximized window touches the bar.
            const window = global.display.get_tab_list(0, null)[0];
            if (touched)
                window.maximize(Meta.MaximizeFlags.BOTH);
            await sleep(1200);
            const label = Main.panel.statusArea.dateMenu._clockDisplay;
            // The font the clock is drawn in, markup included.
            const run = label.clutter_text.get_layout().get_iter().get_run_readonly();
            const drawn = run.item.analysis.font.describe_with_absolute_size();
            const node = label.get_theme_node().get_font();
            const forced = [drawn.get_weight(), Math.round(drawn.get_size() / 1024 * 72 / 96 * 10) / 10];
            const touching = Main.panel.has_style_class_name("simple-taskbar-window-touched");
            if (touched)
                window.unmaximize(Meta.MaximizeFlags.BOTH);
            await reset();
            // St gives the size of the stylesheet in pixels: 8 pt is 10.67 px.
            const size = node.get_size() / 1024 * (node.get_size_is_absolute() ? 72 / 96 : 1);
            return (label.clutter_text.use_markup && forced[0] === 700 && Math.abs(forced[1] - 8) < 0.2 &&
                touching === touched && Math.abs(size - 8) < 0.1 && node.get_weight() === 700) ||
                JSON.stringify({markup: label.clutter_text.use_markup, forced, touching, size,
                    weight: node.get_weight()});
        },
        async finish() {
            await reset();
            desktop.set_string("color-scheme", saved.scheme);
            desktop.set_boolean("enable-hot-corners", saved.hotCorners);
            delete global.testSetOrder;
            await sleep(800);
            return true;
        },
    };
    return true;
};
