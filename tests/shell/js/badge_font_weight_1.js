// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a badge style with only a Font Family, or only Italic, keeps the
// bold of the theme badge, and that a style weight still draws
async ext => {
    const {GLib, Pango} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    const badges = settings.get_boolean("show-notification-badges");
    const failures = [];
    const launcher = (count, visible) => ext._overlayModel._handleLauncherUpdate("badge-font-test",
        new GLib.Variant("(sa{sv})", ["application://org.gnome.Calculator.desktop",
            {"count": new GLib.Variant("x", count), "count-visible": new GLib.Variant("b", visible)}]));
    const labels = () => {
        const found = [];
        const walk = actor => {
            if (actor._taskbarNotificationBadgeLabel?.mapped)
                found.push(actor._taskbarNotificationBadgeLabel);
            actor.get_children().forEach(walk);
        };
        walk(Main.panel);
        return found;
    };
    const weight = async font => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {b: {name: "B", styles: {
            "appButtons-badges-normal": {font: {family: null, size: null, weight: null, italic: false, ...font}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}",
            {notificationBadges: "user:b/appButtons-badges-normal"}));
        await sleep(1200);
        const label = labels()[0];
        if (!label)
            return null;
        const node = label.get_theme_node();
        return [node.get_font().get_weight(), node.get_font().get_style()];
    };
    try {
        Main.overview.hide();
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
        settings.set_boolean("show-notification-badges", true);
        launcher(5, true);
        await sleep(800);
        const family = await weight({family: "Serif"});
        if (!family)
            return "no badge shown";
        if (family[0] !== 700)
            failures.push(`Font Family only: weight ${family[0]} instead of the bold 700`);
        const italic = await weight({italic: true});
        if (italic?.[0] !== 700 || italic?.[1] !== Pango.Style.ITALIC)
            failures.push(`Italic only: weight ${italic?.[0]}, style ${italic?.[1]} instead of 700 italic`);
        const thin = await weight({family: "Serif", weight: 100});
        if (thin?.[0] !== 100)
            failures.push(`Thin: weight ${thin?.[0]} instead of 100`);
    } finally {
        launcher(0, false);
        settings.reset("style-library");
        settings.reset("style-assignments");
        settings.set_boolean("show-notification-badges", badges);
        global.settings.set_strv("favorite-apps", favorites);
        await sleep(600);
    }
    return failures.length ? failures.join("; ") : true;
}
