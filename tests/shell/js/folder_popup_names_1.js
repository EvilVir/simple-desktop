// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the folder menu shows and hides the names of one folder popup
async () => {
    const {Clutter, Gio, GLib} = imports.gi;
    const PopupMenu = await import("resource:///org/gnome/shell/ui/popupMenu.js");
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const keys = ["panel-autohide-enabled", "app-folder-popup-show-app-names",
        "app-folder-popup-show-folder-name"];
    settings.set_boolean(keys[0], false);
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop",
        "simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const first = model.createFolder(apps[0], apps[1]);
    const second = model.createFolder(apps[2], apps[3]);
    await sleep(800);
    const find = (actor, matches) => matches(actor) ? actor :
        actor.get_children().map(child => find(child, matches)).find(Boolean);
    const folderItem = id => find(global.stage, actor =>
        actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder && actor._taskbarApp.folderId === id);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    // The new pointer starts in the hot corner, whose overview would close the menu.
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    desktop.set_boolean("enable-hot-corners", false);
    move(300, 200);
    await sleep(100);
    const click = async (actor, button) => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        move(x + width / 2, y + height / 2);
        await sleep(100);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), button, state);
            await sleep(40);
        }
    };
    // Opens the folder menu and its Popup layout submenu.
    const openMenu = async id => {
        const item = folderItem(id);
        taskbar.popupItemMenu(item);
        await sleep(200);
        const menu = taskbar.appMenu(item._taskbarButton);
        menu?._folderParts.layoutSubmenu.menu.open(false);
        await sleep(300);
        return menu;
    };
    const ornaments = menu => menu._folderParts.nameItems.map(({field, item}) =>
        `${field}:${item._ornament === PopupMenu.Ornament.CHECK ? "check" : "hidden"}`).join(",");
    // Chooses a name item with the pointer.
    const choose = async (id, field) => {
        const menu = await openMenu(id);
        const shown = ornaments(menu);
        const entry = menu._folderParts.nameItems.find(candidate => candidate.field === field);
        await click(entry.item, Clutter.BUTTON_PRIMARY);
        await sleep(200);
        return {shown, closed: !menu.isOpen};
    };
    // What the popup of a folder shows.
    const popup = async id => {
        const item = folderItem(id);
        taskbar.toggleAppFolderPopup(item, item);
        await sleep(500);
        const surface = taskbar._appFolderPopupController._surface;
        const members = surface?.members.length ?? 0;
        const seen = {
            appNames: Boolean(surface?.showAppNames) &&
                !surface.content.has_style_class_name("simple-taskbar-app-folder-popup-names-hidden"),
            folderName: Boolean(surface?.header?.mapped),
        };
        taskbar.toggleAppFolderPopup(item, item);
        await sleep(400);
        return `${seen.appNames ? "names" : "no names"},${seen.folderName ? "title" : "no title"}` +
            (members === 2 ? "" : `,${members} members`);
    };
    const own = id => {
        const folder = model.getFolder(id);
        return JSON.stringify([folder.showAppNames ?? null, folder.showFolderName ?? null]);
    };
    const steps = {};
    steps.defaults = [await popup(first), await popup(second), own(first), own(second)];
    steps.hideNames = await choose(first, "showAppNames");
    steps.afterHideNames = [await popup(first), await popup(second), own(first), own(second)];
    steps.hideTitle = await choose(first, "showFolderName");
    steps.afterHideTitle = [await popup(first), await popup(second), own(first), own(second)];
    // The style turns the names off; the folder keeps its own value, and
    // choosing again stores the opposite of what it shows now.
    settings.set_boolean(keys[1], false);
    await sleep(200);
    steps.styleOff = [await popup(first), await popup(second)];
    steps.showNames = await choose(first, "showAppNames");
    steps.afterShowNames = [await popup(first), await popup(second), own(first), own(second)];
    const menu = await openMenu(first);
    steps.reopened = ornaments(menu);
    menu.close();
    move(300, 200);
    await sleep(300);
    model.removeFolder(first);
    model.removeFolder(second);
    keys.forEach(key => settings.reset(key));
    desktop.reset("enable-hot-corners");
    await sleep(300);
    const result = JSON.stringify(steps);
    const expected = JSON.stringify({
        defaults: ["names,title", "names,title", "[null,null]", "[null,null]"],
        hideNames: {shown: "showAppNames:check,showFolderName:check", closed: true},
        afterHideNames: ["no names,title", "names,title", "[false,null]", "[null,null]"],
        hideTitle: {shown: "showAppNames:hidden,showFolderName:check", closed: true},
        afterHideTitle: ["no names,no title", "names,title", "[false,false]", "[null,null]"],
        styleOff: ["no names,no title", "no names,title"],
        showNames: {shown: "showAppNames:hidden,showFolderName:hidden", closed: true},
        afterShowNames: ["names,no title", "no names,title", "[true,false]", "[null,null]"],
        reopened: "showAppNames:check,showFolderName:hidden",
    });
    return result === expected || result;
};
