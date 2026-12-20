# SPDX-License-Identifier: GPL-2.0-or-later
edge_hover() {
    # The items of a bar take hover and clicks from the screen edge: a pointer
    # pushed against the edge beyond an app button, the Start button, a tray
    # item or the clock reaches that item, for a bar on each edge, while the
    # items keep their size. A floating bar does not.
    test "Check that bar items take hover and clicks from the screen edge"
    toggle EnableExtension 1
    check 'const {Clutter, Gio, GLib, St} = imports.gi;
        const settings = ext._settings;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const state = global.testEdge = {hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps")};
        desktop.set_boolean("enable-hot-corners", false);
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("tray-overflow-enabled", false);
        const pad = {top: 8, right: 8, bottom: 8, left: 8};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {edge: {name: "Edge", partsRevision: 6,
            styles: {"taskbar-bar-normal": {padding: pad}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edge/taskbar-bar-normal"}));
        const tray = ext._trayOverflowController;
        state.indicator = new tray._button.constructor(0.5, "Edge tray indicator", true);
        state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        Main.panel.addToStatusArea("appindicator-edge-test", state.indicator);
        state.pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        state.from = global.get_pointer();
        return true;'
    sleep 1  # settle
    edge_targets='const state = global.testEdge;
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const targets = {
            app: ext._core.taskbarController.getItems().find(item => item.mapped)?._taskbarButton,
            start: ext._core.startButtonController.actor,
            tray: state.indicator,
            clock: Main.panel.statusArea.dateMenu,
        };
        const rect = actor => {
            const [x, y] = actor.get_transformed_position().map(Math.round);
            const [w, h] = actor.get_transformed_size().map(Math.round);
            return [x, y, x + w, y + h];
        };
        const monitor = Main.layoutManager.primaryMonitor;
        const position = ext._settings.get_string("panel-position");
        // The point on the screen edge beyond the middle of an actor.
        const edgePoint = actor => {
            const [x1, y1, x2, y2] = rect(actor);
            const [cx, cy] = [Math.floor((x1 + x2) / 2), Math.floor((y1 + y2) / 2)];
            return {bottom: [cx, monitor.y + monitor.height - 1], top: [cx, monitor.y],
                left: [monitor.x, cy], right: [monitor.x + monitor.width - 1, cy]}[position];
        };
        const move = async point => {
            // The first motions of a new virtual pointer reach no actor.
            for (let i = 0; i < 2; i++) {
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
                await sleep(60);
            }
        };
        const press = async () => {
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await sleep(40);
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await sleep(300);
        };
        const away = () => move([monitor.x + monitor.width / 2, monitor.y + monitor.height / 2]);
        const reaches = () => ext._primaryPanelController._edgeReach.area.currentReaches();'
    edge_check() {
        local result
        result=$(shell_eval "(async () => {
            $edge_targets
            $1
        })()") || { echo "$result" >&2; exit 1; }
        echo "$result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: edge $2" >&2; exit 1; }
    }
    for position in bottom top left right; do
        check 'ext._settings.set_string("panel-position", "'"$position"'");
            return true;'
        sleep 1.2  # settle
        # Each axis keeps its own settings: the tray item stays on the bar.
        check 'ext._settings.set_boolean("tray-overflow-enabled", false);
            ext._settings.set_boolean("taskbar-floating", false);
            return true;'
        sleep 0.5  # settle
        # Hover and pick from the edge, with the items unchanged.
        edge_check 'const result = {};
            // The bar moved to another edge: wait until its items rest.
            const shown = () => JSON.stringify(Object.values(targets).map(actor => actor?.mapped ? rect(actor) : null));
            let last = shown();
            for (let wait = 0; wait < 20; wait++) {
                await sleep(100);
                if (shown() === last)
                    break;
                last = shown();
            }
            for (const [name, actor] of Object.entries(targets)) {
                if (!actor?.mapped) {
                    const chain = [];
                    for (let parent = actor; parent; parent = parent.get_parent())
                        chain.push(`${parent.constructor.name}:${parent.visible ? "v" : "h"}${parent.mapped ? "m" : ""}`);
                    result[name] = `missing ${chain.join(" ")}`;
                    continue;
                }
                const before = JSON.stringify(rect(actor));
                const point = edgePoint(actor);
                const inside = JSON.parse(before);
                const gap = point[0] < inside[0] || point[0] >= inside[2] || point[1] < inside[1] || point[1] >= inside[3];
                await move(point);
                await sleep(120);
                const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor;
                result[name] = {gap, picked, hover: actor.hover, same: JSON.stringify(rect(actor)) === before};
                await away();
            }
            const boxes = Object.values(targets).filter(actor => actor?.mapped).map(rect);
            const overlaps = reaches().some(({x, y, width, height}) => boxes.some(([x1, y1, x2, y2]) =>
                x < x2 && x + width > x1 && y < y2 && y + height > y1));
            const expected = {gap: true, picked: true, hover: true, same: true};
            return (!overlaps && Object.values(result).every(value => JSON.stringify(value) === JSON.stringify(expected))) ||
                JSON.stringify({overlaps, result});' "$position hover"
        # A press at the edge opens the Start menu and the clock menu.
        edge_check 'const result = {};
            const menus = {start: () => ext._core.startButtonController._menuController.startMenu,
                clock: () => Main.panel.statusArea.dateMenu.menu};
            for (const name of ["start", "clock"]) {
                await move(edgePoint(targets[name]));
                await press();
                const menu = menus[name]();
                result[name] = Boolean(menu?.isOpen);
                menu?.close?.(false);
                await sleep(200);
                await away();
            }
            return (result.start && result.clock) || JSON.stringify(result);' "$position press"
    done
    # A floating bar keeps its items to themselves.
    check 'ext._settings.set_string("panel-position", "bottom");
        ext._settings.set_boolean("taskbar-floating", true);
        return true;'
    sleep 1.2  # settle
    edge_check 'const result = {};
        for (const [name, actor] of Object.entries(targets)) {
            const point = edgePoint(actor);
            await move(point);
            await sleep(120);
            result[name] = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor || actor.hover;
            await away();
        }
        return (Object.values(result).every(value => value === false) && reaches().length === 0) ||
            JSON.stringify([result, reaches().length]);' "floating"
    check 'const {Gio} = imports.gi;
        const state = global.testEdge;
        const settings = ext._settings;
        state.indicator.destroy();
        for (const key of ["panel-position", "taskbar-floating", "panel-autohide-enabled", "tray-overflow-enabled",
            "style-library", "style-assignments"])
            settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        // The pointer goes back, away from the popups of later checks.
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.from[0], state.from[1]);
        delete global.testEdge;
        return true;'
    sleep 1  # settle
    toggle DisableExtension 2
    check 'let areas = 0;
        const walk = actor => {
            if (actor.name === "simple-taskbar-edge-reach")
                areas++;
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return areas === 0 || areas;'
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

edge_reach() {
    # With a style margin, bar padding and Magnify hover animation (the Midnight
    # Glass setup), every item kind still takes hover and clicks from monitor edge
    # - 1 and across every pixel row between item and edge, including while Magnify
    # has lifted and stretched the icons and while moving along the edge from item
    # to item. Show desktop Extend to corner also works with margin and padding in
    # all four orientations, both docked and floating.
    test "Check edge reach with margin, padding and magnify, and Show desktop extend to corner"
    toggle EnableExtension 1
    check 'const {Clutter, Gio, GLib, St} = imports.gi;
        const settings = ext._settings;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const state = global.testEdgeMag = {
            hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            folders: settings.get_strv("taskbar-app-folders"),
        };
        desktop.set_boolean("enable-hot-corners", false);
        Main.overview.hide();
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("windows-start-menu-enabled", true);
        settings.set_int("icon-edge-padding", 8);
        settings.set_int("panel-button-padding", 8);
        settings.set_boolean("show-desktop-peek", true);
        const pad = {top: 4, right: 6, bottom: 4, left: 16};
        const margin = {top: 1, right: 1, bottom: 1, left: 1};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {edgemag: {name: "EdgeMag", partsRevision: 8,
            styles: {"taskbar-bar-normal": {padding: pad, margin}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edgemag/taskbar-bar-normal"}));
        global.settings.set_strv("favorite-apps", [
            "simple-taskbar-test-01.desktop",
            "simple-taskbar-test-02.desktop",
            "simple-taskbar-test-03.desktop",
            "simple-taskbar-test-04.desktop",
        ]);
        const tray = ext._trayOverflowController;
        state.indicator = new tray._button.constructor(0.5, "EdgeMag tray", false);
        state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        state.indicator.menu.addAction("EdgeMag Item", () => {});
        Main.panel.addToStatusArea("appindicator-edgemag-test", state.indicator);
        state.pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        state.from = global.get_pointer();
        return true;'
    sleep 0.8  # settle
    check 'const model = ext._core.taskbarController.getAppFolderModel();
        global.testEdgeMag.folderId = model.createFolder("simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop");
        return Boolean(global.testEdgeMag.folderId);'
    sleep 0.6  # settle
    edge_mag_helpers='const state = global.testEdgeMag;
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const taskbar = ext._core.taskbarController;
        const items = taskbar.getItems().filter(item => item.mapped);
        const apps = items.filter(item => !item._taskbarApp?._simpleTaskbarAppFolder);
        const folderItem = items.find(item => item._taskbarApp?._simpleTaskbarAppFolder);
        const targets = {
            app1: apps[0]?._taskbarButton,
            app2: apps[1]?._taskbarButton,
            folder: folderItem?._taskbarButton,
            start: ext._core.startButtonController.actor,
            tray: state.indicator,
            clock: Main.panel.statusArea.dateMenu,
            sys: Main.panel.statusArea.quickSettings,
            showDesktop: ext._showDesktopButtonController.actor,
        };
        const itemOf = {app1: apps[0], app2: apps[1], folder: folderItem};
        const rect = actor => {
            const [x, y] = actor.get_transformed_position().map(Math.round);
            const [w, h] = actor.get_transformed_size().map(Math.round);
            return [x, y, x + w, y + h];
        };
        const monitor = Main.layoutManager.primaryMonitor;
        const position = settings.get_string("panel-position");
        const vertical = position === "left" || position === "right";
        const edgePoint = actor => {
            const [x1, y1, x2, y2] = rect(actor);
            const [cx, cy] = [Math.floor((x1 + x2) / 2), Math.floor((y1 + y2) / 2)];
            return {bottom: [cx, monitor.y + monitor.height - 1], top: [cx, monitor.y],
                left: [monitor.x, cy], right: [monitor.x + monitor.width - 1, cy]}[position];
        };
        const move = async ([x, y]) => {
            for (let attempt = 0; attempt < 6; attempt++) {
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                await sleep(30);
                const [px, py] = global.get_pointer();
                if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                    break;
            }
        };
        const press = async () => {
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await sleep(30);
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await sleep(120);
        };
        const away = () => move([monitor.x + monitor.width / 2, monitor.y + monitor.height / 2]);
        const hoverAnim = taskbar._iconHoverAnimationController;
        const waitRest = async () => {
            await away();
            let last = null;
            for (let i = 0; i < 25; i++) {
                await sleep(30);
                const settled = !hoverAnim._animator.isMagnifyActive() &&
                    !hoverAnim._cloneController.hasClones() &&
                    !hoverAnim._cloneController.hasUnsettledStretches();
                const now = JSON.stringify(rect(targets.start));
                if (settled && now === last)
                    break;
                last = now;
            }
        };
        const reaches = () => ext._primaryPanelController._edgeReach.area.currentReaches();'
    edge_mag_check() {
        local result
        result=$(shell_eval "(async () => {
            $edge_mag_helpers
            $1
        })()") || { echo "$result" >&2; exit 1; }
        echo "$result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: edge-mag $2" >&2; exit 1; }
    }
    for position in bottom top left right; do
        check 'const {GLib} = imports.gi;
            const s = ext._settings;
            s.set_string("panel-position", "'"$position"'");
            return true;'
        sleep 0.6  # settle
        check 'const {GLib} = imports.gi;
            const s = ext._settings;
            s.set_boolean("tray-overflow-enabled", false);
            s.set_boolean("taskbar-floating", false);
            s.set_boolean("show-desktop-button-visible", true);
            s.set_boolean("start-button-follow-app-alignment", true);
            s.set_string("animate-appicon-hover-animation-type", "magnify");
            s.set_value("animate-appicon-hover-animation-zoom", new GLib.Variant("a{sd}", {simple: 1.0, ripple: 1.25, magnify: 2.25}));
            s.set_value("animate-appicon-hover-animation-travel", new GLib.Variant("a{sd}", {simple: 0.3, ripple: 0.4, magnify: 0.4}));
            s.set_string("app-folder-hover-action", "none");
            s.set_string("app-folder-left-click-action", "open-popup");
            return true;'
        sleep 0.3  # settle
        # 1. Pick, every row between item and screen edge, hover and unchanged size
        # for all item kinds while Magnify is active.
        edge_mag_check 'const result = {};
            const shown = () => JSON.stringify(Object.values(targets).map(a => a?.mapped ? rect(a) : null));
            let last = shown();
            for (let wait = 0; wait < 20; wait++) {
                await sleep(60);
                if (shown() === last)
                    break;
                last = shown();
            }
            await waitRest();
            for (const [name, actor] of Object.entries(targets)) {
                if (!actor?.mapped) {
                    result[name] = "missing";
                    continue;
                }
                const before = rect(actor);
                const point = edgePoint(actor);
                const gap = point[0] < before[0] || point[0] >= before[2] || point[1] < before[1] || point[1] >= before[3];
                const cloneHost = itemOf[name] ?? (name === "start" && !vertical ? actor : null);
                await move(point);
                await sleep(cloneHost ? 160 : 50);
                const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor;
                const hover = actor.hover && (!itemOf[name] || itemOf[name].hover);
                const after = rect(actor);
                const sameSize = after[2] - after[0] === before[2] - before[0] && after[3] - after[1] === before[3] - before[1];
                // Check every row/column from the item outer edge to monitor edge - 1.
                let allRows = true;
                if (position === "bottom") {
                    for (let y = after[3]; y < monitor.y + monitor.height; y++)
                        if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, point[0], y) !== actor)
                            allRows = false;
                } else if (position === "top") {
                    for (let y = monitor.y; y < after[1]; y++)
                        if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, point[0], y) !== actor)
                            allRows = false;
                } else if (position === "left") {
                    for (let x = monitor.x; x < after[0]; x++)
                        if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, point[1]) !== actor)
                            allRows = false;
                } else {
                    for (let x = after[2]; x < monitor.x + monitor.width; x++)
                        if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, point[1]) !== actor)
                            allRows = false;
                }
                const magnified = !cloneHost || Boolean(hoverAnim._cloneController.get(cloneHost));
                result[name] = {gap, picked, hover, sameSize, allRows, magnified};
                if (cloneHost)
                    await waitRest();
                else
                    await away();
            }
            const expected = {gap: true, picked: true, hover: true, sameSize: true, allRows: true, magnified: true};
            return Object.values(result).every(v => JSON.stringify(v) === JSON.stringify(expected)) ||
                JSON.stringify({position, result});' "$position hover+rows+magnify"
        # 2. Clicking at the screen edge activates every item kind, including while
        # Magnify has lifted the icons.
        edge_mag_check 'const result = {};
            await waitRest();
            const restPt = Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, edgePoint(v)]));
            // App button click while magnified
            let appClicks = 0;
            const appId = targets.app1.connect("clicked", () => appClicks++);
            await move(restPt.app1);
            await sleep(160);
            const appMag = Boolean(hoverAnim._cloneController.get(itemOf.app1));
            await press();
            targets.app1.disconnect(appId);
            result.app1 = appClicks === 1 && appMag;
            await waitRest();
            // Folder icon click opens folder popup while magnified
            const popup = taskbar._appFolderPopupController;
            await move(restPt.folder);
            await sleep(160);
            const folderMag = Boolean(hoverAnim._cloneController.get(itemOf.folder));
            await press();
            result.folder = Boolean(popup.isOpen) && folderMag;
            popup.close(false);
            await sleep(60);
            await waitRest();
            // Menus: Start, tray, clock, system menu
            const menus = {
                start: () => ext._core.startButtonController._menuController.startMenu,
                tray: () => state.indicator.menu,
                clock: () => Main.panel.statusArea.dateMenu.menu,
                sys: () => Main.panel.statusArea.quickSettings.menu,
            };
            for (const [name, getMenu] of Object.entries(menus)) {
                await move(restPt[name]);
                await sleep(name === "start" ? 160 : 50);
                await press();
                if (name === "start" && !getMenu()?.isOpen)
                    await sleep(120);
                const menu = getMenu();
                result[name] = Boolean(menu?.isOpen);
                menu?.close?.(false);
                await sleep(60);
                if (name === "start")
                    await waitRest();
                else
                    await away();
            }
            // Show desktop click at edge
            let sdClicks = 0;
            const sdId = targets.showDesktop.connect("clicked", () => sdClicks++);
            await move(restPt.showDesktop);
            await sleep(50);
            await press();
            targets.showDesktop.disconnect(sdId);
            result.showDesktop = sdClicks === 1;
            await away();
            return Object.values(result).every(Boolean) || JSON.stringify({position, result});' "$position click"
        # 3. Moving along the edge from item to item during Magnify has no dead
        # gap and reaches lifted clone wings, and Show desktop Extend to corner
        # works with margin and padding.
        edge_mag_check 'await waitRest();
            const alongCoord = p => vertical ? p[1] : p[0];
            const restStart = edgePoint(targets.start);
            const restApp1 = edgePoint(targets.app1);
            const restApp2 = edgePoint(targets.app2);
            const restFolder = edgePoint(targets.folder);
            await move(restApp1);
            await sleep(160);
            // While app1 is magnified, verify the wing under the lifted clone picks app1.
            const r1 = rect(targets.app1);
            const clone1 = hoverAnim._cloneController.get(itemOf.app1)?.clone;
            let wingPicked = false;
            if (clone1) {
                const cr = rect(clone1);
                const wingPoint = vertical
                    ? [position === "left" ? Math.floor((r1[0] + cr[0]) / 2) : Math.floor((cr[2] + r1[2]) / 2), cr[3] - 2]
                    : [cr[2] - 2, position === "top" ? Math.floor((r1[1] + cr[1]) / 2) : Math.floor((cr[3] + r1[3]) / 2)];
                // Only assert if the clone actually widened past the button and lifted.
                const widened = vertical ? cr[3] > r1[3] + 2 : cr[2] > r1[2] + 2;
                const lifted = position === "bottom" ? cr[3] < r1[3] - 1
                    : position === "top" ? cr[1] > r1[1] + 1
                    : position === "left" ? cr[0] > r1[0] + 1
                    : cr[2] < r1[2] - 1;
                if (widened && lifted) {
                    const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...wingPoint);
                    wingPicked = picked === targets.app1 || picked === clone1 || picked === targets.app2;
                } else {
                    wingPicked = true;
                }
            }
            // Step along the screen edge across the resting span from Start through
            // app1, app2 and folder without leaving the edge: Magnify expands the
            // row outward, so every step must stay on a bar item with no dead gap.
            const taskButtons = new Set([targets.start, ...items.map(item => item._taskbarButton)]);
            const edgeCoord = vertical ? restApp1[0] : restApp1[1];
            const rowPoints = vertical ? [restApp1, restApp2, restFolder] : [restStart, restApp1, restApp2, restFolder];
            const startA = Math.min(...rowPoints.map(alongCoord));
            const endA = Math.max(...rowPoints.map(alongCoord));
            let deadSteps = [];
            const steps = 8;
            for (let i = 0; i <= steps; i++) {
                const a = Math.round(startA + (endA - startA) * i / steps);
                const pt = vertical ? [edgeCoord, a] : [a, edgeCoord];
                await move(pt);
                await sleep(25);
                const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...pt);
                if (!taskButtons.has(picked))
                    deadSteps.push({a, picked: picked?.name || picked?.style_class || picked?.constructor.name});
            }
            await move(restFolder);
            await sleep(120);
            const arrivedFolder = targets.folder.hover && itemOf.folder.hover;
            // Show desktop Extend to corner with margin and padding
            const sd = targets.showDesktop;
            const sdBefore = JSON.stringify(rect(sd));
            settings.set_boolean("show-desktop-button-extend-to-corner", true);
            await sleep(150);
            const sdr = rect(sd);
            const corner = [
                sdr[0] + sdr[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
                sdr[1] + sdr[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y,
            ];
            await away();
            await sleep(60);
            let cornerClicks = 0;
            const cid = sd.connect("clicked", () => cornerClicks++);
            await move(corner);
            await sleep(80);
            const cornerPicked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...corner) === sd;
            const cornerHover = sd.hover;
            await press();
            sd.disconnect(cid);
            const sdSame = JSON.stringify(rect(sd)) === sdBefore;
            settings.set_boolean("show-desktop-button-extend-to-corner", false);
            await away();
            const ok = wingPicked && deadSteps.length === 0 && arrivedFolder && cornerPicked && cornerHover && cornerClicks === 1 && sdSame;
            return ok || JSON.stringify({position, wingPicked, deadSteps, arrivedFolder, cornerPicked, cornerHover, cornerClicks, sdSame});' "$position slide+corner"
    done
    # Floating mode with margin + padding + magnify: bar items do NOT react at the
    # edge, while Show desktop Extend to corner STILL works.
    check 'ext._settings.set_string("panel-position", "bottom");
        ext._settings.set_boolean("taskbar-floating", true);
        ext._settings.set_boolean("show-desktop-button-extend-to-corner", true);
        return true;'
    sleep 1.0  # settle
    edge_mag_check 'await away();
        await sleep(200);
        const barBlocked = reaches().length === 0;
        const appPt = edgePoint(targets.app1);
        await move(appPt);
        await sleep(150);
        const appIgnored = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...appPt) !== targets.app1 && !targets.app1.hover;
        const sd = targets.showDesktop;
        const sdr = rect(sd);
        const corner = [
            sdr[0] + sdr[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
            sdr[1] + sdr[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y,
        ];
        let cornerClicks = 0;
        const cid = sd.connect("clicked", () => cornerClicks++);
        await move(corner);
        await sleep(150);
        const cornerPicked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...corner) === sd;
        const cornerHover = sd.hover;
        await press();
        sd.disconnect(cid);
        settings.set_boolean("show-desktop-button-extend-to-corner", false);
        settings.set_boolean("taskbar-floating", false);
        await away();
        return (barBlocked && appIgnored && cornerPicked && cornerHover && cornerClicks === 1) ||
            JSON.stringify({barBlocked, appIgnored, cornerPicked, cornerHover, cornerClicks});' "floating+corner"
    check 'const {Gio} = imports.gi;
        const state = global.testEdgeMag;
        const settings = ext._settings;
        state.indicator.destroy();
        const keys = [
            "panel-position", "taskbar-floating", "panel-autohide-enabled", "tray-overflow-enabled",
            "show-desktop-button-visible", "show-desktop-button-extend-to-corner", "show-desktop-peek",
            "start-button-follow-app-alignment", "windows-start-menu-enabled", "icon-edge-padding", "panel-button-padding",
            "animate-appicon-hover-animation-type", "animate-appicon-hover-animation-zoom",
            "animate-appicon-hover-animation-travel", "app-folder-hover-action", "app-folder-left-click-action",
            "style-library", "style-assignments",
        ];
        settings.set_string("panel-position", "left");
        for (const key of keys)
            settings.reset(key);
        settings.set_string("panel-position", "bottom");
        for (const key of keys)
            settings.reset(key);
        settings.set_strv("taskbar-app-folders", state.folders);
        global.settings.set_strv("favorite-apps", state.favorites);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.from[0], state.from[1]);
        delete global.testEdgeMag;
        return true;'
    sleep 0.8  # settle
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
