// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the border and hover background of the Show desktop button
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-normal": {border: {source: "custom", color: "rgb(255,0,0)", width: 3,
            transparency: 0}, shadow: {size: 3, spread: 5}},
        "otherButtons-showDesktop-hover": {background: {source: "custom", color: "rgb(0,0,255)",
            transparency: 0}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        showDesktop: "user:sd/otherButtons-showDesktop-normal",
        showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
        showDesktopHover: "user:sd/otherButtons-showDesktop-hover",
    }));
    await sleep(500);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const button = find(Main.layoutManager.uiGroup);
    const styles = actor => [actor.get_style?.() ?? "", ...actor.get_children().flatMap(styles)].join(" ");
    const rest = button ? styles(button) : "";
    const shadow = button?.get_effect("simple-taskbar-style-effects");
    const shape = ext._showDesktopButtonController._elementLayer;
    const shaped = shadow?._box(button).node === shape;
    button?.set_hover(true);
    await sleep(300);
    const hover = button ? styles(button) : "";
    button?.set_hover(false);
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    // No backslashes: the D-Bus call parses the script as text.
    const has = (text, rgb) => text.includes(rgb.join(", ")) || text.includes(rgb.join(","));
    const red = has(rest, [255, 0, 0]);
    const line = red && /border-(left|right|top|bottom)-width: 3px/.test(rest);
    const lineCorner = red && /background-color: rgba?.255/.test(rest);
    const blue = has(hover, [0, 0, 255]) && !has(rest, [0, 0, 255]);
    return (Boolean(button) && (line || lineCorner) && blue && shaped) || JSON.stringify({found: Boolean(button), rest, hover, shaped});
};
