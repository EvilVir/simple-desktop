// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a fully transparent text of a style of the other buttons hides
// the clock text at rest, hovered and open: Pango reads a foreground alpha
// of 0 as unset and draws the text opaque
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const dateMenu = Main.panel.statusArea.dateMenu;
    const text = dateMenu._clockDisplay.clutter_text;
    const attributes = () => text.get_layout().get_attributes()?.to_string() ?? "";
    // The foreground alpha the clock text is drawn with, or null when the
    // text has none (opaque).
    const alpha = () => {
        const words = attributes().split(" ");
        const at = words.lastIndexOf("foreground-alpha");
        return at < 0 ? null : Number(words[at + 1]);
    };
    const places = ["menuButtonRest", "menuButtonHover", "menuButtonPressed",
        "menuButtonOpenRest", "menuButtonOpenHover", "menuButtonOpenPressed"];
    const apply = async text => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {ob: {name: "OB", styles: {
            "otherButtons-buttons-normal": {text},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}",
            Object.fromEntries(places.map(place => [place, "user:ob/otherButtons-buttons-normal"]))));
        await sleep(1000);
    };
    const failures = [];
    const check = state => {
        const value = alpha();
        if (value === null || value > 1)
            failures.push(`${state} alpha ${value}: ${attributes()}`);
    };
    try {
        for (const text of [
            {source: "custom", color: "rgb(255,0,0)", transparency: 100},
            {source: "theme", transparency: 100},
        ]) {
            await apply(text);
            check(`${text.source} rest`);
            dateMenu.add_style_pseudo_class("hover");
            await sleep(300);
            check(`${text.source} hover`);
            dateMenu.remove_style_pseudo_class("hover");
            dateMenu.menu.open(false);
            await sleep(500);
            check(`${text.source} open`);
            dateMenu.menu.close(false);
            await sleep(300);
        }
    } finally {
        dateMenu.menu.close(false);
        settings.reset("style-library");
        settings.reset("style-assignments");
        await sleep(600);
    }
    return failures.length ? failures.join("; ") : true;
};
