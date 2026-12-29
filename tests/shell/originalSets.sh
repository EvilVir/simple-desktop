# SPDX-License-Identifier: GPL-2.0-or-later
# Original Dark and Original Light (src/shared/builtinOriginalSets.js) draw
# the panel like a fresh install under their system theme: at rest, with an
# application button hovered, with the focused one hovered (Focused hover)
# with the clock menu open under the pointer (Open) and in the Overview, the
# screenshots match to the pixel.

# original_shots <variant> <kind>: the panel in each state.
original_shots() {
    check 'global.testOriginal.rest(); return true;'
    sleep 1.0  # settle
    screenshot "original-$1-$2-rest" >/dev/null
    check 'return global.testOriginal.hover(ext, false);'
    sleep 1.2  # settle
    screenshot "original-$1-$2-hover" >/dev/null
    check 'return global.testOriginal.hover(ext, true);'
    sleep 1.2  # settle
    screenshot "original-$1-$2-focused" >/dev/null
    check 'return global.testOriginal.openClock();'
    sleep 1.2  # settle
    screenshot "original-$1-$2-open" >/dev/null
    check 'return global.testOriginal.closeClock();'
    # Fix list F29: in the Overview, Activities is checked; Original Dark
    # drew the Open look of the application buttons on it.
    check 'global.testOriginal.rest(); Main.overview.show(); return true;'
    wait_until 'return Main.overview.visible && !Main.overview.animationInProgress;'
    sleep 1.0  # settle
    screenshot "original-$1-$2-overview" >/dev/null
    check 'Main.overview.hide(); return true;'
    wait_until 'return !Main.overview.visible && !Main.overview.animationInProgress;'
}

