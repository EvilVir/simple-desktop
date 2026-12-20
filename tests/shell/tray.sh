# SPDX-License-Identifier: GPL-2.0-or-later
popup_dismissal() {
    test "Check popup dismissal and pending tray hides"
    sleep 0.5  # settle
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
    sleep 0.35  # settle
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
    check "$(js tray_teardown_1)"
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
    check "$(js tray_hit_areas_1)"
    wait_tray "($laid_out)(state.indicator) && ($laid_out)(state.icon)"
    check 'const state = global.testTrayHit;
        state.move(state.indicator);
        return true;'
    wait_tray 'state.indicator.hover'
    check 'const state = global.testTrayHit;
        state.click();
        return state.indicator.hover;'
    sleep 0.2  # settle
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
    sleep 0.5  # settle
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    wait_tray "($laid_out)(cell()) && ($laid_out)(state.icon)"
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        const {St} = imports.gi;
        const node = cell.get_theme_node();
        global.testTrayHit.move(cell);
        return node.get_padding(St.Side.LEFT) === 12 && node.get_border_width(St.Side.LEFT) === 3;'
    wait_tray 'cell().has_style_pseudo_class("hover")'
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        global.testTrayHit.click();
        return cell.has_style_pseudo_class("hover");'
    sleep 0.5  # settle
    check 'const state = global.testTrayHit;
        const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        state.move(cell, 1);
        return state.clicks === 2;'
    wait_tray 'cell().has_style_pseudo_class("hover")'
    check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
        global.testTrayHit.click();
        return cell.has_style_pseudo_class("hover");'
    sleep 0.2  # settle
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
