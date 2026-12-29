// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Windows XP switch changes the look of the built menus
// Each step reads the menus right after the switch, before an idle or a
// rebuild could renew them.
async ext => {
    const {GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = ext._settings;
    settings.set_boolean("windows-start-menu-enabled", true);
    // The padding of the search box and the room for the shadows of the rows
    // both start from the stylesheet of the look.
    const own = (id, fields) => {
        const style = styles.newEditedStyle(id);
        return {[id]: {...style, ...fields, inherit: (style.inherit ?? []).filter(field => !(field in fields))}};
    };
    const set = styles.normalizeSet({name: "Xp", partsRevision: styles.SET_PARTS_REVISION, styles: {
        ...own("startMenu-search-normal", {padding: {top: 0, right: 20, bottom: 0, left: 20}}),
        ...own("startMenu-apps-normal", {shadow: {color: "rgb(0,0,0)", transparency: 0, size: 1, spread: 0, offset: 0, angle: 0}}),
    }});
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {xp: set}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:xp", set)));
    const look = menu => {
        const search = menu._searchView.entry.get_theme_node();
        const box = menu._menu.box;
        return {
            xp: menu._menu.actor.has_style_class_name("simple-taskbar-start-xp"),
            modern: menu._menu.actor.has_style_class_name("simple-taskbar-start-modern"),
            blurTarget: box.has_style_class_name("bms-popup-blur-target"),
            height: search.get_height(),
            padding: search.get_padding(St.Side.LEFT),
            scroll: menu._content.get_theme_node().get_padding(St.Side.BOTTOM),
        };
    };
    const wrong = [];
    for (const xp of [true, false, true, false]) {
        // XP mode now defaults to its own menu. Exercise the original Eleven
        // and Spotlight theme switch on both sides of each rebuild.
        ext._settings.set_string("start-menu-style", "eleven");
        const menus = ext._core.startButtonController._menuController;
        const built = {start: menus.ensureStartMenu(), spotlight: menus.ensureSpotlightController()};
        built.start._itemStyles._sync();
        built.spotlight._itemStyles._sync();
        // The rebuild of the switch before disposed the settings used then.
        ext._settings.set_boolean("windows-xp-theme-enabled", xp);
        const wanted = {
            start: {xp, modern: !xp, blurTarget: false, height: xp ? 36 : 40, padding: 20},
            spotlight: {xp, modern: !xp, blurTarget: !xp, height: xp ? 48 : 56, padding: xp ? 22 : 18, scroll: xp ? 10 : 14},
        };
        for (const [name, menu] of Object.entries(built)) {
            const drawn = look(menu);
            for (const [key, value] of Object.entries(wanted[name])) {
                if (drawn[key] !== value)
                    wrong.push(`XP ${xp}, ${name}: ${key} ${drawn[key]}, not ${value}`);
            }
        }
        // A changed panel position rebuilds the extension from an idle.
        await new Promise(resolve => GLib.idle_add(GLib.PRIORITY_LOW, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
    }
    ext._settings.set_string("start-menu-style", "xp");
    ext._settings.set_string("windows-xp-color-scheme", "olive");
    const xpMenu = ext._core.startButtonController._menuController.ensureStartMenu();
    xpMenu.open();
    if (!xpMenu.isOpen || !xpMenu._menu.actor.has_style_class_name("simple-taskbar-xp-start-menu"))
        wrong.push("XP Start menu did not open");
    xpMenu.close(false);
    ext._settings.reset("windows-xp-color-scheme");
    ext._settings.reset("start-menu-style");
    return wrong.length === 0 || wrong.join("; ");
};
