# SPDX-License-Identifier: GPL-2.0-or-later
window_scans() {
    test "Check per-app window scans and pressure barrier lifetime"
    toggle EnableExtension 1
    check 'Main.overview.hide();
        ext._settings.set_boolean("hot-edge-overview-enabled", false);
        ext._settings.set_boolean("panel-autohide-enabled", true);
        ext._settings.set_string("panel-autohide-reveal-mode", "pressure");
        return true;'
    sleep 2  # settle
    check "$(js window_scans_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

volume_actions() {
    test "Check superseded volume actions and late search results"
    check_async "$(js volume_actions_1)"
}

command_deadlines() {
    test "Check command deadlines with inherited pipes"
    check_async "$(js command_deadlines_1)"
}

app_grid_empty_click() {
    # A click in empty space of the app grid closes it while the option is on;
    # the search entry keeps its click.
    test "Check that a click in empty space closes the app grid"
    toggle EnableExtension 1
    check_async "$(js app_grid_empty_click_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

app_grid_layout_redisplay() {
    # Each AppDisplay._redisplay() makes Shell drop and later finalize its own
    # folder and swipe settings, which GJS can deadlock on (shell.md), so the
    # sort and folder options redisplay only when they change the grid: never
    # while off, not over a rebuild or a disable and enable on the lock screen,
    # once on a change and on a plain disable or enable.
    test "Check that the app grid layout redisplays only when it changes the grid"
    toggle EnableExtension 1
    check "$(js app_grid_layout_redisplay_1)"
    for ((i=0; i<2; i++)); do
        toggle DisableExtension 2
        toggle EnableExtension 1
    done
    check 'const view = JSON.stringify(global.testLayoutGrid.view());
        ext._settings.set_boolean("app-grid-sort-alphabetically", true);
        ext._settings.set_boolean("app-grid-folders-enabled", false);
        const applied = JSON.stringify(global.testLayoutGrid.view());
        global.testLayoutGrid.prevController = ext._appGridLayout;
        ext._queueRebuild();
        return (view === "[0,true,false]" && applied === "[2,false,true]") || `off ${view}, on ${applied}`;'
    wait_until 'return Boolean(ext._appGridLayout) && ext._appGridLayout !== global.testLayoutGrid.prevController;'
    # The session mode change the lock screen makes: Shell disables the
    # extension on the lock screen and enables it again on unlock, and neither
    # redisplays the sorted grid. The headless session has no screen shield
    # (it needs logind and GDM, `Main.screenShield` is null), so this pushes
    # and pops the same 'unlock-dialog' mode as ScreenShield.activate and
    # _continueDeactivate.
    check 'return Main.screenShield === null || "the headless session has a screen shield now: lock it for real";'
    check 'Main.sessionMode.pushMode("unlock-dialog"); return true;'
    wait_until "return Main.sessionMode.isLocked && Main.extensionManager.lookup('$UUID').state === 2;"
    check 'const view = JSON.stringify(global.testLayoutGrid.view());
        return view === "[2,false,true]" || `locked ${view}`;'
    check 'Main.sessionMode.popMode("unlock-dialog"); return true;'
    wait_until "return !Main.sessionMode.isLocked && Main.extensionManager.lookup('$UUID').state === 1;"
    check 'const view = JSON.stringify(global.testLayoutGrid.view());
        return view === "[2,false,true]" || `unlocked ${view}`;'
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    check 'const view = JSON.stringify(global.testLayoutGrid.view());
        Main.sessionMode.isLocked = true;
        return view === "[2,false,true]" || `rebuilt ${view}`;'
    toggle DisableExtension 2
    shell_eval 'Main.sessionMode.isLocked = false' >/dev/null
    toggle EnableExtension 1
    check 'const view = JSON.stringify(global.testLayoutGrid.view());
        return view === "[2,false,true]" || `unlocked ${view}`;'
    toggle DisableExtension 2
    # Disable releases every injection and gives the grid back to Shell.
    check 'const state = global.testLayoutGrid;
        const proto = Object.getPrototypeOf(Main.overview._overview.controls._appDisplay);
        const view = JSON.stringify(state.view());
        return (view.startsWith("[3,true,") && proto._loadApps === state.loadApps &&
            proto._compareItems === state.compareItems) || `disabled ${view}`;'
    toggle EnableExtension 1
    check "$(js app_grid_layout_redisplay_2)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

app_grid_scroll() {
    # A sideways scroll turns the pages of the app grid and of an open folder
    # while the option is on; with it off only the vertical wheel turns them.
    test "Check that horizontal scrolling turns app grid and folder pages"
    toggle EnableExtension 1
    # Shell Eval gives up after 8 s, so the test runs in three steps.
    check 'const {Gio} = imports.gi;
        const folders = new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"});
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        globalThis.testScroll = {children: folders.get_strv("folder-children"),
            hotCorners: desktop.get_boolean("enable-hot-corners")};
        // A new virtual pointer starts in the hot corner, which would toggle the overview.
        desktop.set_boolean("enable-hot-corners", false);
        const folder = Gio.Settings.new_with_path("org.gnome.desktop.app-folders.folder",
            "/org/gnome/desktop/app-folders/folders/SimpleTaskbarScroll/");
        folder.set_string("name", "Scroll test");
        folder.set_strv("apps", Array.from({length: 10}, (_, i) =>
            `simple-taskbar-test-${String(i + 1).padStart(2, "0")}.desktop`));
        folders.set_strv("folder-children", [...globalThis.testScroll.children, "SimpleTaskbarScroll"]);
        return true;'
    sleep 1.5  # settle
    scroll_step() {
        shell_eval '(async () => {
            const {Clutter, GLib} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const settings = ext._settings;
            const controls = Main.overview._overview._controls;
            const appDisplay = controls._appDisplay;
            const state = globalThis.testScroll;
            state.pointer ??= global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            const {pointer} = state;
            const moveTo = async actor => {
                const [x, y] = actor.get_transformed_position();
                const [width, height] = actor.get_transformed_size();
                const [tx, ty] = [Math.round(x + width / 2), Math.round(y + height / 2)];
                // The first motions of a new virtual pointer can stop short.
                for (let attempt = 0; attempt < 20; attempt++) {
                    pointer.notify_absolute_motion(GLib.get_monotonic_time(), tx, ty);
                    await sleep(100);
                    const [px, py] = global.get_pointer();
                    if (Math.abs(px - tx) < 2 && Math.abs(py - ty) < 2)
                        break;
                }
            };
            const turn = async (view, direction) => {
                pointer.notify_discrete_scroll(GLib.get_monotonic_time(), direction, Clutter.ScrollSource.WHEEL);
                await sleep(600);
                return view._grid.currentPage;
            };
            const {LEFT, RIGHT, DOWN, UP} = Clutter.ScrollDirection;
            '"$1"'
        })()'
    }
    result=$(scroll_step 'Main.overview.showApps();
            for (let wait = 0; wait < 30 && (Main.overview.animationInProgress ||
                controls._stateAdjustment.value !== 2); wait++)
                await sleep(100);
            await sleep(300);
            await moveTo(appDisplay._scrollView);
            const grid = {pages: appDisplay._grid.nPages > 1 || appDisplay._grid.nPages};
            grid.off = await turn(appDisplay, RIGHT);
            settings.set_boolean("app-grid-horizontal-scroll", true);
            await sleep(200);
            grid.right = await turn(appDisplay, RIGHT);
            grid.left = await turn(appDisplay, LEFT);
            grid.down = await turn(appDisplay, DOWN);
            grid.up = await turn(appDisplay, UP);
            const result = JSON.stringify(grid);
            return result === JSON.stringify({pages: true, off: 0, right: 1, left: 0, down: 1, up: 0}) || result;')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    result=$(scroll_step 'const icon = appDisplay._folderIcons.find(item => item.id === "SimpleTaskbarScroll");
            const inFolder = {found: Boolean(icon)};
            if (icon) {
                icon.open();
                await sleep(1000);
                await moveTo(icon.view._scrollView);
                inFolder.pages = icon.view._grid.nPages > 1;
                inFolder.right = await turn(icon.view, RIGHT);
                inFolder.main = appDisplay._grid.currentPage;
                inFolder.left = await turn(icon.view, LEFT);
                icon._dialog.popdown();
                await sleep(400);
            }
            settings.set_boolean("app-grid-horizontal-scroll", false);
            await sleep(200);
            inFolder.released = ext._appGridHorizontalScroll.views.length;
            Main.overview.hide();
            await sleep(500);
            settings.reset("app-grid-horizontal-scroll");
            const {Gio} = imports.gi;
            // Resetting the dropped folder keys would reach the destroyed folder
            // icon through the Shell handlers; the session home is thrown away.
            new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"}).set_strv("folder-children", state.children);
            new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
            delete globalThis.testScroll;
            const result = JSON.stringify(inFolder);
            return result === JSON.stringify({found: true, pages: true, right: 1, main: 0, left: 0, released: 0}) || result;')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
