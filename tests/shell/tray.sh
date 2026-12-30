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
        if (!container.visible)
            throw new Error("A role prefix alone was treated as a tray icon");
        Main.panel.statusArea[role] = new class IndicatorStatusIcon {
            container = container;
            icon = {_indicator: {id: "test"}};
        }();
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
    test "Check that the tray arrow turns only at the panel that opened the menu"
    check 'const tray = ext._trayOverflowController;
        const second = global.testTrayHit.second = tray.createSecondaryButton();
        Main.panel._rightBox.add_child(second);
        return true;'
    wait_tray "($laid_out)(state.second)"
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(global.testTrayHit.second);
        return tray._menu.isOpen;'
    wait_tray 'state.second.child.rotation_angle_z === 180 && ext._trayOverflowController._icon.rotation_angle_z === 0'
    check 'ext._trayOverflowController.close(); return true;'
    wait_tray 'state.second.child.rotation_angle_z === 0'
    check 'ext._trayOverflowController.destroySecondaryButton(global.testTrayHit.second); return true;'
    test "Check panel and overflow tray hit areas"
    # A pin goes by the title and the id without its number: another start of
    # the app keeps it, an app with the same id and another title has its own.
    check 'const tray = ext._trayOverflowController;
        const {indicator} = global.testTrayHit;
        const item = indicator._indicator;
        const {id, title} = item;
        const kept = (newId, newTitle) => {
            Object.assign(item, {id: newId, title: newTitle});
            return tray._isKept("appindicator-hit-test", indicator);
        };
        Object.assign(item, {id: "chat_status_icon_1", title: "Chat"});
        tray._setKept("appindicator-hit-test", indicator, true);
        const drawn = [kept("chat_status_icon_1", "Chat"), kept("chat_status_icon_27", "Chat"),
            kept("chat_status_icon_1", "Mail"), kept("chat", "Chat"), kept("", "Chat"), kept("12", "")];
        kept("chat_status_icon_2", "Chat");
        tray._setKept("appindicator-hit-test", indicator, false);
        const left = ext._settings.get_strv("tray-overflow-visible-icons").length;
        Object.assign(item, {id, title});
        return (drawn.join() === "true,true,false,false,false,false" && left === 0) || JSON.stringify({drawn, left});'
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