# original_look <variant> <set id> <color scheme>: screenshots of the panel
# without a style and with the set, compared inside the panel.
original_look() {
    gsettings set org.gnome.desktop.interface color-scheme "$3"
    sleep 1.5  # settle
    check 'return global.testOriginal.themeIs(ext, "'"$3"'");'
    clock_still 30
    original_shots "$1" fresh
    check 'global.testOriginal.rest(); return global.testOriginal.apply(ext, "'"$2"'");'
    original_shots "$1" set
    local box
    box=$(shell_eval 'global.testOriginal.panelBox()')
    [[ $box =~ ([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+) ]] || { echo "No panel box: $box" >&2; exit 1; }
    # Back to a fresh install: the set wrote its styles and its theme.
    check 'global.testOriginal.rest();
        for (const key of ["style-assignments", "style-library", "panel-theme-follow-system", "panel-theme",
            "dock-panel-theme-follow-system", "dock-panel-theme"])
            ext._settings.reset(key);
        return true;'
    sleep 1.0  # settle
    local pairs=() state
    for state in rest hover focused open overview; do
        pairs+=("$OUT_DIR/original-$1-fresh-$state.png" "$OUT_DIR/original-$1-set-$state.png")
    done
    python3 -I tests/shell/screenshots.py same-look "${pairs[@]}" ${BASH_REMATCH[1]} || exit 1
}

original_sets() {
    test "Check that Original Dark and Original Light draw the panel like a fresh install"
    toggle EnableExtension 1
    # The shots are of the desktop, with a window, so an application button
    # is focused. Shell starts in the Overview, where a new window takes no
    # focus, and a new virtual pointer can set off the hot corner, which
    # brings the Overview back (with the Start button checked); in the
    # single session the units before this one had left the pointer and the
    # desktop so, in a shard or under FILTER it may run first.
    check 'const desktop = new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testOriginalHotCorners = desktop.get_boolean("enable-hot-corners");
        desktop.set_boolean("enable-hot-corners", false);
        Main.overview.hide();
        return true;'
    wait_until 'return !Main.overview.visible && !Main.overview.animationInProgress;'
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
        const {Clutter, GLib} = imports.gi;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        // The first motions of a new virtual pointer can stop short.
        const move = (x, y) => {
            for (let step = 0; step < 3; step++)
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        };
        const panel = () => ext._core.taskbarController.getOrderedApplicationItems()
            .find(item => item.mapped)?.get_parent();
        // The pointer goes back where it was: later tests hover what lies
        // under it (an Alt-Tab card in the middle of the screen).
        const [startX, startY] = global.get_pointer();
        global.testOriginal = {
            restore: () => move(startX, startY),
            themeIs: (state, scheme) => {
                const light = Main.panel.has_style_class_name("simple-taskbar-theme-light");
                return light === (scheme === "prefer-light") || `light panel: ${light}`;
            },
            rest: () => move(Math.round(global.stage.width / 2), Math.round(global.stage.height / 3)),
            hover: (state, focused) => {
                const item = state._core.taskbarController.getOrderedApplicationItems()
                    .find(app => app.mapped && Boolean(app._taskbarFocused) === focused);
                if (!item)
                    return `no application button with focus ${focused}`;
                const [x, y] = item.get_transformed_position();
                const [width, height] = item.get_transformed_size();
                move(Math.round(x + width / 2), Math.round(y + height / 2));
                return true;
            },
            // The clock under the pointer with its menu open.
            openClock: () => {
                const clock = Main.panel.statusArea.dateMenu;
                const [x, y] = clock.get_transformed_position();
                const [width, height] = clock.get_transformed_size();
                move(Math.round(x + width / 2), Math.round(y + height / 2));
                clock.menu.open(false);
                return clock.menu.isOpen;
            },
            closeClock: () => {
                Main.panel.statusArea.dateMenu.menu.close(false);
                return true;
            },
            apply: (state, id) => {
                const ref = styles.builtinSetRef(id);
                const set = styles.librarySet(styles.parseLibrary(state._settings.get_string("style-library")), ref);
                if (!set)
                    return `no set ${id}`;
                styles.applySet(state._settings, ref, set);
                return true;
            },
            panelBox: () => {
                const [x, y] = Main.panel.get_transformed_position();
                const [width, height] = Main.panel.get_transformed_size();
                return [x, y, width, height].map(Math.round).join(" ");
            },
        };
        return Boolean(panel()) || "no application button";'
    wait_until 'return ext._core.taskbarController.getOrderedApplicationItems()
        .some(app => app.mapped && app._taskbarFocused);'
    original_look dark originalDark prefer-dark
    original_look light originalLight prefer-light
    gsettings reset org.gnome.desktop.interface color-scheme
    check 'global.testOriginal.restore(); delete global.testOriginal;
        new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", global.testOriginalHotCorners);
        delete global.testOriginalHotCorners;
        return true;'
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    sleep 0.5  # settle
    toggle DisableExtension 2
}

# light_set_look <set id> <color scheme> <theme>: applies the set under the
# system theme and checks that the taskbar and the Start menu are drawn in
# the theme, the text of the taskbar too; screenshots of the taskbar, the
# folder popup and the Start menu.
light_set_look() {
    gsettings set org.gnome.desktop.interface color-scheme "$2"
    sleep 1.0  # settle
    check 'return global.testLightSets.apply("'"$1"'");'
    wait_until 'return global.testLightSets.themesAre("'"$3"'");' 5
    sleep 1.0  # frames
    screenshot "sets-$1-$2-taskbar" >/dev/null
    check_async 'return await global.testLightSets.openFolder();'
    sleep 0.3  # frames
    screenshot "sets-$1-$2-folder" >/dev/null
    check 'return global.testLightSets.closeFolder();'
    check_async 'return await global.testLightSets.openStartMenu();'
    sleep 0.3  # frames
    screenshot "sets-$1-$2-startmenu" >/dev/null
    check 'return global.testLightSets.closeStartMenu();'
    sleep 0.4  # settle
}

light_sets() {
    test "Check that the light built-in sets draw light and the dark ones dark under either system theme"
    toggle EnableExtension 1
    check_async "$(js light_sets_1)"
    local scheme
    for scheme in prefer-dark prefer-light; do
        light_set_look lightAcrylic "$scheme" light
        light_set_look originalLight "$scheme" light
        light_set_look darkAcrylic "$scheme" dark
        light_set_look originalDark "$scheme" dark
    done
    gsettings reset org.gnome.desktop.interface color-scheme
    check 'return global.testLightSets.cleanUp();'
    toggle DisableExtension 2
}

# User decision 2026-12-22: in Original Light every text is black. Under a
# dark system theme its Start menu drew the near-black text of the light
# theme in the search box, the headings and a hovered application name.
# A previewed set showed its styles in the theme of the set in use: Original
# Light previewed over Dark Acrylic under a dark system theme drew its light
# popups with white text (styleSetState.js:startPreview).
original_light_text() {
    test "Check that Original Light draws the Start menu text black under a dark system theme"
    gsettings set org.gnome.desktop.interface color-scheme prefer-dark
    toggle EnableExtension 1
    check_async "$(js original_light_text_1)"
    check 'return global.testOriginalLightText.apply("originalLight");'
    sleep 0.3  # settle
    original_light_start_menu
    test "Check that a preview of Original Light shows its light theme and leaving it restores Dark Acrylic"
    check 'return global.testOriginalLightText.apply("darkAcrylic");'
    wait_until 'return !global.testOriginalLightText.lightPanel();'
    check 'return global.testOriginalLightText.preview("originalLight");'
    wait_until 'return global.testOriginalLightText.lightPanel();'
    original_light_start_menu
    check 'return global.testOriginalLightText.endPreview();'
    wait_until 'return !global.testOriginalLightText.lightPanel();'
    check 'return global.testOriginalLightText.inUse("darkAcrylic");'
    check 'return global.testOriginalLightText.cleanUp();'
    gsettings reset org.gnome.desktop.interface color-scheme
    toggle DisableExtension 2
}

# The search box, the heading and a hovered application name of the open
# Start menu draw black.
original_light_start_menu() {
    check_async 'return await global.testOriginalLightText.open();'
    check 'return global.testOriginalLightText.hover();'
    sleep 0.6  # settle
    check 'const colors = global.testOriginalLightText.colors();
        return Object.values(colors).every(color => color === "#000000ff") || JSON.stringify(colors);'
    check 'return global.testOriginalLightText.close();'
    sleep 0.3  # settle
}

set_order_text() {
    # Fix list F23 (2026-12-24): after Light Acrylic under a light desktop,
    # a dark desktop and Original Dark, the clock kept Light Acrylic's dark
    # text. Shell's loadTheme copies the custom stylesheets into the theme
    # it loads on a change of the colour scheme, and the text stylesheet
    # was unloaded only from the theme before
    # (src/shared/generatedStylesheet.js:unload). Every ordered pair of the
    # four built-in sets, each under its own colour scheme, draws every
    # text and icon of the bar as the set applied fresh.
    test "Check that the bar draws the text and icons of a set alike whatever set and colour scheme came before"
    toggle EnableExtension 1
    check_async "$(js set_order_text_1)"
    check_async 'return await global.testSetOrder.references();' 40
    local step editor
    for step in $(seq 12); do
        check_async 'return await global.testSetOrder.step();' 20
    done
    # Fix list F25: the Windows clock draws the font size and weight of the
    # text style of the bar and of its Window touching state.
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async 'return await global.testSetOrder.clockFont(false);' 20
    check_async 'return await global.testSetOrder.clockFont(true);' 20
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    check_async 'return await global.testSetOrder.finish();' 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
