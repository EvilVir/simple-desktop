// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the padding and the borders of the application rows
// The application rows of the Start menu and Spotlight (Recommended, All
// apps, search results): the padding of one side moves the content away from
// that side and nothing else, in every state (audit item N17), and a border
// of one state, also Running, Focused app and Attention, moves no row and is
// not covered by the next one (fix list F48). The search result the keyboard
// stands on draws Hover, not Focused app (audit item N23).
async ext => {
    const {GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, groups] = await Promise.all(["styles.js", "styleGroups.js"]
        .map(name => import(extension.dir.get_child(`src/shared/${name}`).get_uri())));
    const settings = ext._settings;
    const wrong = [];
    Main.overview.hide();
    settings.set_boolean("windows-start-menu-enabled", true);
    settings.set_strv("start-menu-pinned-apps", ["org.gnome.Calculator.desktop"]);
    const favorites = global.settings.get_strv("favorite-apps");
    global.settings.set_strv("favorite-apps", []);
    const usage = Shell.AppUsage.get_default();
    const mostUsed = usage.get_most_used;
    const installed = Shell.AppSystem.get_default().get_installed().filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id())).filter(Boolean);
    usage.get_most_used = () => installed.slice(0, 4);
    const use = async raw => {
        const set = styles.normalizeSet({name: "Rows", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {rows: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:rows", set)));
        await sleep(120);
    };
    const edited = (id, fields) => {
        const style = styles.newEditedStyle(id);
        return {[id]: {...style, ...fields, inherit: (style.inherit ?? []).filter(field => !(field in fields))}};
    };
    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(Math.round);
    const menus = ext._core.startButtonController._menuController;
    const results = menu => {
        menu._body?.show();
        menu._searchView.displayResults([{provider: {id: "test"}, results: installed.slice(0, 3).map((app, index) => ({
            provider: {id: "test"}, id: app.get_id(), app, name: app.get_name(),
            ...index === 1 ? {description: "A line about it"} : {},
            meta: {createIcon: size => app.create_icon_texture(size)}}))}], true);
        menu._updateSize();
    };
    const KINDS = {
        Recommended: [() => menus.startMenu, () => {}, "startMenuApp", [8, 10]],
        "All apps": [() => menus.startMenu, menu => menu._showAllApps(), "startMenuApp", [7, 12]],
        "search result": [() => menus.startMenu, results, "startMenuApp", [7, 12]],
        "Spotlight result": [() => menus.ensureSpotlightController(), results, "spotlightResult", [7, 12]],
    };
    const states = groups.GROUP_STYLES.filter(({group, part}) => group.id === "startMenu" && part.id === "apps");
    for (const [kind, [getMenu, show, prefix, [across, along]]] of Object.entries(KINDS)) {
        await use({});
        const menu = getMenu();
        menu.open();
        // The first Spotlight opened before its anchor had a place, and was
        // laid out at NaN.
        if (!menu._menu.sourceActor.get_transformed_position().every(Number.isFinite))
            wrong.push(`${kind}: opened at an anchor without a place`);
        await sleep(300);
        show(menu);
        await sleep(300);
        const itemStyles = menu._itemStyles;
        const items = [...itemStyles._items.values()].filter(item => item.prefix === prefix && item.surface.mapped);
        const [target, next] = items;
        if (!next) {
            wrong.push(`${kind}: ${items.length} rows`);
            continue;
        }
        const original = itemStyles._place;
        for (const {id, state, places} of states) {
            const place = places.find(entry => entry.startsWith(prefix));
            itemStyles._place = item => (item === target ? place : original.call(itemStyles, item));
            // The theme fills a row under the pointer.
            if (["hover", "pressed"].includes(state))
                target.button.add_style_pseudo_class("hover");
            else
                target.button.remove_style_pseudo_class("hover");
            await use({});
            const read = () => {
                const [x, y, width, height] = box(target.surface);
                const content = target.surface.get_first_child();
                const [left, top, contentWidth, contentHeight] = box(content);
                const [label] = target.labels;
                const [labelX, , labelWidth] = box(label);
                return {row: [x, y, width, height].join(), left: left - x, top: top - y,
                    right: x + width - labelX - labelWidth, bottom: y + height - top - contentHeight,
                    width: contentWidth, rows: items.map(item => box(item.surface).join()).join(" ")};
            };
            const plain = read();
            // The value of the row is that of the lists; Recommended keeps
            // its difference to it (stylePadding.js:kindPadding).
            const base = {top: 7, right: 12, bottom: 7, left: 12};
            for (const [side, value] of [["right", 0], ["right", 6], ["right", 40], ["left", 0], ["left", 40]]) {
                await use(edited(id, {padding: {...base, [side]: value}}));
                const now = read();
                const want = {left: along, right: plain.right, top: across, bottom: across};
                want[side] = side === "left" ? Math.max(0, value + along - 12)
                    : plain.right - along + Math.max(0, value + along - 12);
                if (now.row !== plain.row)
                    wrong.push(`${kind} ${state} ${side} ${value}: row ${now.row}, before ${plain.row}`);
                for (const edge of ["left", "right", "top", "bottom"]) {
                    if (now[edge] !== want[edge])
                        wrong.push(`${kind} ${state} ${side} ${value}: ${edge} ${now[edge]}, not ${want[edge]}`);
                }
            }
            if (state === "normal")
                continue;
            for (const width of [1, 20]) {
                await use(edited(id, {border: {source: "custom", color: "rgb(255,230,0)", width, transparency: 0}}));
                const now = read();
                const node = target.surface.get_theme_node();
                const [gradient] = node.get_background_gradient();
                const visible = node.get_background_color().alpha > 0 || gradient !== St.GradientType.NONE ||
                    node.get_border_width(St.Side.TOP) > 0;
                if (now.rows !== plain.rows)
                    wrong.push(`${kind} ${state} border ${width}: rows ${now.rows}, before ${plain.rows}`);
                if (!(target.surface.get_style() ?? "").includes(`inset 0 0 0 ${width}px`) || !visible)
                    wrong.push(`${kind} ${state} border ${width} not drawn: ${target.surface.get_style()}`);
                const [x, y, rowWidth, height] = box(target.surface);
                if (items.some(item => {
                    const [left, top, itemWidth, itemHeight] = box(item.surface);
                    return item !== target && left < x + rowWidth && x < left + itemWidth &&
                        top < y + height && y < top + itemHeight;
                }))
                    wrong.push(`${kind} ${state} border ${width}: another row covers it`);
            }
        }
        delete itemStyles._place;
        menu.close(false);
        await sleep(100);
    }
    const fill = color => ({background: {source: "custom", color, transparency: 0}});
    await use({...edited("startMenu-apps-hover", fill("rgb(0,255,0)")), ...edited("startMenu-apps-active", fill("rgb(255,0,0)"))});
    for (const [kind, getMenu, prefix] of [["search result", () => menus.startMenu, "startMenuApp"],
        ["Spotlight result", () => menus.ensureSpotlightController(), "spotlightResult"]]) {
        const menu = getMenu();
        menu.open();
        await sleep(300);
        results(menu);
        await sleep(300);
        const items = [...menu._itemStyles._items.values()].filter(item => item.prefix === prefix && item.surface.mapped);
        const chosen = items.filter(item => item.button.has_style_pseudo_class("selected"));
        const drawn = items.map(({surface}) => {
            const {red, green, alpha} = surface.get_theme_node().get_background_color();
            return alpha === 0 ? "none" : `${red},${green}`;
        });
        if (chosen.length !== 1 || items.some((item, index) => (drawn[index] === "0,255") !== (item === chosen[0])))
            wrong.push(`${kind}: ${chosen.length} selected, drawn ${drawn.join(" ")}`);
        menu.close(false);
        await sleep(100);
    }
    for (const key of ["style-library", "style-assignments", "start-menu-pinned-apps", "windows-start-menu-enabled"])
        settings.reset(key);
    global.settings.set_strv("favorite-apps", favorites);
    usage.get_most_used = mostUsed;
    await sleep(200);
    return wrong.length ? wrong.slice(0, 12).join(" || ") : true;
}
