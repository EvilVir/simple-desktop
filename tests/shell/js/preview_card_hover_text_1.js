// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a hovered window preview card draws the text of its style
async () => {
    // The title of a hovered card takes the text of the Hover style of the card
    // as the other card states take theirs (a style of the Titles part
    // still wins); a Hover without a style, or one inheriting the text,
    // takes that of Normal. Without any style nothing aligns the title.
    const {GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const settings = ext._settings;
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => find(child, test)).find(Boolean);
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    const use = raw => {
        const set = styles.normalizeSet({name: "Cards", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {cards: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:cards", set)));
    };
    const color = rgb => ({source: "custom", color: rgb, transparency: 0});
    const allBut = (...own) => styles.INHERIT_FIELDS.filter(field => !own.includes(field));
    const editor = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    Main.overview.hide();
    await wait(300);
    try {
        const previews = () => ext._core.windowPreviews;
        for (let attempt = 0; attempt < 10 && !previews().previewMenu(editor._taskbarButton)?.isOpen; attempt++) {
            previews().show(editor);
            await wait(300);
        }
        const menu = previews().previewMenu(editor._taskbarButton);
        const card = find(menu.box, actor => actor.has_style_class_name?.("simple-taskbar-preview-item"));
        const label = find(card, actor => actor.has_style_class_name?.("simple-taskbar-preview-title"));
        const measure = () => {
            const node = label.get_theme_node();
            const [aligned, halign] = node.lookup_double("-simple-taskbar-text-halign", true);
            return `${node.get_foreground_color().to_string()} ${aligned ? halign : "none"}`;
        };
        const read = async () => {
            card.set_hover(false);
            await wait(200);
            const rest = measure();
            card.set_hover(true);
            await wait(200);
            const hover = measure();
            card.set_hover(false);
            return [rest, hover];
        };
        const red = "#ff0000ff 1", green = "#00ff00ff 1";
        const normal = {text: color("rgb(255,0,0)"), textHalign: "right"};
        const results = [];
        const expect = async (name, raw, rest, hover) => {
            use(raw);
            const got = await read();
            if ((rest && got[0] !== rest) || got[1] !== hover)
                results.push(`${name}: ${got.join(" / ")}, expected ${rest ?? "any"} / ${hover}`);
        };
        settings.reset("style-library");
        settings.reset("style-assignments");
        await wait(200);
        const [plainRest, plainHover] = await read();
        if (!plainRest.endsWith(" none") || !plainHover.endsWith(" none"))
            results.push(`no style: ${plainRest} / ${plainHover}`);
        await expect("hover without a style", {"windowPopups-cards-normal": normal}, red, red);
        await expect("hover inheriting the text", {"windowPopups-cards-normal": normal,
            "windowPopups-cards-hover": {radius: 4, inherit: allBut("radius")}}, red, red);
        await expect("hover with its own text", {"windowPopups-cards-normal": normal,
            "windowPopups-cards-hover": {radius: 4, text: color("rgb(0,255,0)"), inherit: allBut("radius", "text")}},
        red, green);
        await expect("a title style wins", {"windowPopups-cards-normal": normal,
            "windowPopups-cards-hover": {radius: 4, inherit: allBut("radius")},
            "windowPopups-titles-normal": {text: color("rgb(0,0,255)"), textHalign: "left"}},
        "#0000ffff 0", "#0000ffff 0");
        return results.length === 0 || results.join("; ");
    } finally {
        ext._core.windowPreviews.hide();
        settings.set_string("style-library", library);
        settings.set_value("style-assignments", assignments);
    }
};
