// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Opens the switcher without and with a shadow on the hovered card, with one
// row and with more rows than fit, and reads where its cards are clipped:
// {view: the viewport clips, clip: [top, bottom] past the viewport}.
async ext => {
    const {GLib, Graphene} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, {GridAltTabPopup}] = await Promise.all(["src/shared/styles.js",
        "src/windowSwitching/gridAltTabPopup.js"].map(path => import(extension.dir.get_child(path).get_uri())));
    const settings = ext._settings;
    const grid = ext._gridAltTabController;
    const monitor = Main.layoutManager.primaryMonitor;
    const [window] = grid._getSwitcherWindows(monitor);
    const read = async (shadow, count, last = false) => {
        const set = styles.normalizeSet({name: "Shadow", partsRevision: styles.SET_PARTS_REVISION, styles: {
            "altTab-cards-hover": {radius: 18, ...shadow && {shadow: {color: "rgb(200,0,0)", transparency: 0, size: 4,
                spread: 26, offset: 0, angle: 180}}}}});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {shadow: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:shadow", set)));
        await sleep(200);
        const popup = new GridAltTabPopup(Array(count).fill(window), monitor, 300,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        if (!popup.get_parent())
            Main.uiGroup.add_child(popup);
        if (!popup._switcherList.get_parent())
            popup.add_child(popup._switcherList);
        popup.visible = true;
        await sleep(200);
        const list = popup._switcherList;
        list.highlight(last ? count - 1 : 0);
        await sleep(400);
        const content = list._content;
        const viewport = content.get_parent();
        const box = viewport.get_allocation_box();
        const {y} = content.apply_relative_transform_to_point(list, new Graphene.Point3D());
        const [, top, , height] = content.get_clip();
        const state = {view: viewport.clip_to_view, size: [list, ...list.cards].map(actor => actor.get_size().join()).join(" "),
            clip: content.has_clip ? [box.y1 - y - top, top + height + y - box.y2].map(Math.round) : null};
        popup.destroy();
        return state;
    };
    const wrong = [];
    const expect = (name, found, wanted) => {
        if (JSON.stringify(found) !== JSON.stringify(wanted))
            wrong.push(`${name}: ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    };
    const plain = await read(false, 2);
    const shadowed = await read(true, 2);
    expect("one row without a shadow", [plain.view, plain.clip], [true, null]);
    expect("one row with a shadow", [shadowed.view, shadowed.clip], [false, null]);
    expect("the sizes with a shadow", shadowed.size, plain.size);
    // Ten pixels of padding, less than the gap between the rows.
    const first = await read(true, 16);
    expect("the first of many rows", [first.view, first.clip?.[0] > 1000, first.clip?.[1]], [false, true, 10]);
    const last = await read(true, 16, true);
    expect("the last of many rows", [last.view, last.clip?.[0], last.clip?.[1] > 1000], [false, 10, true]);
    expect("many rows without a shadow", (await read(false, 16)).clip, null);
    settings.reset("style-library");
    settings.reset("style-assignments");
    return wrong.length ? wrong.join("; ") : true;
}
