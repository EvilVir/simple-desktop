// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that an even padding of 3 moves nothing, that each side of a padding
// of the other buttons moves only its own side of the content (the System
// menu, Top and Bottom too), that a button without a menu takes its Pressed
// padding, and that a Show desktop state with only a padding (the rest
// inherited) takes it while Normal has no style
async () => {
    const {GLib, St} = imports.gi;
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
    const apply = async (styles, assignments) => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {p: {name: "P", styles}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", assignments));
        await sleep(1000);
    };
    const reset = async () => {
        settings.reset("style-library");
        settings.reset("style-assignments");
        await sleep(600);
    };
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const failures = [];
    let plain = null;
    try {
        // An even padding of 3, the padding of an unstyled button, moves
        // nothing: the Activities dots ignore CSS padding.
        await reset();
        const activities = Main.panel.statusArea.activities;
        const unstyled = activities.width;
        await apply({"otherButtons-buttons-normal": {padding: {top: 0, right: 3, bottom: 0, left: 3}}},
            {menuButtonRest: "user:p/otherButtons-buttons-normal", plainButtonRest: "user:p/otherButtons-buttons-normal"});
        if (Math.round(activities.width) !== Math.round(unstyled))
            failures.push(`Activities ${Math.round(activities.width)} px at padding 3 instead of ${Math.round(unstyled)}`);
        await reset();

        // The gaps from the System menu to its content (top, right, bottom,
        // left) grow by what the style sets beyond the unstyled 0, 3, 0, 3.
        const system = Main.panel.statusArea.quickSettings;
        const gaps = () => {
            const child = system.get_first_child();
            const box = child.get_allocation_box();
            const content = child.get_theme_node().get_content_box(box);
            return [box.y1 + content.y1, system.width - (box.x1 + content.x2),
                system.height - (box.y1 + content.y2), box.x1 + content.x1].map(Math.round);
        };
        const start = gaps();
        await apply({"otherButtons-buttons-normal": {padding: {top: 10, right: 12, bottom: 0, left: 2}}},
            {menuButtonRest: "user:p/otherButtons-buttons-normal", plainButtonRest: "user:p/otherButtons-buttons-normal"});
        const grown = gaps().map((gap, side) => gap - start[side]);
        if (grown.join() !== "10,9,0,-1")
            failures.push(`System menu content gaps ${gaps()} from ${start}, grown ${grown} instead of 10,9,0,-1`);
        await reset();

        plain = new St.Button({style_class: "panel-button", label: "Plain"});
        Main.panel._rightBox.insert_child_at_index(plain, 0);
        await apply({"otherButtons-buttons-pressed": {padding: {top: 0, right: 4, bottom: 0, left: 9}}},
            {plainButtonPressed: "user:p/otherButtons-buttons-pressed", menuButtonPressed: "user:p/otherButtons-buttons-pressed"});
        Object.defineProperty(plain, "pressed", {get: () => true, configurable: true});
        plain.notify("pressed");
        await sleep(500);
        const label = plain.get_first_child().get_allocation_box();
        const left = Math.round(label.x1);
        const right = Math.round(plain.width - label.x2);
        if (left !== 9 || right !== 4)
            failures.push(`pressed plain button label at ${left}..${right} instead of 9..4`);
        plain.destroy();
        plain = null;
        await reset();

        const desktop = find(Main.layoutManager.uiGroup);
        const restWidth = desktop.width;
        // As the editor stores it: every other field inherited from Normal.
        await apply({"otherButtons-showDesktop-hover": {padding: {top: 0, right: 6, bottom: 0, left: 6},
            inherit: ["background", "blur", "border", "text", "font", "textAlign", "radius", "margin", "iconSize",
                "shadow", "glow", "iconShadow", "textShadow", "highlightEffect"]}},
            {showDesktopHover: "user:p/otherButtons-showDesktop-hover"});
        desktop.hover = true;
        await sleep(500);
        if (Math.round(desktop.width - restWidth) !== 12)
            failures.push(`hovered Show desktop button ${Math.round(desktop.width)} px instead of ${Math.round(restWidth) + 12}`);
        desktop.hover = false;
    } finally {
        plain?.destroy();
        await reset();
        settings.set_boolean("show-desktop-button-visible", visible);
        settings.set_boolean("panel-autohide-enabled", autohide);
    }
    return failures.length ? failures.join("; ") : true;
};
