// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Icon Dominant draws the colour of the own icon of each element
async ext => {
    const {GLib, Gio, GdkPixbuf, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const {IconDominantColorCache} = await import(extension.dir.get_child("src/taskbar/iconDominantColor.js").get_uri());
    const settings = ext._settings;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = {
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps"),
        colors: new IconDominantColorCache(),
    };
    desktop.set_boolean("enable-hot-corners", false);
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]);
    const taskbar = ext._core.taskbarController;
    const tray = ext._trayOverflowController;
    state.indicator = global.testStatusIcon(tray._button.constructor, "Icon dominant indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-icon-dominant", state.indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    settings.set_boolean("show-progress-bars", true);
    Main.overview.hide();
    await sleep(800);

    // Every colour below has Icon Dominant over a parked red: red would be
    // the parked Custom colour drawn in place of the colour of the icon.
    const RED = "rgb(255,0,0)";
    const dominant = {source: "dominant", color: RED, transparency: 0};
    const use = async raw => {
        const set = styles.normalizeSet({name: "Icon dominant", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {dominant: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:dominant", set)));
        await sleep(1000);
    };
    const calculator = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor._taskbarApp?.get_id?.() === "org.gnome.Calculator.desktop");
    // Whether a style holds a colour, [r, g, b] as rgba(r, g, b, ...), and
    // not the parked red.
    const holds = (css, color) => Boolean(color) && !/rgba?[(]255, ?0, ?0[,)]/.test(css) &&
        new RegExp(`rgba?[(]${color.slice(0, 3).map(Math.round).join(", ?")}[,)]`).test(css);
    const descendants = (root, test) => {
        const found = [];
        const walk = actor => {
            if (test(actor))
                found.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(root);
        return found;
    };

    const CASES = {
        // F2: Text Color takes the colour of the icon of the application.
        "app label text": async () => {
            await use({"appButtons-buttons-normal": {text: dominant}});
            const item = calculator();
            const expected = taskbar._appearanceController.dominantColor(item);
            // St draws the last text colour of the style: the colour of the
            // state, after that of the labels.
            const style = item._taskbarLabel.get_style() ?? "";
            const css = [...style.matchAll(/(?:^|[; ])color: [^;]*;/g)].at(-1)?.[0] ?? "";
            return holds(css, expected) || JSON.stringify({expected, style});
        },
        // F9: Fill color Icon Dominant fills with the colour of the icon, not
        // with that of the running indicators.
        "progress fill": async () => {
            await use({"appButtons-progress-normal": {options: {"progress-bar-fill-icon-color": true,
                "progress-bar-follow-indicator-colors": true, "progress-bar-color": RED}}});
            ext._overlayModel._handleLauncherUpdate("icon-dominant", new GLib.Variant("(sa{sv})", [
                "application://org.gnome.Calculator.desktop",
                {"progress": new GLib.Variant("d", 0.5), "progress-visible": new GLib.Variant("b", true)},
            ]));
            await sleep(800);
            const item = calculator();
            const expected = taskbar._appearanceController.dominantColor(item);
            const fill = descendants(item, actor => (actor.style_class ?? "").includes("progress-bar-fill"))[0];
            const css = fill?.get_style() ?? "";
            ext._overlayModel._handleLauncherUpdate("icon-dominant", new GLib.Variant("(sa{sv})", [
                "application://org.gnome.Calculator.desktop",
                {"progress-visible": new GLib.Variant("b", false)},
            ]));
            return holds(css, expected) || JSON.stringify({expected, css});
        },
        // F11: the hovered Start button takes the colour of its own icon.
        "start button": async () => {
            await use({"appButtons-buttons-hover": {background: dominant}});
            const start = ext._core.startButtonController;
            const expected = state.colors.getIconColor?.(start._icon.gicon) ?? null;
            start.actor.set_hover(true);
            start._syncHighlight();
            await sleep(500);
            const css = [start._hover, start._elementLayer].map(layer => layer?.get_style() ?? "").join(" ");
            start.actor.set_hover(false);
            start._syncHighlight();
            return holds(css, expected) || JSON.stringify({expected, css});
        },
        // F11: a tray item takes the colour of its own icon.
        "tray item": async () => {
            await use({"trayPopups-trayItems-normal": {background: dominant, border: {...dominant, width: 2},
                text: dominant}});
            tray._toggleMenuFrom(tray._button);
            await sleep(800);
            const cell = [...tray._stashed.values()].find(entry => entry.indicator === state.indicator)?.cell;
            const expected = state.colors.getActorIconColor?.(state.indicator) ?? null;
            const css = cell?.get_style() ?? "";
            tray._menu.close();
            await sleep(300);
            return holds(css, expected) || JSON.stringify({expected, css});
        },
    };
    // Review of e33b1d20: the colour of an icon is read only where a source
    // is Icon Dominant, and an icon without a name (bytes, a pixbuf) once.
    CASES["icon lookups"] = async () => {
        const proto = IconDominantColorCache.prototype;
        const extract = proto._extractColor;
        const reads = [];
        proto._extractColor = function (icon, name) {
            reads.push(icon);
            return extract.call(this, icon, name);
        };
        try {
            const start = ext._core.startButtonController;
            const layer = ext._primaryPanelController._buttonPaddingController._highlightLayer;
            const button = Main.panel.statusArea.quickSettings;
            const syncButton = () => layer._syncState(layer._entries.get(button));
            const syncs = async () => {
                start.actor.set_hover(true);
                start._syncHighlight();
                start.toggleStartMenu();
                await sleep(400);
                start._syncHighlight();
                start.closeMenus();
                start.actor.set_hover(false);
                start._syncHighlight();
                for (const pseudo of ["hover", "active"]) {
                    button.add_style_pseudo_class(pseudo);
                    syncButton();
                    button.remove_style_pseudo_class(pseudo);
                    syncButton();
                }
                button.menu.open(false);
                await sleep(300);
                syncButton();
                button.menu.close(false);
                tray._toggleMenuFrom(tray._button);
                await sleep(500);
                tray._menu.close();
                await sleep(300);
            };
            // A fresh install: no source is Icon Dominant. The caches start
            // empty, as the earlier cases filled them.
            settings.reset("style-library");
            settings.reset("style-assignments");
            await sleep(800);
            for (const cache of [start._iconColors, layer._iconColors, tray._iconColors])
                cache?._colors.clear();
            await syncs();
            const fresh = reads.length;
            // An unnamed icon on a tray item whose style takes its colour.
            const [, png] = (() => {
                const pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, 16, 16);
                pixbuf.fill(0x2080e0ff);
                return pixbuf.save_to_bufferv("png", [], []);
            })();
            const icon = new Gio.BytesIcon({bytes: GLib.Bytes.new(png)});
            state.indicator.get_first_child().gicon = icon;
            await use({"trayPopups-trayItems-normal": {background: dominant}});
            for (let round = 0; round < 3; round++) {
                tray._toggleMenuFrom(tray._button);
                await sleep(500);
                tray._menu.close();
                await sleep(300);
            }
            const unnamed = reads.filter(read => read === icon).length;
            state.indicator.get_first_child().icon_name = "starred-symbolic";
            const result = {fresh, unnamed, named: icon.to_string()};
            return JSON.stringify(result) === JSON.stringify({fresh: 0, unnamed: 1, named: null}) ||
                JSON.stringify(result);
        } finally {
            proto._extractColor = extract;
        }
    };
    global.testIconDominant = {
        async run(name) {
            return await CASES[name]();
        },
        finish() {
            state.indicator.destroy();
            state.colors.destroy();
            global.settings.set_strv("favorite-apps", state.favorites);
            desktop.set_boolean("enable-hot-corners", state.hotCorners);
            for (const key of ["tray-overflow-enabled", "show-progress-bars", "style-library", "style-assignments"])
                settings.reset(key);
            delete global.testIconDominant;
            return true;
        },
    };
    return true;
};
