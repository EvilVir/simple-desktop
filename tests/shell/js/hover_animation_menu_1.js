// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a hovered taskbar icon keeps its hover animation while its menu is open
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
    settings.set_string("animate-appicon-hover-animation-type", "simple");
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop"]);
    await sleep(800);
    const taskbar = ext._core.taskbarController;
    const items = [];
    const walk = actor => {
        if (actor._taskbarApp?.get_id() === "org.gnome.Calculator.desktop" && actor.mapped)
            items.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(Main.layoutManager.uiGroup);
    const item = items[0];
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const moveTo = async (toX, toY) => {
        for (let step = 0; step < 4; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), toX + step, toY);
            await sleep(60);
        }
    };
    await moveTo(x + width / 2, y + height / 2);
    await sleep(600);
    const enlarged = () => taskbar.getHoverAnimationEnlargedIconRect(item, true);
    const hovered = Boolean(enlarged());
    const state = {
        items: items.length,
        hover: item.hover,
        at: [x, y, width, height].map(Math.round),
        under: String(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x + width / 2, y + height / 2)),
        blocked: taskbar._iconHoverAnimationController._animator.isAnimationBlocked(),
        modal: Main.modalCount,
        overview: Main.overview.visible,
    };
    for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
        await sleep(40);
    }
    await sleep(800);
    const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController.appMenu(item._taskbarButton);
    const rect = enlarged();
    const box = menu?.box.get_transformed_extents();
    // The menu opens beyond the enlarged icon on the bottom panel.
    const kept = Boolean(menu?.isOpen && rect);
    const clear = Boolean(box && rect && box.get_y() + box.get_height() <= rect.y1);
    await moveTo(300, 200);
    menu?.close();
    await sleep(800);
    const rested = !enlarged();
    settings.reset("animate-appicon-hover-animation-type");
    settings.set_boolean("panel-autohide-enabled", autohide);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({hovered, kept, clear, rested});
    return result === JSON.stringify({hovered: true, kept: true, clear: true, rested: true}) ||
        `${result} ${JSON.stringify(state)}`;
};
