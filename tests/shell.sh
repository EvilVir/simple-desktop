#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail

check() {
    local result
    result=$(shell_eval "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        $1
    })()") || { echo "$result" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: $1" >&2; exit 1; }
}

toggle() {
    local result
    result=$(extension_call "$UUID" "$1")
    [[ $result == '(true,)' ]] || { echo "$result" >&2; exit 1; }
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(extension_call "$UUID" GetExtensionInfo) == *"'state': <$2.0>"* ]]; then
            return
        fi
        sleep 0.1
    done
    extension_call "$UUID" GetExtensionErrors >&2
    exit 1
}

shell_stats() {
    local file
    for file in /proc/[0-9]*/comm; do
        if [[ $(cat "$file") == gnome-shell ]]; then
            awk '/^(VmRSS|Threads):/' "${file%/*}/status"
            local descriptors=("${file%/*}"/fd/*)
            echo "File descriptors: ${#descriptors[@]}"
            return
        fi
    done
}

sleep 2
shell_stats
echo "Check allocation owners after disable"
for ((i=0; i<${CYCLES:-3}; i++)); do
    toggle EnableExtension 1
    check 'const refs = global.testOwners ??= [];
        refs.push(new WeakRef(ext._primaryPanelController), new WeakRef(ext._overviewIntegration));
        return true;'
    if ((i == 0)); then
        check 'ext._queueRebuild(); return true;'
        sleep 0.4
        check 'return !!ext._primaryPanelController &&
            ext._primaryPanelController !== global.testOwners[0].deref();'
    fi
    toggle DisableExtension 2
done
sleep 0.5
for pass in 1 2 3; do
    shell_eval '(imports.system.gc(), true)'
done
check 'const retained = global.testOwners.filter(ref => ref.deref()).length;
    delete global.testOwners;
    return retained === 0 || "Retained owners: " + retained;'
shell_stats
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check style subscriptions and disconnection"
toggle EnableExtension 1
check 'const backend = ext._settings._styleKeys;
    const owner = {};
    let count = 0;
    const changed = () => count++;
    const id = backend.connect("changed::test", changed);
    backend.connectObject("changed::test", changed, "changed::other", changed, owner);
    backend._emit("changed::test", "test");
    if (count !== 2)
        return false;
    backend.disconnectObject(owner);
    backend._emit("changed::other", "other");
    backend._emit("changed::test", "test");
    backend.disconnect(id);
    backend._emit("changed::test", "test");
    return count === 3;'

echo "Check popup dismissal and pending tray hides"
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

echo "Check tray teardown before the rescan"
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

echo "Check per-app window scans and pressure barrier lifetime"
toggle EnableExtension 1
check 'Main.overview.hide();
    ext._settings.set_boolean("hot-edge-overview-enabled", false);
    ext._settings.set_boolean("panel-autohide-enabled", true);
    ext._settings.set_string("panel-autohide-reveal-mode", "pressure");
    return true;'
sleep 2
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

echo "Check superseded volume actions and late search results"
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

echo "Check command deadlines with inherited pipes"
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

echo "Check system and custom Grid Alt-Tab shortcuts"
toggle EnableExtension 1
check 'const grid = ext._gridAltTabController;
    const none = imports.gi.Meta.KeyBindingAction.NONE;
    const wm = new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.wm.keybindings"});
    const settings = ext._settings;
    const registered = () => [grid._forwardAction !== none, grid._backwardAction !== none];
    const system = registered();
    settings.set_strv("grid-alt-tab-hotkey", ["<Alt>Tab", "<Control><Alt>F9"]);
    const mixed = registered();
    const saved = settings.get_strv("grid-alt-tab-hotkey");
    if (saved.length !== 2 || saved[0] !== "<Alt>Tab")
        return "Filtering changed the saved shortcuts";
    settings.reset("grid-alt-tab-hotkey");
    wm.set_strv("switch-applications-backward", []);
    const fallback = registered();
    wm.reset("switch-applications-backward");
    const restored = registered();
    const actual = [system, mixed, fallback, restored];
    return (JSON.stringify(actual) === "[[false,false],[true,false],[false,true],[false,false]]") || actual;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check Start menu footer style"
toggle EnableExtension 1
check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
    return true;'
sleep 0.5
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {footer: {name: "Footer", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 3},
            radius: 16,
            padding: {top: 14, right: 24, bottom: 14, left: 24},
            text: {source: "custom", color: "rgb(255,230,110)"},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 12, size: 2, offset: 4},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:footer/startMenu-footer-normal",
    }));
    return menu.isOpen;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const style = footer.actor.get_style() ?? "";
    const text = footer._userNameLabel.get_style() ?? "";
    return style.includes("24, 80, 100") && style.includes("255, 190, 80") &&
        style.includes("border-radius: 16px") && style.includes("padding: 14px 24px 14px 24px") &&
        text.includes("255, 230, 110") && Boolean(footer.actor.get_effect("simple-taskbar-style-effects"));'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    return true;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    return !footer.actor.get_style() && !footer._userNameLabel.get_style() &&
        !footer.actor.get_effect("simple-taskbar-style-effects");'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check Start menu footer style at the widened ends of the Look sliders"
toggle EnableExtension 1
check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
    return true;'
sleep 0.5
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {wide: {name: "Wide", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 15},
            radius: 70,
            padding: {top: 60, right: 62, bottom: 60, left: 62},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 70, size: 60, offset: 30},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:wide/startMenu-footer-normal",
    }));
    return menu.isOpen;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const St = imports.gi.St;
    const node = footer.actor.get_theme_node();
    const shadow = footer.actor.get_effect("simple-taskbar-style-effects")?._shadow;
    const drawn = [node.get_border_width(St.Side.RIGHT), node.get_border_radius(0), node.get_padding(St.Side.TOP),
        node.get_padding(St.Side.LEFT), shadow?.size, shadow?.spread, shadow?.offset];
    return JSON.stringify(drawn) === "[15,70,60,62,60,70,30]" || JSON.stringify(drawn);'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    return true;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check that disabling takes back style shadows from shell actors"
toggle EnableExtension 1
check 'const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, offset: 2};
    const settings = ext._settings;
    const text = {source: "theme", transparency: 60};
    global.originalPanelRedirect = Main.panel.offscreen_redirect;
    settings.set_boolean("taskbar-floating", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "taskbar-bar-normal": {shadow: fx, text},
        "tooltips-tooltips-normal": {shadow: fx, glow: fx, textShadow: fx},
        "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx},
        "otherButtons-buttons-hover": {shadow: fx},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        taskbar: "user:fx/taskbar-bar-normal",
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        menuButtonRest: "user:fx/otherButtons-buttons-normal",
        plainButtonRest: "user:fx/otherButtons-buttons-normal",
        menuButtonHover: "user:fx/otherButtons-buttons-hover",
        plainButtonHover: "user:fx/otherButtons-buttons-hover",
    }));
    return true;'
sleep 1
check 'Main.panel.statusArea.dateMenu.set_hover(true);
    Main.panel.statusArea.quickSettings.menu.open(false);
    return true;'
sleep 1
count_styled='const counts = {effects: 0, shadows: 0, inline: 0};
    const walk = actor => {
        if (actor.get_effect("simple-taskbar-style-effects"))
            counts.effects++;
        if (/simple-taskbar-content-shadow-/.test(actor.get_style_class_name?.() ?? ""))
            counts.shadows++;
        if (/(text|icon)-shadow/.test(actor.get_style?.() ?? ""))
            counts.inline++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);'
check "$count_styled
    return (counts.effects > 0 && counts.shadows > 0) || counts;"
check 'const {ALWAYS, ON_IDLE} = imports.gi.Clutter.OffscreenRedirect;
    return Boolean(Main.panel.get_effect("simple-taskbar-style-effects")) &&
        Main.panel.offscreen_redirect === (global.originalPanelRedirect & ~(ALWAYS | ON_IDLE));'
check 'const clock = Main.panel.statusArea.dateMenu._clockDisplay;
    return clock.opacity === 255 && clock.clutter_text.opacity === 102;'
check 'Main.panel.statusArea.quickSettings.menu.close(false);
    Main.panel.statusArea.dateMenu.set_hover(false);
    return true;'
toggle DisableExtension 2
check "$count_styled
    return (counts.effects === 0 && counts.shadows === 0 && counts.inline === 0) || counts;"
check 'return Main.panel.offscreen_redirect === global.originalPanelRedirect;'
check 'return Main.panel.statusArea.dateMenu._clockDisplay.clutter_text.opacity === 255;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check other button padding, shadow and icon size with followAppHighlight off"
toggle EnableExtension 1
check 'const fx = {color: "rgb(255,0,0)", transparency: 0, size: 2, spread: 4, offset: 0, angle: 180};
    const settings = ext._settings;
    settings.set_boolean("panel-buttons-follow-app-highlight", false);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {t: {name: "T", styles: {
        "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx, shadow: fx,
            padding: {top: 5, right: 25, bottom: 5, left: 25}}
    }, options: {}}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        menuButtonRest: "user:t/otherButtons-buttons-normal",
        plainButtonRest: "user:t/otherButtons-buttons-normal",
    }));
    return true;'
sleep 1
check 'const counts = {effects: 0, shadows: 0};
    const walk = actor => {
        if (actor.get_effect("simple-taskbar-style-effects")) counts.effects++;
        if (/simple-taskbar-content-shadow-/.test(actor.get_style_class_name?.() ?? "")) counts.shadows++;
        actor.get_children().forEach(walk);
    };
    walk(Main.panel);
    return (counts.effects > 0 && counts.shadows > 0) || counts;'
check 'const qs = Main.panel.statusArea.quickSettings;
    const style = qs.get_style() ?? "";
    return style.includes("natural-hpadding: 25px") || style;'
# A panel button pads both sides alike, so uneven sides meet halfway.
check 'const settings = ext._settings;
    const library = JSON.parse(settings.get_string("style-library"));
    library.sets.t.styles["otherButtons-buttons-normal"].padding = {top: 0, right: 30, bottom: 0, left: 10};
    settings.set_string("style-library", JSON.stringify(library));
    settings.set_int("other-button-icon-size", 24);
    return true;'
sleep 1
check 'const qs = Main.panel.statusArea.quickSettings;
    const style = qs.get_style() ?? "";
    return style.includes("natural-hpadding: 20px") || style;'
check 'const icons = [];
    const walk = actor => {
        if (actor.is_mapped() && actor.has_style_class_name?.("system-status-icon"))
            icons.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(Main.panel);
    const sizes = icons.map(icon => icon.get_theme_node().get_length("icon-size"));
    return (sizes.length > 0 && sizes.every(size => size === 24)) || JSON.stringify(sizes);'
check 'for (const key of ["panel-buttons-follow-app-highlight", "style-library", "style-assignments", "other-button-icon-size"])
        ext._settings.reset(key);
    return true;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A member of a folder popup takes the popup's own hover animation, and a
# click plays the click animation before the popup closes. The window the
# click focuses used to close the popup at once.
echo "Check folder popup hover and click animations"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    St.Settings.get().uninhibit_animations();
    const animations = St.Settings.get().enable_animations;
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
    settings.set_string("application-click-animation", "jump");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    model.addApp(id, apps[2]);
    await sleep(800);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(500);
    const popup = taskbar._appFolderPopupController;
    const surface = popup._surface;
    const member = surface.members[0].item;
    const [x, y] = member._taskbarSlot.get_transformed_position();
    const [width, height] = member._taskbarSlot.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    for (let step = 0; step < 3; step++) {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2 + step, y + height / 2);
        await sleep(100);
    }
    await sleep(300);
    const zoom = +surface.raised.get(member)?.clone.scale_x.toFixed(2);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await sleep(30);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    // The keyboard goes to the window the click focused.
    await sleep(30);
    const grabbed = Boolean(popup._grab);
    let lowest = 0;
    for (let step = 0; step < 15; step++) {
        await sleep(30);
        if (popup._surface === surface)
            lowest = Math.min(lowest, member._taskbarIconClickTarget.translation_y);
    }
    const jumping = lowest < -20;
    await sleep(1200);
    const closed = !popup._surface;
    // The click launched the app. Its window must take the focus now, not
    // during a later check, where it would close any folder popup open then.
    const app = Shell.AppSystem.get_default().lookup_app(apps[0]);
    for (let wait = 0; wait < 100 && app.get_n_windows() === 0; wait++)
        await sleep(100);
    await sleep(500);
    model.removeFolder(id);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({animations, zoom, jumping, grabbed, closed});
    return result === JSON.stringify({animations: true, zoom: 1.2, jumping: true, grabbed: false, closed: true}) ||
        result;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# With a large hover zoom the enlarged member holds the hover, and the pointer
# hands it straight to the neighbour it reaches. The leave of the old member
# came after the enter of a member earlier in the grid and cancelled the
# preview waiting to open there.
echo "Check that a folder member reached from its neighbour schedules its preview"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const zoomKey = "app-folder-popup-appicon-hover-animation-zoom";
    const zoom = settings.get_value(zoomKey);
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
    settings.set_value(zoomKey, new GLib.Variant("a{sd}", {simple: 2, ripple: 1.25, magnify: 1.6}));
    settings.set_int("show-window-previews-timeout", 1000);
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    model.addApp(id, apps[2]);
    await sleep(800);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(500);
    const popup = taskbar._appFolderPopupController;
    const surface = popup._surface;
    const previews = popup._getPreviewController();
    const [first, second] = surface.members.map(({item}) => item);
    // Only the first member has a window to preview.
    previews._windowsForItem = item => item === first ? [global.get_window_actors()[0] ?? {}] : [];
    const centre = item => {
        const [x, y] = item._taskbarSlot.get_transformed_position();
        const [width, height] = item._taskbarSlot.get_transformed_size();
        return [x + width / 2, y + height / 2];
    };
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    let at = centre(second);
    const moveTo = async ([x, y]) => {
        for (let step = 1; step <= 12; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                at[0] + (x - at[0]) * step / 12, at[1] + (y - at[1]) * step / 12);
            await sleep(16);
        }
        at = [x, y];
    };
    await moveTo(at);
    await sleep(400);
    await moveTo(centre(first));
    await sleep(100);
    const held = surface.heldMember === first;
    const pending = previews._previewPendingItem === first && Boolean(previews._previewOpenId);
    delete previews._windowsForItem;
    previews.hide();
    popup.close(false);
    // The closed popup goes away in an idle, before its folder may.
    await sleep(300);
    model.removeFolder(id);
    settings.set_value(zoomKey, zoom);
    settings.reset("show-window-previews-timeout");
    const result = JSON.stringify({held, pending});
    return result === JSON.stringify({held: true, pending: true}) || result;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check that a hovered taskbar icon keeps its hover animation while its menu is open"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    St.Settings.get().uninhibit_animations();
    // An earlier check leaves the panel hidden until pushed.
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_string("animate-appicon-hover-animation-type", "simple");
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop"]);
    await sleep(800);
    const taskbar = ext._core.taskbarController;
    const items = [];
    const walk = actor => {
        if (actor._taskbarApp?.get_id() === "org.gnome.Calculator.desktop" && actor.mapped)
            items.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(Main.layoutManager.uiGroup);
    const item = items[0];
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const moveTo = async (toX, toY) => {
        for (let step = 0; step < 4; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), toX + step, toY);
            await sleep(60);
        }
    };
    await moveTo(x + width / 2, y + height / 2);
    await sleep(600);
    const enlarged = () => taskbar.getHoverAnimationEnlargedIconRect(item, true);
    const hovered = Boolean(enlarged());
    const state = {
        items: items.length,
        hover: item.hover,
        at: [x, y, width, height].map(Math.round),
        under: String(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x + width / 2, y + height / 2)),
        blocked: taskbar._iconHoverAnimationController._animator.isAnimationBlocked(),
        modal: Main.modalCount,
        overview: Main.overview.visible,
    };
    for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
        await sleep(40);
    }
    await sleep(800);
    const menu = item._taskbarButton._taskbarMenu;
    const rect = enlarged();
    const box = menu?.box.get_transformed_extents();
    // The menu opens beyond the enlarged icon on the bottom panel.
    const kept = Boolean(menu?.isOpen && rect);
    const clear = Boolean(box && rect && box.get_y() + box.get_height() <= rect.y1);
    await moveTo(300, 200);
    menu?.close();
    await sleep(800);
    const rested = !enlarged();
    settings.reset("animate-appicon-hover-animation-type");
    settings.set_boolean("panel-autohide-enabled", autohide);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({hovered, kept, clear, rested});
    return result === JSON.stringify({hovered: true, kept: true, clear: true, rested: true}) ||
        `${result} ${JSON.stringify(state)}`;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check that a grid folder spins on hover and offers every icon arrangement"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const settings = ext._settings;
    const {FOLDER_ICON_STYLE_CHOICES} = await import(
        extension.dir.resolve_relative_path("src/shared/styleOptions.js").get_uri());
    const keys = ["app-folder-icon-hover-motion", "panel-autohide-enabled",
        "animate-appicon-hover-animation-type", "app-folder-icon-style"];
    const previous = keys.map(key => settings.get_user_value(key));
    settings.set_string(keys[0], "spin");
    settings.set_boolean(keys[1], false);
    settings.set_string(keys[2], "none");
    settings.set_string(keys[3], "grid");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const model = ext._core.taskbarController.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    model.addApp(id, apps[2]);
    await sleep(800);
    const find = (actor, matches) => matches(actor) ? actor :
        actor.get_children().map(child => find(child, matches)).find(Boolean);
    const folder = find(global.stage, actor =>
        actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
    const icon = find(folder, actor => actor.has_style_class_name?.("simple-taskbar-app-folder-icon"));
    const [x, y] = folder.get_transformed_position();
    const [width, height] = folder.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (px, py) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), px, py);
    const positions = () => icon._icons.map(actor => [
        actor.x + actor.translation_x + actor.width / 2,
        actor.y + actor.translation_y + actor.height / 2,
    ]);
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 2;
    move(300, 200);
    await sleep(100);
    const rest = positions();
    const appSlots = icon._slots.map(slot => slot.app);
    St.Settings.get().uninhibit_animations();
    for (let step = 0; step < 4; step++) {
        move(x + width / 2 + step, y + height / 2);
        await sleep(50);
    }
    await sleep(300);
    const rotated = positions();
    const motion = icon._icons.map(actor => [actor.translation_x, actor.translation_y]);
    const spun = rest.length === 3 && rotated.every((pos, index) =>
        near(pos, rest[appSlots.indexOf((appSlots[index] + 1) % rest.length)]));
    move(300, 200);
    await sleep(400);
    const returned = positions().every((pos, index) => near(pos, rest[index]));
    move(x + width / 2, y + height / 2);
    await sleep(100);
    for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
        await sleep(40);
    }
    const menu = folder._taskbarButton._taskbarMenu;
    const expected = ["", ...FOLDER_ICON_STYLE_CHOICES.map(([value]) => value)];
    const listed = menu?._folderParts.styleItems.filter(({item}) => item.visible).map(({value}) => value);
    const complete = menu?.isOpen && JSON.stringify(listed) === JSON.stringify(expected);
    const submenu = menu?._folderParts.styleSubmenu.menu;
    submenu?.open({animate: false});
    await sleep(350);
    const scroll = submenu?.actor.vadjustment;
    const rect = menu?.actor.get_transformed_extents();
    const scrollable = Boolean(submenu?.isOpen && scroll.upper > scroll.page_size &&
        rect.get_y() >= 0 && rect.get_y() + rect.get_height() <= global.stage.height);
    if (scrollable)
        scroll.value = scroll.upper - scroll.page_size;
    await sleep(100);
    const last = menu?._folderParts.styleItems.at(-1).item.get_transformed_extents();
    const clip = submenu?.actor.get_transformed_extents();
    const lastVisible = Boolean(scrollable && last.get_y() >= clip.get_y() &&
        last.get_y() + last.get_height() <= clip.get_y() + clip.get_height() + 1);
    menu?.close();
    move(300, 200);
    await sleep(300);
    model.removeFolder(id);
    keys.forEach((key, index) => previous[index] ? settings.set_value(key, previous[index]) : settings.reset(key));
    St.Settings.get().inhibit_animations();
    return (spun && returned && complete && lastVisible) ||
        JSON.stringify({spun, returned, complete, scrollable, lastVisible, listed, rest, rotated, motion, appSlots});
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# The Show desktop button is a part of the other buttons: its border is the
# line beside it, and its hover state has a background of its own.
echo "Check the border and hover background of the Show desktop button"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-normal": {border: {source: "custom", color: "rgb(255,0,0)", width: 3,
            transparency: 0}, shadow: {size: 3, spread: 5}},
        "otherButtons-showDesktop-hover": {background: {source: "custom", color: "rgb(0,0,255)",
            transparency: 0}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        showDesktop: "user:sd/otherButtons-showDesktop-normal",
        showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
        showDesktopHover: "user:sd/otherButtons-showDesktop-hover",
    }));
    await sleep(500);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const button = find(Main.layoutManager.uiGroup);
    const styles = actor => [actor.get_style?.() ?? "", ...actor.get_children().flatMap(styles)].join(" ");
    const rest = button ? styles(button) : "";
    const shadow = button?.get_effect("simple-taskbar-style-effects");
    const shape = ext._showDesktopButtonController._elementLayer;
    const shaped = shadow?._box(button).node === shape;
    button?.set_hover(true);
    await sleep(300);
    const hover = button ? styles(button) : "";
    button?.set_hover(false);
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    // No backslashes: the D-Bus call parses the script as text.
    const has = (text, rgb) => text.includes(rgb.join(", ")) || text.includes(rgb.join(","));
    const red = has(rest, [255, 0, 0]);
    const line = red && /border-(left|right|top|bottom)-width: 3px/.test(rest);
    const lineCorner = red && /background-color: rgba?.255/.test(rest);
    const blue = has(hover, [0, 0, 255]) && !has(rest, [0, 0, 255]);
    return (Boolean(button) && (line || lineCorner) && blue && shaped) || JSON.stringify({found: Boolean(button), rest, hover, shaped});
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A styled Show desktop button draws what its style says: Border off draws
# no line, its margin replaces the gap of the stylesheet, its padding widens
# it, and Desktop shown without a style of its own inherits Normal, where
# Background off draws no theme background.
echo "Check that a styled Show desktop button draws no theme line, gap or background"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-normal": {options: {"show-desktop-button-width": 16},
            padding: {top: 0, right: 4, bottom: 0, left: 4}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        showDesktop: "user:sd/otherButtons-showDesktop-normal",
        showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
    }));
    await sleep(800);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const button = find(Main.layoutManager.uiGroup);
    const node = button.get_theme_node();
    const line = Math.max(...[0, 1, 2, 3].map(side => node.get_border_width(side)));
    const gap = Math.max(...[0, 1, 2, 3].map(side => node.get_margin(side)));
    const width = button.width;
    button.checked = true;
    await sleep(500);
    const shown = button.get_theme_node().get_background_color().alpha;
    button.checked = false;
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return (line === 0 && gap === 0 && width === 24 && shown === 0) || JSON.stringify({line, gap, width, shown});
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# St disposes every theme node when the theme changes. A highlight layer that
# kept its node warned on each later restyle, which run.sh fails on.
echo "Check that highlight layers restyle after a theme change"
result=$(shell_eval '(async () => {
    const {GLib, Gio, St} = imports.gi;
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {setHighlightLayerStyle} = await import("file://" + path + "/src/shared/classicHighlightSettings.js");
    const layer = new St.Widget({width: 20, height: 20});
    global.stage.add_child(layer);
    setHighlightLayerStyle(layer, "background-color: rgb(255, 0, 0); transition-duration: 200ms;");
    // The next look counts from the frame after this one, while the red one
    // still fades in.
    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const file = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_tmp_dir(), "simple-taskbar-theme-change.css"]));
    file.replace_contents(new TextEncoder().encode(".simple-taskbar-theme-change {}"), null, false, 0, null);
    const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
    theme.load_stylesheet(file);
    theme.unload_stylesheet(file);
    file.delete(null);
    setHighlightLayerStyle(layer, "background-color: rgb(0, 0, 255); transition-duration: 200ms;");
    const previous = layer._highlightPreviousPaint?.background;
    layer.destroy();
    return JSON.stringify(previous) === "[255,0,0,255]" || previous;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

echo "Check live progress, badge and attention on the preferences icon"
toggle EnableExtension 1
gnome-extensions prefs "$UUID"
for ((attempt=0; attempt<50; attempt++)); do
    if [[ $(shell_eval "Main.extensionManager.lookup('$UUID').stateObj._core.taskbarController.getOrderedApplicationItems()
        .some(item => item._taskbarApp?.get_id() === 'org.gnome.Shell.Extensions.desktop')") == "(true, 'true')" ]]; then
        break
    fi
    sleep 0.1
done
sample_check() {
    check "const prefs = ext._findPrefsWindow();
        const app = prefs && ext._tracker.get_window_app(prefs);
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(item => app && item._taskbarApp === app);
        if (!item)
            return 'Preferences taskbar icon not found';
        $1"
}
check 'const settings = ext._settings;
    settings.set_boolean("show-progress-bars", true);
    settings.set_boolean("show-notification-badges", true);
    settings.set_boolean("window-attention-highlight-enabled", true);
    settings.set_string("window-attention-highlight-effect", "border");
    settings.set_string("style-app-button-sample", "progress");
    return true;'
sample_check 'return item._taskbarProgressBar.visible && item._taskbarProgress === 0.6;'
check 'return ext._settings.set_string("style-app-button-sample", "badges");'
sample_check 'return !item._taskbarProgressBar.visible && item._taskbarNotificationBadge.visible &&
    item._taskbarNotificationBadgeLabel.text === "3";'
check 'return ext._settings.set_string("style-app-button-sample", "attention");'
sample_check 'return !item._taskbarNotificationBadge.visible && item._taskbarAttentionMark.visible;'
check 'return ext._settings.set_string("window-attention-spark-color", "#ff2040");'
sample_check 'const border = item._taskbarAttentionBorder;
    return JSON.stringify(border._sparkColor) === "[255,32,64,1]" &&
        JSON.stringify(border._color) !== "[255,32,64]";'
check 'return ext._settings.set_string("style-app-button-sample", "");'
sleep 0.3
sample_check 'return !item._taskbarProgressBar.visible && !item._taskbarNotificationBadge.visible &&
    !item._taskbarAttentionMark.visible;'
check 'const {GLib} = imports.gi;
    ext._overlayModel._handleLauncherUpdate("sample-test", new GLib.Variant("(sa{sv})", [
        "application://org.gnome.Shell.Extensions.desktop",
        {
            "progress": new GLib.Variant("d", 0.25),
            "progress-visible": new GLib.Variant("b", true),
            "count": new GLib.Variant("x", 8),
            "count-visible": new GLib.Variant("b", true),
        },
    ]));
    return ext._settings.set_string("style-app-button-sample", "progress");'
sample_check 'return item._taskbarProgress === 0.6 && item._taskbarNotificationBadgeLabel.text === "8";'
check 'return ext._settings.set_string("style-app-button-sample", "badges");'
sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "3";'
check 'return ext._settings.set_string("style-app-button-sample", "");'
sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "8";'
check 'ext._overlayModel._removeLauncherSender("sample-test");
    ext._settings.set_string("style-app-button-sample", "progress");
    ext._findPrefsWindow().delete(global.get_current_time());
    return true;'
for ((attempt=0; attempt<50; attempt++)); do
    if [[ $(shell_eval 'Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._settings.get_string("style-app-button-sample") === ""') == "(true, 'true')" ]]; then
        break
    fi
    sleep 0.1
done
check 'return ext._settings.get_string("style-app-button-sample") === "";'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check tooltip shadow shape, content shadow size, and Start menu style fixes"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    global.settings.set_strv("favorite-apps", []);
    settings.set_strv("start-menu-pinned-apps", ["org.gnome.Calculator.desktop"]);
    const usage = Shell.AppUsage.get_default();
    const originalMostUsed = usage.get_most_used;
    const installed = Shell.AppSystem.get_default().get_installed()
        .filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id()))
        .filter(Boolean);
    usage.get_most_used = () => installed.slice(0, 4);

    const menu = ext._core.startButtonController._menuController.startMenu;
    menu._pinnedViewController._pinnedSignature = null;
    menu.open();
    await sleep(150);
    const findRecommendedRows = root => {
        const rows = [];
        const walk = actor => {
            if (actor.get_style_class_name?.()?.includes("simple-taskbar-windows-start-recommended-row"))
                rows.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(root);
        return rows;
    };
    const measureLayout = () => {
        const row = findRecommendedRows(menu._content)[0];
        const [left, right] = row.get_children();
        return {
            menuSize: [menu._root.width, menu._root.height].map(Math.round),
            left: [...left.get_transformed_position(), ...left.get_transformed_size()].map(Math.round),
            right: [...right.get_transformed_position(), ...right.get_transformed_size()].map(Math.round),
        };
    };
    const baselineLayout = measureLayout();
    const baselineScroll = menu._scrollView.get_style();
    menu.close(false);

    const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, spread: 10, offset: 0, angle: 180};
    const iconFx = {color: "rgb(255,120,0)", transparency: 0, size: 4, spread: 2, offset: 0, angle: 180};
    const textFx = {color: "rgb(0,120,255)", transparency: 0, size: 3, spread: 2, offset: 0, angle: 180};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "tooltips-tooltips-normal": {shadow: fx},
        "startMenu-popups-normal": {
            text: {source: "custom", color: "rgb(12,210,84)", transparency: 0},
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
        },
        "startMenu-apps-normal": {
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
            shadow: fx,
            iconShadow: iconFx,
            textShadow: textFx,
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        startMenuPopup: "user:fx/startMenu-popups-normal",
        spotlightPopup: "user:fx/startMenu-popups-normal",
        startMenuPinnedRestIdle: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestRunning: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestFocused: "user:fx/startMenu-apps-normal",
        startMenuAppRestIdle: "user:fx/startMenu-apps-normal",
        startMenuAppRestRunning: "user:fx/startMenu-apps-normal",
        startMenuAppRestFocused: "user:fx/startMenu-apps-normal",
        spotlightResultRestIdle: "user:fx/startMenu-apps-normal",
        spotlightResultRestRunning: "user:fx/startMenu-apps-normal",
        spotlightResultRestFocused: "user:fx/startMenu-apps-normal",
    }));
    await sleep(150);

    // Tooltip shadow follows the pill corners without offscreen FBO cropping.
    const appItems = [];
    const walkApps = actor => {
        if (actor._taskbarApp && actor.mapped)
            appItems.push(actor);
        actor.get_children().forEach(walkApps);
    };
    walkApps(Main.layoutManager.uiGroup);
    const tooltips = ext._core.windowPreviews._tooltipController;
    tooltips._showTooltip(appItems[0]);
    const tooltip = tooltips._appTooltip;
    const caching = Clutter.OffscreenRedirect.ALWAYS | Clutter.OffscreenRedirect.ON_IDLE;
    const tooltipRadius = tooltip.get_theme_node().get_border_radius(0);
    const tooltipUncached = Boolean(tooltip.get_effect("simple-taskbar-style-effects")) &&
        (tooltip.offscreen_redirect & caching) === 0;
    tooltips.hide(false);

    // Start menu text color, transparent-background border, content shadow size, and unclipped Recommended shadows.
    menu.open();
    await sleep(200);
    const shadowedLayout = measureLayout();

    const headingColor = menu._headerTitle.get_theme_node().get_foreground_color().to_string();
    const recRow = findRecommendedRows(menu._content)[0];
    const [leftBtn, rightBtn] = recRow.get_children();
    const findLabel = actor => actor instanceof St.Label ? actor : actor.get_children().map(findLabel).find(Boolean);
    const findIcon = actor => actor instanceof St.Icon ? actor : actor.get_children().map(findIcon).find(Boolean);
    const recLabel = findLabel(leftBtn);
    const recIcon = findIcon(leftBtn);
    const labelColor = recLabel.get_theme_node().get_foreground_color().to_string();
    const textOutline = Boolean(recLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline"));
    const iconOutline = Boolean(recIcon.get_effect("simple-taskbar-content-shadow-outline"));
    // Off means off: a styled state with Background off draws no background, theme or own.
    const borderAlone = rightBtn.get_theme_node().get_border_width(St.Side.RIGHT) === 3 &&
        rightBtn.get_theme_node().get_background_color().alpha === 0;

    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const reach = (fx.size + fx.spread) * scale;
    const scrollNode = menu._scrollView.get_theme_node();
    const [scrollX, scrollY] = menu._scrollView.get_transformed_position();
    const contentBox = scrollNode.get_content_box(new Clutter.ActorBox({x2: menu._scrollView.width, y2: menu._scrollView.height}));
    const clipLeft = scrollX + contentBox.x1;
    const clipTop = scrollY + contentBox.y1;
    const clipRight = scrollX + contentBox.x2;
    const [leftX] = leftBtn.get_transformed_position();
    const [rightX] = rightBtn.get_transformed_position();
    const [rightW] = rightBtn.get_transformed_size();
    const pinnedFirst = menu._content.get_first_child();
    const [, firstY] = pinnedFirst.get_transformed_position();
    const shadowUnclipped = leftX - reach >= clipLeft - 1 &&
        rightX + rightW + reach <= clipRight + 1 &&
        firstY - reach >= clipTop - 1;

    const popupBorder = menu._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    menu.close(false);

    const spotlight = ext._core.startButtonController._menuController.ensureSpotlightController();
    spotlight.open();
    const [app] = installed;
    spotlight._searchView.displayResults([{provider: {id: "test"}, results: [{
        provider: {id: "test"}, id: app.get_id(), app, name: app.get_name(), meta: {createIcon: size => app.create_icon_texture(size)},
    }]}], true);
    await sleep(250);
    const spotlightLabel = [...spotlight._itemStyles._items.values()].find(item =>
        item.prefix === "spotlightResult")?.labels[0];
    const spotlightColor = spotlightLabel?.get_theme_node().get_foreground_color().to_string();
    const spotlightBorder = spotlight._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    spotlight.close(false);
    settings.reset("style-library");
    settings.reset("style-assignments");
    await sleep(250);
    menu.open();
    await sleep(200);
    const defaultLayout = baselineScroll === menu._scrollView.get_style() &&
        JSON.stringify(baselineLayout) === JSON.stringify(measureLayout());
    menu.close(false);
    global.settings.set_strv("favorite-apps", favorites);
    usage.get_most_used = originalMostUsed;
    settings.reset("start-menu-pinned-apps");
    const summary = {
        tooltipRadius: tooltipRadius > 0,
        tooltipUncached,
        defaultLayout,
        headingColor,
        labelColor,
        textOutline,
        iconOutline,
        borderAlone,
        shadowUnclipped,
        popupBorder,
        spotlightColor,
        spotlightBorder,
    };
    const expected = {
        tooltipRadius: true,
        tooltipUncached: true,
        defaultLayout: true,
        headingColor: "#0cd254ff",
        labelColor: "#0cd254ff",
        textOutline: true,
        iconOutline: true,
        borderAlone: true,
        shadowUnclipped: true,
        popupBorder: true,
        spotlightColor: "#0cd254ff",
        spotlightBorder: true,
    };
    return JSON.stringify(summary) === JSON.stringify(expected) ||
        JSON.stringify({summary, baselineLayout, shadowedLayout, clipLeft, clipRight, leftX, rightX, rightW, reach});
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
check 'let outlines = 0;
    const walk = actor => {
        if (actor.get_effect("simple-taskbar-content-shadow-outline"))
            outlines++;
        if (actor.clutter_text?.get_effect("simple-taskbar-content-shadow-outline"))
            outlines++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    return outlines === 0 || outlines;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# The Alt-Tab grid needs a window.
toggle EnableExtension 1
gnome-text-editor >/dev/null 2>&1 &
editor=$!
for ((attempt=0; attempt<200; attempt++)); do
    [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '1')" ]] && break
    sleep 0.1
done
echo "Check that a window hover preview draws its miniature style"
result=$(shell_eval '(async () => {
    const {Clutter, GLib} = imports.gi;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {mini: {name: "Mini", styles: {
        "windowPopups-miniatures-normal": {
            margin: {top: 9, right: 7, bottom: 5, left: 3},
            padding: {top: 8, right: 6, bottom: 4, left: 2},
            shadow: {size: 3, spread: 5}, options: {"window-preview-miniature-max-size": 100},
        },
        "windowPopups-cards-normal": {margin: {top: 5, right: 8, bottom: 6, left: 3},
            padding: {top: 2, right: 3, bottom: 4, left: 5}},
        "windowPopups-popups-normal": {margin: {top: 4, right: 7, bottom: 10, left: 2},
            padding: {top: 7, right: 9, bottom: 5, left: 3}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        previewMiniature: "user:mini/windowPopups-miniatures-normal",
        previewItemRest: "user:mini/windowPopups-cards-normal",
        previewPopup: "user:mini/windowPopups-popups-normal",
    }));
    const previews = ext._core.windowPreviews;
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [oldX, oldY] = global.get_pointer();
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    try {
        move(400, 400);
        await wait(100);
        Main.overview.hide();
        for (let attempt = 0; Main.overview.visible && attempt < 20; attempt++)
            await wait(80);
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_n_windows());
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        move(x + width / 2, y + height / 2 - 60);
        await wait(80);
        move(x + width / 2, y + height / 2);
        await wait(900);
        const menu = item._taskbarButton._taskbarPreviewMenu;
        if (!menu?.isOpen)
            return "Hover did not open a preview";
        const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
            actor.get_children().map(child => find(child, css)).find(Boolean);
        const thumbnail = find(menu.box, "simple-taskbar-preview-thumbnail");
        const clone = thumbnail.get_first_child();
        const host = thumbnail.get_parent();
        const card = find(menu.box, "simple-taskbar-preview-item");
        const result = [Math.max(...clone.get_size()), host.margin_top,
            host.get_theme_node().get_vertical_padding(),
            Boolean(host.get_effect("simple-taskbar-style-effects")) && !host.clip_to_allocation,
            card.margin_right, card.get_theme_node().get_vertical_padding(),
            menu.box.margin_bottom, menu.box.get_theme_node().get_vertical_padding()];
        return JSON.stringify(result) === "[100,9,12,true,8,6,10,12]" || result;
    } finally {
        move(oldX, oldY);
        previews.hide();
        settings.set_value("style-assignments", assignments);
        settings.set_string("style-library", library);
    }
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

echo "Check that Alt-Tab cards and titles take corners apart from the hover previews"
check 'const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {r: {name: "R", partsRevision: 1, styles: {
        "windowPopups-cards-normal": {radius: 4},
        "windowPopups-titles-normal": {radius: 3},
        "altTab-cards-normal": {radius: 22},
        "altTab-titles-normal": {radius: 7},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        previewItemRest: "user:r/windowPopups-cards-normal",
        previewTitle: "user:r/windowPopups-titles-normal",
        altTabItemRest: "user:r/altTab-cards-normal",
        altTabTitle: "user:r/altTab-titles-normal",
    }));
    globalThis.altTabCorners = null;
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const monitor = Main.layoutManager.primaryMonitor;
        const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 300,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        Main.uiGroup.add_child(popup);
        popup.add_child(popup._switcherList);
        const card = popup._switcherList.cards[0];
        globalThis.altTabCorners = [card.get_theme_node().get_border_radius(0),
            card._title.get_theme_node().get_border_radius(0),
            settings.get_int("window-card-corner-radius"), settings.get_int("window-title-corner-radius")];
        popup.destroy();
    }).catch(error => {
        globalThis.altTabCorners = String(error);
    });
    return true;'
sleep 1
check 'const corners = globalThis.altTabCorners;
    delete globalThis.altTabCorners;
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    return JSON.stringify(corners) === "[22,7,4,3]" || corners;'

# Alt-Tab previews take a height below the old 120 px floor and a width
# limit from the popup style.
echo "Check the Alt-Tab preview height and width limits"
check 'const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {s: {name: "S", partsRevision: 2, styles: {
        "altTab-popups-normal": {options: {"grid-alt-tab-max-card-width": 80}},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        gridAltTabPopup: "user:s/altTab-popups-normal",
    }));
    globalThis.altTabSizes = null;
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const monitor = Main.layoutManager.primaryMonitor;
        const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 60,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        Main.uiGroup.add_child(popup);
        popup.add_child(popup._switcherList);
        const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
            actor.get_children().map(child => find(child, css)).find(Boolean);
        const preview = find(popup._switcherList.cards[0], "simple-taskbar-grid-alt-tab-preview");
        globalThis.altTabSizes = [grid._styleSettings.get_int("grid-alt-tab-max-card-width"),
            preview.height, preview.width <= 80, preview.width > 0];
        popup.destroy();
    }).catch(error => {
        globalThis.altTabSizes = String(error);
    });
    return true;'
sleep 1
check 'const sizes = globalThis.altTabSizes;
    delete globalThis.altTabSizes;
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    return JSON.stringify(sizes) === "[80,60,true,true]" || sizes;'
kill "$editor"
wait "$editor" || true
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A click in empty space of the app grid closes it while the option is on;
# the search entry keeps its click.
echo "Check that a click in empty space closes the app grid"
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

echo "Check typing, saving and leaving the Set Name entry"
shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/setName.js

echo "Check that editing the set in use reaches the desktop"
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/styleGroups.js

echo "Check the animation folds of the folder popup and the taskbar"
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/animationPrefs.js
