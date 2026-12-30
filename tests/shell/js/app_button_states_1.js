// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that each state of the application buttons draws its own style and the theme look of the others
// Sets up global.testAppStates. The calculator is the focused application,
// the text editor runs and Weather is only pinned. check(name) applies the
// set of a case, puts the button in its state and returns true when it
// draws what the case expects, or what it drew. finish() puts everything
// back.
async () => {
    const {Clutter, GLib, Gio} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // Every read waits for a painted frame, which runs the laters that
    // restyle on a state change.
    const painted = () => new Promise(resolve => {
        const id = global.stage.connect("after-paint", () => {
            global.stage.disconnect(id);
            resolve();
        });
        global.stage.queue_redraw();
    });
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ext = () => extension.stateObj;
    const settings = () => ext()._settings;
    const taskbar = () => ext()._core.taskbarController;
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const saved = {hotCorners: interfaceSettings.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps")};
    interfaceSettings.set_boolean("enable-hot-corners", false);
    const CALC = "org.gnome.Calculator.desktop";
    const EDITOR = "org.gnome.TextEditor.desktop";
    const WEATHER = "org.gnome.Weather.desktop";
    global.settings.set_strv("favorite-apps", [CALC, EDITOR, WEATHER]);
    settings().set_boolean("windows-start-menu-enabled", true);
    settings().set_string("window-attention-action", "mark");
    settings().set_int("window-attention-repeat-count", 0);

    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const away = () => move(640, 300);
    const box = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [width, height] = actor.get_transformed_size().map(Math.round);
        return {x, y, width, height};
    };
    const hover = actor => {
        const {x, y, width, height} = box(actor);
        move(x + Math.round(width / 2), y + Math.round(height / 2));
    };
    // A loaded machine takes longer to focus, map and restyle.
    const until = async (ready, what) => {
        for (let waited = 0; !ready(); waited += 50) {
            if (waited >= 20000)
                throw new Error(`${what} did not happen`);
            await sleep(50);
        }
    };
    away();

    const item = id => taskbar().getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === id &&
        entry.mapped);
    const calculator = () => item(CALC);
    const editor = () => item(EDITOR);
    const weather = () => item(WEATHER);
    const focusCalculator = () => global.get_window_actors().map(actor => actor.meta_window)
        .find(window => window.get_wm_class() === "org.gnome.Calculator")?.activate(global.get_current_time());
    // A window that maps late can take the focus: the calculator has it
    // when it still has it a moment later.
    const focusSettled = async () => {
        for (let attempt = 0; attempt < 5; attempt++) {
            focusCalculator();
            await until(() => calculator()?._taskbarFocused, "The calculator focus");
            await sleep(400);
            if (calculator()._taskbarFocused)
                return;
        }
        throw new Error("The calculator keeps losing the focus");
    };

    // The set of a case, every field the style leaves out inherited, as the
    // editor stores a new state style.
    const use = async raw => {
        if (!raw) {
            settings().reset("style-library");
            settings().reset("style-assignments");
        } else {
            const set = styles.normalizeSet({name: "States", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
            settings().set_string("style-library", JSON.stringify({version: 2, sets: {states: set}}));
            settings().set_value("style-assignments",
                new GLib.Variant("a{ss}", styles.setAssignments("user:states", set)));
        }
        await sleep(300);
    };
    const own = fields => ({...fields, inherit: styles.INHERIT_FIELDS.filter(field => !(field in fields))});
    const GRADIENT = {enabled: false, source: "custom", color: "rgb(0,0,0)", angle: 180, midpoint: 50};
    const fill = (color, transparency = 0, source = "custom") => ({source, color, transparency, gradient: GRADIENT});
    const line = (color, source = "custom") => ({source, color, width: 3, transparency: 0});
    const OFF = {source: "theme", color: "rgb(0,0,0)", width: 3, transparency: 0};
    const YELLOW = "rgb(255,220,0)";

    // What a layer draws: its opacity, background and top border.
    const channels = color => [color.red, color.green, color.blue, color.alpha];
    const drawn = actor => {
        const node = actor.get_theme_node();
        const [gradient, start, end] = node.get_background_gradient();
        return {opacity: actor.opacity, background: channels(node.get_background_color()),
            gradient: gradient ? [channels(start), channels(end)] : null,
            border: node.get_border_width(0) && node.get_border_color(0).alpha ? channels(node.get_border_color(0)) : null,
            borderWidth: node.get_border_width(0)};
    };
    const layer = target => drawn(target._taskbarHighlight);
    const dominant = target => taskbar()._appearanceController.dominantColor(target).slice(0, 3);
    const near = (a, b, tolerance = 2) => a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
    const indicator = target => taskbar()._appearanceController.resolvedIndicatorColor(target).slice(0, 3);

    // The attention mark of an item, from a model that marks its window.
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
    const mark = async raw => {
        await use(raw);
        setAttention(weather(), true);
        await sleep(300);
        await painted();
        const look = drawn(weather()._taskbarAttentionMark);
        setAttention(null, false);
        return look;
    };
    const startButton = () => ext()._core.startButtonController;
    const startMenu = () => startButton()._menuController.startMenu;
    const openStart = async raw => {
        await use(raw);
        startMenu().open();
        await until(() => startButton().actor.checked, "The Start menu opening");
        await sleep(300);
        await painted();
        const look = drawn(startButton()._hover);
        startMenu().close(false);
        await sleep(300);
        return look;
    };
    const atRest = async (raw, target) => {
        away();
        await use(raw);
        await painted();
        return layer(target());
    };
    const hovered = async (raw, target) => {
        away();
        await use(raw);
        hover(target());
        await until(() => target().hover || target().has_style_pseudo_class("hover"), "The hover");
        await sleep(300);
        await painted();
        const look = layer(target());
        away();
        return look;
    };
    const result = (ok, value) => ok || JSON.stringify(value);

    // Each case: its look and whether it is right.
    const CASES = {
        // F14: Transparency 50 % draws half of the colour, as in every
        // other state, not the stock focus level of 1.75 times it.
        "focused transparency": async () => {
            const look = await atRest({"appButtons-buttons-active": own({background: fill("rgb(230,0,230)", 50)})},
                calculator);
            return result(near(look.background, [230, 0, 230, 128]) && !look.border, look);
        },
        // F15: the Border Color of Focused app from the icon.
        "focused border from the icon": async () => {
            const look = await atRest({"appButtons-buttons-active": own({border: line(YELLOW, "dominant")})},
                calculator);
            return result(look.border && near(look.border.slice(0, 3), dominant(calculator())) && look.borderWidth === 3,
                {look, dominant: dominant(calculator())});
        },
        // F18: the Background of Focused hover from the icon.
        "focused hover background from the icon": async () => {
            const look = await hovered({"appButtons-buttons-focusedHover": own({background: fill(YELLOW, 0, "dominant")})},
                calculator);
            return result(near(look.background.slice(0, 3), dominant(calculator())), {look, dominant: dominant(calculator())});
        },
        // F4: Focused hover draws its Border.
        "focused hover border": async () => {
            const look = await hovered({"appButtons-buttons-focusedHover": own({border: line(YELLOW)})}, calculator);
            return result(look.border && near(look.border, [255, 220, 0, 255]) && look.borderWidth === 3, look);
        },
        // F4: the open Start button draws the Border of Open, none while it
        // is off, and that of Hover while Open has no style.
        "open border": async () => {
            const hoverBorder = {"appButtons-buttons-hover": own({border: line(YELLOW)})};
            const inherited = await openStart(hoverBorder);
            const ownBorder = await openStart({...hoverBorder,
                "appButtons-buttons-open": own({border: line("rgb(0,230,60)")})});
            const off = await openStart({...hoverBorder, "appButtons-buttons-open": own({border: OFF})});
            return result(inherited.border && near(inherited.border, [255, 220, 0, 255]) &&
                ownBorder.border && near(ownBorder.border, [0, 230, 60, 255]) && !off.border,
            {inherited, ownBorder, off});
        },
        // F12: Hover and Attention with their Border off draw none over
        // the Border of Running, neither its border nor the theme's.
        "hover border off": async () => {
            const look = await hovered({"appButtons-buttons-running": own({border: line(YELLOW)}),
                "appButtons-buttons-hover": own({border: OFF})}, weather);
            return result(!look.border, look);
        },
        "attention border off": async () => {
            const look = await mark({"appButtons-buttons-running": own({border: line(YELLOW)}),
                "appButtons-buttons-attention": own({border: OFF})});
            return result(!look.border, look);
        },
        // F6: an Attention state without a style draws the theme mark,
        // never the look of Hover or Focused app.
        "unstyled attention": async () => {
            away();
            const theme = await mark(null);
            const underHover = await mark({"appButtons-buttons-hover": own({background: fill("rgb(0,0,0)")})});
            const underFocused = await mark({"appButtons-buttons-active": own({background: fill("rgb(230,0,230)"),
                border: line(YELLOW)})});
            return result(JSON.stringify(underHover) === JSON.stringify(theme) &&
                JSON.stringify(underFocused) === JSON.stringify(theme), {theme, underHover, underFocused});
        },
        // F3: a Normal style whose only switch, Text Color, is off again
        // with its colour kept, and Background and Border as in a new
        // style, leaves every state untouched: the focused button keeps
        // the theme highlight. A parked Background or Border would keep
        // it styled (background_off_surfaces).
        "parked colour": async () => {
            const theme = await atRest(null, calculator);
            const parked = await atRest({"appButtons-buttons-normal": {text: {source: "theme", color: "rgb(230,0,0)",
                transparency: 0}}}, calculator);
            return result(JSON.stringify(parked) === JSON.stringify(theme) && theme.background[3] > 0,
                {theme, parked});
        },
        // F19: Highlight Hovered Apps off draws no hover highlight, a styled
        // one neither.
        "hover switch off": async () => {
            settings().set_boolean("classic-highlight-appicon-hover", false);
            const look = await hovered({"appButtons-buttons-hover": own({background: fill("rgb(230,0,230)")})},
                weather);
            settings().reset("classic-highlight-appicon-hover");
            return result(look.opacity === 0, look);
        },
        // F5: a style of Focused app colours only the focused indicator;
        // the running one keeps the colour of the theme.
        "focused indicator only": async () => {
            await use(null);
            const theme = indicator(editor());
            await use({"appButtons-indicators-active": {background: fill("rgb(230,0,230)")}});
            const focused = indicator(calculator());
            const running = indicator(editor());
            return result(near(focused, [230, 0, 230]) && near(running, theme), {theme, focused, running});
        },
        // F20: Highlight the Focused App off takes the highlight away, not
        // the colour of the focused indicator.
        "focused indicator without highlight": async () => {
            await use(null);
            const on = indicator(calculator());
            settings().set_boolean("classic-focus-highlight", false);
            await sleep(300);
            const off = indicator(calculator());
            const look = layer(calculator());
            settings().reset("classic-focus-highlight");
            await sleep(300);
            return result(near(on, off) && !near(on, indicator(editor())), {on, off, running: indicator(editor()), look});
        },
        // The trash and the miniature of a minimized window draw each state
        // of the buttons as a pinned application does: they drew the theme
        // highlight, without the border and shadow of the style.
        "locations": async () => {
            const window = global.get_window_actors().map(actor => actor.meta_window)
                .find(entry => entry.get_wm_class() === "org.gnome.TextEditor");
            const location = minimized => [...taskbar()._appButtons.values()].find(entry => entry.mapped &&
                entry._taskbarApp._simpleTaskbarLocation &&
                Boolean(entry._taskbarApp._simpleTaskbarMinimizedWindow) === minimized);
            const keys = ["taskbar-show-locations", "taskbar-show-minimized-windows"];
            const shadow = {color: "rgb(200,0,0)", transparency: 0, size: 2, spread: 5, offset: 0, angle: 180};
            const raw = {"appButtons-buttons-normal": own({background: fill("rgb(0,90,200)"), border: line(YELLOW)}),
                "appButtons-buttons-hover": own({background: fill("rgb(230,0,230)"), border: line(YELLOW), shadow})};
            const look = target => ({...layer(target), radius: target._taskbarHighlight.get_theme_node().get_border_radius(0),
                shadow: target._taskbarHighlightHost.get_effect("simple-taskbar-style-effects")?._shadow ?? null,
                theme: target._taskbarHighlightBorder.visible});
            try {
                keys.forEach(key => settings().set_boolean(key, true));
                window.minimize();
                await until(() => location(false) && location(true), "The trash and the miniature");
                const looks = {rest: [], hover: []};
                for (const target of [weather, () => location(false), () => location(true)]) {
                    await atRest(raw, target);
                    looks.rest.push(look(target()));
                    hover(target());
                    await until(() => target().hover, "The hover");
                    await sleep(300);
                    await painted();
                    looks.hover.push(look(target()));
                }
                const same = ([app, ...others]) => others.every(other => JSON.stringify(other) === JSON.stringify(app));
                return result(same(looks.rest) && same(looks.hover) && looks.hover[0].shadow &&
                    near(looks.rest[0].background, [0, 90, 200, 255]) &&
                    near(looks.hover[0].background, [230, 0, 230, 255]), looks);
            } finally {
                away();
                window.unminimize();
                keys.forEach(key => settings().reset(key));
            }
        },
    };

    global.testAppStates = {
        async ready() {
            Main.overview.hide();
            await until(() => !Main.overview.visible, "The overview hiding");
            await focusSettled();
            await until(() => editor()?._taskbarRunning, "The text editor");
            return true;
        },
        async check(name) {
            await focusSettled();
            try {
                return await CASES[name]();
            } finally {
                away();
                await use(null);
            }
        },
        async finish() {
            setAttention(null, false);
            away();
            for (const key of ["style-assignments", "style-library", "windows-start-menu-enabled",
                "window-attention-action", "window-attention-repeat-count"])
                settings().reset(key);
            global.settings.set_strv("favorite-apps", saved.favorites);
            interfaceSettings.set_boolean("enable-hot-corners", saved.hotCorners);
            delete global.testAppStates;
            await sleep(300);
            return true;
        },
    };
    return true;
};
