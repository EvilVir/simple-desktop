// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a style of the other buttons leaves the Show desktop button,
// which has a part of its own, to the theme look, at rest and hovered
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
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const styles = actor => [actor.get_style?.() ?? "", ...actor.get_children().flatMap(styles)].join(" ");
    const has = (text, rgb) => text.includes(rgb.join(", ")) || text.includes(rgb.join(","));
    // Colours no theme draws, so each shows where it is drawn.
    const FILL = [17, 34, 51], LINE = [68, 85, 102], SECOND = [170, 187, 204], HOVER = [119, 136, 153], OWN = [221, 17, 34];
    const rgb = colour => `rgb(${colour.join(",")})`;
    const buttons = {
        "otherButtons-buttons-normal": {
            background: {source: "custom", color: rgb(FILL), transparency: 0,
                gradient: {enabled: true, source: "custom", color: rgb(SECOND), angle: 180, midpoint: 50}},
            border: {source: "custom", color: rgb(LINE), width: 2, transparency: 0},
            glow: {size: 4, spread: 4},
        },
        "otherButtons-buttons-hover": {background: {source: "custom", color: rgb(HOVER), transparency: 0}},
    };
    const assignments = {
        menuButtonRest: "user:ob/otherButtons-buttons-normal",
        plainButtonRest: "user:ob/otherButtons-buttons-normal",
        menuButtonHover: "user:ob/otherButtons-buttons-hover",
        plainButtonHover: "user:ob/otherButtons-buttons-hover",
    };
    const apply = async (styles, extra = {}) => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {ob: {name: "OB", styles}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {...assignments, ...extra}));
        await sleep(500);
    };
    await apply(buttons);
    const button = find(Main.layoutManager.uiGroup);
    const look = () => ({style: button ? styles(button) : "", effects: Boolean(button?.get_effect("simple-taskbar-style-effects"))});
    const rest = look();
    button?.set_hover(true);
    await sleep(300);
    const hover = look();
    button?.set_hover(false);
    await sleep(300);
    // Its own part still draws: a Normal style of the Show desktop button.
    await apply({...buttons, "otherButtons-showDesktop-normal": {background: {source: "custom", color: rgb(OWN), transparency: 0}}},
        {showDesktop: "user:ob/otherButtons-showDesktop-normal", showDesktopRest: "user:ob/otherButtons-showDesktop-normal"});
    const own = look();
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    const failures = [];
    if (!button)
        failures.push("no Show desktop button");
    for (const [name, colour] of [["background", FILL], ["border", LINE], ["gradient", SECOND]]) {
        if (has(rest.style, colour))
            failures.push(`the Buttons Normal ${name} paints the Show desktop button`);
    }
    if (rest.effects)
        failures.push("the Buttons Normal glow paints the Show desktop button");
    if (has(hover.style, HOVER))
        failures.push("the Buttons Hover background paints the hovered Show desktop button");
    if (!has(own.style, OWN))
        failures.push("the own Normal style of the Show desktop button is not drawn");
    return failures.length === 0 || JSON.stringify({failures, rest, hover, own: own.style});
};
