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
    check 'const auto = ext._primaryPanelController._autoHideController;
        const original = auto._edgePressureBarrier;
        auto._syncPressureBarrier();
        const reused = !!original && original === auto._edgePressureBarrier;
        ext._settings.set_int("panel-autohide-pressure-threshold", 111);
        const changed = !!auto._edgePressureBarrier && original !== auto._edgePressureBarrier;

        const taskbar = Object.create(ext._core.taskbarController);
        let reads = 0;
        const windows = Array.from({length: 100}, () => ({
            get skip_taskbar() { reads++; return false; },
            get_title: () => "test",
        }));
        const app = {get_windows: () => windows};
        taskbar._appButtons = windows.map(window => ({
            _taskbarApp: app,
            _taskbarWindow: window,
            _taskbarButton: {remove_style_pseudo_class() {}},
            _taskbarStateKey: "false|true|true|1|false|test|",
            set_style_class_name() {},
        }));
        taskbar.syncButtonStates();
        const first = reads;
        taskbar.syncButtonStates();
        return (reused && changed && first === 100 && reads === 200) ||
            {reused, changed, first, reads};'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

volume_actions() {
    test "Check superseded volume actions and late search results"
    result=$(shell_eval '(async () => {
        const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
        const {LocationApp} = await import("file://" + path + "/src/locations/locationApp.js");
        const replacement = new imports.gi.Gio.Cancellable();
        const action = {
            get_actions: () => [{id: "mount", label: "Mount"}],
            _volume: {
                get_drive: () => null,
                mount() { action._actionCancellable = replacement; },
            },
        };
        const mounted = await LocationApp.prototype._runVolumeAction.call(action, "mount");
        if (mounted !== false || action._actionCancellable !== replacement)
            return false;

        const {StartMenuSearchController} = await import("file://" + path + "/src/startMenu/startMenuSearchController.js");
        const search = new StartMenuSearchController();
        let updates = 0;
        const provider = {getInitialResultSet: async () => [], filterResults: ids => ids};
        const group = {provider, results: [], complete: false};
        const pending = search._queryProvider(group, ["test"], null, new imports.gi.Gio.Cancellable(),
            search._generation, [group], () => updates++);
        search.destroy();
        await pending;
        return updates === 0 && !group.complete;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
}

command_deadlines() {
    test "Check command deadlines with inherited pipes"
    result=$(shell_eval '(async () => {
        const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
        const {runCommand} = await import("file://" + path + "/src/integration/systemMenuCommands.js");
        const {GLib, Gio} = imports.gi;
        const cancellable = new Gio.Cancellable();
        const start = GLib.get_monotonic_time();
        const timed = await runCommand(["sh", "-c", "sleep 2 &"], {timeout: 100, stdout: true, cancellable});
        const elapsed = GLib.get_monotonic_time() - start;
        const normal = await runCommand(["printf", "ok"], {timeout: 1000, stdout: true, cancellable});
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });
        const stopped = await runCommand(["sleep", "2"], {timeout: 1000, cancellable});
        return (!timed.ok && timed.status === -1 && elapsed < 1500000 &&
            normal.ok && normal.stdout === "ok" && !stopped.ok && !stopped.message) ||
            {timed, elapsed, normal, stopped};
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
}

app_grid_empty_click() {
    # A click in empty space of the app grid closes it while the option is on;
    # the search entry keeps its click.
    test "Check that a click in empty space closes the app grid"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const controls = Main.overview._overview._controls;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const click = async (x, y) => {
            // The first motions of a new virtual pointer can stop short.
            for (let attempt = 0; attempt < 20; attempt++) {
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                await sleep(100);
                const [px, py] = global.get_pointer();
                if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                    break;
            }
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await sleep(30);
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await sleep(700);
        };
        const openGrid = async () => {
            Main.overview.showApps();
            for (let wait = 0; wait < 50 && (Main.overview.animationInProgress ||
                controls._stateAdjustment.value !== 2); wait++)
                await sleep(100);
            await sleep(300);
        };
        settings.set_boolean("app-grid-close-on-empty-click", true);
        await openGrid();
        // An empty spot of the grid: a point of the grid area with no icon.
        const [ax, ay] = controls._appDisplay.get_transformed_position();
        const [aw, ah] = controls._appDisplay.get_transformed_size();
        let empty = null;
        for (let row = 0.95; row > 0.05 && !empty; row -= 0.05) {
            for (let column = 0.05; column < 0.95 && !empty; column += 0.05) {
                const x = Math.round(ax + aw * column), y = Math.round(ay + ah * row);
                const actor = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
                if (ext._appGridEmptyClick._isEmpty(actor))
                    empty = [x, y];
            }
        }
        const [ex, ey] = controls._searchEntryBin.get_transformed_position();
        const [ew, eh] = controls._searchEntryBin.get_transformed_size();
        await click(Math.round(ex + ew / 2), Math.round(ey + eh / 2));
        const afterEntry = Main.overview.visible;
        Main.overview._overview._controls._searchEntry.set_text("");
        await openGrid();
        await click(...empty);
        const afterEmpty = Main.overview.visible;
        settings.set_boolean("app-grid-close-on-empty-click", false);
        await openGrid();
        await click(...empty);
        const whenOff = Main.overview.visible;
        Main.overview.hide();
        await sleep(500);
        settings.reset("app-grid-close-on-empty-click");
        const result = JSON.stringify({found: Boolean(empty), afterEntry, afterEmpty, whenOff});
        return result === JSON.stringify({found: true, afterEntry: true, afterEmpty: false, whenOff: true}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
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
