// SPDX-License-Identifier: GPL-2.0-or-later
// Check per-app window scans and pressure barrier lifetime
ext => {
    const auto = ext._primaryPanelController._autoHideController;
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
        {reused, changed, first, reads};
};
