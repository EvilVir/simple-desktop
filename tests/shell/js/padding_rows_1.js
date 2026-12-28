// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up globalThis.paddingRows, the check of every Padding row of the style
// editor. The parts and their states come from the style groups
// (styleGroups.js:groupStyleFields), not from a list here: rows() names the
// parts, and check(part) puts each of their elements in each of their states
// without a style and reads the boxes of all it draws, then stores exactly
// what the row shows (unstyledPadding.js) for that state: nothing may move.
// 9 px more on every side must move something, or the state was not the one
// the row styles. A part without a start value or without an entry in SHOW
// fails. finish() puts everything back.
async ext => {
    const {Clutter, GLib, Gio, Meta, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async (ready, what) => {
        for (let waited = 0; !ready(); waited += 30) {
            if (waited >= 5000)
                throw new Error(`${what} did not happen`);
            await sleep(30);
        }
    };
    const painted = () => new Promise(resolve => {
        const id = global.stage.connect("after-paint", () => {
            global.stage.disconnect(id);
            resolve();
        });
        global.stage.queue_redraw();
    });
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, groups, {drawnPadding}, {GridAltTabPopup}, {PopupMenuItem}] = await Promise.all([
        ...["src/shared/styles.js", "src/shared/styleGroups.js", "src/shared/unstyledPadding.js",
            "src/windowSwitching/gridAltTabPopup.js"].map(path => extension.dir.get_child(path).get_uri()),
        "resource:///org/gnome/shell/ui/popupMenu.js"].map(uri => import(uri)));
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const saved = {hotCorners: interfaceSettings.get_boolean("enable-hot-corners"),
        animations: interfaceSettings.get_boolean("enable-animations"),
        favorites: global.settings.get_strv("favorite-apps"), mostUsed: Shell.AppUsage.get_default().get_most_used};
    interfaceSettings.set_boolean("enable-hot-corners", false);
    interfaceSettings.set_boolean("enable-animations", false);
    Main.overview.hide();
    await until(() => !Main.overview.visible && !Main.overview.animationInProgress, "Leaving the overview");

    const CALC = "org.gnome.Calculator.desktop";
    const WEATHER = "org.gnome.Weather.desktop";
    const SETTINGS_APP = "org.gnome.Settings.desktop";
    global.settings.set_strv("favorite-apps", [CALC, SETTINGS_APP, WEATHER]);
    const installed = Shell.AppSystem.get_default().get_installed().filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id())).filter(Boolean);
    Shell.AppUsage.get_default().get_most_used = () => installed.slice(0, 4);
    const VALUES = {"animate-appicon-hover-animation-type": "none", "windows-start-menu-enabled": true,
        "tray-overflow-enabled": true, "window-attention-action": "mark", "window-attention-repeat-count": 0,
        "start-menu-pinned-apps": [CALC], "show-desktop-button-visible": true,
        "window-preview-icon-visible": true, "grid-alt-tab-icon-visible": true};
    const TYPES = {boolean: "b", string: "s", number: "i", object: "as"};
    for (const [key, value] of Object.entries(VALUES))
        settings.set_value(key, new GLib.Variant(TYPES[typeof value], value));

    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const away = () => move(640, 300);
    const round = value => Math.round(value * 10) / 10;
    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(round);
    const hover = actor => {
        const [x, y, width, height] = box(actor);
        move(x + Math.round(width / 2), y + Math.round(height / 2));
    };
    const find = (actor, matches) => (matches(actor) ? actor
        : actor.get_children().map(child => find(child, matches)).find(Boolean));
    const styled = css => actor => Boolean(actor.has_style_class_name?.(css));
    away();
    await sleep(800);

    const use = async raw => {
        if (Object.keys(raw).length) {
            const set = styles.normalizeSet({name: "Padding rows", partsRevision: styles.SET_PARTS_REVISION,
                styles: raw});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {rows: set}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:rows", set)));
        } else {
            settings.reset("style-library");
            settings.reset("style-assignments");
        }
        await sleep(200);
    };
    // Gives a property of an actor a value for as long as a state shows.
    const forced = [];
    const force = (object, name, value) => {
        Object.defineProperty(object, name, {value, configurable: true});
        forced.push(() => delete object[name]);
    };

    // The bar and its buttons: all that Main.panel holds.
    const item = id => taskbar.getOrderedApplicationItems().find(entry => entry.mapped &&
        entry._taskbarApp?.get_id() === id);
    const window = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null)[0];
    const windowItem = () => taskbar.getOrderedApplicationItems().find(entry => entry.mapped &&
        entry._taskbarApp?.get_windows?.().includes(window));
    const focusWindow = async () => {
        window.activate(global.get_current_time());
        await until(() => windowItem()?._taskbarFocused, "The focus of the window");
    };
    const markAttention = target => {
        const control = taskbar._attentionController;
        const original = {model: control._attentionModel, windows: control._windowsForItem};
        control._attentionModel = {hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
            applicationOf: marked => (marked.marked ? "marked" : null), sampleWindow: () => null,
            previewFinished: () => {}};
        control._windowsForItem = entry => (entry === target ? [{marked: true}] : []);
        control.syncItem(target);
        forced.push(() => {
            control._attentionModel = original.model;
            control._windowsForItem = original.windows;
            control.sync();
        });
    };
    const bar = async () => [Main.panel];
    const syncItem = target => taskbar._appearanceController.syncHighlight(target);
    const appButton = {
        normal: bar,
        running: async () => {
            window.minimize();
            await until(() => !windowItem()._taskbarFocused, "The window losing the focus");
            forced.push(() => window.unminimize());
            return bar();
        },
        hover: async () => {
            hover(item(WEATHER));
            await until(() => item(WEATHER).hover || item(WEATHER)._taskbarButton.hover, "The hover");
            return bar();
        },
        pressed: async () => {
            force(item(WEATHER)._taskbarButton, "pressed", true);
            syncItem(item(WEATHER));
            forced.push(() => syncItem(item(WEATHER)));
            return appButton.hover();
        },
        active: async () => {
            await focusWindow();
            return bar();
        },
        focusedHover: async () => {
            await focusWindow();
            hover(windowItem());
            await until(() => windowItem().hover || windowItem()._taskbarButton.hover, "The hover");
            return bar();
        },
        attention: async () => {
            markAttention(item(WEATHER));
            return bar();
        },
    };
    const clock = Main.panel.statusArea.dateMenu;
    const panelButton = {
        normal: bar,
        hover: async () => {
            hover(clock);
            await until(() => clock.has_style_pseudo_class("hover") || clock.hover, "The hover of the clock");
            return bar();
        },
        active: async () => {
            clock.menu.open(false);
            forced.push(() => clock.menu.close(false));
            return bar();
        },
    };
    const showDesktop = () => ext._showDesktopButtonController;
    const desktopButton = {
        normal: bar,
        hover: async () => {
            showDesktop().actor.set_hover(true);
            forced.push(() => showDesktop().actor.set_hover(false));
            return bar();
        },
        pressed: async () => {
            force(showDesktop().actor, "pressed", true);
            showDesktop()._syncStyle();
            forced.push(() => showDesktop()._syncStyle());
            return bar();
        },
        active: async () => {
            showDesktop().actor.checked = true;
            forced.push(() => {
                showDesktop().actor.checked = false;
            });
            return bar();
        },
    };

    // The popups. A popup is read with all it holds.
    let folderId = null;
    const folderPopup = async () => {
        folderId ??= taskbar.getAppFolderModel().createFolder(CALC, SETTINGS_APP);
        const folder = () => taskbar.getOrderedApplicationItems().find(entry => entry.mapped &&
            entry._taskbarApp?._simpleTaskbarAppFolder);
        const controller = taskbar._appFolderPopupController;
        await until(folder, "The folder");
        taskbar.toggleAppFolderPopup(folder(), folder());
        await until(() => controller._surface?.wrapper.opacity === 255, "The folder popup");
        forced.push(() => controller.close(false));
        return [controller._surface.wrapper];
    };
    // The first item of the folder popup, in a state of its own.
    const folderItem = prepare => async () => {
        const roots = await folderPopup();
        const [{item: member}] = taskbar._appFolderPopupController._surface.members;
        const undo = prepare(member);
        syncItem(member);
        forced.push(() => {
            undo?.();
            syncItem(member);
        });
        return roots;
    };
    const flagged = (...names) => member => {
        const before = names.map(name => member[name]);
        names.forEach(name => {
            member[name] = true;
        });
        return () => names.forEach((name, index) => {
            member[name] = before[index];
        });
    };
    const pointed = prepare => member => {
        const undo = prepare?.(member);
        member.add_style_pseudo_class("hover");
        return () => {
            member.remove_style_pseudo_class("hover");
            undo?.();
        };
    };
    const tray = ext._trayOverflowController;
    let indicator = null;
    const trayPopup = async () => {
        if (!indicator) {
            indicator = global.testStatusIcon(tray._button.constructor, "Padding rows", false);
            const content = new St.BoxLayout();
            content.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
            content.add_child(new St.Label({text: "Tray", y_align: Clutter.ActorAlign.CENTER}));
            indicator.add_child(content);
            indicator.menu.addMenuItem(new PopupMenuItem("Item"));
            Main.panel.addToStatusArea("appindicator-padding-rows", indicator);
            await until(() => tray._stashed.get("appindicator-padding-rows"), "The tray item");
        }
        if (!tray._menu.isOpen)
            tray._toggleMenuFrom(tray._button);
        forced.push(() => tray._menu.close(false));
        await until(() => tray._stashed.get("appindicator-padding-rows").cell.mapped, "The tray popup");
        return [tray._menu.box];
    };
    const trayItem = prepare => async () => {
        const roots = await trayPopup();
        const entry = tray._stashed.get("appindicator-padding-rows");
        prepare(entry);
        tray._syncItemStyle(entry);
        forced.push(() => tray._syncItemStyle(entry));
        return roots;
    };
    const overflow = ext._core.overflowController;
    const overflowPopup = style => async () => {
        overflow._popupController._applyOverflowItems(
            taskbar.getOrderedApplicationItems().filter(actor => actor.mapped), style, "padding-rows");
        overflow._button.show();
        await sleep(200);
        overflow._menu.open(0);
        forced.push(() => {
            overflow._menu.close(0);
            overflow._popupController.clear();
            overflow._button.hide();
        });
        return [overflow._menu.box];
    };
    const menus = ext._core.startButtonController._menuController;
    const openMenu = async menu => {
        menu.open();
        await until(() => menu._menu.box.mapped, "The menu");
        await sleep(200);
        forced.push(() => menu.close(false));
        return [menu._menu.box];
    };
    const allApps = async () => {
        const roots = await openMenu(menus.startMenu);
        menus.startMenu._showAllApps();
        forced.push(() => menus.startMenu._showPinned?.());
        await sleep(200);
        return roots;
    };
    const results = menu => async () => {
        const roots = await openMenu(menu);
        menu._body?.show();
        const [first] = installed;
        menu._searchView.displayResults([{provider: {id: "test"}, name: "Results", results: [
            {provider: {id: "test"}, id: first.get_id(), app: first, name: first.get_name(),
                meta: {createIcon: size => first.create_icon_texture(size)}},
            {provider: {id: "test"}, id: installed[1].get_id(), app: installed[1], name: installed[1].get_name(),
                description: "A line about it", meta: {createIcon: size => installed[1].create_icon_texture(size)}},
        ]}], true);
        menu._updateSize();
        await sleep(200);
        return roots;
    };
    // Puts the first items of a Start menu kind in the state of a style, by
    // the place that style gives to them.
    const menuItems = (open, prefix, parts = null) => async ({places}) => {
        const roots = parts ? (await open(), parts()) : await open();
        const itemStyles = (open === spotlightResults ? menus.ensureSpotlightController() : menus.startMenu)._itemStyles;
        const targets = [...itemStyles._items.values()].filter(entry => entry.prefix === prefix && entry.surface.mapped)
            .slice(0, 1);
        const place = places.find(id => id.startsWith(prefix));
        if (!targets.length || !place)
            throw new Error(`No ${prefix} to show ${places[0]} with`);
        const original = itemStyles._place;
        itemStyles._place = entry => (targets.includes(entry) ? place : original.call(itemStyles, entry));
        forced.push(() => {
            delete itemStyles._place;
        });
        targets.forEach(entry => itemStyles._syncItem(entry));
        return roots;
    };
    const startMenu = () => openMenu(menus.startMenu);
    const spotlight = () => openMenu(menus.ensureSpotlightController());
    const startResults = results(menus.startMenu);
    const spotlightResults = () => results(menus.ensureSpotlightController())();
    const searchBox = (menu, prepare) => async () => {
        const roots = await openMenu(menu());
        const {entry} = menu()._itemStyles._search;
        prepare(entry);
        menu()._itemStyles._syncSearch();
        forced.push(() => entry.remove_style_pseudo_class("focus"));
        return roots;
    };
    const searchStates = menu => ({
        normal: searchBox(menu, () => {}),
        hover: searchBox(menu, entry => force(entry, "hover", true)),
        active: searchBox(menu, entry => {
            entry.remove_style_class_name("simple-taskbar-windows-start-search-passive");
            entry.add_style_pseudo_class("focus");
        }),
    });

    // The window previews and Alt-Tab: a card of the test window.
    const attention = () => {
        force(window, "demands_attention", true);
        window.notify("demands-attention");
        forced.push(() => window.notify("demands-attention"));
    };
    // A padding of the popup takes the place of the room the scroll view
    // keeps for its hidden scroll bars, so the scroll view in between
    // changes: the popup is read alone, its cards with all they hold.
    const preview = async ({state = "normal"} = {}) => {
        const menu = () => ext._core.windowPreviews.previewMenu(windowItem()?._taskbarButton);
        for (let attempt = 0; attempt < 10 && !menu()?.isOpen; attempt++) {
            ext._core.windowPreviews.show(windowItem());
            await sleep(200);
        }
        const opened = menu();
        const card = find(opened.box, styled("simple-taskbar-preview-item"));
        forced.push(() => opened.close(false));
        await until(() => card.mapped && card.get_first_child().has_allocation(), "The window preview");
        if (state === "attention")
            attention();
        else if (state === "hover")
            card.set_hover(true);
        else if (state === "pressed") {
            hover(card);
            await until(() => card.hover, "The hover of the preview");
            button(Clutter.ButtonState.PRESSED);
            await until(() => card.get_first_child().pressed, "The press of the preview");
            // Let go away from the card, so its window is not activated.
            forced.push(async () => {
                away();
                await until(() => !card.hover, "Leaving the preview");
                button(Clutter.ButtonState.RELEASED);
                await sleep(50);
            });
        }
        return [{alone: opened.box}, card];
    };
    const altTab = async ({state = "normal"} = {}) => {
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        const popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        if (!popup.get_parent())
            Main.uiGroup.add_child(popup);
        if (!popup._switcherList.get_parent())
            popup.add_child(popup._switcherList);
        popup.visible = true;
        forced.push(() => popup.destroy());
        const list = popup._switcherList;
        const [card] = list.cards;
        await until(() => card.mapped, "Alt-Tab");
        if (state === "attention")
            attention();
        list.highlight(state === "hover" ? 0 : -1);
        if (state !== "hover")
            card.remove_style_pseudo_class("selected");
        card.pointerPressed = state === "pressed";
        list._syncCardStyle(card);
        return [list];
    };
    // Every state of the part with one way to show it. A kind with settings
    // of its own shows only Normal: the start value is that of the part.
    const each = show => ({any: show});
    const cards = (show, enhanced, icon, {title = false} = {}) => ({card: each(show),
        enhanced: {normal: show, settings: {[enhanced]: true}},
        ...title ? {"without icon": {normal: show, settings: {[icon]: false}}} : {}});
    const previewCard = options => cards(preview, "window-preview-enhanced-style", "window-preview-icon-visible", options);
    const altTabCard = options => cards(altTab, "grid-alt-tab-enhanced-style", "grid-alt-tab-icon-visible", options);
    const tooltip = async () => {
        const tooltips = ext._core.windowPreviews._tooltipController;
        tooltips._showTooltip(item(WEATHER));
        forced.push(() => tooltips.hide(false));
        return [tooltips._appTooltip];
    };
    const startTooltip = async () => {
        await openMenu(menus.startMenu);
        const entry = [...menus.startMenu._itemStyles._items.values()].find(({app, button: actor}) => app && actor.mapped);
        const tooltips = menus.startMenu._tooltipController;
        const {button: actor, app, labels: [label]} = entry;
        tooltips._show(actor, () => app.get_name(), () => app.get_description(), label, false, true);
        forced.push(() => tooltips.hide(true));
        await until(() => tooltips.actor?.visible, "The Start menu tooltip");
        return [tooltips.actor];
    };

    // How to show the elements of each part: the kinds of element its rows
    // style, each with a way into every state ("any" for all of them).
    const SHOW = {
        "taskbar-bar": {bar: {normal: bar, touched: async () => {
            window.maximize(Meta.MaximizeFlags.BOTH);
            forced.push(() => window.unmaximize(Meta.MaximizeFlags.BOTH));
            await sleep(400);
            return bar();
        }}},
        "appButtons-buttons": {button: appButton},
        "otherButtons-buttons": {clock: panelButton, "plain button": {pressed: async () => {
            // A button without a menu, as other extensions add: the only
            // kind that has a pressed state.
            const plain = new St.Button({style_class: "panel-button", label: "Plain"});
            Main.panel._rightBox.insert_child_at_index(plain, 0);
            forced.push(() => plain.destroy());
            force(plain, "pressed", true);
            plain.notify("pressed");
            return bar();
        }}},
        "otherButtons-showDesktop": {button: desktopButton},
        "appPopups-popups": {popup: each(folderPopup)},
        "appPopups-titles": {title: each(folderPopup)},
        "appPopups-items": {item: {
            normal: folderPopup,
            running: folderItem(flagged("_taskbarIconStyleRunning")),
            hover: folderItem(pointed()),
            pressed: folderItem(flagged("_taskbarFolderCellPressed")),
            active: folderItem(flagged("_taskbarFocused")),
            focusedHover: folderItem(pointed(flagged("_taskbarFocused"))),
            attention: folderItem(member => markAttention(member)),
        }},
        "trayPopups-popups": {tray: each(trayPopup), "overflow taskbar": each(overflowPopup("taskbar")),
            "overflow list": each(overflowPopup("list"))},
        "trayPopups-trayItems": {item: {
            normal: trayPopup,
            hover: trayItem(entry => force(entry.cell, "hover", true)),
            pressed: trayItem(entry => {
                tray._pressedItem = {entry};
                forced.push(() => {
                    tray._pressedItem = null;
                });
            }),
            active: trayItem(entry => force(entry.indicator.menu, "isOpen", true)),
        }},
        "startMenu-popups": {"Start menu": each(startMenu), Spotlight: each(spotlight)},
        "startMenu-apps": {recommended: each(menuItems(startMenu, "startMenuApp")),
            list: each(menuItems(allApps, "startMenuApp")),
            "search result": each(menuItems(startResults, "startMenuApp")),
            "Spotlight result": each(menuItems(spotlightResults, "spotlightResult"))},
        "startMenu-buttons": {"navigation button": each(menuItems(startMenu, "startMenuNav")),
            "footer button": each(menuItems(startMenu, "startMenuFooter",
                () => [menus.startMenu._footerController.actor])),
            category: each(menuItems(allApps, "startMenuCategory"))},
        "startMenu-search": {"Start menu": searchStates(() => menus.startMenu),
            Spotlight: searchStates(() => menus.ensureSpotlightController())},
        "startMenu-headings": {recommended: each(startMenu), results: each(startResults)},
        "startMenu-footer": {footer: each(startMenu)},
        "windowPopups-popups": previewCard(),
        "windowPopups-titles": previewCard({title: true}),
        "windowPopups-icons": previewCard(),
        "windowPopups-miniatures": previewCard(),
        "windowPopups-cards": previewCard(),
        "altTab-popups": altTabCard(),
        "altTab-titles": altTabCard({title: true}),
        "altTab-icons": altTabCard(),
        "altTab-miniatures": altTabCard(),
        "altTab-cards": altTabCard(),
        "tooltips-tooltips": {taskbar: each(tooltip), "Start menu": each(startTooltip)},
    };

    // F63, a known compromise: one value pads three kinds of Start menu
    // button, and the row shows that of the footer buttons.
    const MAY_MOVE = {"startMenu-buttons": ["navigation button", "category"]};

    // The boxes of all an element draws, by their path in it.
    const shot = async (show, entry, raw) => {
        await use(raw);
        try {
            const roots = await show(entry);
            await sleep(150);
            await painted();
            await painted();
            const boxes = new Map();
            // A layer that only fills or frames may come and go with the
            // look (Background off leaves the fill of the theme out), but
            // not a text or a picture: content.
            const walk = (actor, path) => {
                if (!actor.mapped || actor.get_paint_opacity() === 0)
                    return false;
                const entry = {box: box(actor).join(), content: actor instanceof Clutter.Text ||
                    actor instanceof Clutter.Clone || actor instanceof St.Icon,
                name: actor.get_style_class_name?.()?.split(" ")[0] ?? actor.constructor.name};
                boxes.set(path, entry);
                actor.get_children().forEach((child, index) => {
                    entry.content = walk(child, `${path}/${index}`) || entry.content;
                });
                return entry.content;
            };
            roots.forEach((root, index) => {
                if (root.alone)
                    boxes.set("popup", {box: box(root.alone).join(), content: true, name: "popup"});
                else
                    walk(root, `${index}`);
            });
            return boxes;
        } finally {
            while (forced.length)
                await forced.pop()();
            away();
            await sleep(100);
        }
    };
    // An element without a style is read once for all the parts it holds.
    const read = new Map();
    const untouched = async (show, entry, own) => {
        const states = read.get(show) ?? new Map();
        read.set(show, states);
        const key = JSON.stringify([entry.state, own]);
        if (!states.has(key))
            states.set(key, await shot(show, entry, {}));
        return states.get(key);
    };
    const moved = (before, after) => [...new Set([...before.keys(), ...after.keys()])].flatMap(path => {
        const [from, to] = [before.get(path), after.get(path)];
        if (from?.box === to?.box || !(from && to) && !(from ?? to).content)
            return [];
        return [`${path} ${(from ?? to).name}: ${from?.box} became ${to?.box}`];
    });

    // A styled bar or panel button lays out differently from the theme
    // whatever its padding, so those compare with a style of only corners.
    const PANEL_PARTS = new Set(["taskbar", "otherButtons"]);
    // What the editor stores for a state: its new style with the fields set.
    const edited = (id, fields) => {
        const style = styles.newEditedStyle(id);
        return {[id]: {...style, ...fields, inherit: (style.inherit ?? []).filter(field => !(field in fields))}};
    };
    const rows = new Map();
    for (const entry of groups.GROUP_STYLES) {
        if (!groups.groupStyleFields(entry.id).has("padding"))
            continue;
        const part = `${entry.group.id}-${entry.part.id}`;
        rows.set(part, [...rows.get(part) ?? [], entry]);
    }

    globalThis.paddingRows = {
        rows: () => [...rows.keys()].join(" "),
        async check(part) {
            const wrong = [];
            const entries = rows.get(part);
            const padding = drawnPadding(settings, ...part.split("-"));
            if (!padding)
                return `${part} has a Padding row, but unstyledPadding.js gives it no start value`;
            if (!SHOW[part])
                return `${part} has a Padding row, but padding_rows_1.js cannot show it`;
            for (const entry of entries) {
                let shown = false;
                let drawn = false;
                for (const [kind, {settings: own = {}, ...states}] of Object.entries(SHOW[part])) {
                    const show = states[entry.state] ?? states.any;
                    if (!show)
                        continue;
                    shown = true;
                    const name = `${part} ${entry.state} (${kind})`;
                    for (const [key, value] of Object.entries(own))
                        settings.set_boolean(key, value);
                    try {
                        const around = PANEL_PARTS.has(entry.group.id) ? {radius: 3} : null;
                        const padded = padding => edited(entry.id, {...around, padding});
                        const base = around ? await shot(show, entry, edited(entry.id, around))
                            : await untouched(show, entry, own);
                        const start = drawnPadding(settings, ...part.split("-"));
                        const kept = moved(base, await shot(show, entry, padded(start)));
                        if (kept.length && !MAY_MOVE[part]?.includes(kind))
                            wrong.push(`${name} moves at ${Object.values(start)}: ${kept.length} boxes, ${kept.slice(0, 2).join("; ")}`);
                        const more = Object.fromEntries(Object.entries(start).map(([side, value]) => [side, value + 9]));
                        drawn ||= moved(base, await shot(show, entry, padded(more))).length > 0;
                    } catch (error) {
                        wrong.push(`${name}: ${error.message}`);
                    }
                    for (const key of Object.keys(own))
                        settings.set_boolean(key, VALUES[key] ?? false);
                }
                if (!shown)
                    wrong.push(`${part} ${entry.state} cannot be shown`);
                else if (!drawn)
                    wrong.push(`${part} ${entry.state} draws no other padding`);
            }
            await use({});
            return wrong.length ? wrong.join(" || ") : true;
        },
        async finish() {
            settings.reset("style-library");
            settings.reset("style-assignments");
            indicator?.destroy();
            Shell.AppUsage.get_default().get_most_used = saved.mostUsed;
            global.settings.set_strv("favorite-apps", saved.favorites);
            interfaceSettings.set_boolean("enable-hot-corners", saved.hotCorners);
            interfaceSettings.set_boolean("enable-animations", saved.animations);
            delete globalThis.paddingRows;
            return true;
        },
    };
    return true;
};
