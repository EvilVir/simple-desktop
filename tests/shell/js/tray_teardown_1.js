// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check tray teardown before the rescan
ext => {
    ext._settings.set_boolean("tray-overflow-enabled", true);
    class IndicatorTrayIcon {
        constructor(container) { this.container = container; }
        isReady() { return true; }
    }
    for (const [name, visible] of [["visible", true], ["hidden", false], ["gone", true]]) {
        const container = new imports.gi.St.Widget({visible});
        Main.panel.statusArea["appindicator-" + name] = new IndicatorTrayIcon(container);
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
    return ok;
};
