// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Dark Acrylic with Glass leaves the stage still while nothing changes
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
        // Dark Acrylic with Glass where it draws Acrylic, as the Midnight
        // Glass set this check was made for drew it.
        const library = styles.parseLibrary(ext._settings.get_string("style-library"));
        const set = styles.librarySet(library, styles.builtinSetRef("darkAcrylic"));
        // Dark Acrylic drew the plain blur of the bar, and of the app
        // buttons under their Acrylic, until its surfaces drew Acrylic
        // instead (builtinSetUpgrade.js:withAcrylicSurfaces). This check is
        // about Glass over those blurs, so they get them back, the bar
        // without an effect of its own as it was.
        const blurred = {"taskbar-bar-normal": false, "appButtons-buttons-hover": true,
            "appButtons-buttons-active": true};
        const glass = Object.fromEntries(Object.entries(set.styles).map(([id, style]) => {
            let look = style.highlightEffect ? {...style, highlightEffect: {id: "liquid-glass"}} : style;
            if (id in blurred) {
                look = {...look, inherit: (look.inherit ?? []).filter(field => field !== "blur"),
                    blur: {...look.blur, enabled: true, mode: "dynamic"},
                    highlightEffect: blurred[id] ? look.highlightEffect : null};
            }
            return [id, look];
        }));
        const added = styles.addSet(library, {...set, name: "Dark Glass", styles: glass});
        ext._settings.set_string("style-library", styles.serializeLibrary(added.library));
        styles.applySet(ext._settings, added.ref, styles.librarySet(added.library, added.ref));
        state.applied = true;
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
