// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the shared popup styler applies the policy each popup passes
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const settings = ext._settings;
    const dir = Main.extensionManager.lookup("simple-taskbar@sultech").dir;
    const load = path => import(dir.get_child(path).get_uri());
    const {popupSurfaceStyle} = await load("src/panel/menuPopupStyler.js");
    const {defaultPopupStyle, resolvePopupStyle} = await load("src/panel/popupSurfaceStyle.js");
    const {tooltipLook} = await load("src/panel/tooltipStyle.js");
    const {POPUP_STYLE_SCOPES} = await load("src/shared/popupStyleSettings.js");
    const folder = POPUP_STYLE_SCOPES.folderPopup;
    const tooltip = POPUP_STYLE_SCOPES.tooltip;
    const start = POPUP_STYLE_SCOPES.startMenu;
    const fallbackPadding = "padding: 7px;";
    // Blur My Shell blurring the popups, for the length of one call.
    const withPopupBlur = read => {
        global.blur_my_shell = {_popup: {enabled: true}};
        try {
            return read();
        } finally {
            global.blur_my_shell = undefined;
        }
    };

    // Without a style: the theme look, or the built-in look of the scope
    // keys, and the padding fallback.
    const themed = popupSurfaceStyle(settings, folder, false, null);
    const builtIn = defaultPopupStyle(settings, folder, false);
    const fallback = popupSurfaceStyle(settings, folder, false, null, {important: false, fallbackToDefault: true});
    const padded = popupSurfaceStyle(settings, folder, false, null,
        {important: false, fallbackToDefault: true, paddingFallback: fallbackPadding});

    const glass = {
        background: {source: "custom", color: "rgb(10,20,30)", transparency: 30},
        blur: {enabled: true, mode: "dynamic"},
    };
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {policy: {name: "Policy", styles: {
        "tooltips-tooltips-normal": glass,
        "appPopups-popups-normal": {...glass, padding: {top: 3, right: 3, bottom: 3, left: 3}},
        "startMenu-popups-normal": {border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        tooltipPopup: "user:policy/tooltips-tooltips-normal",
        folderPopupPopup: "user:policy/appPopups-popups-normal",
        startMenuPopup: "user:policy/startMenu-popups-normal",
    }));
    await sleep(150);

    // Styled, while Blur My Shell blurs the popups: the menus give up their
    // blur and make their CSS important; the tooltip and folder popup do not.
    const ownBlur = resolvePopupStyle(settings, tooltip, false).blur;
    const menuLike = withPopupBlur(() => popupSurfaceStyle(settings, tooltip, false, null));
    const keeping = withPopupBlur(() => popupSurfaceStyle(settings, tooltip, false, null,
        {important: false, keepBlur: true}));
    const look = withPopupBlur(() => tooltipLook(settings, false, null));
    const styledPadded = popupSurfaceStyle(settings, folder, false, null,
        {important: false, fallbackToDefault: true, paddingFallback: fallbackPadding});
    // The Start menu style gives a border and shows its Background off: the
    // popup draws a transparent background, not that of the theme
    // (stylePlaces.js:drawnPlaceStyle; it kept the theme background before
    // the user asked on 2026-12-21 that Background off be transparent).
    const offBackground = popupSurfaceStyle(settings, start, false, null, {important: false});

    settings.reset("style-library");
    settings.reset("style-assignments");
    await sleep(150);
    const summary = {
        themedKeepsTheme: themed.style === null,
        fallbackBuiltIn: Boolean(builtIn.style) && fallback.css === builtIn.style + builtIn.shape,
        paddingFallback: padded.css.startsWith(fallback.css) && padded.css.endsWith(fallbackPadding),
        ownBlur: Boolean(ownBlur),
        menuDropsBlur: menuLike.blur === null && menuLike.css.includes("!important"),
        keepsBlur: JSON.stringify(keeping.blur) === JSON.stringify(ownBlur) && !keeping.css.includes("!important"),
        tooltipKeepsBlur: JSON.stringify(look.blur) === JSON.stringify(ownBlur) && look.style === keeping.css,
        stylePaddingWins: !styledPadded.css.includes(fallbackPadding) && styledPadded.css.includes("padding"),
        offBackground: Boolean(offBackground.surface?.custom) && offBackground.surface.start[3] === 0 &&
            offBackground.blur === null && offBackground.css.includes("background-color: rgba(0, 0, 0, 0.000)"),
    };
    return Object.values(summary).every(Boolean) || JSON.stringify({summary, themed, fallback, padded, menuLike,
        keeping, look, styledPadded, offBackground: offBackground.css});
};
