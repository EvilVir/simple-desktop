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
// screenshot in cardLook.boxes (F31, F40, F42). paddings() stores the start
// value of the Padding rows of each window, Start menu and bar part (F39).
// finish() puts everything back.
async ext => {
    const {GLib, Gio} = imports.gi;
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
        // F39: storing the padding the Padding rows of a part start from
        // (unstyledPadding.js) moves nothing. A styled bar or panel button
        // lays out differently from the theme whatever its padding, so those
        // compare with a style of only corners. The Alt-Tab cards and titles
        // are fixed by their largest state (gridAltTabPopup.js:cardChrome) and
        // the Start menu buttons pad unlike each other, so their start value
        // is compared with the padding of the theme.
        async paddings() {
            const {unstyledPadding} = await load("src/shared/unstyledPadding.js");
            const snap = root => {
                const out = [];
                const walk = (actor, path) => {
                    if (!actor.mapped)
                        return;
                    out.push(`${path}=${box(actor).join()}`);
                    actor.get_children().forEach((child, index) => walk(child, `${path}/${index}`));
                };
                walk(root, "r");
                return out;
            };
            const moved = (base, got) => (got.length !== base.length ? `${base.length} actors, then ${got.length}`
                : got.filter((line, index) => line !== base[index]).slice(0, 2).join("; "));
            const barRoot = () => {
                let actor = editorItem();
                while (actor.get_parent() !== Main.layoutManager.uiGroup)
                    actor = actor.get_parent();
                return actor;
            };
            const startMenu = () => ext._core.startButtonController._menuController.startMenu;
            const VIEWS = {
                // The popup and its previews: a padding of the style takes the
                // place of the room the scroll view keeps for its scroll bars,
                // so only the scroll view inside the popup changes.
                preview: {open: async () => {
                    await openPreview(false);
                    const popup = previewMenu().box;
                    const cards = [];
                    const collect = actor => (actor.has_style_class_name?.("simple-taskbar-preview-item")
                        ? cards.push(actor) : actor.get_children().forEach(collect));
                    collect(popup);
                    return [popup, ...cards];
                }, close: closePreview},
                altTab: {open: async () => openAltTab(false), close: async () => closeAltTab()},
                start: {open: async () => {
                    startMenu().open();
                    await sleep(600);
                    return startMenu()._menu.box;
                }, close: async () => {
                    startMenu().close();
                    await sleep(400);
                }},
                bar: {open: async () => {
                    await sleep(400);
                    return barRoot();
                }, close: async () => {}},
            };
            const PARTS = [["preview", "windowPopups", ["popups", "titles", "icons", "miniatures", "cards"]],
                ["altTab", "altTab", ["popups", "icons", "miniatures"]],
                ["start", "startMenu", ["popups", "apps", "search", "headings", "footer"]],
                ["bar", "taskbar", ["bar"]], ["bar", "appButtons", ["buttons"]],
                ["bar", "otherButtons", ["buttons", "showDesktop"]]];
            const corners = {radius: 3, inherit: styles.INHERIT_FIELDS.filter(field => field !== "radius")};
            const look = async (view, raw) => {
                await use(raw);
                const roots = [await VIEWS[view].open()].flat();
                // The first root alone, the others with all they hold.
                const shot = [`popup=${box(roots[0]).join()}`, ...roots.slice(1).flatMap(snap)];
                if (roots.length === 1)
                    shot.push(...snap(roots[0]));
                await VIEWS[view].close();
                return shot;
            };
            const wrong = [];
            settings.set_boolean("windows-start-menu-enabled", true);
            await sleep(800);
            for (const enhanced of [false, true]) {
                settings.set_boolean("window-preview-enhanced-style", enhanced);
                settings.set_boolean("grid-alt-tab-enhanced-style", enhanced);
                for (const [view, group, parts] of PARTS) {
                    if (enhanced && !["preview", "altTab"].includes(view))
                        continue;
                    for (const part of parts) {
                        const id = `${group}-${part}-normal`;
                        const base = await look(view, view === "bar" ? {[id]: corners} : {});
                        const padding = unstyledPadding(settings, group, part);
                        const got = await look(view, {[id]: view === "bar" ? {...corners, padding} : {padding}});
                        const change = moved(base, got);
                        if (change)
                            wrong.push(`${enhanced ? "enhanced " : ""}${group} ${part} at ${Object.values(padding)}: ${change}`);
                    }
                }
                await use({});
                const card = (await openAltTab(false)).cards[0];
                const drawn = [["altTab", "cards", card], ["altTab", "titles", card._title]];
                // The Start menu buttons pad unlike each other: the rows start
                // from the icon and footer buttons.
                if (!enhanced) {
                    startMenu().open();
                    await sleep(600);
                    drawn.push(["startMenu", "buttons", find(startMenu()._menu.box, "simple-taskbar-windows-start-icon-button")]);
                }
                for (const [group, part, actor] of drawn) {
                    const node = actor.get_theme_node();
                    const padding = [0, 1, 2, 3].map(side => node.get_padding(side)).join();
                    const shown = Object.values(unstyledPadding(settings, group, part)).join();
                    if (padding !== shown)
                        wrong.push(`${enhanced ? "enhanced " : ""}${group} ${part}: rows ${shown}, drawn ${padding}`);
                }
                closeAltTab();
                if (!enhanced) {
                    startMenu().close();
                    await sleep(400);
                }
            }
            for (const key of ["windows-start-menu-enabled", "window-preview-enhanced-style", "grid-alt-tab-enhanced-style"])
                settings.reset(key);
            await use({});
            return wrong.length ? wrong.join("; ") : true;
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
