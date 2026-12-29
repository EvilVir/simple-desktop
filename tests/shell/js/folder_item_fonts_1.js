// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up global.testItemFonts(position, layout), which gives one state of the
// folder items after the other a larger font, presses the icon of a member in
// that state and names what went wrong: the popup moved or left its place
// beside the bar, the press was lost, the state's font was not drawn, the
// name changed its font over and over or was cut, or the click did not launch once.
async () => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async condition => {
        for (let step = 0; step < 100 && !condition(); step++)
            await sleep(50);
        return Boolean(condition());
    };
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    // A position change replaces the settings.
    const settings = () => extension.stateObj._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Settings.desktop", "org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"];
    St.Settings.get().uninhibit_animations();
    global.settings.set_strv("favorite-apps", apps);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(Math.round);
    move(640, 100);
    const model = extension.stateObj._core.taskbarController.getAppFolderModel();
    const folderId = model.createFolder(apps[0], apps[1]);
    model.addApp(folderId, apps[2]);

    const use = (state, size) => {
        const set = styles.normalizeSet({name: "Fonts", partsRevision: styles.SET_PARTS_REVISION, styles: {
            [`appPopups-items-${state}`]: {font: {size, italic: true},
                text: {source: "custom", color: "rgb(230,0,230)", transparency: 0}},
        }});
        settings().set_string("style-library", JSON.stringify({version: 2, sets: {fonts: set}}));
        settings().set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:fonts", set)));
    };

    global.testItemFonts = async (position, layout) => {
        settings().set_string("panel-position", position);
        settings().set_string("app-folder-popup-layout", layout);
        await sleep(700);
        // A bar that moves builds its taskbar again.
        const taskbar = extension.stateObj._core.taskbarController;
        const popup = taskbar._appFolderPopupController;
        const activate = taskbar.activateItem;
        let launched = 0;
        taskbar.activateItem = () => launched++;
        const folder = () => taskbar.getOrderedApplicationItems().find(entry =>
            entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
        if (!await until(folder))
            return "no folder";
        // The active state needs a focused member: a busy session can leave
        // both windows without the focus.
        const [window] = global.display.get_tab_list(0, null);
        if (!await until(() => {
            if (!global.display.focus_window)
                window.activate(global.get_current_time());
            return global.display.focus_window;
        }))
            return "no focused window";
        const problems = [];
        const press = async (state, turn) => {
            const name = `${state} ${turn}`;
            taskbar.toggleAppFolderPopup(folder(), folder());
            await until(() => popup._surface?.wrapper.opacity === 255 && popup._surface.wrapper.scale_x === 1);
            await sleep(200);
            const surface = popup._surface;
            const {wrapper, anchorRect} = surface;
            const item = surface.members.map(member => member.item).find(member => {
                const focused = Boolean(member._taskbarFocused);
                const running = Boolean(member._taskbarIconStyleRunning);
                return state === "active" ? focused : !focused && running === (state === "running");
            });
            if (!item) {
                problems.push(`${name}: no such member`);
                return;
            }
            const offPlace = () => {
                const [x, y, , height] = box(wrapper);
                const gap = position === "bottom" ? anchorRect.y - y - height : x - anchorRect.x - anchorRect.width;
                return gap === 8 ? "" : ` gap ${gap}`;
            };
            const place = box(wrapper).join();
            const pressed = () => Boolean(item._taskbarButton.pressed || item._taskbarFolderCellPressed);
            const drawn = () => item._taskbarFolderLabel.get_style()?.includes("font-size: 24") ?? false;
            // Below the middle of the icon, which a popup that grows takes
            // away from the pointer.
            const [x, y, width, height] = box(item._taskbarIconContainer);
            move(x + width / 2 - 1, y + height / 2 + 12);
            move(x + width / 2, y + height / 2 + 12);
            await until(() => item.hover);
            await sleep(100);
            if (state === "hover" && !drawn())
                problems.push(`${name}: not drawn`);
            launched = 0;
            let changes = 0;
            let css = item._taskbarFolderLabel.get_style();
            const id = item._taskbarFolderLabel.connect("notify::style", label => {
                changes += label.get_style() === css ? 0 : 1;
                css = label.get_style();
            });
            button(Clutter.ButtonState.PRESSED);
            await until(pressed);
            await sleep(300);
            const wrong = `${box(wrapper).join() === place ? "" : ` moved ${place} to ${box(wrapper)}`}${offPlace()}${
                pressed() ? "" : " press lost"}${changes > 2 ? ` ${changes} changes` : ""}${
                state === "pressed" && !drawn() ? " not drawn" : ""}${
                item._taskbarFolderLabel.clutter_text.get_layout().is_ellipsized() ? " name cut" : ""}`;
            if (wrong)
                problems.push(`${name}:${wrong}`);
            // A font that grows while the button is held: the popup takes
            // its new place and the item stays pressed.
            if (state === "pressed" && turn === "again") {
                use(state, 40);
                await sleep(400);
                const held = `${offPlace()}${pressed() ? "" : " press lost"}${
                    item._taskbarFolderLabel.get_style()?.includes("font-size: 40") ? "" : " not drawn"}`;
                if (held)
                    problems.push(`${name}, held:${held}`);
            }
            item._taskbarFolderLabel.disconnect(id);
            // In place: a pointer that moves with the button held drags.
            button(Clutter.ButtonState.RELEASED);
            await sleep(100);
            move(640, 100);
            if (launched !== 1 && !(state === "pressed" && turn === "again"))
                problems.push(`${name}: launched ${launched} times`);
            if (popup._surface)
                taskbar.toggleAppFolderPopup(folder(), folder());
            await until(() => !popup._surface);
            await sleep(200);
        };
        try {
            for (const state of ["pressed", "hover", "running", "active"]) {
                use(state, 24);
                await sleep(200);
                await press(state, "first");
                if (state === "pressed")
                    await press(state, "again");
            }
        } finally {
            taskbar.activateItem = activate;
        }
        return problems.length ? problems.join("; ") : true;
    };
    global.testItemFonts.finish = async () => {
        for (const key of ["style-library", "style-assignments", "panel-position", "app-folder-popup-layout"])
            settings().reset(key);
        extension.stateObj._core.taskbarController.getAppFolderModel().removeFolder(folderId);
        global.settings.set_strv("favorite-apps", favorites);
        pointer.run_dispose();
        St.Settings.get().inhibit_animations();
        await sleep(300);
        delete global.testItemFonts;
        return true;
    };
    return true;
};
