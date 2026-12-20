// SPDX-License-Identifier: GPL-2.0-or-later
// Check text alignment of app labels, a tooltip, Start menu items and titles
ext => {
    const {GLib} = imports.gi;
    const settings = ext._settings;
    const aligned = {textHalign: "right", textValign: "bottom"};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 2, styles: {
        "appButtons-buttons-normal": aligned, "tooltips-tooltips-normal": aligned,
        "startMenu-apps-normal": aligned, "startMenu-buttons-normal": aligned,
        "windowPopups-titles-normal": aligned, "altTab-titles-normal": aligned,
    }}}}));
    const style = id => `user:a/${id}`;
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        appLabels: style("appButtons-buttons-normal"),
        iconRestRunning: style("appButtons-buttons-normal"),
        tooltipPopup: style("tooltips-tooltips-normal"),
        startMenuAppRestIdle: style("startMenu-apps-normal"),
        startMenuAppRestRunning: style("startMenu-apps-normal"),
        startMenuCategoryRest: style("startMenu-buttons-normal"),
        previewTitle: style("windowPopups-titles-normal"),
        altTabTitle: style("altTab-titles-normal"),
    }));
    return Boolean(globalThis.alignBefore);
};
