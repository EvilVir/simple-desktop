// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Alt-Tab titles inherit their style state by state
ext => {
    // globalThis.altTabTitleMatrix(look, ext) styles the titles of the set in use
    // (none, Dark Acrylic or Light Acrylic) in each inheritance case, reads the title of
    // a card in each of its states and returns the cells that differ from
    // the expected resolution (an empty list when all match).
    const {Clutter, Gio, GLib, Pango} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // The cards open in the middle of the monitor, and one under the pointer
    // is hovered: away() takes the pointer to the left edge, whatever ran
    // before, and back() returns it. A session starts with the pointer in the
    // hot corner, which holds a move out of it on one axis and opens the
    // Overview on a move into it, so it is off in between.
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const pointerStart = global.get_pointer().slice(0, 2);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const movePointer = async (x, y) => {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(100);
        const reached = global.get_pointer().slice(0, 2);
        return reached.join() === `${x},${y}` || `pointer at ${reached} instead of ${x},${y}`;
    };
    globalThis.altTabPointer = {
        away: async () => {
            desktop.set_boolean("enable-hot-corners", false);
            await wait(100);
            const {x, y, height} = Main.layoutManager.primaryMonitor;
            return movePointer(x + 20, y + Math.round(height / 2));
        },
        back: async () => {
            const result = await movePointer(...pointerStart);
            desktop.reset("enable-hot-corners");
            pointer.run_dispose();
            delete globalThis.altTabPointer;
            return result;
        },
    };
    const STATES = ["normal", "hover", "pressed", "attention"];
    const shadow = spread => ({spread, transparency: 0, color: "rgb(255,0,255)"});
    const text = (color, transparency = 0) => color
        ? {source: "custom", color, transparency} : {source: "theme", color: "rgb(255,255,255)", transparency};
    // Every text field a title draws, each with a value the theme does not
    // give: what a title takes from its own style or the state above it.
    const full = {text: text("rgb(255,0,0)"), font: {family: "Serif", size: 17, weight: 700},
        textHalign: "right", textShadow: shadow(3),
        background: {source: "custom", color: "rgb(0,0,255)", transparency: 0}};
    // St draws the 17 pt of the style at 96 dpi.
    const FULL = {color: "#ff0000ff", font: "Serif/23/700", halign: 1, shadow: 3, background: "#0000ffff",
        opacity: 255};
    const green = {text: text("rgb(0,255,0)")};
    // A look that leaves the text alone: a style of only shape or shadows
    // keeps the look of the element (stylePlaces.js:isShapeOnlyStyle).
    const framed = {border: {source: "custom", color: "rgb(1,2,3)", width: 1, transparency: 0}};
    // The text shadow of each card state, which a title draws only while it
    // has no style (windowThumbnailStyle.js:syncTitleStyle).
    const CARD_SHADOWS = {normal: 5, hover: 6, pressed: 7, attention: 9};
    // The text an Acrylic set gives the titles of its cards: on the left,
    // in the colour of its Normal card where it has one.
    const ACRYLIC = {darkAcrylic: {halign: 0, color: "#ffffffff"}, lightAcrylic: {halign: 0, color: "#182030ff"}};
    const acrylicText = look => ACRYLIC[look] ?? {};
    const measure = card => {
        const node = card._title.get_theme_node();
        const font = node.get_font();
        const [aligned, halign] = node.lookup_double("-simple-taskbar-text-halign", true);
        return {
            color: node.get_foreground_color().to_string(),
            font: `${font.get_family()}/${Math.round(font.get_size() / Pango.SCALE)}/${font.get_weight()}`,
            halign: aligned ? halign : null,
            shadow: node.get_text_shadow()?.blur ?? null,
            background: node.get_background_color().to_string(),
            opacity: card._title.clutter_text.opacity,
        };
    };
    // The cases: the title styles and, per state, the fields expected from
    // them over the theme (an unstyled title: those of the card).
    const cases = [
        // The Acrylic sets put the text of every card on the left in the
        // colour of the Normal card (Light Acrylic: near black, readable on
        // the selected card too): Hover takes it from Normal and Pressed
        // from Hover, and the Attention card here takes everything but its
        // text shadow from Normal.
        {name: "no title style", titles: {}, cards: true, expected: (state, look) => ({shadow: CARD_SHADOWS[state],
            ...acrylicText(look)})},
        {name: "normal styled, the others inherit it", titles: {normal: full}, cards: true,
            expected: () => FULL},
        {name: "hover with its own style, no inherit", titles: {normal: full, hover: green}, cards: true,
            expected: state => (state === "hover" ? {color: "#00ff00ff"} : FULL)},
        {name: "hover inherits listed fields", titles: {normal: full,
            hover: {...green, inherit: ["font", "textAlign", "textShadow", "background"]}}, cards: true,
        expected: state => (state === "hover" ? {...FULL, color: "#00ff00ff"} : FULL)},
        {name: "normal without a text shadow, the others inherit it", titles: {normal: green}, cards: true,
            expected: () => ({color: "#00ff00ff"})},
        {name: "pressed own, attention inherits only the shadow", cards: true, titles: {normal: full,
            pressed: green, attention: {text: text("rgb(255,255,0)"), inherit: ["textShadow"]}},
        expected: state => ({pressed: {color: "#00ff00ff"},
            attention: {color: "#ffff00ff", shadow: 3}}[state] ?? FULL)},
        // A title with only a text shadow or a shape keeps the text of its
        // card, and draws the text shadow of the card unless it has one.
        {name: "titles with only a text shadow or a shape", cards: true,
            titles: {normal: {textShadow: shadow(3)}, hover: {radius: 0}},
            expected: (state, look) => ({shadow: state === "hover" ? CARD_SHADOWS.hover : 3,
                ...acrylicText(look)})},
        {name: "theme text transparency", titles: {normal: {text: text(null, 50)}, hover: framed,
            attention: {...framed, inherit: ["text"]}},
        expected: state => (state === "hover" ? {} : {opacity: 128})},
    ];
    // The look of the Windows XP theme rebuilds the extension, so each call
    // takes the extension state of the moment.
    globalThis.altTabTitleMatrix = async (look, ext) => {
        const settings = ext._settings;
        const [styles, thumbnails, popupModule] = await Promise.all(["src/shared/styles.js",
            "src/windowSwitching/windowThumbnailStyle.js", "src/windowSwitching/gridAltTabPopup.js"].map(load));
        const library = styles.parseLibrary(settings.get_string("style-library"));
        const base = look in ACRYLIC
            ? styles.librarySet(library, styles.builtinSetRef(look)).styles : {};
        const normalText = base["altTab-cards-normal"]?.text;
        if (look in ACRYLIC && (normalText?.source === "custom" ? `#${normalText.color.match(/[0-9]+/g)
            .map(channel => Number(channel).toString(16).padStart(2, "0")).join("")}ff` : undefined) !==
            ACRYLIC[look].color)
            return [`${look}: the Normal card text is ${JSON.stringify(normalText)}, not ${ACRYLIC[look].color}`];
        const use = (titles, cards) => {
            // Each case gives the titles its own styles, not those of the set.
            // The miniatures go too: their border takes the colour of the
            // icon, and the stand-in window of read() has none.
            const raw = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(base)))
                .filter(([id]) => !/^altTab-(titles|miniatures)-/.test(id)));
            for (const [state, style] of Object.entries(titles))
                raw[`altTab-titles-${state}`] = style;
            for (const [state, spread] of Object.entries(cards ? CARD_SHADOWS : {})) {
                // A card state the set leaves out inherits its look, as
                // it would without the text shadow given here.
                const card = raw[`altTab-cards-${state}`] ??= {inherit: [...styles.INHERIT_FIELDS]};
                card.textShadow = shadow(spread);
                if (card.inherit)
                    card.inherit = card.inherit.filter(field => field !== "textShadow");
            }
            const set = styles.normalizeSet({name: "Titles", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {titles: set}}));
            settings.set_value("style-assignments",
                new GLib.Variant("a{ss}", styles.setAssignments("user:titles", set)));
        };
        // Reads the first card in each state.
        const read = async () => {
            const grid = ext._gridAltTabController;
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new popupModule.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            if (!popup.get_parent())
                Main.uiGroup.add_child(popup);
            if (!popup._switcherList.get_parent())
                popup.add_child(popup._switcherList);
            popup.visible = true;
            const list = popup._switcherList;
            const card = list.cards[0];
            const window = card.window;
            const values = {};
            try {
                for (const state of STATES) {
                    list.highlight(state === "hover" ? 0 : -1);
                    if (state !== "hover")
                        card.remove_style_pseudo_class("selected");
                    card.pointerPressed = state === "pressed";
                    card.window = state === "attention" ? new Proxy(window, {get: (target, key) =>
                        key === "demands_attention" ? true
                            : typeof target[key] === "function" ? target[key].bind(target) : target[key]}) : window;
                    list._syncCardStyle(card);
                    await wait(150);
                    const shown = thumbnails.thumbnailState(card.window,
                        {pressed: card.pointerPressed, highlighted: card.has_style_pseudo_class("selected") || card.hover});
                    values[state] = {...measure(card), state: shown};
                }
            } finally {
                card.window = window;
                card.pointerPressed = false;
                popup.destroy();
            }
            return values;
        };
        // The theme look of each state: every title state styled with a
        // look no text reads.
        use(Object.fromEntries(STATES.map(state => [state, framed])), false);
        const theme = await read();
        const differences = [];
        for (const {name, titles, cards, expected} of cases) {
            use(titles, cards);
            const actual = await read();
            for (const state of STATES) {
                const want = {...theme[state], ...expected(state, look), state};
                for (const [field, value] of Object.entries(want)) {
                    if (actual[state][field] !== value)
                        differences.push(`${look} / ${name} / ${state} / ${field}: expected ${value}, got ${actual[state][field]}`);
                }
            }
        }
        return differences;
    };
    return true;
};
