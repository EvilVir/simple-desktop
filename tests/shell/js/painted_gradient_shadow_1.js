// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a painted gradient keeps its colour under the shadow of its element
async ext => {
    const {GLib, Gio, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = ext._settings;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = {
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        autohide: settings.get_boolean("panel-autohide-enabled"),
        favorites: global.settings.get_strv("favorite-apps"),
    };
    desktop.set_boolean("enable-hot-corners", false);
    settings.set_boolean("panel-autohide-enabled", false);
    const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    const taskbar = ext._core.taskbarController;
    state.folder = taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
    const tray = ext._trayOverflowController;
    state.indicator = global.testStatusIcon(tray._button.constructor, "Painted shadow indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-painted-shadow", state.indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    settings.set_boolean("show-notification-badges", true);
    ext._overlayModel._handleLauncherUpdate("painted-shadow", new GLib.Variant("(sa{sv})", [
        "application://org.gnome.Calculator.desktop",
        {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
    ]));
    // A gradient between two stops of one colour at an angle St does not
    // draw itself, so the extension paints it: every pixel of the fill has
    // that colour unless something is drawn over it.
    const GREEN = "rgb(0,200,0)";
    const fill = {source: "custom", color: GREEN, transparency: 0,
        gradient: {enabled: true, source: "custom", color: GREEN, angle: 359, midpoint: 50}};
    const raw = {
        "appButtons-badges-normal": {background: fill, text: {source: "custom", color: GREEN, transparency: 0}},
        "trayPopups-popups-normal": {background: fill},
        "startMenu-popups-normal": {background: fill},
        "appPopups-popups-normal": {background: fill},
    };
    const set = styles.normalizeSet({name: "Painted shadow", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {painted: set}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:painted", set)));
    Main.overview.hide();
    await sleep(1200);

    const painted = root => {
        const found = [];
        const walk = actor => {
            if (actor.mapped && actor.get_effect?.("simple-taskbar-gradient"))
                found.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(root);
        return found[0] ?? null;
    };
    const folderItem = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
    const startMenu = () => ext._core.startButtonController._menuController.startMenu;
    // Each surface: how to show it, where its painted actor is, how to close
    // it again and whether it has a shadow of its own (the Start menu and
    // the folder popup draw none here, so nothing covers their fill).
    const SURFACES = {
        badge: {
            open: async () => {},
            actor: () => painted(Main.layoutManager.uiGroup),
            close: async () => {},
            shadowed: true,
        },
        tray: {
            open: async () => tray._toggleMenuFrom(tray._button),
            actor: () => painted(tray._menu.actor),
            close: async () => tray._menu.close(),
            shadowed: true,
        },
        startMenu: {
            open: async () => startMenu().open(),
            actor: () => painted(startMenu()._menu.actor),
            close: async () => startMenu().close(false),
        },
        folder: {
            open: async () => taskbar.toggleAppFolderPopup(folderItem(), folderItem()),
            actor: () => painted(taskbar._appFolderPopupController._surface?.content ?? Main.layoutManager.uiGroup),
            close: async () => taskbar.toggleAppFolderPopup(folderItem(), folderItem()),
        },
    };
    global.testPaintedShadow = {
        state,
        box: null,
        // Shows a surface and keeps the box of its painted actor on the
        // stage, "x y width height".
        async show(name) {
            await SURFACES[name].open();
            await sleep(900);
            const actor = SURFACES[name].actor();
            if (!actor)
                return `No painted ${name}`;
            const shadow = actor.get_theme_node().get_box_shadow();
            if (SURFACES[name].shadowed && (!shadow || shadow.inset))
                return `The ${name} has no shadow to keep`;
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            this.box = [x, y, width, height].map(Math.round).join(" ");
            return true;
        },
        async hide(name) {
            await SURFACES[name].close();
            await sleep(500);
            return true;
        },
        // Fix list F17: a badge border of 20 px squashed the digit and drew
        // a pill as high as the icon. The badge stays round and inside its
        // slot, its digit as high as with a border of 3 px, and the stored
        // width stays.
        async badgeBorder() {
            const measure = async width => {
                const look = {...raw["appButtons-badges-normal"],
                    border: {source: "custom", color: "rgb(250,250,0)", width, transparency: 0}};
                const badgeSet = styles.normalizeSet({name: "Badge border", partsRevision: styles.SET_PARTS_REVISION,
                    styles: {"appButtons-badges-normal": look}});
                settings.set_string("style-library", JSON.stringify({version: 2, sets: {border: badgeSet}}));
                settings.set_value("style-assignments", new GLib.Variant("a{ss}",
                    styles.setAssignments("user:border", badgeSet)));
                await sleep(900);
                const badge = SURFACES.badge.actor() ?? (() => {
                    const found = [];
                    const walk = actor => {
                        if (actor.mapped && (actor.style_class ?? "").includes("simple-taskbar-notification-badge"))
                            found.push(actor);
                        actor.get_children().forEach(walk);
                    };
                    walk(Main.layoutManager.uiGroup);
                    return found[0];
                })();
                const [width_, height] = badge.get_size();
                const [, slotHeight] = badge.get_parent().get_size();
                const [, labelHeight] = badge.get_first_child().get_size();
                return {width: width_, height, slotHeight, labelHeight,
                    border: badge.get_theme_node().get_border_width(St.Side.TOP),
                    stored: JSON.parse(settings.get_string("style-library")).sets.border.styles[
                        "appButtons-badges-normal"].border.width};
            };
            const thin = await measure(3);
            const wide = await measure(20);
            const ok = wide.width === wide.height && wide.height <= wide.slotHeight &&
                wide.labelHeight === thin.labelHeight && wide.border >= thin.border && wide.stored === 20;
            return ok || JSON.stringify({thin, wide});
        },
        finish() {
            ext._overlayModel._handleLauncherUpdate("painted-shadow", new GLib.Variant("(sa{sv})", [
                "application://org.gnome.Calculator.desktop",
                {"count": new GLib.Variant("x", 0), "count-visible": new GLib.Variant("b", false)},
            ]));
            taskbar.getAppFolderModel().removeFolder(state.folder);
            state.indicator.destroy();
            global.settings.set_strv("favorite-apps", state.favorites);
            desktop.set_boolean("enable-hot-corners", state.hotCorners);
            settings.set_boolean("panel-autohide-enabled", state.autohide);
            for (const key of ["tray-overflow-enabled", "show-notification-badges", "style-library", "style-assignments"])
                settings.reset(key);
            delete global.testPaintedShadow;
            return true;
        },
    };
    return true;
};
