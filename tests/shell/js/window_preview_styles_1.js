// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a window hover preview draws its miniature style
async () => {
    const {Clutter, GLib} = imports.gi;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {mini: {name: "Mini", styles: {
        "windowPopups-miniatures-normal": {
            padding: {top: 8, right: 6, bottom: 4, left: 2},
            border: {source: "custom", color: "rgb(16, 200, 80)", transparency: 40, width: 3},
            shadow: {size: 3, spread: 5}, options: {"window-preview-miniature-max-size": 100},
        },
        "windowPopups-miniatures-hover": {inherit: ["shadow", "padding"],
            border: {source: "custom", color: "rgb(240, 32, 96)", width: 4}},
        "windowPopups-titles-hover": {text: {source: "custom", color: "rgb(240, 32, 96)"}},
        "windowPopups-cards-normal": {margin: {top: 5, right: 8, bottom: 6, left: 3},
            padding: {top: 2, right: 3, bottom: 4, left: 5}},
        "windowPopups-popups-normal": {margin: {top: 4, right: 7, bottom: 10, left: 2},
            padding: {top: 7, right: 9, bottom: 5, left: 3}},
        "windowPopups-closeButtons-normal": {background: {source: "custom", color: "rgb(200,10,20)"},
            text: {source: "custom", color: "rgb(10,220,30)"},
            options: {"window-preview-close-button-position": "bottom-left",
                "window-preview-close-button-offset-x": 4, "window-preview-close-button-offset-y": -3}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        previewCloseButton: "user:mini/windowPopups-closeButtons-normal",
        previewCloseButtonHover: "user:mini/windowPopups-closeButtons-normal",
        previewMiniature: "user:mini/windowPopups-miniatures-normal",
        previewMiniatureHover: "user:mini/windowPopups-miniatures-hover",
        previewTitleHover: "user:mini/windowPopups-titles-hover",
        previewItemRest: "user:mini/windowPopups-cards-normal",
        previewPopup: "user:mini/windowPopups-popups-normal",
    }));
    const previews = ext._core.windowPreviews;
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [oldX, oldY] = global.get_pointer();
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    try {
        move(400, 400);
        await wait(100);
        Main.overview.hide();
        for (let attempt = 0; Main.overview.visible && attempt < 20; attempt++)
            await wait(80);
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_n_windows());
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        move(x + width / 2, y + height / 2 - 60);
        await wait(80);
        move(x + width / 2, y + height / 2);
        await wait(900);
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
        if (!menu?.isOpen)
            return "Hover did not open a preview";
        const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
            actor.get_children().map(child => find(child, css)).find(Boolean);
        const thumbnail = find(menu.box, "simple-taskbar-preview-thumbnail");
        const clone = thumbnail.get_first_child();
        const host = thumbnail.get_parent();
        const card = find(menu.box, "simple-taskbar-preview-item");
        const result = [Math.max(...clone.get_size()), host.margin_top,
            host.get_theme_node().get_vertical_padding(),
            Boolean(host.get_effect("simple-taskbar-style-effects")) && !host.clip_to_allocation,
            card.margin_right, card.get_theme_node().get_vertical_padding(),
            menu.box.margin_bottom, menu.box.get_theme_node().get_vertical_padding()];
        // The miniature has no margins: only its padding surrounds the clone.
        if (JSON.stringify(result) !== "[100,0,12,true,8,6,10,12]")
            return result;
        const border = thumbnail.get_last_child();
        const node = border.get_theme_node();
        const side = imports.gi.St.Side.TOP;
        if (node.get_border_width(side) !== 3 || node.get_border_color(side).to_string() !== "#10c85099" ||
            border.width !== thumbnail.width || border.height !== thumbnail.height)
            return "Miniature border does not cover the thumbnail at the configured width and transparency";
        // The padding surrounds the clone inside the surface that paints the shadow.
        if (host.width - thumbnail.width !== 8)
            return `Miniature padding: ${host.width - thumbnail.width}`;
        const [cardX, cardY] = card.get_transformed_position();
        const [cardWidth, cardHeight] = card.get_transformed_size();
        move(cardX + cardWidth / 2, cardY + cardHeight / 2);
        await wait(250);
        const label = find(menu.box, "simple-taskbar-preview-title");
        const hovered = thumbnail.get_last_child().get_theme_node();
        // The close button takes the colours, corner and offsets of its style.
        const close = find(menu.box, "simple-taskbar-preview-close");
        const closeBin = close?.get_parent();
        const [closeX, closeY] = close?.get_transformed_position() ?? [];
        const preview = closeBin?.get_parent();
        const [previewX, previewY] = preview?.get_transformed_position() ?? [];
        const [previewWidth, previewHeight] = preview?.get_transformed_size() ?? [];
        const closeLook = close && [close.get_theme_node().get_background_color().to_string(),
            close.child.get_theme_node().get_foreground_color().to_string(),
            closeBin.translation_x, closeBin.translation_y,
            closeX < previewX + previewWidth / 2, closeY > previewY + previewHeight / 2];
        if (JSON.stringify(closeLook) !== JSON.stringify(["#c80a14ff", "#0adc1eff", 4, -3, true, true]))
            return `Close button: ${JSON.stringify(closeLook)}`;
        return (card.hover && label.get_theme_node().get_foreground_color().to_string() === "#f02060ff" &&
            hovered.get_border_width(side) === 4 && hovered.get_border_color(side).to_string() === "#f02060ff" &&
            host.get_theme_node().get_vertical_padding() === 12 &&
            Boolean(host.get_effect("simple-taskbar-style-effects"))) || "Miniature or title did not use Hover";
    } finally {
        move(oldX, oldY);
        previews.hide();
        settings.set_value("style-assignments", assignments);
        settings.set_string("style-library", library);
    }
};
