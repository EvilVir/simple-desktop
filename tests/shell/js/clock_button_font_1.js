// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the text of a style of the other buttons reaches the clock:
// the first time it is set, after the clock is restyled, a size alone keeps
// the bold of the theme, and the Windows clock leaves the size to the style
async () => {
    const {GLib, Pango} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const clockStyle = settings.get_string("clock-style");
    const clock = Main.panel.statusArea.dateMenu._clockDisplay;
    const text = clock.clutter_text;
    // The font of the layout: ClutterText.get_font_description frees the
    // font it returns from GJS.
    const font = () => text.get_layout().get_font_description();
    const points = () => font().get_size_is_absolute() ? null : font().get_size() / Pango.SCALE;
    const attributes = () => text.get_layout().get_attributes()?.to_string() ?? "";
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
        await sleep(600);
    };
    const failures = [];
    const expect = (ok, message) => {
        if (!ok)
            failures.push(message);
    };
    try {
        settings.set_string("clock-style", "gnome");
        await sleep(600);
        const themeWeight = font().get_weight();

        await apply({font: {size: 20}});
        expect(points() === 20, `first size ${font().to_string()}`);
        expect(font().get_weight() === themeWeight, `size alone weight ${font().get_weight()} theme ${themeWeight}`);
        clock.add_style_class_name("simple-taskbar-test-restyle");
        await sleep(300);
        expect(points() === 20, `restyled size ${font().to_string()}`);
        clock.remove_style_class_name("simple-taskbar-test-restyle");
        await sleep(300);

        await apply({font: {weight: 300}});
        expect(font().get_weight() === 300 && points() !== 20, `weight ${font().to_string()}`);
        await reset();

        await apply({text: {source: "custom", color: "rgb(255,0,0)"}});
        expect(attributes().includes("foreground #ffff00000000"), `first colour ${attributes()}`);
        await reset();

        settings.set_string("clock-style", "windows");
        await sleep(600);
        expect(attributes().includes(" size "), `windows size markup ${attributes()}`);
        await apply({font: {size: 20}});
        expect(points() === 20 && !attributes().includes(" size ") && attributes().includes(" weight "),
            `windows ${font().to_string()} ${attributes()}`);
    } finally {
        settings.set_string("clock-style", clockStyle);
        await reset();
    }
    return failures.length ? failures.join("; ") : true;
};
