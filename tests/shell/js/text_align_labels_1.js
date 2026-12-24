// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Shows the window title of the calculator with each Horizontal alignment
// of the Normal state of the application buttons, for a screenshot of where
// its text is drawn (fix list F1)
async ext => {
    const {GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = ext._settings;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const taskbar = ext._core.taskbarController;
    settings.set_string("combine-app-buttons-mode", "never");
    settings.set_boolean("group-apps-use-fixed-width", true);
    Main.overview.hide();
    await sleep(800);
    const label = () => taskbar.getOrderedApplicationItems()
        .find(actor => actor._taskbarWindow && actor._taskbarApp?.get_id?.() === "org.gnome.Calculator.desktop")
        ?._taskbarLabel;
    global.testTextAlign = {
        box: "",
        // Aligns the title and keeps its box: the label, and the width of
        // its text.
        async show(align) {
            const raw = align === "none" ? {} : {"appButtons-buttons-normal": {textHalign: align}};
            const set = styles.normalizeSet({name: "Align", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {align: set}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:align", set)));
            await sleep(1000);
            const title = label();
            if (!title?.visible)
                return "no visible title";
            const [x, y] = title.get_transformed_position();
            const [width, height] = title.get_transformed_size();
            const [, logical] = title.clutter_text.get_layout().get_pixel_extents();
            this.box = [x, y, width, height, logical.width].map(Math.round).join(" ");
            return width > logical.width + 40 || `the title is ${width} px for ${logical.width} px of text`;
        },
        finish() {
            for (const key of ["style-library", "style-assignments", "combine-app-buttons-mode",
                "group-apps-use-fixed-width"])
                settings.reset(key);
            delete global.testTextAlign;
            return true;
        },
    };
    return true;
};
