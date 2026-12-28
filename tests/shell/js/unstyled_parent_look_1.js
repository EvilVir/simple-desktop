// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a state inheriting from states without a style keeps the theme look
// Sets up global.testUnstyled. compare(name) puts the element of a case in
// its state without any style and reads what it draws, then gives that
// state a style of only corners (every other field inherited from states
// without a style, as the editor stores it) and reads again: the look must
// not change. The other calls check the Alt-Tab hover border, the close
// button icon of a window preview, the size of a tray item, the blur and
// surface effect of a folder item in Attention and the Start menu of the
// user report; finish() puts everything back.
async () => {
    const {Clutter, GdkPixbuf, GLib, Gio, Meta, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // A loaded session delivers the pointer events of the test and paints
    // late: a case waits until its element is in the state it reads, and
    // every read waits for a painted frame, which runs the laters that
    // restyle on a state change.
    const until = async (ready, what, report) => {
        for (let waited = 0; !ready(); waited += 50) {
            if (waited >= 5000)
                throw new Error(`${what}: ${JSON.stringify(report())}`);
            await sleep(50);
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
    const load = path => import(extension.dir.get_child(path).get_uri());
    const [styles, setState, paint] = await Promise.all(["src/shared/styles.js", "src/shared/styleSetState.js",
        "src/shared/highlightEffectPaint.js"].map(load));
    const {GridAltTabPopup} = await load("src/windowSwitching/gridAltTabPopup.js");
    const {PopupMenuItem} = await import("resource:///org/gnome/shell/ui/popupMenu.js");
    const ext = () => extension.stateObj;
    const settings = ext()._settings;
    const taskbar = () => ext()._core.taskbarController;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const saved = {hotCorners: interfaceSettings.get_boolean("enable-hot-corners"),
        animations: interfaceSettings.get_boolean("enable-animations"),
        favorites: global.settings.get_strv("favorite-apps")};
    interfaceSettings.set_boolean("enable-hot-corners", false);
    interfaceSettings.set_boolean("enable-animations", false);
    const CALC = "org.gnome.Calculator.desktop";
    const WEATHER = "org.gnome.Weather.desktop";
    const EDITOR = "org.gnome.TextEditor.desktop";
    global.settings.set_strv("favorite-apps", [CALC, "org.gnome.Settings.desktop", WEATHER]);
    const SETTINGS = {"app-folder-popup-appicon-hover-animation-type": "none", "windows-start-menu-enabled": true,
        "tray-overflow-enabled": true, "window-attention-action": "mark", "window-attention-repeat-count": 0,
        "start-menu-pinned-apps": [CALC, EDITOR], "show-window-previews-timeout": 100};
    const TYPES = {boolean: "b", string: "s", number: "i", object: "as"};
    for (const [key, value] of Object.entries(SETTINGS))
        settings.set_value(key, new GLib.Variant(TYPES[typeof value], value));

    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const away = () => move(640, 300);
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const box = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [width, height] = actor.get_transformed_size().map(Math.round);
        return {x, y, width, height};
    };
    const centre = actor => {
        const {x, y, width, height} = box(actor);
        return [x + Math.round(width / 2), y + Math.round(height / 2)];
    };
    const hover = actor => move(...centre(actor));
    away();

    // The sets: none, or one of the given styles.
    let ref = null;
    const use = async (raw, {theme = null, preview = false} = {}) => {
        if (preview)
            setState.endPreview(settings);
        let library = styles.parseLibrary(settings.get_string(styles.STYLE_LIBRARY_KEY));
        if (ref)
            library = styles.deleteSet(library, ref);
        ref = null;
        if (!raw) {
            settings.set_string(styles.STYLE_LIBRARY_KEY, styles.serializeLibrary(library));
            settings.reset("style-assignments");
        } else {
            const added = styles.addSet(library, styles.normalizeSet({name: "Unstyled parents",
                partsRevision: styles.SET_PARTS_REVISION, ...(theme ? {theme} : {}), styles: raw}));
            ref = added.ref;
            settings.set_string(styles.STYLE_LIBRARY_KEY, styles.serializeLibrary(added.library));
            const set = styles.librarySet(styles.parseLibrary(settings.get_string(styles.STYLE_LIBRARY_KEY)), ref);
            if (preview)
                setState.startPreview(settings, ref, set);
            else
                styles.applySet(settings, ref, set);
        }
        await sleep(150);
    };
    // A state with only its own corners, every other field inherited.
    const corners = (radius = 13, own = {}) => ({radius, ...own,
        inherit: styles.INHERIT_FIELDS.filter(field => field !== "radius" && !(field in own))});
    const OFF_BORDER = {source: "theme", color: "rgb(255,255,255)", width: 1, transparency: 0};

    // What an actor and its children draw, without their shape.
    const colour = c => (c ? `${c.red},${c.green},${c.blue},${c.alpha}` : null);
    const snapshot = (roots, depth) => {
        const out = [];
        const walk = (actor, path, level) => {
            if (!actor.mapped)
                return;
            const entry = {path, o: actor.opacity};
            if (actor instanceof St.Widget) {
                const node = actor.get_theme_node();
                const [type, start, end] = node.get_background_gradient();
                const shadow = node.get_box_shadow();
                Object.assign(entry, {bg: colour(node.get_background_color()), fg: colour(node.get_foreground_color()),
                    grad: type ? `${type} ${colour(start)} ${colour(end)}` : null,
                    border: [0, 1, 2, 3].map(side => `${node.get_border_width(side)} ${colour(node.get_border_color(side))}`)
                        .join("|"),
                    shadow: shadow ? `${colour(shadow.color)} ${shadow.blur} ${shadow.spread} ${shadow.inset}` : null});
            }
            if (actor instanceof St.Label)
                entry.text = colour(actor.clutter_text.get_color());
            out.push(entry);
            if (level < depth)
                actor.get_children().forEach((child, index) => walk(child, `${path}/${index}`, level + 1));
        };
        roots.forEach((root, index) => walk(root, `${index}`, 0));
        return out;
    };
    // What the screen shows of an actor along its middle, for an element that
    // draws itself with other actors in one of the two looks.
    const pixels = async actor => {
        const {x, y, width, height} = box(actor);
        const stream = Gio.MemoryOutputStream.new_resizable();
        await new Promise((resolve, reject) => new Shell.Screenshot().screenshot(false, stream, (source, result) => {
            try {
                resolve(source.screenshot_finish(result));
            } catch (error) {
                reject(error);
            }
        }));
        stream.close(null);
        const image = GdkPixbuf.Pixbuf.new_from_stream(
            Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null);
        const data = image.get_pixels();
        const row = (y + Math.round(height / 2)) * image.get_rowstride();
        return Array.from({length: width}, (_, index) => {
            const at = row + (x + index) * image.get_n_channels();
            return {path: `pixel ${index}`, colour: [...data.slice(at, at + 3)].join()};
        });
    };
    const differences = (expected, got) => {
        const lines = [];
        if (expected.length !== got.length)
            lines.push(`${got.length} actors drawn, ${expected.length} without a style`);
        got.forEach((entry, index) => {
            for (const [key, value] of Object.entries(entry)) {
                if (expected[index] && JSON.stringify(expected[index][key]) !== JSON.stringify(value))
                    lines.push(`${entry.path} ${key}: ${value} (theme ${expected[index][key]})`);
            }
        });
        return lines;
    };

    // The elements.
    const item = id => taskbar().getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === id &&
        entry.mapped);
    // The test window, of the text editor, is the only window.
    const editorWindow = () => global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null)[0];
    const editorItem = () => taskbar().getOrderedApplicationItems().find(entry => entry.mapped &&
        entry._taskbarApp?.get_n_windows?.());
    const focusEditor = () => editorWindow().activate(global.get_current_time());
    const layerRoots = actor => {
        const entry = ext()._primaryPanelController._buttonPaddingController._highlightLayer._entries.get(actor);
        return [actor, entry?.highlightLayer, entry?.elementLayer].filter(Boolean);
    };
    const control = () => taskbar()._attentionController;
    let attentionSaved = null;
    const setAttention = (target, on) => {
        if (on) {
            attentionSaved ??= {model: control()._attentionModel, windows: control()._windowsForItem};
            control()._attentionModel = {hasMarks: () => true, markedWindows: windows => windows,
                isPreview: () => false, applicationOf: window => (window.marked ? "marked" : null),
                sampleWindow: () => null, previewFinished: () => {}};
            control()._windowsForItem = entry => (entry === target ? [{marked: true}] : []);
            control().syncItem(target);
        } else if (attentionSaved) {
            control()._attentionModel = attentionSaved.model;
            control()._windowsForItem = attentionSaved.windows;
            attentionSaved = null;
            control().sync();
        }
    };
    const maximize = on => {
        const window = editorWindow();
        if (on)
            window.maximize(Meta.MaximizeFlags.BOTH);
        else
            window.unmaximize(Meta.MaximizeFlags.BOTH);
    };
    let folderId = null;
    const popupController = () => taskbar()._appFolderPopupController;
    const member = async () => {
        folderId ??= taskbar().getAppFolderModel().createFolder(CALC, "org.gnome.Settings.desktop");
        await sleep(400);
        if (!popupController()._surface) {
            const folder = taskbar().getOrderedApplicationItems().find(entry =>
                entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
            taskbar().toggleAppFolderPopup(folder, folder);
            await sleep(500);
        }
        return popupController()._surface.members[0].item;
    };
    const closeFolder = async () => {
        const surface = popupController()._surface;
        if (surface) {
            const folder = surface.folderItem ?? taskbar().getOrderedApplicationItems().find(entry =>
                entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
            taskbar().toggleAppFolderPopup(folder, folder);
            await sleep(300);
        }
    };
    const tray = () => ext()._trayOverflowController;
    let trayIndicator = null;
    const trayEntry = async () => {
        if (!trayIndicator) {
            trayIndicator = global.testStatusIcon((tray()._button.constructor), "Unstyled tray", false);
            const content = new St.BoxLayout();
            content.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
            content.add_child(new St.Label({text: "Tray", y_align: Clutter.ActorAlign.CENTER}));
            trayIndicator.add_child(content);
            trayIndicator.menu.addMenuItem(new PopupMenuItem("Item"));
            Main.panel.addToStatusArea("appindicator-unstyled", trayIndicator);
            await sleep(500);
        }
        if (!tray()._menu.isOpen) {
            tray()._menu.open(false);
            await sleep(300);
        }
        return tray()._stashed.get("appindicator-unstyled");
    };
    const trayHover = (entry, on) => {
        entry.cell.set_hover(on);
        tray()._syncItemStyle(entry);
    };
    const startMenu = () => ext()._core.startButtonController._menuController.startMenu;
    const menuItem = async prefix => {
        const menu = startMenu();
        if (!menu.isOpen) {
            menu.open();
            await sleep(300);
        }
        return [...menu._itemStyles._items.values()].find(entry => entry.prefix === prefix && entry.button.mapped);
    };
    const menuHover = (entry, on) => {
        entry.button.hover = on;
        startMenu()._itemStyles._syncItem(entry);
    };
    const searchFocus = on => {
        const {entry} = startMenu()._itemStyles._search;
        if (on) {
            entry.add_style_pseudo_class("focus");
            entry.remove_style_class_name("simple-taskbar-windows-start-search-passive");
        } else {
            entry.remove_style_pseudo_class("focus");
        }
        startMenu()._itemStyles._syncSearch();
    };
    const find = (actor, css) => (actor.has_style_class_name?.(css) ? actor
        : actor.get_children().map(child => find(child, css)).find(Boolean));
    const previewMenu = () => ext()._core.windowPreviews.previewMenu(editorItem()?._taskbarButton);
    const openPreview = async () => {
        const [x, y] = centre(editorItem());
        move(x, y - 80);
        await sleep(80);
        move(x, y);
        for (let attempt = 0; attempt < 30; attempt++) {
            await sleep(100);
            const menu = previewMenu();
            if (menu?.isOpen && find(menu.box, "simple-taskbar-preview-item"))
                return menu;
        }
        throw new Error(`The window preview did not open: ${JSON.stringify({item: Boolean(editorItem()),
            menu: Boolean(previewMenu()), open: previewMenu()?.isOpen ?? null, overview: Main.overview.visible,
            grab: global.stage.get_grab_actor()?.toString() ?? null, at: centre(editorItem())})}`);
    };
    const closePreview = async () => {
        away();
        previewMenu()?.close(false);
        await sleep(300);
    };
    const previewClose = menu => find(menu.box, "simple-taskbar-preview-close") ??
        find(menu.box, "simple-taskbar-preview-close-enhanced");
    let altTab = null;
    const altTabCard = () => {
        const grid = ext()._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        altTab = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        if (!altTab.get_parent())
            Main.uiGroup.add_child(altTab);
        if (!altTab._switcherList.get_parent())
            altTab.add_child(altTab._switcherList);
        altTab.visible = true;
        return altTab._switcherList.cards[0];
    };
    const altTabState = (card, state) => {
        const list = altTab._switcherList;
        list.highlight(state === "hover" ? 0 : -1);
        if (state !== "hover")
            card.remove_style_pseudo_class("selected");
        card.pointerPressed = state === "pressed";
        list._syncCardStyle(card);
    };
    const closeAltTab = () => {
        altTab?.destroy();
        altTab = null;
    };
    const ALT_TAB_CLOSE = {"altTab-closeButtons-normal": {options: {"grid-alt-tab-close-button-visible": true}}};

    // Each case: the state given only corners, the styles around it, and
    // how its element enters the state: enter() returns the actors to read
    // and the depth to read them to.
    const CASES = {
        "bar touched": {state: "taskbar-bar-touched", enter: async () => {
            maximize(true);
            await sleep(400);
            return [[Main.panel], 1];
        }, leave: () => maximize(false)},
        "application button hovered": {state: "appButtons-buttons-hover", enter: () => {
            hover(item(WEATHER));
            return [[item(WEATHER)], 6];
        }, leave: away},
        // A real press can start the application (and change its state), so
        // the button only reads as pressed.
        "application button pressed": {state: "appButtons-buttons-pressed", enter: () => {
            hover(item(WEATHER));
            Object.defineProperty(item(WEATHER)._taskbarButton, "pressed", {get: () => true, configurable: true});
            taskbar()._appearanceController.syncHighlight(item(WEATHER));
            return [[item(WEATHER)], 6];
        }, leave: () => {
            delete item(WEATHER)._taskbarButton.pressed;
            taskbar()._appearanceController.syncHighlight(item(WEATHER));
            away();
        }},
        "focused application button": {state: "appButtons-buttons-active", enter: async () => {
            focusEditor();
            await sleep(200);
            return [[editorItem()], 6];
        }},
        "application button in attention": {state: "appButtons-buttons-attention", enter: () => {
            setAttention(item(WEATHER), true);
            return [[item(WEATHER)], 6];
        }, leave: () => setAttention(item(WEATHER), false)},
        "clock hovered": {state: "otherButtons-buttons-hover", enter: () => {
            hover(Main.panel.statusArea.dateMenu);
            return [layerRoots(Main.panel.statusArea.dateMenu), 3];
        }, leave: away},
        // Corners of its own move the fill and the line to actors in the button.
        "Show desktop hovered": {state: "otherButtons-showDesktop-hover", enter: async () => {
            const {actor} = ext()._showDesktopButtonController;
            hover(actor);
            await until(() => actor.hover, "Show desktop was not hovered", () => box(actor));
            return [[actor], 2];
        }, look: ([actor]) => pixels(actor), leave: away},
        "folder item hovered": {state: "appPopups-items-hover", enter: async () => {
            const target = await member();
            hover(target);
            return [[target], 6];
        }, leave: async () => {
            away();
            await closeFolder();
        }},
        "tray item hovered": {state: "trayPopups-trayItems-hover", enter: async () => {
            const entry = await trayEntry();
            trayHover(entry, true);
            return [[entry.cell], 4];
        }, leave: async () => {
            trayHover(await trayEntry(), false);
            tray()._menu.close(false);
        }},
        "Start menu button hovered": {state: "startMenu-buttons-hover", enter: async () => {
            const entry = await menuItem("startMenuNav");
            menuHover(entry, true);
            return [[entry.button], 4];
        }, leave: () => startMenu().close(false)},
        "Start menu application hovered": {state: "startMenu-apps-hover", enter: async () => {
            const entry = await menuItem("startMenuApp") ?? await menuItem("startMenuPinned");
            menuHover(entry, true);
            return [[entry.button], 4];
        }, leave: () => startMenu().close(false)},
        "Start menu search box focused": {state: "startMenu-search-active", enter: async () => {
            await menuItem("startMenuNav");
            searchFocus(true);
            return [[startMenu()._itemStyles._search.entry], 2];
        }, leave: () => {
            searchFocus(false);
            startMenu().close(false);
        }},
        "window preview pressed": {state: "windowPopups-cards-pressed", enter: async () => {
            const menu = await openPreview();
            const card = find(menu.box, "simple-taskbar-preview-item");
            const previewButton = card.get_first_child();
            const report = () => ({open: menu.isOpen, mapped: card.mapped, hover: card.hover,
                pressed: previewButton.pressed});
            // An open menu lays out its cards in a later frame.
            await until(() => card.mapped && previewButton.has_allocation(), "The window preview was not laid out",
                report);
            await painted();
            hover(previewButton);
            await until(() => card.hover, "The window preview was not hovered", report);
            button(Clutter.ButtonState.PRESSED);
            await until(() => card.mapped && previewButton.pressed, "The window preview was not pressed", report);
            return [[card], 2];
        }, leave: async () => {
            const menu = previewMenu();
            const card = menu && find(menu.box, "simple-taskbar-preview-item");
            if (card?.get_first_child().pressed)
                card.get_first_child().fake_release();
            button(Clutter.ButtonState.RELEASED);
            await closePreview();
        }},
        "window preview close button hovered": {state: "windowPopups-closeButtons-hover", enter: async () => {
            const close = previewClose(await openPreview());
            close.hover = true;
            return [[close], 2];
        }, leave: closePreview},
        "Alt-Tab window pressed": {state: "altTab-cards-pressed", enter: () => {
            const card = altTabCard();
            altTabState(card, "pressed");
            return [[card], 0];
        }, leave: closeAltTab},
        "Alt-Tab window hovered": {state: "altTab-cards-hover", enter: () => {
            const card = altTabCard();
            altTabState(card, "hover");
            return [[card], 0];
        }, leave: closeAltTab},
        "Alt-Tab close button hovered": {state: "altTab-closeButtons-hover", around: ALT_TAB_CLOSE, enter: () => {
            const card = altTabCard();
            card._closeButton.hover = true;
            return [[card._closeButton], 2];
        }, leave: closeAltTab},
    };
    const read = async (name, raw) => {
        const {enter, leave, look = snapshot} = CASES[name];
        await use(raw);
        const [roots, depth] = await enter();
        await sleep(300);
        await painted();
        const drawn = await look(roots, depth);
        await leave?.();
        // Closing the Start menu can leave the overview it shows over.
        if (Main.overview.visible)
            Main.overview.hide();
        await sleep(100);
        return drawn;
    };

    // The Start menu of the user report: Original Light with corners of
    // their own on hovered buttons and applications, the rest inherited.
    const original = styles.librarySet(styles.parseLibrary(settings.get_string(styles.STYLE_LIBRARY_KEY)),
        styles.builtinSetRef("originalLight"));
    const userStyles = edited => ({...JSON.parse(JSON.stringify(original.styles)),
        ...(edited ? {"startMenu-buttons-hover": corners(3), "startMenu-apps-hover": corners(3)} : {})});
    const userRead = entry => {
        const node = entry.surface.get_theme_node();
        return {bg: colour(node.get_background_color()), border: colour(node.get_border_color(0)),
            text: entry.labels.map(label => colour(label.get_theme_node().get_foreground_color())).join()};
    };

    global.testUnstyled = {
        async compare(name) {
            const {state, around = {}} = CASES[name];
            const theme = await read(name, Object.keys(around).length ? around : null);
            const styled = await read(name, {...around, [state]: corners()});
            const lines = differences(theme, styled);
            return lines.length ? `${name}: ${lines.slice(0, 6).join("; ")}` : true;
        },
        // An Alt-Tab hover card draws the accent border of the stylesheet
        // only with a Border from states without a style; Border off draws
        // none, its own or inherited from a styled Normal, also under a fill of
        // its own.
        async altTabBorder() {
            const results = [];
            for (const [raw, accent] of [[{"altTab-cards-hover": corners(4)}, true],
                [{"altTab-cards-hover": corners(4, {border: OFF_BORDER})}, false],
                // The audit case (F36): a Background of its own, Border off.
                [{"altTab-cards-hover": corners(4, {border: OFF_BORDER, background: {source: "custom",
                    color: "rgb(60, 60, 200)", transparency: 0}})}, false],
                [{"altTab-cards-normal": {radius: 2}, "altTab-cards-hover": corners(4)}, false]]) {
                await use(raw);
                const card = altTabCard();
                altTabState(card, "hover");
                await sleep(300);
                const alpha = card.get_theme_node().get_border_color(St.Side.TOP).alpha;
                closeAltTab();
                if ((alpha > 0) !== accent)
                    results.push(`${JSON.stringify(raw)}: border alpha ${alpha}`);
            }
            return results.length ? results.join("; ") : true;
        },
        // Over a fill of the style, a hovered close button keeps the icon
        // colour it has at rest instead of the white of the red hover.
        async closeIcon() {
            await use({"windowPopups-closeButtons-normal": {radius: 5}, "windowPopups-closeButtons-hover": corners(6)});
            const close = previewClose(await openPreview());
            close.hover = false;
            await sleep(200);
            const rest = colour(close.get_theme_node().get_foreground_color());
            close.hover = true;
            await sleep(300);
            const hovered = colour(close.get_theme_node().get_foreground_color());
            const background = close.get_theme_node().get_background_color().alpha;
            close.hover = false;
            await closePreview();
            return (rest === hovered && background === 0) || `rest ${rest}, hovered ${hovered}, fill alpha ${background}`;
        },
        // A tray item whose Hover has a fill of its own and inherits a real
        // border of Normal keeps its size when hovered.
        async traySize() {
            await use({"trayPopups-trayItems-normal": {border: {source: "custom", color: "rgb(0,200,0)", width: 3,
                transparency: 0}}, "trayPopups-trayItems-hover": {background: {source: "custom", color: "rgb(0,0,128)",
                transparency: 0}, inherit: styles.INHERIT_FIELDS.filter(field => field !== "background")}});
            const entry = await trayEntry();
            trayHover(entry, false);
            await sleep(300);
            const rest = box(entry.cell);
            trayHover(entry, true);
            await sleep(300);
            const hovered = box(entry.cell);
            trayHover(entry, false);
            tray()._menu.close(false);
            await sleep(200);
            return (rest.width === hovered.width && rest.height === hovered.height) ||
                `rest ${rest.width}x${rest.height}, hovered ${hovered.width}x${hovered.height}`;
        },
        // The mark of a folder item in Attention draws the blur and the
        // surface effect of the Attention style.
        async folderAttention() {
            await use({"appPopups-items-attention": {background: {source: "custom", color: "rgb(40,90,200)",
                transparency: 40}, blur: {enabled: true, radius: 9, mode: "static"},
            highlightEffect: {id: "liquid-glass", options: {}}}});
            const target = await member();
            try {
                target._taskbarIconStyleRunning = true;
                setAttention(target, true);
                await sleep(500);
                const mark = target._taskbarAttentionMark;
                const markBlur = target._taskbarHighlightBlur._overrides.get(mark);
                const effect = paint.highlightEffectOn(mark);
                return (markBlur?.enabled && markBlur.radius === 9 && effect?.definition?.id === "liquid-glass") ||
                    JSON.stringify({blur: markBlur ?? null, effect: effect?.definition?.id ?? null});
            } finally {
                setAttention(target, false);
                target._taskbarIconStyleRunning = false;
                await closeFolder();
            }
        },
        // Shows the Start menu of the user report, with the real pointer on
        // the item of the prefix when hovered; userRead() gives what it draws.
        async userShow(edited, preview, prefix, hovered) {
            await use(userStyles(edited), {theme: original.theme, preview});
            const entry = await menuItem(prefix);
            if (hovered)
                hover(entry.button);
            await sleep(350);
            return entry.button.hover === hovered || `${prefix} hover ${entry.button.hover}`;
        },
        userRead(prefix) {
            const entry = [...startMenu()._itemStyles._items.values()].find(candidate => candidate.prefix === prefix &&
                candidate.button.mapped);
            return JSON.stringify(userRead(entry));
        },
        async userHide(preview) {
            away();
            startMenu().close(false);
            if (preview)
                setState.endPreview(settings);
            await sleep(200);
            return true;
        },
        async finish() {
            away();
            closeAltTab();
            await closeFolder();
            if (folderId)
                taskbar().getAppFolderModel().removeFolder(folderId);
            if (startMenu()?.isOpen)
                startMenu().close(false);
            tray()?._menu.close(false);
            trayIndicator?.destroy();
            setState.endPreview(settings);
            await use(null);
            styles.applySetTheme(settings, null);
            for (const key of [...Object.keys(SETTINGS), "style-library", "style-assignments"])
                settings.reset(key);
            global.settings.set_strv("favorite-apps", saved.favorites);
            interfaceSettings.set_boolean("enable-hot-corners", saved.hotCorners);
            interfaceSettings.set_boolean("enable-animations", saved.animations);
            delete global.testUnstyled;
            await sleep(300);
            return true;
        },
    };
    return true;
};
