// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that highlight layers restyle after a theme change
async () => {
    const {GLib, Gio, St} = imports.gi;
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {setHighlightLayerStyle} = await import("file://" + path + "/src/shared/highlightSettings.js");
    const layer = new St.Widget({width: 20, height: 20});
    global.stage.add_child(layer);
    setHighlightLayerStyle(layer, "background-color: rgb(255, 0, 0); transition-duration: 200ms;");
    // The next look counts from the frame after this one, while the red one
    // still fades in.
    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const file = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_tmp_dir(), "simple-taskbar-theme-change.css"]));
    file.replace_contents(new TextEncoder().encode(".simple-taskbar-theme-change {}"), null, false, 0, null);
    const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
    theme.load_stylesheet(file);
    theme.unload_stylesheet(file);
    file.delete(null);
    setHighlightLayerStyle(layer, "background-color: rgb(0, 0, 255); transition-duration: 200ms;");
    const previous = layer._highlightPreviousPaint?.background;
    layer.destroy();
    return JSON.stringify(previous) === "[255,0,0,255]" || previous;
};
