// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// The Normal size: the status icon through the stylesheet, the icons that
// size themselves through their own size, none scaled.
ext => {
    const {plainIcon, appIcon, legacy, icons, plain, app} = global.testIconSizes;
    const state = {
        theme: Math.round(plainIcon.get_theme_node().get_length("icon-size")),
        app: [appIcon._iconSize, appIcon.icon_size, appIcon.natural_height, appIcon.invalidations > 0],
        legacy: [legacy._icon.natural_width, legacy._icon.natural_height],
        scales: icons.map(icon => icon.scale_x),
    };
    if (state.theme !== 20 || JSON.stringify(state.app) !== "[20,20,20,true]" ||
        JSON.stringify(state.legacy) !== "[20,20]" || !state.scales.every(scale => scale === 1) ||
        !plain.has_allocation() || !app.has_allocation())
        return JSON.stringify(state);
    // Where the buttons are at rest, to see that no state moves them.
    global.testIconSizes.rest = {panel: Main.panel.height, plain: plain.get_transformed_extents().get_x(),
        app: app.get_transformed_extents().get_x(), width: plain.width};
    return true;
};
