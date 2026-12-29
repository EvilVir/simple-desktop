// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// With the volume bubble open and the pointer on its slider: a drag released
// far outside leaves the bubble and its preview open past every leave delay,
// also with the preview in a folder popup. Escape and a press elsewhere, such
// as on a window, close the bubble.
async () => {
    const {Clutter, GLib} = imports.gi;
    const {_core: core} = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const state = global.testVolume;
    const {popover, pointer} = state;
    const previews = core.windowPreviews;
    const strip = previews._volumeStrip;
    const inFolder = Boolean(state.member);
    const folders = core.taskbarController._appFolderPopupController;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const now = () => GLib.get_monotonic_time();
    const move = async (x, y) => {
        pointer.notify_absolute_motion(now(), x, y);
        await sleep(60);
    };
    const button = pressed => pointer.notify_button(now(), Clutter.BUTTON_PRIMARY,
        Clutter.ButtonState[pressed ? "PRESSED" : "RELEASED"]);
    const open = () => [popover.visible, Boolean(previews._previewItem),
        !inFolder || Boolean(folders._surface)].join();
    // A press outside a folder popup also closes that and destroys the bubble.
    const closed = () => previews._volumeStrip !== strip;
    const wrong = [];
    const expect = (what, actual, wanted) => {
        if (actual !== wanted)
            wrong.push(`${what}: ${actual}, not ${wanted}`);
    };
    expect("bubble after a click on the slider", popover.visible, true);

    const box = popover.slider.get_transformed_extents();
    const centre = [box.get_x() + box.get_width() / 2, box.get_y() + box.get_height() / 2];
    // A free spot over the window of the editor, or over the desktop.
    const window = global.display.get_tab_list(0, null)[0].get_frame_rect();
    const outside = [window.x + 60, window.y + window.height / 2];
    await move(...centre);
    button(true);
    await sleep(60);
    await move(centre[0] - 40, centre[1]);
    await move(...outside);
    button(false);
    await sleep(60);
    await move(outside[0] + 3, outside[1]);
    await sleep(1600);
    expect("bubble, preview, folder popup after a release outside", open(), "true,true,true");

    const keyboard = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    if (popover.visible) {
        for (const key of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            keyboard.notify_keyval(now(), Clutter.KEY_Escape, key);
        await sleep(100);
        expect("bubble closed by Escape", closed(), true);
    }

    // The preview may close after the bubble, so open both again.
    if (!wrong.length && previews._previewItem) {
        popover.showAtButton(false);
        strip._onVolumePopoverChanged(strip, true);
        await sleep(100);
        expect("bubble opened again", popover.visible, true);
        button(true);
        await sleep(60);
        button(false);
        await sleep(200);
        expect("bubble closed by a click on a window", closed(), true);
    }
    previews.hide();
    delete state.popover;
    return wrong.length ? wrong.join("; ") : true;
};
