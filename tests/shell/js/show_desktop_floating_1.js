// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Show desktop button follows the corner of a padded floating bar
// A radius of its own rounds its other corners, and all four on a full-width bar.
async () => {
    const {GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    settings.set_boolean("taskbar-floating", true);
    const fill = {source: "custom", color: "rgb(200,200,200)", transparency: 0};
    const use = radius => settings.set_string("style-library", JSON.stringify({version: 2, sets: {pad: {name: "Pad", styles: {
        "taskbar-bar-normal": {radius: 12, padding: {top: 4, right: 0, bottom: 4, left: 0}},
        "otherButtons-showDesktop-normal": {background: fill, radius, options: {"show-desktop-button-width": 12}},
    }}}}));
    use(null);
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        taskbar: "user:pad/taskbar-bar-normal",
        showDesktop: "user:pad/otherButtons-showDesktop-normal",
        showDesktopRest: "user:pad/otherButtons-showDesktop-normal",
    }));
    await sleep(1000);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const button = find(Main.layoutManager.uiGroup);
    const findLayer = () => button.get_child()?.get_children().find(child => !child.style_class) ?? null;
    const corners = () => {
        const node = findLayer()?.get_theme_node();
        return node ? [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT]
            .map(corner => node.get_border_radius(corner)) : null;
    };
    const until = async wanted => {
        for (let i = 0; i < 40 && JSON.stringify(corners()) !== wanted; i++)
            await sleep(50);
        return JSON.stringify(corners());
    };
    const drawn = corners();
    const full = findLayer()?.height === button.get_allocation_box().get_height();
    use(3);
    const own = await until("[3,8,8,3]");
    settings.set_boolean("taskbar-floating", false);
    const fullWidth = await until("[3,3,3,3]");
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("taskbar-floating");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return (JSON.stringify(drawn) === "[0,8,8,0]" && full && own === "[3,8,8,3]" && fullWidth === "[3,3,3,3]") ||
        JSON.stringify({drawn, full, own, fullWidth});
};
