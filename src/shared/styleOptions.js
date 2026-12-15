// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The options of a style: settings of a part that are not about its colors,
// such as the shape of the running indicators or the arrangement of the
// icons in a folder, kept in the style as {key: value} so each set has its
// own and the editor previews them live. A style that leaves an option out
// keeps the stored setting. The style backend lets an option win over the
// stored setting (styleKeyBackend.js:_resolveOverrides).

const N_ = text => text;

export const FOLDER_ICON_STYLE_CHOICES = Object.freeze([
    ['grid', N_('Grid')],
    ['stack', N_('Stack')],
    ['fan', N_('Fan')],
    ['fan-pair', N_('Fan (Two Icons)')],
    ['duo', N_('Duo')],
    ['center', N_('Center Stack')],
    ['lead', N_('First Icon with Counter')],
    ['first', N_('First Icon')],
    ['custom', N_('Custom Icon')],
    ['row', N_('Row')],
    ['column', N_('Column')],
    ['triangle', N_('Triangle')],
    ['inverted-triangle', N_('Inverted Triangle')],
    ['main-strip', N_('Main and Strip')],
    ['main-column', N_('Main and Column')],
    ['corner-peek', N_('Corner Peek')],
    ['diamond', N_('Diamond')],
    ['five', N_('Five')],
    ['carousel', N_('Carousel')],
    ['smile', N_('Smile')],
    ['crown', N_('Crown')],
    ['pair-row', N_('Pair Row')],
    ['pair-column', N_('Pair Column')],
    ['split', N_('Split')],
    ['mosaic', N_('Mosaic')],
]);

// Each option: its setting key, a title, and its kind:
// - choice: one of choices, each [value, label];
// - int: an integer from lower to upper;
// - color: '' for the automatic color, else a color;
// - auto-int: automatic (the value of auto) or an integer from lower to
//   upper;
// - bool: on or off;
// - switch-int: an integer from lower to upper, used while the boolean
//   option enabledKey is on.
const OPTION_GROUPS = Object.freeze({
    // The size of the highlight of the application buttons, the same in
    // each state.
    iconRestIdle: {title: N_('Highlight size'), options: [
        {key: 'taskbar-highlight-size-follow-icon', title: N_('Fit Highlight to Icon'), kind: 'bool'},
        {key: 'taskbar-highlight-size', enabledKey: 'taskbar-highlight-size-enabled',
            title: N_('Custom Highlight Thickness'), kind: 'switch-int', lower: 8, upper: 176, unit: 'px'},
        {key: 'taskbar-highlight-length', enabledKey: 'taskbar-highlight-length-enabled',
            title: N_('Custom Highlight Length'), kind: 'switch-int', lower: 8, upper: 256, unit: 'px'},
    ]},
    indicatorRunning: {title: N_('Shape and position'), options: [
        {key: 'running-indicator-style', title: N_('Style'), kind: 'choice', choices: [
            ['rounded', N_('Rounded')],
            ['dots', N_('Dots')],
            ['squares', N_('Squares')],
            ['dashes', N_('Dashes')],
            ['segmented', N_('Segmented')],
            ['solid', N_('Solid')],
            ['ciliora', N_('Ciliora')],
            ['metro', N_('Metro')],
        ]},
        {key: 'running-indicator-position', title: N_('Position'), kind: 'choice', choices: [
            ['top', N_('Top')],
            ['bottom', N_('Bottom')],
            ['left', N_('Left')],
            ['right', N_('Right')],
        ]},
        {key: 'running-indicator-size', title: N_('Size'), kind: 'int', lower: 1, upper: 5, unit: 'px'},
        {key: 'running-indicator-offset', title: N_('Indicator Offset'), kind: 'int', lower: -30, upper: 30,
            unit: 'px'},
    ]},
    attention: {title: N_('Spark'), options: [
        {key: 'window-attention-spark-size', title: N_('Spark size'), kind: 'int', lower: 1, upper: 20,
            unit: 'px'},
        {key: 'window-attention-spark-trail', title: N_('Trail length'), kind: 'int', lower: 0, upper: 100,
            unit: '%'},
        {key: 'window-attention-spark-glow', title: N_('Spark glow'), kind: 'int', lower: 0, upper: 100,
            unit: '%'},
        {key: 'window-attention-border-width', title: N_('Border width'), kind: 'int', lower: 1, upper: 8,
            unit: 'px'},
    ]},
    progressBars: {title: N_('Track and borders'), options: [
        {key: 'progress-bar-track-color', title: N_('Track color'), kind: 'color'},
        {key: 'progress-bar-track-border-color', title: N_('Track border color'), kind: 'color'},
        {key: 'progress-bar-fill-border-color', title: N_('Fill border color'), kind: 'color'},
        {key: 'progress-bar-corner-radius', title: N_('Corner radius'), kind: 'auto-int', auto: -1, lower: 0,
            upper: 20, unit: 'px'},
    ]},
    folderIcon: {title: N_('Arrangement'), options: [
        {key: 'app-folder-icon-style', title: N_('Arrangement'), kind: 'choice',
            choices: FOLDER_ICON_STYLE_CHOICES},
        {key: 'app-folder-icon-depth', title: N_('Depth'), kind: 'choice', choices: [
            ['none', N_('None')],
            ['tilt', N_('Tilt')],
            ['depth-stack', N_('Depth stack')],
            ['floating-shadows', N_('Floating shadows')],
            ['bevel', N_('Bevel tile')],
        ]},
        {key: 'app-folder-icon-hover-motion', title: N_('Hover motion'), kind: 'choice', choices: [
            ['none', N_('None')],
            ['spread', N_('Spread')],
            ['spin', N_('Carousel spin')],
        ]},
    ]},
});

// The option group a place offers, or null.
export function placeOptions(placeId) {
    return OPTION_GROUPS[placeId] ?? null;
}

// The places that offer options.
export const OPTION_PLACE_IDS = Object.freeze(Object.keys(OPTION_GROUPS));

// Each option by key, with the switch of a switch-int as a bool option.
const OPTIONS = new Map(Object.values(OPTION_GROUPS).flatMap(group =>
    group.options.flatMap(option => [
        [option.key, option],
        ...option.enabledKey ? [[option.enabledKey, {key: option.enabledKey, kind: 'bool'}]] : [],
    ])));

// Every option key, for the backend.
export const OPTION_KEYS = Object.freeze([...OPTIONS.keys()]);

const COLOR_PATTERN = /^(rgba?\([\d\s.,]+\)|#[\da-fA-F]{3,8})$/;

function validOption(option, value) {
    switch (option.kind) {
    case 'choice':
        return option.choices.some(([choice]) => choice === value);
    case 'int':
    case 'switch-int':
        return Number.isInteger(value) && value >= option.lower && value <= option.upper;
    case 'bool':
        return typeof value === 'boolean';
    case 'auto-int':
        return value === option.auto ||
            (Number.isInteger(value) && value >= option.lower && value <= option.upper);
    case 'color':
        return value === '' || (typeof value === 'string' && COLOR_PATTERN.test(value));
    default:
        return false;
    }
}

// A copy of the options of a style holding only known, valid values.
export function normalizeOptions(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return {};
    return Object.fromEntries(Object.entries(raw).filter(([key, value]) =>
        OPTIONS.has(key) && validOption(OPTIONS.get(key), value)));
}
