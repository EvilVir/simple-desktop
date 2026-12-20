// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check tooltip shadow shape, content shadow size, and Start menu style fixes
async () => {
    const {Clutter, GLib, Shell, St} = imports.gi;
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

    const menu = ext._core.startButtonController._menuController.startMenu;
    menu._pinnedViewController._pinnedSignature = null;
    menu.open();
    await sleep(150);
    const findRecommendedRows = root => {
        const rows = [];
        const walk = actor => {
            if (actor.get_style_class_name?.()?.includes("simple-taskbar-windows-start-recommended-row"))
                rows.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(root);
        return rows;
    };
    const measureLayout = () => {
        const row = findRecommendedRows(menu._content)[0];
        const [left, right] = row.get_children();
        return {
            menuSize: [menu._root.width, menu._root.height].map(Math.round),
            left: [...left.get_transformed_position(), ...left.get_transformed_size()].map(Math.round),
            right: [...right.get_transformed_position(), ...right.get_transformed_size()].map(Math.round),
        };
    };
    const baselineLayout = measureLayout();
    const baselineScroll = menu._scrollView.get_style();
    menu.close(false);

    const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, spread: 10, offset: 0, angle: 180};
    const iconFx = {color: "rgb(255,120,0)", transparency: 0, size: 4, spread: 2, offset: 0, angle: 180};
    const textFx = {color: "rgb(0,120,255)", transparency: 0, size: 3, spread: 2, offset: 0, angle: 180};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "tooltips-tooltips-normal": {shadow: fx},
        "startMenu-popups-normal": {
            text: {source: "custom", color: "rgb(12,210,84)", transparency: 0},
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
        },
        "startMenu-apps-normal": {
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
            shadow: fx,
            iconShadow: iconFx,
            textShadow: textFx,
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        startMenuPopup: "user:fx/startMenu-popups-normal",
        spotlightPopup: "user:fx/startMenu-popups-normal",
        startMenuPinnedRestIdle: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestRunning: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestFocused: "user:fx/startMenu-apps-normal",
        startMenuAppRestIdle: "user:fx/startMenu-apps-normal",
        startMenuAppRestRunning: "user:fx/startMenu-apps-normal",
        startMenuAppRestFocused: "user:fx/startMenu-apps-normal",
        spotlightResultRestIdle: "user:fx/startMenu-apps-normal",
        spotlightResultRestRunning: "user:fx/startMenu-apps-normal",
        spotlightResultRestFocused: "user:fx/startMenu-apps-normal",
    }));
    await sleep(150);

    // Tooltip shadow follows the pill corners without offscreen FBO cropping.
    const appItems = [];
    const walkApps = actor => {
        if (actor._taskbarApp && actor.mapped)
            appItems.push(actor);
        actor.get_children().forEach(walkApps);
    };
    walkApps(Main.layoutManager.uiGroup);
    const tooltips = ext._core.windowPreviews._tooltipController;
    tooltips._showTooltip(appItems[0]);
    const tooltip = tooltips._appTooltip;
    const caching = Clutter.OffscreenRedirect.ALWAYS | Clutter.OffscreenRedirect.ON_IDLE;
    const tooltipRadius = tooltip.get_theme_node().get_border_radius(0);
    const tooltipUncached = Boolean(tooltip.get_effect("simple-taskbar-style-effects")) &&
        (tooltip.offscreen_redirect & caching) === 0;
    tooltips.hide(false);

    // Start menu text color, transparent-background border, content shadow size, and unclipped Recommended shadows.
    menu.open();
    await sleep(200);
    const shadowedLayout = measureLayout();

    const headingColor = menu._headerTitle.get_theme_node().get_foreground_color().to_string();
    const recRow = findRecommendedRows(menu._content)[0];
    const [leftBtn, rightBtn] = recRow.get_children();
    const findLabel = actor => actor instanceof St.Label ? actor : actor.get_children().map(findLabel).find(Boolean);
    const findIcon = actor => actor instanceof St.Icon ? actor : actor.get_children().map(findIcon).find(Boolean);
    const recLabel = findLabel(leftBtn);
    const recIcon = findIcon(leftBtn);
    const labelColor = recLabel.get_theme_node().get_foreground_color().to_string();
    const textOutline = Boolean(recLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline"));
    const iconOutline = Boolean(recIcon.get_effect("simple-taskbar-content-shadow-outline"));
    // Off means off: a styled state with Background off draws no background, theme or own.
    const borderAlone = rightBtn.get_theme_node().get_border_width(St.Side.RIGHT) === 3 &&
        rightBtn.get_theme_node().get_background_color().alpha === 0;

    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const reach = (fx.size + fx.spread) * scale;
    const scrollNode = menu._scrollView.get_theme_node();
    const [scrollX, scrollY] = menu._scrollView.get_transformed_position();
    const contentBox = scrollNode.get_content_box(new Clutter.ActorBox({x2: menu._scrollView.width, y2: menu._scrollView.height}));
    const clipLeft = scrollX + contentBox.x1;
    const clipTop = scrollY + contentBox.y1;
    const clipRight = scrollX + contentBox.x2;
    const [leftX] = leftBtn.get_transformed_position();
    const [rightX] = rightBtn.get_transformed_position();
    const [rightW] = rightBtn.get_transformed_size();
    const pinnedFirst = menu._content.get_first_child();
    const [, firstY] = pinnedFirst.get_transformed_position();
    const shadowUnclipped = leftX - reach >= clipLeft - 1 &&
        rightX + rightW + reach <= clipRight + 1 &&
        firstY - reach >= clipTop - 1;

    const popupBorder = menu._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    menu.close(false);

    const spotlight = ext._core.startButtonController._menuController.ensureSpotlightController();
    spotlight.open();
    const [app] = installed;
    spotlight._searchView.displayResults([{provider: {id: "test"}, results: [{
        provider: {id: "test"}, id: app.get_id(), app, name: app.get_name(), meta: {createIcon: size => app.create_icon_texture(size)},
    }]}], true);
    await sleep(250);
    const spotlightLabel = [...spotlight._itemStyles._items.values()].find(item =>
        item.prefix === "spotlightResult")?.labels[0];
    const spotlightColor = spotlightLabel?.get_theme_node().get_foreground_color().to_string();
    const spotlightBorder = spotlight._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    spotlight.close(false);
    settings.reset("style-library");
    settings.reset("style-assignments");
    await sleep(250);
    menu.open();
    await sleep(200);
    const defaultLayout = baselineScroll === menu._scrollView.get_style() &&
        JSON.stringify(baselineLayout) === JSON.stringify(measureLayout());
    menu.close(false);
    global.settings.set_strv("favorite-apps", favorites);
    usage.get_most_used = originalMostUsed;
    settings.reset("start-menu-pinned-apps");
    const summary = {
        tooltipRadius: tooltipRadius > 0,
        tooltipUncached,
        defaultLayout,
        headingColor,
        labelColor,
        textOutline,
        iconOutline,
        borderAlone,
        shadowUnclipped,
        popupBorder,
        spotlightColor,
        spotlightBorder,
    };
    const expected = {
        tooltipRadius: true,
        tooltipUncached: true,
        defaultLayout: true,
        headingColor: "#0cd254ff",
        labelColor: "#0cd254ff",
        textOutline: true,
        iconOutline: true,
        borderAlone: true,
        shadowUnclipped: true,
        popupBorder: true,
        spotlightColor: "#0cd254ff",
        spotlightBorder: true,
    };
    return JSON.stringify(summary) === JSON.stringify(expected) ||
        JSON.stringify({summary, baselineLayout, shadowedLayout, clipLeft, clipRight, leftX, rightX, rightW, reach});
};
