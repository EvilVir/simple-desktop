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

sleep 2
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
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check popup dismissal and pending tray hides"
toggle EnableExtension 1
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
        _taskbarStateKey: "false|true|1|false|test",
        set_style_class_name() {},
    }));
    taskbar.syncButtonStates();
    const first = reads;
    taskbar.syncButtonStates();
    return (reused && changed && first === 100 && reads === 200) ||
        {reused, changed, first, reads};'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
