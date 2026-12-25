// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check all window preview title vertical alignments
async () => {
    const {GLib, St} = imports.gi;
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => find(child, test)).find(Boolean);
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    const style = (part, styles) => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", Object.fromEntries(Object.keys(styles)
            .map(id => [part[id], `user:a/${id}`]))));
    };
    const editor = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    settings.set_boolean("window-preview-icon-visible", false);
    settings.set_int("window-preview-icon-size", 48);
    Main.overview.hide();
    await wait(300);
    try {
        for (let attempt = 0; attempt < 10 && !Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton)?.isOpen; attempt++) {
            ext._core.windowPreviews.show(editor);
            await wait(300);
        }
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton);
        const label = find(menu.box, actor => actor.has_style_class_name?.("simple-taskbar-preview-title"));
        label.text = "Hi";
        await wait(100);
        const plain = label.height;
        // The miniature below the title, and the gap between them.
        const content = label.get_parent();
        const miniature = content.get_children().at(-1);
        const place = () => miniature.get_transformed_position()[1];
        const below = place();
        const gap = content.get_theme_node().get_length("spacing");
        const results = [plain, below, gap];
        const cases = [
            ["windowPopups-titles-normal", "top", 0], ["windowPopups-titles-normal", "center", 0.5],
            ["windowPopups-titles-normal", "bottom", 1], ["windowPopups-cards-normal", "bottom", 1],
        ];
        for (const [id, textValign, fraction] of cases) {
            style({"windowPopups-titles-normal": "previewTitle", "windowPopups-cards-normal": "previewItemRest"},
                {[id]: {textValign}});
            await wait(150);
            const text = label.clutter_text.get_allocation_box();
            const node = label.get_theme_node();
            const edge = side => node.get_padding(side) + node.get_border_width(side);
            const top = edge(St.Side.TOP);
            const free = label.height - top - edge(St.Side.BOTTOM) - text.get_height();
            results.push([text.y1 - top, free, place()]);
            if (gap < 6 || free < gap || place() !== below || Math.abs(text.y1 - top - free * fraction) > 1)
                return JSON.stringify(results);
        }
        style({"windowPopups-titles-normal": "previewTitle"}, {"windowPopups-titles-normal": {textHalign: "right"}});
        await wait(150);
        results.push(label.height);
        if (label.height !== plain)
            return JSON.stringify(results);
        return true;
    } finally {
        ext._core.windowPreviews.hide();
        settings.set_string("style-library", library);
        settings.set_value("style-assignments", assignments);
        settings.reset("window-preview-icon-visible");
        settings.reset("window-preview-icon-size");
    }
};
