// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that window titles and cards draw what their pages set
// Sets up globalThis.cardLook for the Alt-Tab cards and the window preview
// cards of the text editor. measure() checks what the theme nodes and the
// allocations show: the Text of a popup reaches its titles (fix list F30,
// F38), Icon Dominant of a hovered card draws the icon colour, not the
// colour parked in the row (F33, F43), a vertically aligned title and a
// miniature border move nothing else (F34, F35), and Emboss on the Alt-Tab
// popup has something to draw its rim with (F32). borders(popup) shows
// titles and cards with borders of their own and gives their boxes for a
// screenshot in cardLook.boxes (F31, F40, F42). closeButtons() checks that a
// painted gradient goes with its style (N21), iconLine() that the icon and
// the title stay in one line whatever the padding of the icon (N22).
// titleEnds() reads where a title aligned sideways stands with the close
// button on and off (Q1). finish() puts everything back.
async ext => {
    const {Clutter, GLib, Gio} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const painted = () => new Promise(resolve => {
        const id = global.stage.connect("after-paint", () => {
            global.stage.disconnect(id);
            resolve();
        });
        global.stage.queue_redraw();
    });
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const styles = await load("src/shared/styles.js");
    const {GridAltTabPopup} = await load("src/windowSwitching/gridAltTabPopup.js");
    const settings = ext._settings;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const savedHotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    Main.overview.hide();
    // Away from every popup of this test: a preview that shrinks from under a
    // resting pointer, as when its title gets shorter, closes as if the
    // pointer had left it.
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 20, 20);
    while (global.get_pointer().slice(0, 2).join() !== "20,20")
        await painted();

    const use = async raw => {
        const set = styles.normalizeSet({name: "Card look", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {look: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:look", set)));
        await sleep(300);
    };
    const box = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [width, height] = actor.get_transformed_size().map(Math.round);
        return [x, y, width, height];
    };
    const find = (actor, css) => (actor.has_style_class_name?.(css) ? actor
        : actor.get_children().map(child => find(child, css)).find(Boolean));
    const foreground = actor => {
        const color = actor.get_theme_node().get_foreground_color();
        return `${color.red},${color.green},${color.blue}`;
    };
    const custom = (color, extra = {}) => ({source: "custom", color, transparency: 0, ...extra});
    const GREEN = "rgb(0,255,0)";
    // A colour parked in a row of Icon Dominant, which must not show.
    const parked = new RegExp("rgba?[(](1, 2, 3|4, 5, 6)[,)]");
    const dominant = {border: {source: "dominant", color: "rgb(1,2,3)", width: 3, transparency: 0},
        background: {source: "dominant", color: "rgb(4,5,6)", transparency: 0}};

    // Alt-Tab: one popup at a time, its first card hovered or not.
    let altTab = null;
    const closeAltTab = () => {
        altTab?.destroy();
        altTab = null;
    };
    const openAltTab = async hovered => {
        closeAltTab();
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        altTab = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        if (!altTab.get_parent())
            Main.uiGroup.add_child(altTab);
        if (!altTab._switcherList.get_parent())
            altTab.add_child(altTab._switcherList);
        altTab.visible = true;
        const list = altTab._switcherList;
        list.highlight(hovered ? 0 : -1);
        for (const card of list.cards) {
            if (!hovered)
                card.remove_style_pseudo_class("selected");
            list._syncCardStyle(card);
        }
        await sleep(500);
        await painted();
        await painted();
        return list;
    };

    // The window preview of the text editor, its card hovered or not.
    const editorItem = () => ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    const previewMenu = () => ext._core.windowPreviews.previewMenu(editorItem()?._taskbarButton);
    const closePreview = async () => {
        previewMenu()?.close(false);
        await sleep(300);
    };
    const openPreview = async hovered => {
        for (let attempt = 0; attempt < 10 && !previewMenu()?.isOpen; attempt++) {
            ext._core.windowPreviews.show(editorItem());
            await sleep(300);
        }
        const menu = previewMenu();
        const card = menu?.isOpen ? find(menu.box, "simple-taskbar-preview-item") : null;
        if (!card)
            throw new Error("No window preview opened");
        card.set_hover(hovered);
        await sleep(400);
        await painted();
        return {card, title: find(card, "simple-taskbar-preview-title")};
    };

    // The actor the rim of an effect on the Alt-Tab popup is drawn with.
    const rimOwner = (actor, id) => {
        for (const effect of actor.get_effects?.() ?? []) {
            if (effect.definition?.id === id)
                return {owner: effect._contentActor(actor)};
        }
        for (const child of actor.get_children()) {
            const found = rimOwner(child, id);
            if (found)
                return found;
        }
        return null;
    };

    globalThis.cardLook = {
        async measure() {
            const wrong = [];
            // F30: the Text of the Alt-Tab popup reaches every title.
            await use({"altTab-popups-normal": {text: custom(GREEN)}});
            for (const hovered of [false, true]) {
                const list = await openAltTab(hovered);
                const colors = list.cards.map(card => foreground(card._title));
                if (colors.some(color => color !== "0,255,0"))
                    wrong.push(`Alt-Tab title text ${hovered ? "hovered" : "at rest"}: ${colors.join(" ")}`);
            }
            closeAltTab();
            // F38: the Text of the preview popup reaches its title.
            await use({"windowPopups-popups-normal": {text: custom(GREEN)}});
            let preview = await openPreview(false);
            if (foreground(preview.title) !== "0,255,0")
                wrong.push(`preview title text: ${foreground(preview.title)}`);
            await closePreview();

            // F33, F43: a hovered card draws the colour of its icon.
            await use({"altTab-cards-hover": dominant});
            const hoveredCard = (await openAltTab(true)).cards[0];
            const altTabStyle = hoveredCard.get_style() ?? "";
            if (parked.test(altTabStyle) || !altTabStyle.includes("inset"))
                wrong.push(`Alt-Tab hover Icon Dominant: ${altTabStyle}`);
            closeAltTab();
            await use({"windowPopups-cards-hover": dominant});
            preview = await openPreview(true);
            const previewStyle = preview.card.get_style() ?? "";
            if (parked.test(previewStyle) || !previewStyle.includes("inset"))
                wrong.push(`preview hover Icon Dominant: ${previewStyle}`);
            preview.card.set_hover(false);
            await closePreview();

            // F34: a vertically aligned title moves inside its row only.
            const layout = async (raw, hovered) => {
                await use(raw);
                const list = await openAltTab(hovered);
                const card = list.cards[0];
                return {card: box(card).join(), miniature: box(card._miniature).join(),
                    title: box(card._titleBox ?? card._title).join(), scrollBar: Boolean(list.vscrollbar_visible)};
            };
            const plain = await layout({}, false);
            for (const align of ["center", "bottom"]) {
                const aligned = await layout({"altTab-titles-normal": {textValign: align}}, false);
                if (aligned.card !== plain.card || aligned.miniature !== plain.miniature || aligned.scrollBar)
                    wrong.push(`Alt-Tab title aligned ${align}: ${JSON.stringify(aligned)}, plain ${JSON.stringify(plain)}`);
            }
            // F41, audit item N19: the title of a preview moves inside the
            // row and the gap below it only, whatever its padding, by the
            // Titles or the Cards page, at rest and hovered.
            const previewLayout = async (raw, hovered) => {
                await use(raw);
                const {card, title} = await openPreview(hovered);
                const thumbnail = find(card, "simple-taskbar-preview-thumbnail");
                const [, top, , height] = box(title);
                const [, textTop, , textHeight] = box(title.clutter_text);
                const got = {card: box(card).join(), thumbnail: box(thumbnail).join(), above: textTop - top,
                    below: top + height - textTop - textHeight, height};
                card.set_hover(false);
                await closePreview();
                return got;
            };
            const paddedTitle = {padding: {top: 13, right: 8, bottom: 13, left: 8}};
            for (const enhanced of [false, true]) {
                settings.set_boolean("window-preview-enhanced-style", enhanced);
                for (const [state, part, title] of [["normal", "titles", {}], ["normal", "titles", paddedTitle],
                    ["hover", "titles", paddedTitle], ["normal", "cards", {}], ["hover", "cards", {}]]) {
                    const id = `windowPopups-${part}-${state}`;
                    // A card of only an alignment has no look of its own; the
                    // title then takes the alignment of the card.
                    const base = await previewLayout({[id]: title}, state === "hover");
                    const tops = [];
                    for (const align of ["top", "center", "bottom"]) {
                        const got = await previewLayout({[id]: {...title, textValign: align}}, state === "hover");
                        const name = `${enhanced ? "enhanced " : ""}preview ${part} ${state} ${title.padding ? "padded " : ""}${align}`;
                        if (got.card !== base.card || got.thumbnail !== base.thumbnail)
                            wrong.push(`${name}: ${JSON.stringify(got)}, plain ${JSON.stringify(base)}`);
                        tops.push(got.above);
                    }
                    if (!(tops[0] < tops[1] && tops[1] < tops[2]))
                        wrong.push(`${enhanced ? "enhanced " : ""}preview ${part} ${state}: text at ${tops}`);
                }
            }
            settings.reset("window-preview-enhanced-style");

            // F35: a border of the hovered miniature moves nothing else, also
            // when the choice moves on to the next card.
            const moved = async raw => {
                await use(raw);
                const list = await openAltTab(true);
                const all = () => list.cards.map(each => `${box(each)} ${box(each._title)}`).join(" | ");
                const first = all();
                list.highlight(1);
                for (const card of list.cards)
                    list._syncCardStyle(card);
                await sleep(400);
                await painted();
                return `${first} / ${all()}`;
            };
            const hoveredPlain = await moved({});
            const bordered = await moved({"altTab-miniatures-hover": {border: custom("rgb(255,0,0)", {width: 2})}});
            if (bordered !== hoveredPlain)
                wrong.push(`Alt-Tab miniature border: ${bordered}, plain ${hoveredPlain}`);

            // F32: Emboss on the Alt-Tab popup draws its rim with an actor
            // that has a size.
            await use({"altTab-popups-normal": {highlightEffect: {id: "emboss", options: {}}}});
            await openAltTab(false);
            const rim = rimOwner(altTab, "emboss");
            const size = rim?.owner ? box(rim.owner).slice(2) : null;
            if (!size || size[0] === 0 || size[1] === 0)
                wrong.push(`Emboss rim owner: ${rim ? `${rim.owner?.constructor.name} ${size}` : "no effect"}`);
            closeAltTab();
            return wrong.length ? wrong.join("; ") : true;
        },
        // N22: the icon beside a title and the text of the title stay in one
        // line, and the row is as tall as the taller of the two.
        async iconLine() {
            const wrong = [];
            const ICONS = {windowPopups: "window-preview-icon-visible", altTab: "grid-alt-tab-icon-visible"};
            for (const [popup, key] of Object.entries(ICONS)) {
                settings.set_boolean(key, true);
                const read = async size => {
                    await use(size === null ? {} : {[`${popup}-icons-normal`]:
                        {padding: {top: size, right: size, bottom: size, left: size}}});
                    const title = popup === "altTab" ? (await openAltTab(false)).cards[0]._title
                        : (await openPreview(false)).title;
                    let row = title.get_parent();
                    while (!row.get_children().some(child => child instanceof imports.gi.St.Icon))
                        row = row.get_parent();
                    const [, iconY, , iconHeight] = box(row.get_first_child());
                    // A label as tall as its row draws its line at the top.
                    const [, textY] = box(title.clutter_text);
                    const [, textHeight] = title.clutter_text.get_layout().get_pixel_size();
                    const height = box(row)[3];
                    if (popup === "altTab")
                        closeAltTab();
                    else
                        await closePreview();
                    return {line: textY + textHeight / 2 - iconY - iconHeight / 2, height, iconHeight};
                };
                const plain = await read(null);
                for (const size of [0, 6, 12, 30]) {
                    const {line, height, iconHeight} = await read(size);
                    if (Math.abs(line - plain.line) > 1)
                        wrong.push(`${popup} icon padding ${size}: text ${line} px below the icon, ${plain.line} without`);
                    if (height > Math.max(plain.height, iconHeight))
                        wrong.push(`${popup} icon padding ${size}: row ${height} px, icon ${iconHeight}, ${plain.height} without`);
                }
                settings.reset(key);
            }
            await use({});
            return wrong.length ? wrong.join("; ") : true;
        },
        // Q1: a title keeps room for the close button at its end, so it stays
        // put when the button shows. With the button switched off Center is
        // the middle and Right ends as far from the edge as Left starts,
        // whether the title or its card aligns it, and the Padding row
        // starts from the padding drawn. Left starts where the miniature does.
        async titleEnds() {
            const wrong = [];
            const {drawnPadding} = await load("src/shared/unstyledPadding.js");
            const VISIBLE = "window-preview-close-button-visible";
            const CASES = [["titles", "normal"], ["titles", "hover"], ["cards", "normal"], ["cards", "hover"]]
                .flatMap(entry => ["left", "center", "right"].map(align => [...entry, align]));
            for (const enhanced of [false, true]) {
                settings.set_boolean("window-preview-enhanced-style", enhanced);
                const [room, start] = enhanced ? [31, 31] : [22, 6];
                const ICON = "window-preview-icon-visible", CORNER = "window-preview-close-button-position";
                for (const visible of [true, false]) {
                    // The preview stays open while the style changes.
                    const button = {"windowPopups-closeButtons-normal": {options: {[VISIBLE]: visible}}};
                    await use(button);
                    const {card, title} = await openPreview(false);
                    title.text = "Short";
                    const read = async (raw, hovered) => {
                        card.set_hover(hovered);
                        await use({...raw, ...button});
                        await painted();
                        const [left, , width] = box(title);
                        const [x] = box(title.clutter_text);
                        const [textWidth] = title.clutter_text.get_layout().get_pixel_size();
                        return {before: x - left, after: left + width - x - textWidth};
                    };
                    for (const [part, state, align] of CASES) {
                        const id = `windowPopups-${part}-${state}`;
                        const name = `${enhanced ? "enhanced " : ""}${id} ${align} ${visible ? "with" : "without"} the button`;
                        const got = await read({[id]: {textHalign: align}}, state === "hover");
                        const right = {
                            left: got.before === 0,
                            center: Math.abs(got.after - got.before - (visible ? room - start : 0)) <= 1,
                            right: Math.abs(got.after - (visible ? room : 6)) <= 1,
                        }[align];
                        if (!right)
                            wrong.push(`${name}: ${JSON.stringify(got)}`);
                        if (state === "hover" || visible)
                            continue;
                        const kept = await read({[id]: {textHalign: align}, "windowPopups-titles-normal":
                            {textHalign: align, padding: drawnPadding(settings, "windowPopups", "titles")}}, false);
                        if (JSON.stringify(kept) !== JSON.stringify(got))
                            wrong.push(`${name}, with the padding of its row: ${JSON.stringify(kept)}, before ${JSON.stringify(got)}`);
                    }
                    if (!title.mapped)
                        wrong.push("The preview closed");
                    card.set_hover(false);
                    await closePreview();
                    // Beside the icon Left starts right after it, and past a
                    // close button in its own corner.
                    if (visible) {
                        const left = {"windowPopups-titles-normal": {textHalign: "left"}};
                        const icon = {"windowPopups-icons-normal": {options: {[ICON]: true}}};
                        const corner = {"windowPopups-closeButtons-normal": {options: {[VISIBLE]: true, [CORNER]: "top-left"}}};
                        for (const [name, raw, wanted] of [["beside the icon", icon, 6], ["beside the button", corner, start]]) {
                            await use({...left, ...raw});
                            const opened = await openPreview(false);
                            await painted();
                            const before = box(opened.title.clutter_text)[0] - box(opened.title)[0];
                            if (before !== wanted)
                                wrong.push(`${enhanced ? "enhanced " : ""}left ${name}: ${before}`);
                            await closePreview();
                        }
                    }
                }
            }
            settings.reset("window-preview-enhanced-style");
            await use({});
            return wrong.length ? wrong.join("; ") : true;
        },
        // N21: a gradient with an angle or mid point of its own is painted by
        // an effect on the close button, which goes with the gradient: once
        // it is off or the style gone, the button draws as before. The
        // popups stay open, as while the style is edited.
        async closeButtons() {
            const wrong = [];
            const background = gradient => ({background: custom("rgb(255,0,0)",
                {gradient: {enabled: gradient, source: "custom", color: "rgb(0,0,255)", angle: 40, midpoint: 30}})});
            const drawn = actor => `${actor.get_effects().map(effect => effect.get_name()).join()} ${actor.get_style()}`;
            for (const popup of ["windowPopups", "altTab"]) {
                for (const state of ["normal", "hover"]) {
                    const id = `${popup}-closeButtons-${state}`;
                    const visible = popup === "altTab"
                        ? {"altTab-closeButtons-normal": {options: {"grid-alt-tab-close-button-visible": true}}} : {};
                    const look = style => ({...visible, ...style ? {[id]: {...visible[id], ...style}} : {}});
                    await use(look(null));
                    const button = popup === "altTab" ? (await openAltTab(false)).cards[0]._closeButton
                        : find((await openPreview(false)).card.get_parent(), "simple-taskbar-preview-close");
                    button.hover = state === "hover";
                    const plain = drawn(button);
                    await use(look(background(true)));
                    const painted = drawn(button);
                    await use(look(background(false)));
                    const flat = drawn(button);
                    await use(look(background(true)));
                    await use(look(null));
                    const after = drawn(button);
                    if (!painted.startsWith("simple-taskbar-gradient"))
                        wrong.push(`${id} paints no gradient: ${painted}`);
                    if (flat.startsWith("simple-taskbar-gradient"))
                        wrong.push(`${id} with the gradient off: ${flat}`);
                    if (after !== plain)
                        wrong.push(`${id} without its style: ${after}, before it ${plain}`);
                    button.hover = false;
                    if (popup === "altTab")
                        closeAltTab();
                    else
                        await closePreview();
                }
            }
            await use({});
            return wrong.length ? wrong.join("; ") : true;
        },
        // The boxes of a title and a card with borders of their own: red on
        // the title, blue on the card, 3 px.
        async borders(popup) {
            const red = {border: custom("rgb(255,0,0)", {width: 3})};
            const blue = {border: custom("rgb(0,0,255)", {width: 3})};
            if (popup === "altTab") {
                await use({"altTab-titles-normal": red, "altTab-cards-normal": blue});
                const card = (await openAltTab(false)).cards[0];
                this.boxes = `title:${box(card._title).join()} card:${box(card).join()}`;
                return true;
            }
            closeAltTab();
            await use({"windowPopups-titles-normal": red, "windowPopups-cards-normal": blue});
            const {card, title} = await openPreview(false);
            this.boxes = `title:${box(title).join()} card:${box(card).join()}`;
            return true;
        },
        async finish() {
            closeAltTab();
            await closePreview();
            settings.reset("style-library");
            settings.reset("style-assignments");
            interfaceSettings.set_boolean("enable-hot-corners", savedHotCorners);
            delete globalThis.cardLook;
            return true;
        },
    };
    return true;
};
