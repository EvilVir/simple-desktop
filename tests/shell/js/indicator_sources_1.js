// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the indicators of the focused and the running applications each
// take the colour source of their own state, and that the progress fill and
// the attention spark of an application follow its indicator. Calculator is
// focused, Text Editor runs beside it.
async ext => {
    const {Cogl, Gio, GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const styles = await load("src/shared/styles.js");
    const {accentColor} = await load("src/shared/stylePlaces.js");
    const settings = ext._settings;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-progress-bars", true);
    settings.set_string("window-attention-action", "mark");
    const taskbar = ext._core.taskbarController;
    const appearance = taskbar._appearanceController;
    const control = taskbar._attentionController;
    const itemOf = id => taskbar.getOrderedApplicationItems()
        .find(entry => entry._taskbarApp?.get_id?.() === `org.gnome.${id}.desktop`);
    const windowOf = name => global.display.get_tab_list(0, null)
        .find(window => new RegExp(name, "i").test(window.get_wm_class() ?? ""));
    for (let i = 0; i < 100 && !(windowOf("TextEditor") && windowOf("Calculator")); i++)
        await sleep(100);
    Main.overview.hide();
    // A window that opens late can still take the focus: activate Calculator
    // until it kept it for half a second.
    for (let i = 0, kept = 0; i < 100 && kept < 5; i++) {
        kept = itemOf("Calculator")?._taskbarFocused ? kept + 1 : 0;
        if (!kept)
            Main.activateWindow(windowOf("Calculator"));
        await sleep(100);
    }
    const items = {focused: itemOf("Calculator"), running: itemOf("TextEditor")};
    if (!items.focused?._taskbarFocused || !items.running?._taskbarRunning || items.running._taskbarFocused)
        return `The test needs a focused Calculator and a running Text Editor: ${JSON.stringify([
            global.display.focus_window?.get_wm_class(),
            global.display.get_tab_list(0, null).map(window => window.get_wm_class()),
            taskbar.getOrderedApplicationItems().map(item =>
                [item._taskbarApp?.get_id?.(), item._taskbarRunning, item._taskbarFocused])])}`;

    // Attention on the running application, and progress on both.
    const {_attentionModel: model, _windowsForItem: getWindows} = control;
    control._attentionModel = {
        hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: () => "marked", sampleWindow: () => null, previewFinished: () => {},
    };
    control._windowsForItem = item => item === items.running ? [{marked: true}] : [];
    const progress = visible => ["Calculator", "TextEditor"].forEach(id =>
        ext._overlayModel._handleLauncherUpdate(`indicator-sources-${id}`, new GLib.Variant("(sa{sv})", [
            `application://org.gnome.${id}.desktop`,
            {"progress": new GLib.Variant("d", 0.5), "progress-visible": new GLib.Variant("b", visible)},
        ])));
    progress(true);

    const rgb = text => {
        const [, color] = Cogl.Color.from_string(text);
        return [color.red, color.green, color.blue].join();
    };
    const accent = new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).get_string("accent-color");
    const icon = Object.fromEntries(Object.entries(items).map(([state, item]) =>
        [state, rgb(appearance._iconColors.getColor(item._taskbarApp))]));
    // The colour the indicator of an item draws now, which is that of the
    // theme while no style gives it one.
    const drawn = item => item._taskbarIndicator.resolveColor(null).join();
    const theme = Object.fromEntries(Object.entries(items).map(([state, item]) => [state, drawn(item)]));
    // The colour each source gives.
    const COLORS = {
        theme: (item, state) => theme[state],
        custom: () => "200,30,140",
        accent: () => rgb(accentColor(accent)),
        dominant: (item, state) => icon[state],
    };
    const background = source => ({background: {source, color: "rgb(200,30,140)", transparency: 0}});
    const find = (actor, name) => (actor.style_class ?? "").includes(name) ? actor
        : actor.get_children().map(child => find(child, name)).find(Boolean) ?? null;
    const failures = [];
    // Else a wrong source could show the right colour.
    for (const state of ["focused", "running"]) {
        const colors = ["theme", "dominant", "accent", "custom"].map(source => COLORS[source](items[state], state));
        if (new Set(colors).size < 4)
            return `The colours of ${state} must differ: ${colors.join(" ")}`;
    }
    // Each state: what its indicator draws, and what follows it.
    const check = async (label, wanted) => {
        await sleep(500);
        for (const [state, source] of Object.entries(wanted)) {
            const item = items[state];
            const expected = COLORS[source](item, state);
            const seen = {indicator: drawn(item)};
            // Theme leaves the fill the blue of the stylesheet.
            const fill = find(item, "progress-bar-fill");
            const {red, green, blue} = fill.get_theme_node().get_background_color();
            seen.fill = source === "theme" && !(fill.get_style() ?? "").includes("background-color")
                ? expected : [red, green, blue].join();
            if (state === "running")
                seen.spark = item._taskbarAttentionBorder._color.slice(0, 3).join();
            for (const [part, value] of Object.entries(seen)) {
                if (value !== expected)
                    failures.push(`${label}, ${state} ${part}: ${value}, not ${source} ${expected}`);
            }
        }
    };
    const others = {
        "appButtons-progress-normal": {options: {"progress-bar-follow-indicator-colors": true}},
        "appButtons-buttons-attention": {options: {"window-attention-spark-enabled": true}},
    };
    const use = raw => {
        const set = styles.normalizeSet({name: "Sources", partsRevision: styles.SET_PARTS_REVISION,
            styles: {...others, ...raw}});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {sources: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:sources", set)));
    };
    const ACTIVE = "appButtons-indicators-active";
    const RUNNING = "appButtons-indicators-running";
    const SOURCES = ["theme", "dominant", "accent", "custom"];

    // Focused app alone leaves Running to the theme (N42).
    for (const source of ["dominant", "accent", "custom"]) {
        use({[ACTIVE]: background(source)});
        await check(`Focused ${source}`, {focused: source, running: "theme"});
    }
    // Focused app without a style, or with one that inherits, takes Running.
    for (const source of ["dominant", "accent", "custom"]) {
        use({[RUNNING]: background(source)});
        await check(`Running ${source}`, {focused: source, running: source});
    }
    use({[RUNNING]: background("dominant"), [ACTIVE]: {inherit: [...styles.INHERIT_FIELDS]}});
    await check("Running dominant, Focused inherits", {focused: "dominant", running: "dominant"});
    // Two sources, also Theme of its own.
    for (const focused of SOURCES) {
        for (const running of SOURCES) {
            if (focused === running)
                continue;
            use({[ACTIVE]: background(focused), [RUNNING]: background(running)});
            await check(`Focused ${focused}, Running ${running}`, {focused, running});
        }
    }
    // None paints nothing, not the grey of a missing colour, and Icon Dominant
    // fades by its Color transparency and the Transparency.
    const drawnAlpha = async raw => {
        use({[RUNNING]: {background: raw}});
        await sleep(500);
        return items.running._taskbarIndicator._resolveColors(null)[0].alpha;
    };
    const none = await drawnAlpha({source: "none"});
    const faded = await drawnAlpha({source: "dominant", colorTransparency: 50, transparency: 50});
    // An app whose icon has no colour to read fades too.
    const {getColor} = appearance._iconColors;
    appearance._iconColors.getColor = () => null;
    const missing = appearance.indicatorColor(items.running);
    appearance._iconColors.getColor = getColor;
    if (missing !== "rgba(230, 230, 230, 0.250)")
        failures.push(`An app without an icon colour draws ${missing}`);
    if (none !== 0 || Math.abs(faded - 64) > 1)
        failures.push(`None draws the alpha ${none}, Icon Dominant at 50 and 50 % ${faded}`);
    use({});
    await check("No indicator style", {focused: "theme", running: "theme"});

    progress(false);
    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    for (const key of ["style-library", "style-assignments", "show-progress-bars", "window-attention-action"])
        settings.reset(key);
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return failures.length ? failures.join("; ") : true;
}
