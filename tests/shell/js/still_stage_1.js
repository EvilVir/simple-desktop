// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Midnight Glass leaves the stage still while nothing changes
ext => {
    const {Clutter, Cogl, Gio, GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    // The GLSL snippets made from here on, by source (see the check of
    // enabling again at the end).
    const snippetNew = Cogl.Snippet.new;
    const snippets = new Map();
    Cogl.Snippet.new = (hook, declarations, source) => {
        const key = `${declarations}${source}`;
        snippets.set(key, (snippets.get(key) ?? 0) + 1);
        return snippetNew.call(Cogl.Snippet, hook, declarations, source);
    };
    const state = global.testStill = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
        snippetNew, snippets,
        blink: desktop.get_boolean("cursor-blink"),
        pointer: global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
    desktop.set_boolean("enable-hot-corners", false);
    desktop.set_boolean("cursor-blink", false);
    Main.overview.hide();
    state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
    import(extension.dir.get_child("src/shared/styles.js").get_uri()).then(styles => {
        state.styles = styles;
        const ref = styles.builtinSetRef("midnight");
        const library = styles.parseLibrary(ext._settings.get_string("style-library"));
        styles.applySet(ext._settings, ref, styles.librarySet(library, ref));
        state.applied = true;
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
