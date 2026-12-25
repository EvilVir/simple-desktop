// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a background or border of a style of the other buttons moves
// neither the clock nor the System menu, and that nothing stays moved when
// the style goes: the styled rule keeps the theme gaps along the bar
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const clock = Main.panel.statusArea.dateMenu._clockDisplay;
    const system = Main.panel.statusArea.quickSettings;
    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(Math.round).join(",");
    };
    const where = () => `clock ${box(clock)} system ${box(system)}`;
    const apply = async style => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {ob: {name: "OB", styles: {
            "otherButtons-buttons-normal": style,
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            menuButtonRest: "user:ob/otherButtons-buttons-normal",
            plainButtonRest: "user:ob/otherButtons-buttons-normal",
        }));
        await sleep(1000);
    };
    const reset = async () => {
        settings.reset("style-library");
        settings.reset("style-assignments");
        await sleep(800);
    };
    const failures = [];
    try {
        await reset();
        const plain = where();
        for (const [name, style] of [
            ["background", {background: {source: "custom", color: "rgb(17,34,51)", transparency: 0}}],
            ["border", {border: {source: "custom", color: "rgb(68,85,102)", width: 2, transparency: 0}}],
            ["background off", {background: {source: "custom", color: "rgb(17,34,51)", transparency: 100}}],
        ]) {
            await apply(style);
            const styled = where();
            if (styled !== plain)
                failures.push(`${name}: ${styled} instead of ${plain}`);
            await reset();
            const after = where();
            if (after !== plain)
                failures.push(`after ${name}: ${after} instead of ${plain}`);
        }
    } finally {
        await reset();
    }
    return failures.length ? failures.join("; ") : true;
};
