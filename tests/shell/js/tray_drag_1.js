// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a tray icon dragged with the pointer is pinned and unpinned
// A tray icon whose menu opens with the press, as AppIndicator's do, and one
// launcher on the bar. global.trayDrag: the pointer (to() moves it in steps,
// as a hand does), the Escape key, places to drop on and state(), what a
// drag must leave behind.
async ext => {
    const {Clutter, GLib, St} = imports.gi;
    const PopupMenu = await import("resource:///org/gnome/shell/ui/popupMenu.js");
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    const app = "simple-taskbar-test-01.desktop";
    global.settings.set_strv("favorite-apps", [app]);
    const role = "appindicator-tray-drag";
    const indicator = global.testStatusIcon(tray._button.constructor, role);
    indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    indicator.menu.addMenuItem(new PopupMenu.PopupMenuItem("Item"));
    Main.panel.addToStatusArea(role, indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    const seat = global.stage.context.get_backend().get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const time = () => GLib.get_monotonic_time();
    const button = state => pointer.notify_button(time(), Clutter.BUTTON_PRIMARY, state);
    const centre = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [Math.floor(x + width / 2), Math.floor(y + height / 2)];
    };
    const launcher = () => [...ext._core.taskbarController._appButtons.values()]
        .find(item => item._taskbarApp?.get_id() === app);
    let clicks = 0;
    let clicked = null;
    global.trayDrag = {
        indicator,
        entry: () => tray._stashed.get(role),
        pinned: () => tray._kept.get(role) === indicator && indicator.mapped && indicator.width > 0 &&
            settings.get_strv("tray-overflow-visible-icons").length === 1,
        launcher,
        to: actor => {
            const [fromX, fromY] = global.get_pointer();
            const [x, y] = centre(actor);
            for (let step = 1; step <= 8; step++)
                pointer.notify_absolute_motion(time(), fromX + (x - fromX) * step / 8, fromY + (y - fromY) * step / 8);
        },
        at: actor => {
            const [x, y] = global.get_pointer();
            return centre(actor).join() === [x, y].join();
        },
        press: () => button(Clutter.ButtonState.PRESSED),
        release: () => button(Clutter.ButtonState.RELEASED),
        escape: () => {
            keyboard.notify_keyval(time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
        },
        // Counts the clicks the launcher gets.
        watch: () => {
            clicks = 0;
            clicked?.();
            const target = launcher()._taskbarButton;
            const id = target.connect("clicked", () => clicks++);
            clicked = () => target.disconnect(id);
        },
        clicks: () => clicks,
        // The grabs, the drag and the copies of the icon left over.
        free: () => Main.modalCount === 0 && !tray._drag && tray._snapBackClones.size === 0 &&
            indicator.opacity === 255 &&
            !Main.uiGroup.get_children().some(child => child instanceof Clutter.Clone && child.source === indicator),
        cleanUp: () => {
            clicked?.();
            settings.reset("tray-overflow-visible-icons");
            settings.set_boolean("tray-overflow-enabled", false);
            indicator.destroy();
            delete global.trayDrag;
            return true;
        },
    };
    return true;
};
