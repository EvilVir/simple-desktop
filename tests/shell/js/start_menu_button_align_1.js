// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Horizontal alignment of the Start menu buttons moves the user
// button along the footer, as its row says (fix list F60)
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const menu = ext._core.startButtonController._menuController.startMenu;
    const align = async halign => {
        if (halign) {
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
                "startMenu-buttons-normal": {textHalign: halign},
            }}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", Object.fromEntries(
                ["startMenuNavRest", "startMenuFooterRest", "startMenuCategoryRest"]
                    .map(place => [place, "user:a/startMenu-buttons-normal"]))));
        } else {
            settings.reset("style-library");
            settings.reset("style-assignments");
        }
        await sleep(400);
        const user = [...menu._itemStyles._items.values()].find(item => item.footerName).button;
        const [x] = user.get_transformed_position();
        const [width] = user.get_transformed_size();
        return [Math.round(x), Math.round(x + width)];
    };
    menu.open();
    await sleep(300);
    const footer = menu._footerController.actor;
    const [footerX] = footer.get_transformed_position();
    const box = footer.get_theme_node().get_content_box(footer.get_allocation_box());
    const contentRight = Math.round(footerX + box.x2);
    const start = await align(null);
    const center = await align("center");
    const right = await align("right");
    const left = await align("left");
    const back = await align(null);
    menu.close(false);
    const summary = {start, center, right, left, back, contentRight};
    // Right ends the user button where the other footer buttons begin, at
    // most at the end of the footer.
    const ok = center[0] > start[0] && right[0] > center[0] && right[1] <= contentRight &&
        left[0] === start[0] && back[0] === start[0];
    return ok || JSON.stringify(summary);
};
