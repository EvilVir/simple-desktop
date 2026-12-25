// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a border of one pointer state moves nothing in the Start menu
// and Spotlight: Normal has no style, Hover, Pressed and the focused search
// box a 20 px border over the theme background (fix list F48).
async () => {
    const {GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    global.settings.set_strv("favorite-apps", []);
    settings.set_strv("start-menu-pinned-apps", ["org.gnome.Calculator.desktop"]);
    const usage = Shell.AppUsage.get_default();
    const originalMostUsed = usage.get_most_used;
    const installed = Shell.AppSystem.get_default().get_installed()
        .filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id()))
        .filter(Boolean);
    usage.get_most_used = () => installed.slice(0, 4);
    const controller = ext._core.startButtonController._menuController;
    const menu = controller.startMenu;
    const spotlight = controller.ensureSpotlightController();

    const border = {source: "custom", color: "rgb(255,230,0)", width: 20, transparency: 0};
    const styles = {};
    const assignments = {};
    const assign = (style, places, extra = {}) => {
        styles[style] = {border, ...extra};
        for (const place of places)
            assignments[place] = "user:f48/" + style;
    };
    const appPlaces = state => ["startMenuPinned", "startMenuApp", "spotlightResult"]
        .flatMap(prefix => [prefix + state + "Idle", prefix + state + "Running"]);
    const buttonPlaces = state => ["startMenuNav", "startMenuFooter", "startMenuCategory"]
        .map(prefix => prefix + state);
    // The application rows keep the theme background under the pointer,
    // the buttons draw Background off.
    assign("startMenu-apps-hover", appPlaces("Hover"), {inherit: ["background"]});
    assign("startMenu-apps-pressed", appPlaces("Pressed"));
    assign("startMenu-buttons-hover", buttonPlaces("Hover"));
    assign("startMenu-buttons-pressed", buttonPlaces("Pressed"));
    assign("startMenu-search-hover", ["startMenuSearchHover"]);
    assign("startMenu-search-active", ["startMenuSearchFocused"]);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {f48: {name: "F48", styles}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", assignments));
    await sleep(300);

    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(Math.round);
    const layout = (popup, root) => {
        const items = [...popup._itemStyles._items.values()].filter(item => item.surface.mapped);
        const entry = popup._searchView.entry;
        return {
            root: box(root),
            entry: box(entry),
            items: items.map(item => box(item.surface)),
        };
    };
    const results = [];
    const tryState = async (name, popup, root, actor, set, unset) => {
        const rest = JSON.stringify(layout(popup, root));
        set();
        await sleep(300);
        // The border is an inset line St draws: it needs a border width,
        // a gradient or a fill it can see (st-theme-node-drawing.c).
        const node = actor.get_theme_node();
        const [gradient] = node.get_background_gradient();
        const drawn = (actor.get_style() || "").includes("inset 0 0 0 20px") && Boolean(node.get_box_shadow()) &&
            (gradient !== St.GradientType.NONE || node.get_background_color().alpha > 0 ||
                node.get_border_width(St.Side.TOP) > 0);
        const now = JSON.stringify(layout(popup, root));
        unset();
        await sleep(300);
        const back = JSON.stringify(layout(popup, root));
        results.push({name, kept: now === rest, back: back === rest, drawn,
            rest: now === rest ? null : rest, now: now === rest ? null : now});
    };
    const hover = actor => [() => {
        actor.hover = true;
    }, () => {
        actor.hover = false;
    }];
    const pseudo = (actor, name) => [() => actor.add_style_pseudo_class(name), () => actor.remove_style_pseudo_class(name)];

    menu.open();
    await sleep(400);
    const items = [...menu._itemStyles._items.values()].filter(item => item.surface.mapped);
    const app = items.find(item => item.prefix === "startMenuApp");
    const nav = items.find(item => item.prefix === "startMenuNav");
    const footer = items.find(item => item.prefix === "startMenuFooter");
    const found = {app: Boolean(app), nav: Boolean(nav), footer: Boolean(footer)};
    for (const [name, item] of [["app", app], ["nav", nav], ["footer", footer]]) {
        if (!item)
            continue;
        await tryState(name + " hover", menu, menu._root, item.surface, ...hover(item.button));
        await tryState(name + " pressed", menu, menu._root, item.surface, ...pseudo(item.button, "active"));
    }
    const entry = menu._searchView.entry;
    await tryState("search hover", menu, menu._root, entry, ...hover(entry));
    // A passive search box looks at rest while it has the focus.
    const passive = "simple-taskbar-windows-start-search-passive";
    const wasPassive = entry.has_style_class_name(passive);
    await tryState("search focused", menu, menu._root, entry, () => {
        entry.remove_style_class_name(passive);
        entry.add_style_pseudo_class("focus");
    }, () => {
        entry.remove_style_pseudo_class("focus");
        if (wasPassive)
            entry.add_style_class_name(passive);
    });
    menu.close(false);
    await sleep(200);

    spotlight.open();
    // The results show below the search box once a query runs.
    spotlight._body.show();
    spotlight._updateSize();
    const [first] = installed;
    spotlight._searchView.displayResults([{provider: {id: "test"}, results: [{
        provider: {id: "test"}, id: first.get_id(), app: first, name: first.get_name(),
        meta: {createIcon: size => first.create_icon_texture(size)},
    }]}], true);
    await sleep(400);
    const result = [...spotlight._itemStyles._items.values()].find(item =>
        item.prefix === "spotlightResult" && item.surface.mapped);
    found.result = Boolean(result);
    if (result)
        await tryState("spotlight hover", spotlight, spotlight._root, result.surface, ...hover(result.button));
    spotlight.close(false);

    settings.reset("style-library");
    settings.reset("style-assignments");
    global.settings.set_strv("favorite-apps", favorites);
    usage.get_most_used = originalMostUsed;
    settings.reset("start-menu-pinned-apps");
    await sleep(200);
    const failed = results.filter(entry => !entry.kept || !entry.back || !entry.drawn);
    return Object.values(found).every(Boolean) && results.length === 9 && !failed.length ||
        JSON.stringify({found, failed, count: results.length});
};
