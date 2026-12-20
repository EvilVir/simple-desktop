# SPDX-License-Identifier: GPL-2.0-or-later
popup_dismissal() {
    test "Check popup dismissal and pending tray hides"
    sleep 0.5
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        global.testQueries = 0;
        menu._searchController._getProviders = () => [{
            getInitialResultSet() { global.testQueries++; return []; },
            filterResults: ids => ids,
        }];
        menu.open();
        menu._searchView.entry.set_text("test");
        const pending = menu.isOpen && menu._searchController._searchTimeoutId;
        menu._menu.close({animate: false});
        return !!pending && !menu.isOpen;'
    sleep 0.35
    check 'const role = "appindicator-test";
        const tray = ext._trayOverflowController;
        const container = new imports.gi.St.Widget({visible: true});
        Main.panel.statusArea[role] = {container};
        tray._onPanelChildAdded(container);
        const hidden = !container.visible;
        ext._settings.set_boolean("tray-overflow-enabled", false);
        const restored = container.visible;
        delete Main.panel.statusArea[role];
        container.destroy();
        const calls = global.testQueries;
        delete global.testQueries;
        return (hidden && restored && calls === 0) || {hidden, restored, calls};'
    check 'const spotlight = ext._core.startButtonController._menuController.ensureSpotlightController();
        spotlight.open();
        const opened = spotlight.isOpen;
        spotlight.close(false);
        return opened && !spotlight.isOpen;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tray_teardown() {
    test "Check tray teardown before the rescan"
    toggle EnableExtension 1
    check 'ext._settings.set_boolean("tray-overflow-enabled", true);
        for (const [name, visible] of [["visible", true], ["hidden", false], ["gone", true]]) {
            const container = new imports.gi.St.Widget({visible});
            Main.panel.statusArea["appindicator-" + name] = {container};
            ext._trayOverflowController._onPanelChildAdded(container);
            if (name === "gone") {
                container.destroy();
                delete Main.panel.statusArea["appindicator-gone"];
            }
        }
        ext._trayOverflowController._releaseAll();
        let ok = true;
        for (const name of ["visible", "hidden"]) {
            const {container} = Main.panel.statusArea["appindicator-" + name];
            ok &&= container.visible === (name === "visible");
            delete Main.panel.statusArea["appindicator-" + name];
            container.destroy();
        }
        return ok;'
    toggle DisableExtension 2
}

tray_hit_areas() {
    # Under load the indicator, the overflow cell and the pointer motion can
    # all lag a fixed wait, so each step waits until its actor is laid out or
    # hovered before the next move or click.
    test "Check panel and overflow tray hit areas"
    wait_tray() {
        for ((attempt=0; attempt<100; attempt++)); do
            [[ $(shell_eval "(() => {
                const ext = Main.extensionManager.lookup('$UUID').stateObj;
                const state = global.testTrayHit;
                const cell = () => ext._trayOverflowController._stashed.get('appindicator-hit-test')?.cell;
                return Boolean($1);
            })()") == "(true, 'true')" ]] && return
            sleep 0.05
        done
        echo "Tray hit areas: timed out waiting for $1" >&2
        exit 1
    }
    laid_out='a => a?.mapped && a.has_allocation() && a.width > 0'
    toggle EnableExtension 1
    check 'const {Clutter, GLib, St} = imports.gi;
        const tray = ext._trayOverflowController;
        const settings = ext._settings;
        settings.set_boolean("tray-overflow-enabled", false);
        settings.set_int("panel-button-padding", 18);
        const indicator = new tray._button.constructor(0.5, "Test tray indicator", true);
        const icon = new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"});
        indicator.add_child(icon);
        Main.panel.addToStatusArea("appindicator-hit-test", indicator);
        const state = global.testTrayHit = {indicator, icon, clicks: 0};
        indicator.connect("button-press-event", () => { state.clicks++; return Clutter.EVENT_STOP; });
        state.pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        state.move = (actor, offset = null) => {
            const [x, y] = actor.get_transformed_position();
            const [, height] = actor.get_transformed_size();
            const [iconX] = icon.get_transformed_position();
            const point = [Math.floor(offset === null ? (x + iconX) / 2 : x + offset),
                Math.floor(y + height / 2)];
            if (point[0] <= x || point[0] >= iconX)
                throw new Error("No left padding to exercise");
            for (let step = 0; step < 3; step++)
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
        };
        state.click = () => {
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        };
        return true;'
    sleep 0.4
    wait_tray "($laid_out)(state.indicator) && ($laid_out)(state.icon)"
    check 'const state = global.testTrayHit;
        state.move(state.indicator);
        return true;'
    sleep 0.2
    wait_tray 'state.indicator.hover'
    check 'const state = global.testTrayHit;
        state.click();
        return state.indicator.hover;'
    sleep 0.2
    check 'const settings = ext._settings;
        const {GLib} = imports.gi;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {tray: {name: "Tray", styles: {
            "trayPopups-trayItems-normal": {
                border: {source: "custom", color: "rgb(255,190,80)", width: 3},
                padding: {top: 12, right: 12, bottom: 12, left: 12},
            },
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            trayItemRest: "user:tray/trayPopups-trayItems-normal",
        }));
        settings.set_boolean("tray-overflow-enabled", true);
        return global.testTrayHit.clicks === 1;'
    sleep 0.5
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    sleep 0.4
    wait_tray "($laid_out)(cell()) && ($laid_out)(state.icon)"
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        const {St} = imports.gi;
        const node = cell.get_theme_node();
        global.testTrayHit.move(cell);
        return node.get_padding(St.Side.LEFT) === 12 && node.get_border_width(St.Side.LEFT) === 3;'
    sleep 0.2
    wait_tray 'cell().has_style_pseudo_class("hover")'
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        global.testTrayHit.click();
        return cell.has_style_pseudo_class("hover");'
    sleep 0.5
    check 'const state = global.testTrayHit;
        const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        state.move(cell, 1);
        return state.clicks === 2;'
    sleep 0.2
    wait_tray 'cell().has_style_pseudo_class("hover")'
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        global.testTrayHit.click();
        return cell.has_style_pseudo_class("hover");'
    sleep 0.2
    check 'const state = global.testTrayHit;
        const clicked = state.clicks === 3;
        const settings = ext._settings;
        settings.set_boolean("tray-overflow-enabled", false);
        state.indicator.destroy();
        delete global.testTrayHit;
        settings.reset("panel-button-padding");
        settings.reset("tray-overflow-enabled");
        settings.reset("style-assignments");
        settings.reset("style-library");
        return clicked;'
    toggle DisableExtension 2
}
