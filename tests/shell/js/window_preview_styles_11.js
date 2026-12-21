// SPDX-License-Identifier: GPL-2.0-or-later
// Check the Alt-Tab icon, paddings and title states
ext => {
        return (async () => {
        const {popup} = globalThis.altTabParts;
        const list = popup._switcherList;
        const card = list.cards[0];
        const box = actor => {
            const [x, y] = actor.get_transformed_position();
            return {x: Math.round(x), y: Math.round(y), width: actor.width, height: actor.height};
        };
        const padding = actor => actor.get_theme_node().get_padding(imports.gi.St.Side.TOP);
        const color = () => card._title.get_theme_node().get_foreground_color().to_string();
        const sync = () => list._syncCardStyle(card);
        const [cardBox, miniature, icon] = [box(card), box(card._miniature), box(card._icon)];
        const result = [padding(list), padding(card), card.get_theme_node().get_padding(imports.gi.St.Side.LEFT),
            padding(card._title), padding(card._miniature), card._window.get_theme_node().get_border_radius(0),
            Boolean(card._window.get_effect("simple-taskbar-preview-round-clip")),
            card._icon.icon_size, padding(card._icon), card._icon.get_parent() === card._miniature,
            // Centred at the bottom inside the miniature padding.
            Math.abs(icon.x + icon.width / 2 - (miniature.x + miniature.width / 2)) <= 1,
            icon.y + icon.height === miniature.y + miniature.height - 6,
            // The card holds the preview, the largest card padding and the
            // miniature padding, and nothing reaches out of it.
            card.width === card._preview.width + 4 + 60 + 12,
            miniature.y + miniature.height <= cardBox.y + cardBox.height &&
                miniature.x + miniature.width <= cardBox.x + cardBox.width, color()];
        // The preview shows the frame of the window, without the margin that
        // client-side decorations draw their shadow in.
        const frame = card.window.get_frame_rect();
        const buffer = card.window.get_buffer_rect();
        const scale = card._window.width / frame.width;
        const clone = card._window.get_first_child();
        result.push(Math.abs(card._window.height - frame.height * scale) <= 1,
            Math.abs(clone.x + (frame.x - buffer.x) * scale) <= 1 && Math.abs(clone.y + (frame.y - buffer.y) * scale) <= 1);
        list.highlight(0);
        // Adding the Hover miniature border queues an allocation. Compare the
        // card after that allocation, when the border is actually visible.
        await new Promise(resolve => imports.gi.GLib.timeout_add(imports.gi.GLib.PRIORITY_DEFAULT, 150, () => {
            resolve();
            return imports.gi.GLib.SOURCE_REMOVE;
        }));
        result.push(padding(card), card.height === cardBox.height || [cardBox.height, card.height], color());
        const hoverEffect = card.get_effect("simple-taskbar-style-effects");
        const [iconShadow] = card._icon.get_theme_node().lookup_shadow("icon-shadow", false);
        // The Hover title has a style of its own without a text shadow, so
        // the text shadow of the Hover card does not reach it.
        result.push(Boolean(hoverEffect?._shadow && hoverEffect?._glow), iconShadow,
            !card._title.get_style().includes("text-shadow:"));
        result.push(card._window.get_last_child().get_theme_node().get_border_width(imports.gi.St.Side.TOP) === 4,
            padding(card._miniature) === 6);
        card.pointerPressed = true;
        sync();
        result.push(color(), card._window._miniatureBorder === null);
        card.pointerPressed = false;
        list.highlight(-1);
        card.remove_style_pseudo_class("selected");
        const window = card.window;
        card.window = new Proxy(window, {get: (target, key) => key === "demands_attention" ? true
            : typeof target[key] === "function" ? target[key].bind(target) : target[key]});
        sync();
        result.push(color());
        card.window = window;
        popup.destroy();
        delete globalThis.altTabParts;
        const expected = [30, 20, 30, 4, 6, 16, true, 32, 8, true, true, true, true, true, "#ff0000ff",
            true, true, 24, true, "#00ff00ff", true, true, true, true, true, "#0000ffff", true, "#ffff00ff"];
        return JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);
    })()
};
