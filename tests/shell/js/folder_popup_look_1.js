// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up global.testFolderLook for the folder popup checks (audit items
// N12 to N15): a folder of two applications with its popup open, the first
// at rest and the second as a running one. paddings() checks the start
// values of the Padding rows, seeThrough(field, transparency) styles Normal
// and keeps the points the screenshot is read at, pressed() checks the
// surface effects of a pressed item, release() where a press on an enlarged
// icon has to be let go to start its application, attention() the surface
// effects of an item asking for attention; finish() puts everything back.
async () => {
    const {Clutter, GLib, Gio, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async condition => {
        for (let step = 0; step < 100 && !condition(); step++)
            await sleep(50);
        return Boolean(condition());
    };
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, {unstyledPadding}, {highlightEffectOn}, {HIGHLIGHT_EFFECTS}] = await Promise.all([
        "styles.js", "unstyledPadding.js", "highlightEffectPaint.js", "highlightEffects/index.js",
    ].map(path => import(extension.dir.get_child(`src/shared/${path}`).get_uri())));
    const ext = extension.stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const popup = taskbar._appFolderPopupController;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const away = () => move(640, 300);
    away();
    const folderId = taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
    const folder = () => taskbar.getOrderedApplicationItems().find(entry =>
        entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
    if (!await until(folder))
        return "no folder";

    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(Math.round);
    const members = () => popup._surface.members.map(({item}) => item);
    const use = async (raw, partsRevision = styles.SET_PARTS_REVISION) => {
        const set = styles.normalizeSet({name: "Look", partsRevision, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {look: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:look", set)));
        await sleep(300);
    };
    // Closed before a setting of the popup changes, which rebuilds an open one.
    const close = async () => {
        if (popup._surface)
            taskbar.toggleAppFolderPopup(folder(), folder());
        await until(() => !popup._surface);
        await sleep(300);
    };
    const open = async () => {
        taskbar.toggleAppFolderPopup(folder(), folder());
        await until(() => popup._surface?.wrapper.opacity === 255 && popup._surface.wrapper.scale_x === 1);
        await sleep(200);
    };
    const custom = (color, extra = {}) => ({source: "custom", color, transparency: 0, ...extra});

    global.testFolderLook = {
        points: null,
        // Storing the padding the rows start from moves nothing, and one
        // side alone moves only that side.
        async paddings() {
            const wrong = [];
            const boxes = () => {
                const {wrapper, header, scrollView} = popup._surface;
                return [wrapper, header, scrollView, ...members().map(item => item._taskbarHighlight)]
                    .map(actor => box(actor).join()).join(" ");
            };
            for (const stored of [-1, 20]) {
                await close();
                settings.set_int("app-folder-popup-padding", stored);
                await use({});
                await open();
                const unstyled = boxes();
                const height = box(popup._surface.header)[3];
                for (const part of ["popups", "titles"]) {
                    const padding = unstyledPadding(settings, "appPopups", part);
                    const style = `appPopups-${part}-normal`;
                    await use({[style]: {padding}});
                    if (boxes() !== unstyled)
                        wrong.push(`${part} at ${Object.values(padding)} (key ${stored}): ${boxes()}, unstyled ${unstyled}`);
                }
                await use({"appPopups-titles-normal":
                    {padding: {...unstyledPadding(settings, "appPopups", "titles"), right: 0}}});
                if (box(popup._surface.header)[3] !== height)
                    wrong.push(`title ${box(popup._surface.header)[3]} px tall with another right side, ${height} before`);
            }
            await close();
            settings.reset("app-folder-popup-padding");
            return wrong.length ? wrong.join("; ") : true;
        },
        // Normal with a magenta fill or a green border at a transparency, on
        // a black popup. The second item is running, so it draws the Normal
        // look as a state that inherits it.
        async seeThrough(field, transparency) {
            await use({
                "appPopups-popups-normal": {background: custom("rgb(0,0,0)")},
                "appPopups-items-normal": {radius: 0, ...field === "border"
                    ? {border: custom("rgb(0,200,0)", {width: 4, transparency})}
                    : {background: custom("rgb(200,0,200)", {transparency})}},
            });
            if (!popup._surface)
                await open();
            away();
            const running = members()[1];
            running._taskbarIconStyleRunning = true;
            taskbar._appearanceController.syncHighlight(running);
            await sleep(400);
            this.points = members().flatMap(item => {
                const [x, y, , height] = box(item._taskbarHighlight);
                return [x + 2, y + Math.round(height / 2)];
            });
            return true;
        },
        // The pressed item draws the effect of Pressed, by the enlarged copy
        // that stands in for it and without the hover animation, and none
        // before the press and for None.
        async pressed() {
            const wrong = [];
            const press = async effect => use({"appPopups-items-pressed": {highlightEffect: effect}});
            const drawn = () => {
                const [item] = members();
                const entry = popup._surface.raised.get(item);
                const copy = entry?.highlight?._copies.find(({layer}) => layer === item._taskbarHighlight)?.copy;
                return copy ?? item._taskbarHighlight;
            };
            const paints = async id => {
                const effect = highlightEffectOn(drawn());
                if (!id)
                    return !effect || effect.strength === 0;
                if (effect?.definition.id !== id || effect.strength !== 1)
                    return false;
                const before = effect.paints;
                effect.queue_repaint();
                return until(() => effect.paints > before);
            };
            const names = [];
            for (const animation of [settings.get_string("app-folder-popup-appicon-hover-animation-type"), "none"]) {
                await close();
                settings.set_string("app-folder-popup-appicon-hover-animation-type", animation);
                await press({id: HIGHLIGHT_EFFECTS[0].id, options: {}});
                await open();
                // On the name, which presses the item too.
                const [x, y, width, height] = box(members()[0]._taskbarFolderLabel);
                move(x + width / 2, y + height / 2);
                await until(() => members()[0].hover);
                await sleep(400);
                names.push(Boolean(popup._surface.raised.get(members()[0])));
                if (!await paints(null))
                    wrong.push(`${animation}: an effect before the press`);
                button(Clutter.ButtonState.PRESSED);
                await until(() => members()[0]._taskbarFolderCellPressed);
                await sleep(400);
                for (const {id} of HIGHLIGHT_EFFECTS) {
                    await press({id, options: {}});
                    if (!await paints(id))
                        wrong.push(`${animation}: ${id} not drawn`);
                }
                await press(null);
                if (!await paints(null))
                    wrong.push(`${animation}: an effect for None`);
                // Let go away from the item, so nothing starts.
                away();
                await until(() => !popup._surface.members[0].cell.hover);
                button(Clutter.ButtonState.RELEASED);
                await sleep(200);
            }
            if (names.join() !== "true,false")
                wrong.push(`enlarged ${names}`);
            return wrong.length ? wrong.join("; ") : true;
        },
        // The folder with its popup open and the Start button with its menu
        // open draw the whole Open style. One stored before folders drew it
        // stays on the Background and Border of the Start button, and the
        // folder draws Hover or, focused, Focused hover.
        async openState() {
            const wrong = [];
            await close();
            settings.set_string("animate-appicon-hover-animation-type", "none");
            settings.set_boolean("windows-start-menu-enabled", true);
            const start = ext._core.startButtonController;
            const inherit = own => ({...own, inherit: styles.INHERIT_FIELDS.filter(field => !(field in own))});
            const shadow = {color: "rgb(1,2,3)", transparency: 0, size: 2, spread: 3, offset: 0, angle: 180};
            const side = value => ({top: value, right: value, bottom: value, left: value});
            const pointed = {"appButtons-buttons-hover": inherit({background: custom("rgb(200,0,0)"), radius: 3}),
                "appButtons-buttons-focusedHover": inherit({background: custom("rgb(0,0,200)")})};
            const opened = {...pointed, "appButtons-buttons-open": inherit({background: custom("rgba(0,200,0,0.6)", {transparency: 40}),
                radius: 9, padding: side(7), shadow, blur: {enabled: true, radius: 17, mode: "dynamic"},
                highlightEffect: {id: HIGHLIGHT_EFFECTS[0].id, options: {}}})};
            const look = (layer, host, blur, metrics) => {
                const node = layer.get_theme_node();
                const {red, green, blue} = node.get_background_color();
                const effect = highlightEffectOn(layer);
                return [[red, green, blue], node.get_border_radius(0), metrics.alongStart,
                    host.get_effects().find(entry => entry._shadow)?._shadow.size ?? 0,
                    blur._overrides.get(layer)?.enabled ? blur._overrides.get(layer).radius : 0,
                    effect?.strength ? effect.definition.id : ""].join(" ");
            };
            const folderLook = () => look(folder()._taskbarHighlight, folder()._taskbarHighlightHost,
                folder()._taskbarHighlightBlur, taskbar._appearanceController.itemMetrics(folder()));
            const startLook = () => look(start._hover, start._highlightHost, start._highlightBlur, start._buttonMetrics());
            const expect = async (what, read, wanted) => {
                if (!await until(() => read().startsWith(wanted)))
                    wrong.push(`${what}: ${read()}, not ${wanted}`);
            };
            const startMenu = () => start._menuController.startMenu;
            const full = `0,200,0 9 7 2 17 ${HIGHLIGHT_EFFECTS[0].id}`;
            for (const [revision, folderWanted, focusedWanted, startWanted] of [
                [12, "200,0,0 3 ", "0,0,200 3 ", "0,200,0 8 "],
                [styles.SET_PARTS_REVISION, full, full, full],
            ]) {
                away();
                await use(opened, revision);
                await open();
                await expect(`folder, revision ${revision}`, folderLook, folderWanted);
                folder()._taskbarFocused = true;
                taskbar._appearanceController.syncHighlight(folder());
                await expect(`focused folder, revision ${revision}`, folderLook, focusedWanted);
                if (revision === 12 && !folderLook().endsWith(" 0 0 "))
                    wrong.push(`focused folder with an effect of Open: ${folderLook()}`);
                folder()._taskbarFocused = false;
                await close();
                if (folder()._taskbarFolderOpen || folderLook().startsWith("0,200,0"))
                    wrong.push(`closed folder, revision ${revision}: ${folderLook()}`);
                startMenu().open();
                await until(() => start.actor.checked);
                await expect(`Start button, revision ${revision}`, startLook, startWanted);
                if (revision === 12 && !startLook().endsWith(" 0 0 "))
                    wrong.push(`Start button with an effect of Open: ${startLook()}`);
                startMenu().close(false);
                await until(() => !start.actor.checked);
                if (start._highlightBlur._overrides.get(start._hover))
                    wrong.push("The closed Start button keeps the blur of Open");
            }
            settings.reset("windows-start-menu-enabled");
            settings.reset("animate-appicon-hover-animation-type");
            return wrong.length ? wrong.join("; ") : true;
        },
        // The shadow of the first and last item shows past the scroll view of
        // the taskbar and of the popup, and a redraw of only that part finds
        // the items. An end the row scrolls past stays cut, and so does
        // everything without a shadow.
        async outerShadows() {
            const wrong = [];
            const viewport = ext._core.taskbarViewport;
            const shadow = {color: "rgb(1,2,3)", transparency: 0, size: 2, spread: 8, offset: 0, angle: 180};
            // How far a view shows past its box and its paint volumes reach
            // past theirs, at the left, right, top and bottom. clipped is the
            // actor that clips: the row in the popup, as its view draws the
            // edge light of the surface effect of the popup.
            const room = (view, clipped = view) => {
                if (!clipped.has_clip)
                    return "0,0,0,0";
                const {origin, size} = clipped.clip_rect;
                const {x, y} = clipped === view ? origin : clipped.apply_relative_transform_to_point(view,
                    new imports.gi.Graphene.Point3D({x: origin.x, y: origin.y, z: 0}));
                return [-x, x + size.width - view.width, -y, y + size.height - view.height].map(Math.round).join();
            };
            const covered = view => [view, view.child].every(actor => {
                const volume = actor.get_paint_volume();
                const {x} = volume.get_origin();
                return x <= -10 && x + volume.get_width() >= actor.width + 10;
            });
            const expect = async (what, read, wanted) => {
                if (!await until(() => read() === wanted))
                    wrong.push(`${what}: ${read()}, not ${wanted}`);
            };
            await close();
            for (const shadowed of [true, false]) {
                await use(shadowed ? {"appButtons-buttons-normal": {shadow}, "appPopups-items-normal": {shadow}} : {});
                await open();
                await expect(`taskbar, shadow ${shadowed}`, () => room(viewport), shadowed ? "10,10,0,0" : "0,0,0,0");
                await expect(`popup, shadow ${shadowed}`, () => room(popup._surface.scrollView, popup._surface.scrollView.child),
                    shadowed ? "10,10,10,10" : "0,0,0,0");
                if (popup._surface.scrollView.has_clip)
                    wrong.push("the clip for the shadows cuts off the edge light of the popup");
                if (viewport.child.clip_to_view === shadowed || popup._surface.list.clip_to_view === shadowed)
                    wrong.push(`the row clips, shadow ${shadowed}`);
                if (shadowed && !(covered(viewport) && covered(popup._surface.scrollView)))
                    wrong.push("a redraw of the shadows alone misses the items");
                if (shadowed) {
                    const {hadjustment} = viewport;
                    hadjustment.upper += 20;
                    await expect("taskbar that scrolls on at its end", () => room(viewport), "10,0,0,0");
                    hadjustment.upper -= 20;
                }
                await close();
            }
            return wrong.length ? wrong.join("; ") : true;
        },
        // A press on the enlarged icon of an item, beyond its cell, starts the
        // application when it is let go on the icon and not elsewhere.
        async release() {
            const wrong = [];
            const type = "app-folder-popup-appicon-hover-animation-type";
            const zoom = "app-folder-popup-appicon-hover-animation-zoom";
            await close();
            settings.set_string(type, "simple");
            settings.set_value(zoom, new GLib.Variant("a{sd}", {simple: 2, ripple: 1.25, magnify: 1.6}));
            const started = [];
            taskbar.activateItem = item => started.push(item);
            for (const elsewhere of [true, false]) {
                await open();
                const [{item, cell}] = popup._surface.members;
                const [x, y, width, height] = box(cell);
                move(x + width / 2, y + height / 2);
                await until(() => popup._surface.raised.get(item)?.clone.scale_x > 1 || cell.hover);
                await sleep(500);
                const copy = popup._surface.raised.get(item)?.clone.get_transformed_extents();
                const above = copy ? Math.round(copy.get_y()) + 2 : y;
                if (above >= y)
                    wrong.push(`the enlarged icon starts at ${above}, its cell at ${y}`);
                move(x + width / 2, above);
                await sleep(100);
                started.length = 0;
                button(Clutter.ButtonState.PRESSED);
                await sleep(100);
                if (!popup._surface?.raisedPress)
                    wrong.push("the press missed the enlarged icon");
                if (elsewhere) {
                    away();
                    await sleep(100);
                }
                button(Clutter.ButtonState.RELEASED);
                await sleep(200);
                if (started.length !== (elsewhere ? 0 : 1))
                    wrong.push(`let go ${elsewhere ? "elsewhere" : "on the icon"}: ${started.length} started`);
                away();
                await close();
            }
            delete taskbar.activateItem;
            settings.reset(zoom);
            settings.reset(type);
            return wrong.length ? wrong.join("; ") : true;
        },
        // An item asking for attention draws the effect of Attention, both
        // while its animation plays on a raised copy and at rest after it.
        async attention() {
            const wrong = [];
            await close();
            const control = taskbar._attentionController;
            const {_attentionModel: model, _windowsForItem: windows} = control;
            control._attentionModel = {
                hasMarks: () => true, markedWindows: marked => marked, isPreview: () => false,
                applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
                previewFinished: () => {},
            };
            control._windowsForItem = () => [{marked: true}];
            settings.set_string("window-attention-action", "mark");
            for (const [animation, repeat] of [["none", 1], ["bounce", 0]]) {
                settings.set_string("window-attention-animation", animation);
                settings.set_int("window-attention-repeat-count", repeat);
                await use({});
                await open();
                const [item] = members();
                item._taskbarIconStyleRunning = true;
                control.syncItem(item);
                await sleep(400);
                for (const look of [{}, {background: custom("rgb(200,0,200)")}]) {
                    for (const {id} of HIGHLIGHT_EFFECTS) {
                        await use({"appPopups-items-attention": {...look, highlightEffect: {id, options: {}}}});
                        const mark = item._taskbarAttentionMark;
                        const entry = popup._surface.raised.get(item);
                        const copy = entry?.highlight?._copies.find(({layer}) => layer === mark)?.copy;
                        const effect = highlightEffectOn(copy ?? mark);
                        const before = effect?.paints;
                        effect?.queue_repaint();
                        if (effect?.definition.id !== id || effect.strength !== 1 ||
                            !await until(() => effect.paints > before)) {
                            wrong.push(`${animation}${copy ? " raised" : ""}${look.background ? " filled" : ""}: ${id} not drawn (${
                                effect ? `${effect.definition.id} ${effect.strength}` : "none"})`);
                        }
                    }
                }
                await close();
            }
            control._attentionModel = model;
            control._windowsForItem = windows;
            for (const key of ["window-attention-action", "window-attention-animation", "window-attention-repeat-count"])
                settings.reset(key);
            control.sync();
            return wrong.length ? wrong.join("; ") : true;
        },
        async finish() {
            away();
            await close();
            taskbar.getAppFolderModel().removeFolder(folderId);
            for (const key of ["style-assignments", "style-library", "app-folder-popup-appicon-hover-animation-type"])
                settings.reset(key);
            global.settings.set_strv("favorite-apps", favorites);
            interfaceSettings.set_boolean("enable-hot-corners", hotCorners);
            St.Settings.get().inhibit_animations();
            delete global.testFolderLook;
            await sleep(300);
            return true;
        },
    };
    St.Settings.get().uninhibit_animations();
    await use({});
    await open();
    return Boolean(popup._surface) || "no popup";
};
