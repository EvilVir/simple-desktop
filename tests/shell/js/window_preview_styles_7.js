// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that an Active style alone aligns the label of the focused button
async () => {
    const {GLib, Pango} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    settings.set_string("combine-app-buttons-mode", "never");
    settings.set_boolean("hide-app-labels", false);
    settings.set_boolean("group-apps-use-fixed-width", true);
    const editor = () => ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    await sleep(500);
    const window = editor()?._taskbarApp.get_windows()[0];
    if (!window)
        return "no editor window";
    Main.activateWindow(window);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
        "appButtons-buttons-active": {textHalign: "right"},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {highlight: "user:a/appButtons-buttons-active"}));
    await sleep(600);
    const item = editor();
    const result = {focused: item._taskbarFocused, right: item._taskbarLabel.clutter_text.line_alignment === Pango.Alignment.RIGHT};
    for (const key of ["style-assignments", "style-library", "combine-app-buttons-mode", "hide-app-labels",
        "group-apps-use-fixed-width"])
        settings.reset(key);
    await sleep(300);
    return result.focused && result.right || JSON.stringify(result);
};
