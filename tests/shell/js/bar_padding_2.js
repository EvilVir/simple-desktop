// SPDX-License-Identifier: GPL-2.0-or-later
// Check taskbar bar padding around every button
ext => {
    const zero = global.zeroBarPadding;
    const fixed = global.fixedBarPadding;
    const followZero = global.followZeroBarPadding;
    const follow = global.followBarPadding;
    const touched = global.touchedBarPadding;
    const equalHeightFixed = global.equalHeightBarPadding;
    const equalHeightFollowing = global.measureBarPadding();
    const fits = (m, padding, bottomPadding = padding) => m.highlights >= 2 && !m.clips.some(Boolean) &&
        m.bounds.every(([, top, , bottom]) => top === padding && bottom === m.height - bottomPadding);
    // A styled Show desktop button keeps the gap of the stylesheet beside it.
    const gap = 5;
    const valid = zero.height === 48 && fixed.height === 48 && fits(zero, 0) && fits(fixed, 6) &&
        fixed.icon < zero.icon && follow.height === followZero.height + 12 &&
        follow.icon === followZero.icon && fits(follow, 6) &&
        Math.min(...zero.bounds.map(([x]) => x)) === 0 && zero.clock[2] === zero.desktop[0] - gap &&
        touched.height === followZero.height + 7 && fits(touched, 2, 5) &&
        Math.min(...touched.bounds.map(([x]) => x)) === 9 &&
        touched.desktop[2] === zero.desktop[2] - 7 && touched.clock[2] === touched.desktop[0] - gap &&
        equalHeightFixed.height === followZero.height && fits(equalHeightFixed, 6) &&
        equalHeightFollowing.height === follow.height && fits(equalHeightFollowing, 6) &&
        JSON.stringify(zero.viewport) === JSON.stringify({clip: null, allocation: true, view: true}) &&
        JSON.stringify(fixed.viewport) === JSON.stringify({clip: [-6, 12], allocation: false, view: false}) &&
        JSON.stringify(touched.viewport) === JSON.stringify({clip: [-2, 7], allocation: false, view: false});
    const numbers = JSON.stringify({zero, fixed, followZero, follow, touched, equalHeightFixed, equalHeightFollowing});
    log("Taskbar padding measurements: " + numbers);
    global.settings.set_strv("favorite-apps", global.barPaddingSaved);
    for (const key of ["panel-height-follow-icon-size", "panel-height", "icon-size", "icon-edge-padding",
        "show-desktop-button-visible", "style-library", "style-assignments"])
        ext._settings.reset(key);
    for (const key of ["barPaddingSaved", "zeroBarPadding", "fixedBarPadding",
        "followZeroBarPadding", "followBarPadding", "touchedBarPadding", "equalHeightBarPadding",
        "setBarPadding", "measureBarPadding"])
        delete global[key];
    return valid || numbers;
};
