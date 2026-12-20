// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Show desktop button takes the padding of its state without a Normal style
async () => {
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
    const padding = {top: 0, right: 4, bottom: 0, left: 4};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-hover": {padding},
        "otherButtons-showDesktop-pressed": {padding},
        "otherButtons-showDesktop-active": {padding},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        showDesktopHover: "user:sd/otherButtons-showDesktop-hover",
        showDesktopPressed: "user:sd/otherButtons-showDesktop-pressed",
        showDesktopShown: "user:sd/otherButtons-showDesktop-active",
    }));
    // The button takes a new width at the next layout. Under load that can
    // come after any fixed wait (the rest width was once read as 17 for 12),
    // so read it once the button has an up-to-date allocation that held over
    // two painted frames.
    const painted = () => new Promise(resolve => {
        let timeoutId = 0;
        const paintId = global.stage.connect("after-paint", () => {
            global.stage.disconnect(paintId);
            GLib.source_remove(timeoutId);
            resolve();
        });
        timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            global.stage.disconnect(paintId);
            resolve();
            return GLib.SOURCE_REMOVE;
        });
        global.stage.queue_redraw();
    });
    const settledWidth = async button => {
        const deadline = GLib.get_monotonic_time() + 2000000;
        let last = null;
        while (GLib.get_monotonic_time() < deadline) {
            await painted();
            const width = button.has_allocation() ? button.width : null;
            if (width !== null && width === last)
                return width;
            last = width;
        }
        return `unsettled ${last}`;
    };
    await sleep(500);
    const button = ext._showDesktopButtonController.actor;
    const rest = await settledWidth(button);
    button.set_hover(true);
    await sleep(300);
    const hover = await settledWidth(button);
    button.set_hover(false);
    button.checked = true;
    await sleep(300);
    const shown = await settledWidth(button);
    button.checked = false;
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return (hover === rest + 8 && shown === rest + 8) || JSON.stringify({rest, hover, shown});
};
