// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up global.testAttentionOrders for a folder popup with the running
// Calculator, whose window really asks for attention. use(look) assigns an
// Attention style of the folder items (own: red with a blue border) or none
// (theme); step(name, pointer) brings the popup to a step of an order, with
// the pointer away or on the first item, whose Magnify pushes the Calculator
// out of its cell; points() gives the points of its fill and of its edge
// where it is drawn, which the screenshot is read at; finish() puts
// everything back.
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
    const ext = extension.stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const popup = taskbar._appFolderPopupController;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Settings.desktop", "org.gnome.Calculator.desktop"];
    const windows = global.display.get_tab_list(0, null);
    const asking = windows.find(window => window.get_wm_class() === "org.gnome.Calculator");
    const other = windows.find(window => window !== asking);
    if (!asking || !other)
        return `windows: ${windows.map(window => window.get_wm_class())}`;

    St.Settings.get().uninhibit_animations();
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string("window-attention-action", "mark");
    settings.set_string("window-attention-animation", "none");
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    move(640, 100);
    const folderId = taskbar.getAppFolderModel().createFolder(...apps);
    const folder = () => taskbar.getOrderedApplicationItems().find(entry =>
        entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
    if (!await until(folder))
        return "no folder";

    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()];
    const member = index => popup._surface.members[index].item;
    const close = async () => {
        move(640, 100);
        if (popup._surface)
            taskbar.toggleAppFolderPopup(folder(), folder());
        await until(() => !popup._surface);
        await sleep(300);
    };
    const open = async where => {
        taskbar.toggleAppFolderPopup(folder(), folder());
        await until(() => popup._surface?.wrapper.opacity === 255 && popup._surface.wrapper.scale_x === 1);
        await sleep(200);
        if (where !== "magnify")
            return;
        const [x, y, width, height] = box(member(0)._taskbarSlot);
        move(x + width / 2 - 1, y + height / 2);
        move(x + width / 2, y + height / 2);
        await sleep(500);
    };
    // Visiting the window ends its attention.
    const answer = async () => {
        asking.unset_demands_attention();
        asking.activate(global.get_current_time());
        await until(() => global.display.focus_window === asking);
        other.activate(global.get_current_time());
        await until(() => global.display.focus_window === other);
        await sleep(200);
    };
    // The item is drawn by its cell, or by the raised copy above the popup.
    const drawn = () => {
        const item = member(1);
        return box(popup._surface.raised.get(item)?.clone ?? item._taskbarSlot);
    };

    global.testAttentionOrders = {
        points: null,
        async use(look) {
            await close();
            const custom = (color, extra = {}) => ({source: "custom", color, transparency: 0, ...extra});
            const set = styles.normalizeSet({name: "Att", partsRevision: styles.SET_PARTS_REVISION, styles: look === "own"
                ? {"appPopups-items-attention": {background: custom("rgb(220,20,20)"),
                    border: custom("rgb(20,20,220)", {width: 4})}} : {}});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: set}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:att", set)));
            await sleep(300);
            return true;
        },
        async step(name, where) {
            switch (name) {
            case "off":
                await close();
                await answer();
                await open(where);
                break;
            case "open":
                asking.set_demands_attention();
                break;
            case "reopened":
                await close();
                await open(where);
                break;
            case "before":
                await close();
                await answer();
                asking.set_demands_attention();
                await sleep(200);
                await open(where);
                break;
            }
            await sleep(400);
            const [x, y, width, height] = drawn();
            const [cellX, , cellWidth] = box(member(1)._taskbarSlot);
            const scale = width / cellWidth;
            if (where === "magnify" && Math.abs(x - cellX) < 3)
                return `Magnify left the item in its cell at ${x}`;
            // Between the border and the icon, and on the border, of the
            // highlight box of the item in its cell.
            const [lookX, , lookWidth] = box(member(1)._taskbarHighlight);
            const gap = (lookWidth - member(1)._taskbarIconContainer.get_transformed_size()[0]) / 2;
            const left = x + (lookX - cellX) * scale;
            this.points = [left + (4 + gap) / 2 * scale, y + height / 2, left + scale, y + height / 2].map(Math.floor);
            return gap > 5 || `${gap} px beside the icon`;
        },
        async finish() {
            await close();
            await answer();
            taskbar.getAppFolderModel().removeFolder(folderId);
            for (const key of ["style-library", "style-assignments", "window-attention-action", "window-attention-animation",
                "app-folder-popup-appicon-hover-animation-type"])
                settings.reset(key);
            global.settings.set_strv("favorite-apps", favorites);
            pointer.run_dispose();
            St.Settings.get().inhibit_animations();
            delete global.testAttentionOrders;
            await sleep(300);
            return true;
        },
    };
    return true;
};
