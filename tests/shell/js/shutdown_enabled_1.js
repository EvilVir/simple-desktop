// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Shell shutting down with the extension enabled leaves it nothing queued on destroyed actors
async ext => {
    const {Clutter, Gio, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", false);
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ref = styles.builtinSetRef("darkAcrylic");
    const library = styles.parseLibrary(ext._settings.get_string("style-library"));
    styles.applySet(ext._settings, ref, styles.librarySet(library, ref));
    // The Dock has a layout queue of its own beside that of the panel.
    ext._settings.set_boolean("dock-mode", true);
    Main.overview.hide();
    for (let wait = 0; wait < 40 && Main.overview.visible; wait++)
        await sleep(50);
    await sleep(500);
    const items = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped);
    const editor = items.find(actor => actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    const item = items.find(actor => actor !== editor);
    if (!editor || !item)
        return "no editor and other app button";
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    for (let i = 0; i < 4; i++)
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2 + i, y + height / 2);
    const tooltip = () => ext._core.windowPreviews._tooltipController._appTooltip;
    // Dark Acrylic magnifies a hovered icon in a clone over it. The clone
    // shows up under the resting pointer after the icon took the hover, so
    // the icon gets a leave and an enter, and that enter, on an icon without
    // windows, closes the open preview of another app as a hover would.
    // On a loaded session the clone came after the preview below had
    // opened, so the scene is built once the clone holds the hover.
    const clones = ext._core.taskbarController._iconHoverAnimationController._cloneController;
    const settled = () => tooltip()?.visible && clones._hoveredCloneItem === item;
    for (let wait = 0; wait < 100 && !settled(); wait++)
        await sleep(50);
    if (!tooltip()?.visible)
        return "no tooltip";
    if (clones._hoveredCloneItem !== item)
        return "the Magnify clone of the hovered button did not take the hover";
    // A window preview with its anchor, open beside the tooltip.
    ext._settings.set_boolean("window-preview-offset-enabled", true);
    ext._core.windowPreviews.show(editor);
    const menu = () => ext._core.windowPreviews.previewMenu(editor._taskbarButton);
    for (let wait = 0; wait < 40 && !menu()?.isOpen; wait++)
        await sleep(50);
    ext._core.windowPreviews._tooltipController._showTooltip(item);
    await sleep(500);
    return (Boolean(menu()?.isOpen && menu().previewAnchor) && tooltip().visible) ||
        JSON.stringify({preview: Boolean(menu()?.isOpen), anchor: Boolean(menu()?.previewAnchor), tooltip: tooltip().visible});
};