tray_windows_xp() {
    # On the way out of Windows XP the icon is still in the XP drawer when the
    # mode is off already: the bar padding and the tray restyled it in turn
    # without end, and Shell froze.
    test "Check that leaving Windows XP mode with an icon in the tray drawer keeps Shell running"
    toggle EnableExtension 1
    check 'const {St} = imports.gi;
        const tray = ext._trayOverflowController;
        ext._settings.set_int("panel-button-padding", 18);
        ext._settings.set_boolean("tray-overflow-enabled", true);
        const indicator = global.testXpTray = global.testStatusIcon(tray._button.constructor, "Test tray indicator", true);
        indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        Main.panel.addToStatusArea("appindicator-xp-test", indicator);
        return true;'
    local round
    for round in 1 2; do
        check 'ext._settings.set_boolean("windows-xp-theme-enabled", true); return true;'
        wait_until 'return !ext._rebuildId && ext._trayOverflowController._xpDrawer.row.contains(global.testXpTray);'
        check 'ext._settings.set_boolean("windows-xp-theme-enabled", false); return true;'
        wait_until 'return !ext._rebuildId && ext._trayOverflowController._grid.contains(global.testXpTray) &&
            !Main.panel.has_style_class_name("simple-taskbar-windows-xp-theme");'
    done
    check 'global.testXpTray.destroy();
        delete global.testXpTray;
        ext._settings.reset("panel-button-padding");
        ext._settings.reset("tray-overflow-enabled");
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tray_item_sizes() {
    # Normal has no border, each other state one of its own width: the menu,
    # its rows, cells and icons keep their allocations in every state.
    test "Check that hovering or pressing a tray item resizes neither the item nor the tray menu"
    toggle EnableExtension 1
    check_async "$(js tray_item_sizes_1)"
    local scale normalize count index rest
    for scale in 1 2; do
        for normalize in false true; do
            echo "Scale $scale, normalize $normalize"
            check 'imports.gi.St.ThemeContext.get_for_stage(global.stage).scale_factor = '"$scale"';
                ext._settings.set_boolean("tray-overflow-menu-normalize-icon-sizes", '"$normalize"');
                return true;'
            wait_until 'return global.traySizes.cells().every(cell => cell);'
            wait_until "return $normalize === global.traySizes.normalized();"
            check 'const tray = ext._trayOverflowController;
                if (!tray._menu.isOpen)
                    tray._toggleMenuFrom(tray._button);
                return tray._menu.isOpen;'
            wait_until 'return global.traySizes.cells().every(cell => cell.mapped && cell.width > 0);'
            sleep 0.5  # settle
            rest=$(shell_value 'global.traySizes.layout()')
            count=$(shell_value 'global.traySizes.cells().length')
            for ((index = 0; index < count; index++)); do
                check "global.traySizes.hover($index); return true;"
                wait_until "return global.traySizes.cells()[$index].hover;"
                sleep 0.3  # frames
                check "return global.traySizes.same('$rest');"
                check 'global.traySizes.press(); return true;'
                wait_until "return ext._trayOverflowController._pressedItem?.entry.cell === global.traySizes.cells()[$index];"
                sleep 0.3  # frames
                check "return global.traySizes.same('$rest');"
                check 'global.traySizes.release(); return true;'
                sleep 0.3  # frames
                check "return !ext._trayOverflowController._menu.isOpen || global.traySizes.same('$rest');"
                # The item with a menu opened it: Open is a state too.
                check "const menu = global.traySizes.indicators[$index].menu;
                    if (menu.isOpen)
                        menu.close();
                    return true;"
                sleep 0.3  # settle
            done
            check 'global.traySizes.leave(); return true;'
            wait_until 'return global.traySizes.cells().every(cell => !cell.hover);'
            sleep 0.3  # frames
            check "return !ext._trayOverflowController._menu.isOpen || global.traySizes.same('$rest');"
            check 'ext._trayOverflowController._menu.close(); return true;'
            sleep 0.3  # settle
        done
    done
    check 'imports.gi.St.ThemeContext.get_for_stage(global.stage).scale_factor = 1;
        return global.traySizes.cleanUp();'
    toggle DisableExtension 2
}

tray_item_border() {
    # Hover has Background off and a 4 px Border, Normal no style: the
    # hovered item draws the border as an inset line St paints (fix list
    # F64).
    test "Check that a tray item state with Background off draws its border over a Normal without one"
    toggle EnableExtension 1
    check_async "$(js tray_item_border_1)"
    wait_until 'return Boolean(global.trayBorder.cell());'
    check 'const tray = ext._trayOverflowController;
        if (!tray._menu.isOpen)
            tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    wait_until 'return global.trayBorder.cell().mapped && global.trayBorder.cell().width > 0;'
    sleep 0.5  # settle
    check 'return global.trayBorder.hover();'
    wait_until 'return global.trayBorder.cell().hover;'
    sleep 0.3  # frames
    check 'return global.trayBorder.drawn();'
    # The app quits under the pointer: its item is not styled again. (Shell
    # would log a disposed indicator, which fails the run.)
    check 'global.trayBorder.quit(); return true;'
    wait_until 'return !global.trayBorder.cell() && ext._trayOverflowController._grid.get_n_children() === 0;'
    check 'global.trayBorder.leave(); ext._trayOverflowController._menu.close(); return true;'
    sleep 0.3  # settle
    check 'return global.trayBorder.cleanUp();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

# tray_drag_free: no grab, drag or copy of the icon is left, and a click on
# the launcher arrives.
tray_drag_free() {
    wait_until 'return global.trayDrag.free();'
    check 'global.trayDrag.watch(); global.trayDrag.to(global.trayDrag.launcher()); return true;'
    wait_until 'return global.trayDrag.launcher()._taskbarButton.hover;'
    check 'global.trayDrag.press(); global.trayDrag.release(); return true;'
    wait_until 'return global.trayDrag.clicks() === 1;'
}

# tray_drag_from_popup: opens the tray popup and drags the icon onto the bar,
# with the button still held.
tray_drag_from_popup() {
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    wait_until 'const cell = global.trayDrag.entry()?.cell; return Boolean(cell?.mapped && cell.width > 0);'
    sleep 0.3  # settle
    check 'global.trayDrag.to(global.trayDrag.indicator); return true;'
    wait_until 'return global.trayDrag.entry().cell.hover;'
    check 'global.trayDrag.press(); return true;'
    wait_until 'return Boolean(ext._trayOverflowController._press);'
    check 'global.trayDrag.to(global.trayDrag.launcher()); return true;'
    wait_until 'return Boolean(ext._trayOverflowController._drag) && global.trayDrag.at(global.trayDrag.launcher());'
}

tray_drag() {
    test "Check that a tray icon dragged with the pointer is pinned and unpinned"
    toggle EnableExtension 1
    # When this unit runs first, the startup Overview still owns a modal
    # grab. Start on the desktop so a leftover grab belongs to this test.
    check 'Main.overview.hide(); return true;'
    wait_until 'return !Main.overview.visible && !Main.overview.animationInProgress && Main.modalCount === 0;'
    check_async "$(js tray_drag_1)"
    wait_until 'return Boolean(global.trayDrag.entry() && global.trayDrag.launcher()?.mapped);'
    echo "Drop on the bar"
    tray_drag_from_popup
    check 'global.trayDrag.release(); return true;'
    wait_until 'return global.trayDrag.pinned();'
    tray_drag_free
    echo "Drag back to the arrow"
    check 'global.trayDrag.to(global.trayDrag.indicator); return true;'
    wait_until 'return global.trayDrag.indicator.hover;'
    check 'global.trayDrag.press(); return true;'
    wait_until 'return Boolean(ext._trayOverflowController._press);'
    check 'global.trayDrag.to(global.trayDrag.launcher()); return true;'
    # The arrow, hidden with no icon behind it, comes up with the drag. Its
    # first layout is lower than the bar, with its centre somewhere else.
    wait_until 'const button = ext._trayOverflowController._button;
        return Boolean(ext._trayOverflowController._drag) && button.mapped && button.width > 0 &&
            button.height === global.trayDrag.indicator.height;'
    check 'global.trayDrag.to(ext._trayOverflowController._button); return true;'
    wait_until 'return global.trayDrag.at(ext._trayOverflowController._button);'
    check 'global.trayDrag.release(); return true;'
    wait_until 'return Boolean(global.trayDrag.entry()) && !global.trayDrag.pinned();'
    tray_drag_free
    echo "Escape"
    tray_drag_from_popup
    check 'global.trayDrag.escape(); return true;'
    wait_until 'return !ext._trayOverflowController._drag;'
    check 'global.trayDrag.release(); ext._trayOverflowController.close();
        return Boolean(global.trayDrag.entry()) && !global.trayDrag.pinned();'
    tray_drag_free
    check 'return global.trayDrag.cleanUp();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tray_menu_animation() {
    # The tray menu grows out of its arrow and shrinks back into it, with its
    # icons at rest for an icon's own menu; opened again while it closes, it
    # stays, and turning the extension off while it closes leaves nothing.
    test "Check the open and close animation of the tray menu"
    toggle EnableExtension 1
    check 'Main.overview.hide();
        const {St} = imports.gi;
        St.Settings.get().uninhibit_animations();
        const tray = ext._trayOverflowController;
        const indicator = global.testTrayAnimation = global.testStatusIcon(tray._button.constructor, "Test tray indicator", true);
        indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        Main.panel.addToStatusArea("appindicator-animation-test", indicator);
        ext._settings.set_boolean("tray-overflow-enabled", true);
        ext._settings.set_string("tray-overflow-popup-animation", "zoom");
        ext._settings.set_int("tray-overflow-popup-animation-duration", 1000);
        return true;'
    wait_until 'return !Main.overview.visible && ext._trayOverflowController._button.mapped &&
        ext._trayOverflowController._grid.contains(global.testTrayAnimation);'
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        const {actor} = tray._menu;
        const grows = actor.scale_x < 0.1 && actor.opacity === 0;
        tray._menu.settle();
        return (grows && actor.scale_x === 1 && actor.opacity === 255) || actor.scale_x;'
    check 'const tray = ext._trayOverflowController;
        const {_menu: menu} = tray;
        tray._toggleMenuFrom(tray._button);
        const leaves = !menu.isOpen && menu.actor.visible;
        tray._toggleMenuFrom(tray._button);
        return leaves && menu.isOpen;'
    wait_until 'const {actor, isOpen} = ext._trayOverflowController._menu;
        return isOpen && actor.visible && actor.scale_x === 1 && actor.opacity === 255;'
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.actor.visible;'
    wait_until 'return !ext._trayOverflowController._menu.actor.visible;'
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        tray._menu.settle();
        tray._toggleMenuFrom(tray._button);
        return tray._menu.actor.visible;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    toggle EnableExtension 1
    check 'global.testTrayAnimation.destroy();
        delete global.testTrayAnimation;
        imports.gi.St.Settings.get().inhibit_animations();
        for (const key of ["tray-overflow-enabled", "tray-overflow-popup-animation", "tray-overflow-popup-animation-duration"])
            ext._settings.reset(key);
        return Main.modalCount === 0;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tray_hover_animation() {
    # The real icons of the tray menu are enlarged without moving or resizing
    # anything around them, and clicks reach the part past an icon's cell.
    # An icon keeps its size while its own menu is open, and gets the
    # transform its extension gave it back when the menu closes and when the
    # extension is turned off with an icon enlarged.
    test "Check the hover animation of the icons in the tray menu"
    toggle EnableExtension 1
    check_async "$(js tray_hover_animation_1)"
    wait_until 'return !Main.overview.visible && global.trayHover.ready();'
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    wait_until 'return global.trayHover.laidOut();'
    sleep 0.3  # settle
    local rest
    rest=$(shell_value 'global.trayHover.layout()')
    check 'global.trayHover.hover(1); return true;'
    wait_until 'return global.trayHover.cell(1).hover;'
    sleep 0.3  # frames
    check 'return global.trayHover.atRest();'
    check 'ext._settings.set_string("tray-overflow-hover-animation-type", "magnify"); return true;'
    wait_until 'return global.trayHover.enlarged(1);'
    check "return global.trayHover.layout() === '$rest' || global.trayHover.layout();"
    # Past its cell, where only the enlarged icon is. Simple keeps the icon in
    # place; magnify pushes it away from a pointer off its middle.
    check 'ext._settings.set_string("tray-overflow-hover-animation-type", "simple"); return true;'
    wait_until 'return global.trayHover.indicators.map(({container}) => container.scale_x.toFixed(2)).join() === "1.00,1.20,1.00";'
    check 'return global.trayHover.toOverhang(1);'
    wait_until 'return global.trayHover.cell(1).hover && !ext._trayOverflowController._hoverAnimation._frames.is_playing();'
    check 'global.trayHover.click(); return true;'
    wait_until 'return global.trayHover.clicks() === 1;'
    echo "An icon with a menu"
    check 'ext._settings.set_string("tray-overflow-hover-animation-type", "magnify"); return true;'
    check 'global.trayHover.hover(0); return true;'
    wait_until 'return global.trayHover.enlarged(0);'
    check 'global.trayHover.click(); return true;'
    wait_until 'return global.trayHover.indicators[0].menu.isOpen;'
    sleep 0.3  # frames
    check 'const kept = global.trayHover.enlarged(0);
        global.trayHover.indicators[0].menu.close();
        ext._trayOverflowController.close();
        return kept && global.trayHover.atRest();'
    echo "Turned off with an icon enlarged"
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        global.trayHover.hover(1);
        return tray._menu.isOpen;'
    wait_until 'return global.trayHover.enlarged(1);'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    check 'return global.trayHover.atRest() && Main.modalCount === 0 && global.trayHover.cleanUp();'
}
