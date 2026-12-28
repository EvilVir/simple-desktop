// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a grid folder spins on hover and offers every icon arrangement
async () => {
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
    // Magnify draws the icon as a clone, which takes the pointer from the button.
    settings.set_string(keys[2], "magnify");
    await sleep(300);
    for (let step = 0; step < 4; step++) {
        move(x + width / 2 + step, y + height / 2);
        await sleep(50);
    }
    await sleep(400);
    const magnified = positions().every((pos, index) => near(pos, rotated[index]));
    move(300, 200);
    await sleep(400);
    settings.set_string(keys[2], "none");
    await sleep(300);
    move(x + width / 2, y + height / 2);
    await sleep(100);
    for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
        await sleep(40);
    }
    const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController.appMenu(folder._taskbarButton);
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
    return (spun && returned && magnified && complete && lastVisible) ||
        JSON.stringify({spun, returned, magnified, complete, scrollable, lastVisible, listed, rest, rotated, motion, appSlots});
};
