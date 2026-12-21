// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that opening a folder popup after the pointer left the bar ends the bar's Magnify
async () => {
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
    settings.set_string("animate-appicon-hover-animation-type", "magnify");
    // A folder of many apps has a tall popup, whose top is far from the bar and from the
    // icons Magnify enlarges.
    const plain = Array.from({length: 12}, (_, index) => `simple-taskbar-test-${String(index + 1).padStart(2, "0")}.desktop`);
    const apps = ["org.gnome.Calculator.desktop", ...plain];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const id = model.createFolder(plain[0], plain[1]);
    plain.slice(2).forEach(app => model.addApp(id, app));
    await sleep(800);
    const folders = [];
    let calculator = null;
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        else if (actor._taskbarApp?.get_id() === apps[0] && actor.mapped)
            calculator = actor;
        actor.get_children().forEach(walk);
    };
    walk(Main.layoutManager.uiGroup);
    const folder = folders[0];
    const hover = taskbar._iconHoverAnimationController;
    const popup = taskbar._appFolderPopupController;
    const centre = item => {
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        return [x + width / 2, y + height / 2];
    };
    const rest = folder.get_transformed_position().map(Math.round);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const moveTo = async (toX, toY) => {
        for (let step = 0; step < 4; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), toX + step, toY);
            await sleep(60);
        }
    };
    const anchor = () => [popup._surface.anchorRect.x, popup._surface.anchorRect.y].map(Math.round);
    const same = (left, right) => left.every((value, index) => Math.abs(value - right[index]) <= 1);
    // Where the popup stands, to jump the pointer onto it.
    taskbar.toggleAppFolderPopup(folder, folder);
    // Its open animation scales the popup up from the icon: wait until it is drawn and stops moving.
    let box = null;
    for (let previous = ""; ; await sleep(100)) {
        const extents = popup._surface.wrapper.get_transformed_extents();
        const current = [extents.get_x(), extents.get_y(), extents.get_width(), extents.get_height()].join();
        box = extents;
        if (current === previous && popup._surface.wrapper.opacity === 255)
            break;
        previous = current;
    }
    const target = [box.get_x() + box.get_width() / 2, box.get_y() + 20];
    popup.close(false);
    await sleep(500);
    const results = {};
    for (const how of ["toggle", "hover"]) {
        const [calculatorX, calculatorY] = centre(calculator);
        await moveTo(calculatorX, calculatorY);
        await sleep(600);
        const hovered = hover._animator.isMagnifyActive() && hover._cloneController.hasClones();
        // The pointer jumps onto the top of the popup. Magnify has requested its update for
        // the leave but runs no frame yet when the popup opens: its frames wait here.
        hover._startMagnifyFrames = () => {};
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), target[0], target[1]);
        // The Shell reads the new position once its main loop has taken the motion.
        for (let wait = 0; wait < 100 && Math.abs(global.get_pointer()[1] - target[1]) > 1; wait++)
            await sleep(10);
        const endingAtOpen = hover._animator.isMagnifyActive();
        const outside = !hover._isPointerInMagnifyZone(...global.get_pointer());
        if (how === "toggle")
            taskbar.toggleAppFolderPopup(folder, folder);
        else
            popup.openOnHover(folder);
        const opened = Boolean(popup._surface);
        delete hover._startMagnifyFrames;
        hover._requestMagnifyUpdate();
        const onPopup = opened && popup.isPointerInPopupRegion(...global.get_pointer());
        const anchorAtOpen = opened && anchor();
        await sleep(400);
        const [memberX, memberY] = centre(popup._surface.members[0].item._taskbarSlot);
        await moveTo(memberX, memberY);
        await sleep(1500);
        results[how] = {
            hovered, endingAtOpen, outside, opened, onPopup,
            active: hover._animator.isMagnifyActive(),
            clones: hover._cloneController.hasClones(),
            atRestAtOpen: opened && same(anchorAtOpen, rest),
            atRestAfter: same(anchor(), rest),
        };
        popup.close(false);
        await sleep(300);
        await moveTo(calculatorX, 100);
        await sleep(800);
    }
    model.removeFolder(id);
    settings.reset("animate-appicon-hover-animation-type");
    settings.set_boolean("panel-autohide-enabled", autohide);
    St.Settings.get().inhibit_animations();
    const expected = {hovered: true, outside: true, opened: true, onPopup: true, active: false, clones: false, atRestAtOpen: true, atRestAfter: true};
    const failures = Object.entries(results).flatMap(([how, result]) =>
        Object.entries(expected).filter(([key, value]) => result[key] !== value)
            .map(([key]) => `${how}.${key}`));
    return failures.length === 0 || `${failures.join(" ")} ${JSON.stringify(results)}`;
};
