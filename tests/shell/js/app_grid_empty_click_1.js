// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a click in empty space closes the app grid
async () => {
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
            if (attempt === 19)
                throw new Error(`Pointer stopped at ${px},${py} before ${x},${y}`);
        }
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(30);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await sleep(700);
    };
    const openGrid = async () => {
        // Shell can finish opening the window picker after showApps().
        // Select the grid once the overview has settled in that case.
        for (let wait = 0; wait < 50; wait++) {
            if (!Main.overview.animationInProgress) {
                if (!Main.overview.visible)
                    Main.overview.showApps();
                else if (controls._stateAdjustment.value === 1)
                    Main.overview.dash.showAppsButton.checked = true;
                else if (controls._stateAdjustment.value === 2 && !controls._searchController.searchActive) {
                    await sleep(300);
                    if (controls._stateAdjustment.value === 2 && !Main.overview.animationInProgress)
                        return;
                }
            }
            await sleep(50);
        }
        throw new Error(`Grid not ready: state ${controls._stateAdjustment.value}, animating ${Main.overview.animationInProgress}`);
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
    // A drag that comes back to where it began is no click, nor is a tap
    // with a second finger.
    await openGrid();
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...empty);
    await sleep(100);
    button(Clutter.ButtonState.PRESSED);
    for (const offset of [-15, -30, -15, 0]) {
        await sleep(30);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), empty[0], empty[1] + offset);
    }
    await sleep(30);
    button(Clutter.ButtonState.RELEASED);
    await sleep(700);
    const afterDrag = Main.overview.visible;
    await openGrid();
    const touch = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.TOUCHSCREEN_DEVICE);
    const time = () => GLib.get_monotonic_time();
    touch.notify_touch_down(time(), 0, ...empty);
    await sleep(30);
    touch.notify_touch_down(time(), 1, empty[0] + 3, empty[1]);
    await sleep(30);
    touch.notify_touch_up(time(), 1);
    await sleep(30);
    touch.notify_touch_up(time(), 0);
    await sleep(700);
    const afterTwo = Main.overview.visible;
    settings.set_boolean("app-grid-close-on-empty-click", false);
    await openGrid();
    await click(...empty);
    const whenOff = Main.overview.visible;
    Main.overview.hide();
    await sleep(500);
    settings.reset("app-grid-close-on-empty-click");
    const result = JSON.stringify({found: Boolean(empty), afterEntry, afterEmpty, afterDrag, afterTwo, whenOff});
    return result === JSON.stringify({found: true, afterEntry: true, afterEmpty: false, afterDrag: true, afterTwo: true, whenOff: true}) || result;
};
