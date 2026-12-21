// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Hovered buttons scale their icons by Hover / Normal around the centre,
// over the button: the bar and the buttons keep their size and place.
ext => {
    const {plain, plainIcon, app, appIcon, legacy, rest} = global.testIconSizes;
    const scaled = [plainIcon, appIcon, legacy._icon].map(icon =>
        [icon.scale_x, icon.scale_y, icon.pivot_point.x, icon.pivot_point.y].map(value => value.toFixed(2)).join(" "));
    const state = {scaled, panel: Main.panel.height, plain: plain.get_transformed_extents().get_x(),
        app: app.get_transformed_extents().get_x(), width: plain.width};
    return (scaled.every(text => text === "1.40 1.40 0.50 0.50") && state.panel === rest.panel &&
        state.plain === rest.plain && state.app === rest.app && state.width === rest.width) || JSON.stringify(state);
};
