// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that every surface whose style switches Background off draws no background
async ext => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const settings = ext._settings;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const [styles, groups, altTab] = await Promise.all([load("src/shared/styles.js"),
        load("src/shared/styleGroupData.js"), load("src/windowSwitching/gridAltTabPopup.js")]);
    const state = global.testBgOff = {boxes: {}, actors: {}};
    Main.overview.hide();

    // Every style of the set switched its Background off after picking a
    // colour and keeps its Text Color on, so its places count as styled. A
    // style with every switch off is untouched and draws the theme look
    // (fix list F3 of 2026-12-24), so the text colour, the white of the
    // theme, is what keeps it styled here.
    const raw = Object.fromEntries(groups.GROUP_STYLES.map(({id}) =>
        [id, {background: {source: "theme", color: "rgb(255,0,0)"},
            text: {source: "custom", color: "rgb(255,255,255)", transparency: 0}}]));
    const set = styles.normalizeSet({name: "Off", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {off: set}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:off", set)));

    // A backdrop of 4 px stripes, magenta and yellow from x = 0, over the
    // windows and under the bars and popups: a surface that draws nothing
    // leaves it as it is, a blur or a fill changes it.
    const monitor = Main.layoutManager.primaryMonitor;
    state.backdrop = new St.Widget({x: 0, y: 0, width: monitor.width, height: monitor.height});
    for (let x = 0; x < monitor.width; x += 4) {
        state.backdrop.add_child(new St.Widget({x, y: 0, width: 4, height: monitor.height,
            style: `background-color: ${x % 8 ? "#ffff00" : "#ff00ff"};`}));
    }
    Main.layoutManager.uiGroup.insert_child_above(state.backdrop, global.window_group);

    const tray = ext._trayOverflowController;
    state.indicator = new tray._button.constructor(0.5, "Background off tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-background-off-test", state.indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    state.favorites = global.settings.get_strv("favorite-apps");
    // The folder holds two other apps, so the Calculator has a button of its own.
    const apps = ["org.gnome.TextEditor.desktop", "simple-taskbar-test-01.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    const taskbar = ext._core.taskbarController;
    state.folder = taskbar.getAppFolderModel().createFolder(apps[0], apps[1]);
    await sleep(600);

    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(Math.round);
    };
    // Icons and window copies are content: their pixels do not count.
    const content = root => {
        const found = [];
        const walk = actor => {
            if (!actor.visible)
                return;
            if (actor instanceof St.Icon || actor instanceof Clutter.Clone) {
                found.push(box(actor));
                return;
            }
            actor.get_children().forEach(walk);
        };
        walk(root);
        return found;
    };
    const record = (name, actor) => {
        if (!actor?.mapped)
            throw new Error(`${name} is not shown`);
        state.boxes[name] = [box(actor), ...content(actor)].map(values => values.join(",")).join("/");
        state.actors[name] = actor;
        return true;
    };
    const calculator = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.Calculator.desktop" &&
            actor._taskbarApp.get_n_windows() > 0);
    const startMenu = () => ext._core.startButtonController._menuController.startMenu;
    const spotlight = () => ext._core.startButtonController._menuController.ensureSpotlightController();
    const folderItem = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
    const overflow = ext._core.overflowController;

    // Each surface: show it and record its box, then take it away.
    state.surfaces = {
        bar: {
            show: () => record("bar", Main.panel),
            hide: () => {},
        },
        startMenu: {
            show: async () => {
                startMenu().open();
                await sleep(400);
                return record("startMenu", startMenu()._menu.box);
            },
            hide: () => startMenu().close(false),
        },
        spotlight: {
            show: async () => {
                spotlight().open();
                await sleep(400);
                return record("spotlight", spotlight()._menu.box);
            },
            hide: () => spotlight().close(false),
        },
        folderPopup: {
            show: async () => {
                const folder = folderItem();
                taskbar.toggleAppFolderPopup(folder, folder);
                await sleep(600);
                return record("folderPopup", taskbar._appFolderPopupController._surface?.content);
            },
            hide: () => taskbar._appFolderPopupController.close(false),
        },
        tray: {
            show: async () => {
                tray._toggleMenuFrom(tray._button);
                await sleep(400);
                return record("tray", tray._menu.box);
            },
            hide: () => tray._menu.close(),
        },
        overflow: {
            show: async () => {
                const sources = taskbar.getOrderedApplicationItems().filter(actor => actor.mapped);
                overflow._popupController._applyOverflowItems(sources, "taskbar", "background-off");
                overflow._button.show();
                await sleep(200);
                overflow._menu.open(0);
                await sleep(400);
                return record("overflow", overflow._menu.box);
            },
            hide: () => {
                overflow._menu.close(0);
                overflow._popupController.clear();
                overflow._button.hide();
            },
        },
        preview: {
            show: async () => {
                const item = calculator();
                ext._core.windowPreviews.show(item);
                await sleep(800);
                return record("preview", ext._core.windowPreviews.previewMenu(item._taskbarButton)?.box);
            },
            hide: () => ext._core.windowPreviews.hide(),
        },
        tooltip: {
            show: async () => {
                const tooltips = ext._core.windowPreviews._tooltipController;
                tooltips._showTooltip(calculator());
                await sleep(400);
                return record("tooltip", tooltips._appTooltip);
            },
            hide: () => ext._core.windowPreviews._tooltipController.hide(false),
        },
        altTab: {
            show: async () => {
                const grid = ext._gridAltTabController;
                state.popup = new altTab.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                    {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
                // Owned by the controller like a popup it opens, so the disable closes it.
                grid._popup = state.popup;
                state.popup.connect("destroy", () => {
                    state.popup = null;
                });
                // Shown as SwitcherPopup.show does, without its key grab.
                state.popup.add_child(state.popup._switcherList);
                state.popup.visible = true;
                await sleep(600);
                return record("altTab", state.popup?._switcherList);
            },
            hide: () => {
                state.popup?.destroy();
                ext._gridAltTabController._popup = null;
            },
        },
        dock: {
            show: async () => {
                // The dock hides from a window over it.
                global.display.get_tab_list(0, null).forEach(window => window.minimize());
                settings.set_boolean("dock-mode", true);
                const shown = () => {
                    const actor = ext._dockPanelManager._panels[0]?.actor;
                    return actor?.mapped && actor.get_transformed_position()[1] >= 0;
                };
                for (let wait = 0; wait < 30 && !shown(); wait++)
                    await sleep(100);
                await sleep(400);
                return record("dock", ext._dockPanelManager._panels[0]?.actor);
            },
            hide: () => settings.set_boolean("dock-mode", false),
        },
    };
    state.cleanUp = () => {
        taskbar.getAppFolderModel().removeFolder(state.folder);
        global.settings.set_strv("favorite-apps", state.favorites);
        state.indicator.destroy();
        state.backdrop.destroy();
        delete global.testBgOff;
        return true;
    };
    return true;
};
