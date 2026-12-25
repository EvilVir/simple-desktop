// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that switching the Background or the Border of the Show desktop
// button on moves neither the button nor the clock beside it: the styled
// button keeps the room of the theme line and the gap of the stylesheet
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    const visible = settings.get_boolean("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const clock = Main.panel.statusArea.dateMenu._clockDisplay;
    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(Math.round).join(",");
    };
    const where = () => `button ${box(find(Main.layoutManager.uiGroup))} clock ${box(clock)}`;
    const apply = async style => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
            "otherButtons-showDesktop-normal": style,
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            showDesktop: "user:sd/otherButtons-showDesktop-normal",
            showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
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
            ["border", {border: {source: "custom", color: "rgb(68,85,102)", width: 1, transparency: 0}}],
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
        settings.set_boolean("show-desktop-button-visible", visible);
        settings.set_boolean("panel-autohide-enabled", autohide);
    }
    return failures.length ? failures.join("; ") : true;
};
