// SPDX-License-Identifier: GPL-2.0-or-later
// After disable every icon has its own size back, unscaled, and the
// controller holds nothing.
ext => {
    const {plainIcon, appIcon, legacy, controller, icons} = global.testIconSizes;
    const state = {
        theme: Math.round(plainIcon.get_theme_node().get_length("icon-size")),
        app: [appIcon._iconSize, appIcon.icon_size, appIcon.natural_height],
        legacy: [legacy._icon.natural_width, legacy._icon.natural_height, legacy.updates > 0],
        icons: icons.map(icon => [icon.scale_x, icon.scale_y, icon.pivot_point.x, icon.pivot_point.y,
            Boolean(icon.get_transition("scale-x"))].join(" ")),
        held: [controller._buttons.size, controller._icons.size, controller._sizers.size, controller._settings],
    };
    return (state.theme === 16 && JSON.stringify(state.app) === "[16,16,16]" &&
        JSON.stringify(state.legacy) === "[16,16,true]" && state.icons.every(text => text === "1 1 0 0 false") &&
        JSON.stringify(state.held) === "[0,0,0,null]") || JSON.stringify(state);
};
