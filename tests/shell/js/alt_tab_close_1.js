// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Alt-Tab close button removes one window and leaves the switcher open
async () => {
    const {Clutter, GLib} = imports.gi;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const {GridAltTabPopup} = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const monitor = Main.layoutManager.primaryMonitor;
    const grid = ext._gridAltTabController;
    const settings = ext._settings;
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    const popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    Main.uiGroup.add_child(popup);
    popup.add_child(popup._switcherList);
    popup.visible = true;
    const list = popup._switcherList;
    const [target, remaining] = list.cards;
    const targetWindow = target.window;
    try {
        if (list.cards.length !== 2 || target._closeButton || remaining._closeButton)
            return "The switcher did not start with two windows and the close button off";
        const options = {"grid-alt-tab-close-button-visible": true};
        const useStyle = async style => {
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
                "altTab-closeButtons-normal": style,
            }}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                altTabCloseButton: "user:a/altTab-closeButtons-normal",
                altTabCloseButtonHover: "user:a/altTab-closeButtons-normal",
            }));
            await wait(150);
        };
        await useStyle({options});
        // The miniature border covers the whole window of the card.
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
            "altTab-closeButtons-normal": {options},
            "altTab-miniatures-normal": {border: {source: "custom", color: "rgb(16,200,80)", width: 3}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            altTabCloseButton: "user:a/altTab-closeButtons-normal",
            altTabMiniature: "user:a/altTab-miniatures-normal",
        }));
        await wait(150);
        const shape = target._window ?? target._preview;
        const border = shape._miniatureBorder;
        if (!border || border.width !== shape.width || border.height !== shape.height || shape.width < 20)
            return `The Alt-Tab miniature border does not cover the window: ${border?.width}x${border?.height} of ${shape.width}x${shape.height}`;
        await useStyle({options});
        const close = target._closeButton;
        if (!close?.mapped || !remaining._closeButton?.mapped)
            return "The style did not add close buttons to both cards";
        // Only the switch: the theme look in the top right corner.
        const slotOf = button => {
            const [x, y] = button.get_parent().get_transformed_position();
            const [w, h] = button.get_parent().get_transformed_size();
            const [bx, by] = button.get_transformed_position();
            return {left: bx < x + w / 2, top: by < y + h / 2};
        };
        if (close.get_style() || close.translation_x || close.translation_y ||
            JSON.stringify(slotOf(close)) !== JSON.stringify({left: false, top: true}))
            return `The unstyled close button moved or changed: ${close.get_style()}`;
        await useStyle({options: {...options, "grid-alt-tab-close-button-position": "bottom-left",
            "grid-alt-tab-close-button-offset-x": 5, "grid-alt-tab-close-button-offset-y": -7},
        background: {source: "custom", color: "rgb(200,10,20)"},
        text: {source: "custom", color: "rgb(10,220,30)"},
        border: {source: "custom", color: "rgb(0,0,255)", width: 2}});
        const look = [close.get_theme_node().get_background_color().to_string(),
            close.child.get_theme_node().get_foreground_color().to_string(),
            close.get_style().includes("inset 0 0 0 2px"), close.translation_x, close.translation_y,
            JSON.stringify(slotOf(close))];
        if (JSON.stringify(look) !== JSON.stringify(["#c80a14ff", "#0adc1eff", true, 5, -7,
            JSON.stringify({left: true, top: false})]))
            return `The styled close button: ${JSON.stringify(look)}`;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [x, y] = close.get_transformed_position();
        const [w, h] = close.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
        await wait(100);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        for (let attempt = 0; list.cards.length > 1 && attempt < 15; attempt++)
            await wait(75);
        const windows = global.display.get_tab_list(0, null);
        return (popup.mapped && list.cards.length === 1 && list.cards[0] === remaining &&
            !windows.includes(targetWindow) && windows.includes(remaining.window)) ||
            "The close button did not update the open switcher";
    } finally {
        popup.destroy();
        settings.set_string("style-library", library);
        settings.set_value("style-assignments", assignments);
    }
};
