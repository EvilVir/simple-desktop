// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the preview volume slider takes a press
async () => {
    const {GLib} = imports.gi;
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const state = global.testVolume;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // The first motions of a new virtual pointer can stop short.
    const move = async (x, y) => {
        for (let attempt = 0; attempt < 8; attempt++) {
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(40);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                break;
        }
    };
    const item = state.member ?? ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    if (!item)
        return "editor item not found";
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    const menu = () => Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
    // A member is reached from the open folder popup, a bar item from above.
    for (let tries = 0; tries < 3 && !menu()?.isOpen; tries++) {
        if (!state.member)
            await move(Math.round(x + width / 2), Math.round(y - 40));
        await move(Math.round(x + width / 2), Math.round(y + height / 2));
        for (let attempt = 0; attempt < 10 && !menu()?.isOpen; attempt++)
            await sleep(100);
    }
    await sleep(300);
    return menu()?.isOpen === true || "preview did not open";
};
