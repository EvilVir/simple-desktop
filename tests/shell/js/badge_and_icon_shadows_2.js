// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the notification badge border does not scale during animations
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve(); return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const state = global.testBadgeBorder;
    const move = async (x, y) => {
        for (let i = 0; i < 6; i++) {
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(40);
        }
    };
    const item = ext._core.taskbarController.getOrderedApplicationItems()
        .find(a => a.mapped && a._taskbarApp?.get_id() === "org.gnome.Calculator.desktop");
    if (!item)
        return "calculator item not found";
    await move(600, 300);
    await sleep(250);
    const rest = state.measure(item, null);
    state.restWidth = rest.stageWidth;
    if (Math.abs(rest.borderWidth - 2) > 0.5)
        return "rest border mismatch: " + JSON.stringify(rest);

    // 1. Taskbar hover Magnify
    const [ix, iy] = item.get_transformed_position();
    const [iw, ih] = item.get_transformed_size();
    await move(Math.round(ix + iw / 2), Math.round(iy + ih / 2));
    await sleep(500);
    const hoverCtrl = ext._core.taskbarController._iconHoverAnimationController;
    const magEntry = hoverCtrl._cloneController.get(item);
    if (!magEntry || magEntry.clone.scale_x < 1.8)
        return "magnify did not scale: " + JSON.stringify(magEntry?.clone?.scale_x);
    const mag = state.measure(item, magEntry);
    await move(600, 300);
    await sleep(400);
    const afterMagOverride = item._taskbarNotificationBadge.get_opacity_override();

    // 2. Taskbar hover Simple
    ext._settings.set_string("animate-appicon-hover-animation-type", "simple");
    await sleep(250);
    const [sx, sy] = item.get_transformed_position();
    const [sw, sh] = item.get_transformed_size();
    await move(Math.round(sx + sw / 2), Math.round(sy + sh / 2));
    await sleep(450);
    const simpleEntry = hoverCtrl._cloneController.get(item);
    if (!simpleEntry || simpleEntry.clone.scale_x < 1.8)
        return "simple hover did not scale: " + JSON.stringify(simpleEntry?.clone?.scale_x);
    const simple = state.measure(item, simpleEntry);
    await move(600, 300);
    await sleep(350);

    const ok = Math.abs(mag.borderWidth - 2) <= 0.5 && mag.stageWidth >= rest.stageWidth * 1.7 &&
        mag.hasLabel && afterMagOverride === -1 &&
        Math.abs(simple.borderWidth - 2) <= 0.5 && simple.stageWidth >= rest.stageWidth * 1.7 &&
        simple.hasLabel;
    return ok || JSON.stringify({rest, mag, afterMagOverride, simple});
};
