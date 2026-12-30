// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {BUILTIN_SETS as GENERATED_SETS} from './builtinStyleSets.js';
import {ORIGINAL_SETS} from './builtinOriginalSets.js';
import {shippedBefore} from './builtinSetHistory.js';
import {CHOSEN_SIZE_KEYS, shownSizeRecord, writeSizeRecord} from './chosenSizes.js';
import {newSettings, releaseSettings} from './settingsRegistry.js';
import {writeChanges} from './settingsUtils.js';
import {
    GROUP_STYLES, OPEN_HIGHLIGHT_PLACE, OPEN_STYLE_ID, RENAMED_PARTS, SPLIT_PARTS, UNSTYLED, UNTOUCHED, isUntouchedStyle,
    parentStyleId, unstyledFields,
} from './styleGroupData.js';
import {MAX_MARGIN, MAX_PADDING} from './stylePadding.js';
import {
    DEFAULT_ICON_SIZE,
    ICON_SIZE_NORMAL_STYLE,
    ICON_SIZE_STATE_STYLES,
    MAX_ICON_SIZE,
    MIN_ICON_SIZE,
    RETIRED_ICON_SIZE_KEY,
    retiredIconSize,
} from './styleIconSize.js';
import {
    RETIRED_HIGHLIGHT_KEYS,
    isOptionKey,
    normalizeOptions,
    optionStyleId,
    validOptionValue,
} from './styleOptions.js';
import {EFFECT_FIELDS, normalizeEffect} from './styleEffects.js';
import {normalizeHighlightEffect} from './highlightEffects/index.js';
import {storedBlendMode} from './backgroundBlend.js';
import {LEGACY_EFFECT_SETTING_KEYS, LEGACY_EFFECT_STATES, legacyHighlightEffect} from './legacyHighlightEffect.js';
import {
    SETTING_OVERRIDE_LOCKS, STYLE_PLACE_IDS, accentColor, drawnPlaceStyle, isOptionsOnlyStyle, isShapeOnlyStyle,
    withDrawnTransparency, withTransparency,
} from './stylePlaces.js';
import {parseColor} from './surfaceStyle.js';
import {TEXT_HALIGNS, TEXT_VALIGNS} from './textAlign.js';
import {ATTENTION_PLACE_KEYS, RETIRED_ANIMATION_MOTIONS, RETIRED_ATTENTION_SETTINGS} from './windowAttentionSettings.js';
import {
    DEFAULT_GRADIENT_ANGLE,
    DEFAULT_GRADIENT_MIDPOINT,
    directionAngle,
    normalizeAngle,
} from './gradientAngle.js';

// The built-in sets: the generated ones and the measured Original ones.
const BUILTIN_SETS = Object.freeze({...GENERATED_SETS, ...ORIGINAL_SETS});

// Style sets. A set holds named styles, the style each element uses and the
// settings of the whole extension, so applying a set gives a complete look.
// Every style has the same fields, whatever element it is chosen for. The
// user's sets, and their changes to the built-in sets, are kept as JSON in
// STYLE_LIBRARY_KEY; the style each element uses right now is kept in
// STYLE_ASSIGNMENTS_KEY as a reference "<set ref>/<style id>". An element
// left out uses the look of the original extension.

export const STYLE_LIBRARY_KEY = 'style-library';
// The set the preferences preview on the desktop (see styleSetState.js).
export const STYLE_PREVIEW_KEY = 'style-preview';
export const STYLE_APP_BUTTON_SAMPLE_KEY = 'style-app-button-sample';
export const STYLE_ASSIGNMENTS_KEY = 'style-assignments';
const STYLE_SET_FORMAT = 'simple-taskbar-style-set';
const STYLE_SET_FORMAT_VERSION = 2;

const BUILTIN = 'builtin:';
const USER = 'user:';

export const COLOR_SOURCE = Object.freeze({
    THEME: 'theme',
    CUSTOM: 'custom',
    DOMINANT: 'dominant',
    ACCENT: 'accent',
    // Paints nothing: only the color, not the section it belongs to.
    NONE: 'none',
});

const COLOR_SOURCES = Object.values(COLOR_SOURCE);
const GRADIENT_SOURCES = COLOR_SOURCES.filter(source => source !== COLOR_SOURCE.THEME);
// The sources without a color dialog, whose transparency is the
// colorTransparency beside them. A custom color holds its own alpha, which
// the preferences show on the same slider (prefs/colorTransparency.js).
export const FADED_COLOR_SOURCES = Object.freeze([COLOR_SOURCE.DOMINANT, COLOR_SOURCE.ACCENT]);
const BLUR_MODES = ['static', 'dynamic'];

// The ends of the Look sliders of the style editor (styleSectionRows.js) and of
// the clamps that keep a stored value inside them. They are not bounds of
// any page of the preferences outside Appearance.
export const MAX_BORDER_WIDTH = 20;
export const MAX_CORNER_RADIUS = 80;
export const MAX_BLUR_RADIUS = 200;
export const MIN_FONT_SIZE = 4;
export const MAX_FONT_SIZE = 144;
export const FONT_WEIGHTS = Object.freeze([100, 200, 300, 400, 500, 600, 700, 800, 900]);

// Settings a set does not carry: the user's own items and folders, what the
// extension keeps for itself, the styles themselves, and the panel mode and
// its axis, which change only through their profile transitions.
// The folder popup's Highlight Items switch, retired: the item styles
// decide the highlight (retireFolderHighlight).
export const FOLDER_HIGHLIGHT_KEY = 'app-folder-popup-highlight-enabled';

const UNCARRIED_KEYS = new Set([
    FOLDER_HIGHLIGHT_KEY,
    STYLE_LIBRARY_KEY,
    STYLE_PREVIEW_KEY,
    STYLE_APP_BUTTON_SAMPLE_KEY,
    STYLE_ASSIGNMENTS_KEY,
    'start-menu-pinned-apps',
    'start-menu-xp-seen-apps',
    'taskbar-app-folders',
    'tray-overflow-visible-icons',
    'tray-overflow-extension-icons',
    'tray-overflow-icon-order',
    'system-menu-custom-items',
    'system-menu-control-state',
    'folder-menu-uri',
    'start-button-custom-icon',
    'notification-badge-hidden-apps',
    'panel-profile-transition',
    'active-panel-mode',
    'active-panel-axis',
    'active-dock-axis',
    'default-gnome-panel',
    'dock-mode',
    'windows-xp-theme-enabled',
    'windows-10-theme-enabled',
    'macos-dock-theme-enabled',
    'panel-position',
    'dock-position',
    'target-prefs-page',
    'start-menu-displaced-overlay-key',
    'spotlight-displaced-input-source-keys',
    'themed-values-migrated',
    'style-options-migrated',
    // Read only to move them into the Attention styles.
    ...Object.values(RETIRED_ATTENTION_SETTINGS),
    // Drop this retired option from older set snapshots as well.
    'app-folder-icon-depth',
    // Read only to reset them (styleOptionMigration.js).
    ...RETIRED_HIGHLIGHT_KEYS,
    // Read only to move them into the styles (legacyHighlightEffect.js).
    ...LEGACY_EFFECT_SETTING_KEYS,
    // Read only to move it into the styles (moveRetiredIconSize).
    RETIRED_ICON_SIZE_KEY,
]);
const UNCARRIED_PATTERN = /(-saved|-initialized|-mode-settings|-(horizontal|vertical|layout)-settings)$/;

// The options of the styles (styleOptions.js) are kept in the styles, not
// among the settings of a set.
const WINDOW_TWIN_PREFIX = 'default-panel-window-';

export function isCarriedKey(key) {
    const own = key.startsWith(WINDOW_TWIN_PREFIX) ? key.slice(WINDOW_TWIN_PREFIX.length) : key;
    return !UNCARRIED_KEYS.has(key) && !UNCARRIED_PATTERN.test(key) && !isOptionKey(own);
}

export function newStyle(name = '') {
    return {
        name,
        background: {
            source: COLOR_SOURCE.THEME,
            color: 'rgb(0,0,0)',
            transparency: 0,
            gradient: {
                enabled: false,
                source: COLOR_SOURCE.CUSTOM,
                color: 'rgb(255,255,255)',
                angle: DEFAULT_GRADIENT_ANGLE,
                midpoint: DEFAULT_GRADIENT_MIDPOINT,
            },
        },
        blur: {enabled: false, radius: 30, mode: 'static'},
        border: {
            source: COLOR_SOURCE.THEME,
            color: 'rgb(255,255,255)',
            width: 1,
            transparency: 0,
        },
        text: {source: COLOR_SOURCE.THEME, color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
        // Where the text sits in its element (textAlign.js); null keeps
        // the alignment of the element.
        textHalign: null,
        textValign: null,
        // The corner radius in pixels; null keeps the corners of the place.
        radius: null,
        // The padding of each side in pixels; null keeps the padding of the
        // place.
        padding: null,
        // The margins of each side in pixels; null keeps the margins of the
        // place.
        margin: null,
        // The size of the icons in pixels (styleIconSize.js); the default
        // keeps the size each icon has of its own.
        iconSize: DEFAULT_ICON_SIZE,
        // The options of the part (styleOptions.js), {key: value}. A
        // section switched off keeps its values in parkedOptions, which
        // nothing draws, for when it is switched on again; a style without
        // any has no parkedOptions.
        options: {},
        // The shadows of the style (see styleEffects.js), null for none.
        shadow: null,
        glow: null,
        iconShadow: null,
        textShadow: null,
        // The surface effect (highlightEffects/index.js) drawn under the
        // look, {id, options}, or null for none. Only the places of
        // surfaceEffectPlaces.js draw it.
        highlightEffect: null,
    };
}

// The fields a style of a state can take from the state it inherits from
// (styleInheritance.js), one per row of the editor; an option key is one
// too. A style lists those it takes in inherit, and holds the rest itself.
export const INHERIT_FIELDS = Object.freeze(['background', 'blur', 'border', 'text', 'font', 'textAlign',
    'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect']);
const FIELD_PROPERTIES = Object.freeze({textAlign: ['textHalign', 'textValign']});

// The value of an inherit field of a style: its properties, or an option.
export function inheritableValue(style, field) {
    if (isOptionKey(field))
        return style.options[field];
    const properties = FIELD_PROPERTIES[field];
    return properties ? Object.fromEntries(properties.map(name => [name, style[name]])) : style[field];
}

// Gives a style a copy of the value of an inherit field; an option left
// undefined is left out.
export function setInheritableValue(style, field, value) {
    const copy = value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    if (isOptionKey(field)) {
        if (copy === undefined)
            delete style.options[field];
        else
            style.options[field] = copy;
    } else if (FIELD_PROPERTIES[field]) {
        for (const name of FIELD_PROPERTIES[field])
            style[name] = copy[name];
    } else {
        style[field] = copy;
    }
}

// Whether a field of a style switches anything on. A colour, width or
// radius kept below a switch that is off is parked: it draws nothing.
export function fieldOn(style, field) {
    const value = inheritableValue(style, field);
    switch (field) {
    case 'background':
    case 'text':
        return value.source !== 'theme' || Boolean(value.transparency);
    case 'border':
        return value.source !== 'theme';
    case 'blur':
        return value.enabled;
    case 'font':
        return Boolean(value.family || value.size || value.weight || value.italic);
    case 'textAlign':
        return Boolean(value.textHalign || value.textValign);
    case 'iconSize':
        return value !== DEFAULT_ICON_SIZE;
    default:
        return value !== null && value !== undefined;
    }
}

// The inherit list of a raw style: known fields in a fixed order, then
// option keys.
function inheritList(raw) {
    const names = Array.isArray(raw) ? raw : [];
    return [...INHERIT_FIELDS.filter(field => names.includes(field)),
        ...[...new Set(names.filter(name => typeof name === 'string' && isOptionKey(name)))].sort()];
}

function color(value, fallback) {
    return typeof value === 'string' && parseColor(value) ? value : fallback;
}

function integer(value, lower, upper, fallback) {
    return Number.isInteger(value) ? Math.min(Math.max(value, lower), upper) : fallback;
}

function choice(value, choices, fallback) {
    return choices.includes(value) ? value : fallback;
}

function object(value) {
    return value && typeof value === 'object' ? value : {};
}

// The transparency of a color of FADED_COLOR_SOURCES, left out while there is
// none, so a style stored before it reads and compares as it did.
function colorTransparency(raw) {
    const value = integer(raw.colorTransparency, 0, 100, 0);
    return value ? {colorTransparency: value} : {};
}

// A copy holding only known fields with valid values.
export function normalizeStyle(raw) {
    raw = object(raw);
    const style = newStyle(typeof raw.name === 'string' ? raw.name.trim() : '');
    const background = object(raw.background);
    const gradient = object(background.gradient);
    const blur = object(raw.blur);
    const border = object(raw.border);
    const text = object(raw.text);
    const font = object(raw.font);
    const base = style;
    style.background = {
        source: choice(background.source, COLOR_SOURCES, base.background.source),
        color: color(background.color, base.background.color),
        ...colorTransparency(background),
        transparency: integer(background.transparency, 0, 100, 0),
        ...storedBlendMode(background),
        gradient: {
            enabled: gradient.enabled === true,
            source: choice(gradient.source, GRADIENT_SOURCES, COLOR_SOURCE.CUSTOM),
            color: color(gradient.color, base.background.gradient.color),
            ...colorTransparency(gradient),
            // Styles saved before the angle had a vertical or horizontal
            // direction.
            angle: Number.isFinite(gradient.angle)
                ? normalizeAngle(gradient.angle)
                : directionAngle(gradient.direction),
            midpoint: integer(gradient.midpoint, 1, 99, DEFAULT_GRADIENT_MIDPOINT),
        },
    };
    style.blur = {
        enabled: blur.enabled === true,
        radius: integer(blur.radius, 1, MAX_BLUR_RADIUS, 30),
        mode: choice(blur.mode, BLUR_MODES, 'static'),
    };
    style.border = {
        source: choice(border.source, COLOR_SOURCES, COLOR_SOURCE.THEME),
        color: color(border.color, base.border.color),
        ...colorTransparency(border),
        width: integer(border.width, 0, MAX_BORDER_WIDTH, 1),
        transparency: integer(border.transparency, 0, 100, 0),
    };
    style.text = {
        source: choice(text.source, COLOR_SOURCES, COLOR_SOURCE.THEME),
        color: color(text.color, base.text.color),
        ...colorTransparency(text),
        transparency: integer(text.transparency, 0, 100, 0),
    };
    style.radius = Number.isInteger(raw.radius) && raw.radius >= 0 && raw.radius <= MAX_CORNER_RADIUS
        ? raw.radius
        : null;
    for (const field of EFFECT_FIELDS)
        style[field] = normalizeEffect(raw[field]);
    const sides = (value, upper) => {
        const given = object(value);
        return value && ['top', 'right', 'bottom', 'left'].every(side => Number.isInteger(given[side]))
            ? Object.fromEntries(['top', 'right', 'bottom', 'left']
                .map(side => [side, integer(given[side], 0, upper, 0)]))
            : null;
    };
    style.padding = sides(raw.padding, MAX_PADDING);
    style.margin = sides(raw.margin, MAX_MARGIN);
    style.iconSize = integer(raw.iconSize, MIN_ICON_SIZE, MAX_ICON_SIZE, DEFAULT_ICON_SIZE);
    style.options = normalizeOptions(raw.options);
    const parked = normalizeOptions(raw.parkedOptions);
    for (const key of Object.keys(style.options))
        delete parked[key];
    if (Object.keys(parked).length)
        style.parkedOptions = parked;
    // Only an Open style of before keeps it (keepOpenLook).
    if (raw.startOnly === true)
        style.startOnly = true;
    style.font = {
        family: typeof font.family === 'string' && font.family.trim() ? font.family.trim() : null,
        size: typeof font.size === 'number' && font.size >= MIN_FONT_SIZE && font.size <= MAX_FONT_SIZE ? font.size : null,
        weight: FONT_WEIGHTS.includes(font.weight) ? font.weight : null,
        italic: font.italic === true,
    };
    style.textHalign = choice(raw.textHalign, TEXT_HALIGNS, null);
    style.textValign = choice(raw.textValign, TEXT_VALIGNS, null);
    style.highlightEffect = normalizeHighlightEffect(raw.highlightEffect);
    // An inherited field keeps the default value; the state it inherits
    // from gives it.
    const inherit = inheritList(raw.inherit);
    const blank = newStyle('');
    for (const field of inherit)
        setInheritableValue(style, field, inheritableValue(blank, field));
    if (inherit.length)
        style.inherit = inherit;
    return style;
}

// The folder icon draws its stock tile without a style (styleKeyDefaults.js
// app-folder-icon-*: white at 88 % transparency, a white border at 82 % and
// 1 px), and nothing for a Background or Border left off. A style of it
// that an edit makes starts with that tile switched on, so that changing
// only its options keeps the tile and the editor shows what is drawn (fix
// list F8). The built-in sets store theirs switched off: no tile.
const FOLDER_ICON_STYLE_ID = 'appButtons-folderIcons-normal';

export function newEditedStyle(styleId) {
    const style = newStateStyle(styleId);
    if (styleId === FOLDER_ICON_STYLE_ID) {
        Object.assign(style.background, {source: COLOR_SOURCE.CUSTOM, color: 'rgb(255,255,255)', transparency: 88});
        Object.assign(style.border, {source: COLOR_SOURCE.CUSTOM, color: 'rgb(255,255,255)', transparency: 82, width: 1});
    }
    return style;
}

// A new style of a state: one that inherits every field when the state
// inherits from another.
export function newStateStyle(styleId) {
    const style = newStyle('');
    if (parentStyleId(styleId))
        style.inherit = [...INHERIT_FIELDS];
    return style;
}

function newId() {
    return `${Date.now().toString(36)}${Math.floor(Math.random() * 0x10000).toString(36)}`;
}

export function isBuiltinRef(ref) {
    return typeof ref === 'string' && ref.startsWith(BUILTIN);
}

export function builtinSetRef(id) {
    return `${BUILTIN}${id}`;
}

function userSetRef(id) {
    return `${USER}${id}`;
}

function refId(ref) {
    return ref.slice(ref.indexOf(':') + 1);
}

export function styleRef(setRef, styleId) {
    return `${setRef}/${styleId}`;
}

// The set and style a style reference names.
export function splitStyleRef(ref) {
    if (typeof ref !== 'string')
        return null;

    const slash = ref.lastIndexOf('/');
    if (slash <= 0)
        return null;

    return {setRef: ref.slice(0, slash), styleId: ref.slice(slash + 1)};
}

// Settings are kept as printed GVariants, so a set holds values of any type.
function normalizeSettings(raw, {keepOptions = false} = {}) {
    const settings = {};
    for (const [key, value] of Object.entries(object(raw))) {
        if (typeof value === 'string' && (isCarriedKey(key) || (keepOptions && isOptionKey(key))))
            settings[key] = value;
    }
    return settings;
}

// A set that kept options among its settings (built-in sets, and sets
// saved before the options moved into the styles) has them in the styles
// of their parts, where a style does not set them itself.
function withSettingOptions(set, rawSettings) {
    const styles = {...set.styles};
    for (const [key, text] of Object.entries(object(rawSettings))) {
        const id = typeof text === 'string' ? optionStyleId(key) : null;
        if (!id)
            continue;
        let value;
        try {
            value = GLib.Variant.parse(null, text, null, null).deepUnpack();
        } catch {
            continue;
        }
        if (validOptionValue(key, value))
            giveOption(styles, key, value);
    }
    return {...set, styles};
}

// Gives the style that holds an option (optionStyleId) the value, unless
// that style sets the option itself. Only the map of styles changes: the
// style takes a copy.
export function giveOption(styles, key, value) {
    const id = optionStyleId(key);
    const style = styles[id] ?? newStyle('');
    if (!(key in style.options))
        styles[id] = {...style, options: {...style.options, [key]: value}};
}

// A set as a group set (see styleGroups.js); with groups false, as it was
// stored.
// The styles of groups and states that are gone. Their options move to the
// styles that hold them now, the rest is dropped. The Open state of the other
// buttons could never draw (styleGroupData.js:scopeHighlightStates); older
// copies of Original Dark and Light still hold it.
const RETIRED_STYLE_IDS = Object.freeze(['menus-popups-normal', 'otherButtons-buttons-open']);

function retireStyles(styles) {
    for (const id of RETIRED_STYLE_IDS.filter(retired => retired in styles)) {
        for (const [key, value] of Object.entries(styles[id].options)) {
            if (optionStyleId(key))
                giveOption(styles, key, value);
        }
        delete styles[id];
    }
}

// The Show desktop button was a group of its own, whose background drew
// the line beside it. It is a part of the other buttons now, and the line
// is its border.
function moveShowDesktopStyle(styles) {
    const old = styles['showDesktop-line-normal'];
    if (!old)
        return;
    delete styles['showDesktop-line-normal'];
    if (styles['otherButtons-showDesktop-normal'])
        return;
    const {source, color, transparency} = old.background;
    styles['otherButtons-showDesktop-normal'] = {
        ...old,
        background: newStyle('').background,
        border: {...old.border, source, color, transparency, width: 1},
    };
}

// The Progress part filled its bars with the color of its background (Icon
// Dominant: that of the running indicators) and drew no other look than
// effects. The fill color is an option now (styleOptionPages/appButtons.js):
// the background becomes the options the style lacks, and the look goes. An
// Accent color takes the default accent, as no desktop is known here.
const PROGRESS_STYLE_ID = 'appButtons-progress-normal';

function moveProgressLook(styles) {
    const style = styles[PROGRESS_STYLE_ID];
    if (!style)
        return;
    const {source, color, transparency} = style.background;
    styles[PROGRESS_STYLE_ID] = {...newStyle(style.name), options: style.options};
    if (source === COLOR_SOURCE.THEME)
        return;
    giveOption(styles, 'progress-bar-follow-indicator-colors', source === COLOR_SOURCE.DOMINANT);
    if (source !== COLOR_SOURCE.DOMINANT) {
        giveOption(styles, 'progress-bar-color',
            withTransparency(source === COLOR_SOURCE.ACCENT ? accentColor('blue') : color, transparency));
    }
}

// The parts of a set as they are now. A set read with an older revision
// gives each part split off another since (styleGroupData.js:SPLIT_PARTS) a
// copy of the styles of that part, so it draws as before; the set then
// keeps the revision, and a style later cleared from the new part stays
// cleared.
// Until this revision Window touching had a switch of its own.
const TOUCHING_SWITCH_REVISION = 5;
const WINDOW_POPUP_PARITY_REVISION = 6;
// Until this revision a window miniature had margins as well as padding.
const MINIATURE_MARGIN_REVISION = 7;
// Revision 4 gave the new Alt-Tab title states a copy of the Normal look,
// which they now inherit (styleInheritance.js).
// Until this revision the Hover and Focus Effect was a value of the taskbar
// and one of the dock (legacyHighlightEffect.js), not a field of the styles.
const SURFACE_EFFECT_REVISION = 9;
// Until this revision the hovered or selected window card drew no text of
// its style (elementStylePlaces.js:CARD_HOVER_PLACES), so a hover card
// style could not hold its text, font and alignment on purpose.
const CARD_HOVER_TEXT_REVISION = 10;
const CARD_HOVER_STYLES = Object.freeze(['altTab-cards-hover', 'windowPopups-cards-hover']);
const CARD_HOVER_TEXT_FIELDS = Object.freeze(['text', 'font', 'textAlign']);

// The value of a key of before in a raw set: an option of one of its
// styles, or a setting it carried.
function legacySetValue(raw, key) {
    for (const style of Object.values(object(raw.styles))) {
        const options = object(object(style).options);
        if (key in options)
            return options[key];
    }
    const text = object(raw.settings)[key];
    if (typeof text !== 'string')
        return undefined;
    try {
        return GLib.Variant.parse(null, text, null, null).deepUnpack();
    } catch {
        return undefined;
    }
}

// Gives the states that drew the Hover and Focus Effect of before
// (legacyHighlightEffect.js) that effect, where a state does not have one
// of its own: a state without a style gets one that inherits every other
// field, so its look stays.
export function giveStatesEffect(styles, effect, ids = LEGACY_EFFECT_STATES) {
    for (const id of ids) {
        const style = styles[id] ?? newStateStyle(id);
        const inherits = style.inherit?.includes('highlightEffect') ?? false;
        if (style.highlightEffect && !inherits)
            continue;
        const inherit = (style.inherit ?? []).filter(field => field !== 'highlightEffect');
        const changed = {...style, highlightEffect: {id: effect.id, options: {...effect.options}}};
        if (inherit.length)
            changed.inherit = inherit;
        else
            delete changed.inherit;
        styles[id] = changed;
    }
}

// A style stored before the surface effect that inherited every field
// inherits the effect too, so it stays empty; the effect of before goes to
// the states that drew it.
function moveLegacyEffect(raw, styles) {
    const older = INHERIT_FIELDS.filter(field => field !== 'highlightEffect');
    // (inheritIconSize has given such a style the icon size.)
    for (const style of Object.values(styles)) {
        if (style.inherit && older.every(field => style.inherit.includes(field)) &&
            !style.inherit.includes('highlightEffect'))
            style.inherit = [...style.inherit, 'highlightEffect'];
    }
    const effect = legacyHighlightEffect(key => legacySetValue(raw, key));
    if (effect)
        giveStatesEffect(styles, effect);
}

// The fields of the look, which a style of only options leaves to the theme.
const LOOK_FIELDS = Object.freeze(['background', 'border', 'text', 'font', 'textAlign', 'blur', 'radius', 'padding',
    'margin', 'shadow', 'glow', 'iconShadow', 'textShadow']);

// The Background and Border of a new style: one that holds anything else
// there, a colour parked below a switch that is off included, keeps its
// state styled, and draws nothing there.
const FRESH_STYLE = newStyle('');
const KEPT_FIELDS = Object.freeze(['background', 'border']);

// A style is untouched when it switches nothing on and its Background and
// Border hold what those of a new style hold, inheriting from no state
// that is styled (fix list F3, narrowed by the coordinator 2026-12-24
// after the user rule of 2026-12-21: "if background is turned off then it
// should be transparent"). Every field of its look is then the theme's,
// as if the state had no style; a Text, Font, Blur or other value parked
// below its switch does not make it styled. Its options still count.
function untouched(style) {
    if (INHERIT_FIELDS.some(field => fieldOn(style, field)))
        return style;
    if (KEPT_FIELDS.some(field => !sameValue(inheritableValue(style, field), inheritableValue(FRESH_STYLE, field))))
        return style;
    return {...style, [UNSTYLED]: new Set([...LOOK_FIELDS, 'iconSize']), [UNTOUCHED]: true};
}

// The style a state of a set draws, from the normalized styles of the set:
// its own fields over the style of the state it inherits from, whose root
// takes the fields of a new style. A state without a style draws that of
// the nearest state it inherits from; null where none has one.
export function effectiveStyle(styles, styleId) {
    const own = styles[styleId] ?? null;
    if (own && !own.inherit)
        return untouched(own);
    const parentId = parentStyleId(styleId);
    const parent = parentId ? effectiveStyle(styles, parentId) : null;
    if (!own)
        return parent;
    const style = {...own, options: {...own.options}};
    delete style.inherit;
    const base = parent ?? newStyle('');
    for (const field of own.inherit)
        setInheritableValue(style, field, inheritableValue(base, field));
    // A parent whose style only holds options leaves its look untouched.
    const keepsLook = parent && isOptionsOnlyStyle(parent);
    const unstyled = own.inherit.filter(field => !parent || unstyledFields(parent).has(field) ||
        (keepsLook && LOOK_FIELDS.includes(field)));
    if (unstyled.length)
        style[UNSTYLED] = new Set(unstyled);
    return parent && !isUntouchedStyle(parent) ? style : untouched(style);
}

// Until this revision the Open state of the application buttons drew only
// the Background and Border of the Start button, and the editor showed only
// those; an open folder drew Hover or, focused, Focused hover.
const OPEN_STATE_REVISION = 13;
const OPEN_STATE_FIELDS = Object.freeze(['background', 'border']);

// What the Open style of a set gave the highlight of the Start button: its
// 'own' Background, none ('empty'), or without one the look of 'hover' or of
// the 'theme' (stylePlaces.js:drawnPlaceStyle).
function openLook(styles) {
    const style = effectiveStyle(styles, OPEN_STYLE_ID);
    if (style.background.source !== COLOR_SOURCE.THEME)
        return 'own';
    if (isOptionsOnlyStyle(style))
        return 'hover';
    return unstyledFields(style).has('background') ? 'theme' : 'empty';
}

// Keeps what an Open style of before drew: its other fields, which never
// showed, follow Hover, and with startOnly the style stays on the highlight
// of the Start button (groupElements), so folders keep their look. The
// first edit of the state takes startOnly away (editedStyle), and the style
// then draws in full on the Start button and on open folders.
function keepOpenLook(styles) {
    const style = styles[OPEN_STYLE_ID];
    if (!style)
        return;
    const before = openLook(styles);
    const kept = normalizeStyle({
        name: style.name,
        background: style.background,
        border: style.border,
        inherit: INHERIT_FIELDS.filter(field => !OPEN_STATE_FIELDS.includes(field) || style.inherit?.includes(field)),
    });
    styles[OPEN_STYLE_ID] = kept;
    // The fields that never showed still told a style that draws nothing
    // from one that leaves the button the look of Hover.
    if (before === 'empty' && openLook(styles) !== 'empty') {
        Object.assign(kept.background, {source: COLOR_SOURCE.CUSTOM, transparency: 100});
        kept.inherit = kept.inherit.filter(field => field !== 'background');
    }
    if (before === 'hover' || drawsNothing(kept))
        delete styles[OPEN_STYLE_ID];
    else
        kept.startOnly = true;
}

// The same for the stored changes of a built-in set.
function keepOpenChanges(styles) {
    const changes = styles[OPEN_STYLE_ID];
    if (!changes)
        return;
    const own = Object.fromEntries(Object.entries(object(changes.own))
        .filter(([unit]) => unit === 'name' || OPEN_STATE_FIELDS.includes(unit)));
    const inherit = (Array.isArray(changes.inherit) ? changes.inherit : [])
        .filter(unit => OPEN_STATE_FIELDS.includes(unit));
    if (OPEN_STATE_FIELDS.some(field => field in own))
        own[START_ONLY_UNIT] = true;
    styles[OPEN_STYLE_ID] = {own, inherit};
}

// A style of the editor as it is stored. An edit of an Open style of before
// takes its startOnly away; a style left as it was stored, or put back to
// the one the set ships, keeps what that one has.
export function editedStyle(style, stored, original) {
    const {startOnly: _startOnly, ...edited} = normalizeStyle(style);
    const same = [original, stored].filter(Boolean).map(normalizeStyle)
        .find(({startOnly: _kept, ...other}) => sameValue({...other, name: ''}, {...edited, name: ''}));
    return same?.startOnly ? {...edited, startOnly: true} : edited;
}

// Values the user gave Dark Acrylic, which shipped as the set for a day before
// the user replaced them (decisions of 2026-12-28): two borders by the white
// hairline of the whole set, and the grain of a preview that asks for
// attention by none. Changes stored before the revision hold them as the
// user's own; they follow the set now (withoutReplacedValues). Chosen again
// later, they stay.
const ONE_BORDER_REVISION = 11;
const NO_GRAIN_REVISION = 12;
// One black shadow in both Acrylic sets (decision of 2026-12-29), in place of
// the navy ones the user had set shortly before in Light Acrylic.
const ONE_SHADOW_REVISION = 13;
// Full color in every Acrylic of the built-in sets, the focused app button
// included, which the user had set to gray (decision of 2026-12-30).
const FULL_COLOR_REVISION = 17;
// A stronger border of the app button asking for attention in Dark Acrylic
// (user, 2026-12-30).
const ATTENTION_BORDER_REVISION = 18;
const navyShadow = spread =>
    ({shadow: {color: 'rgb(38,58,104)', transparency: 75, size: 0, spread, offset: 0, angle: 180}});
const dominantBorder = transparency => ({border: {source: 'dominant', color: 'rgb(255,255,255)', width: 1, transparency}});
const REPLACED_VALUES = {
    darkAcrylic: [
        {revision: ONE_BORDER_REVISION, styleId: 'appPopups-items-active', values: dominantBorder(80)},
        {revision: ONE_BORDER_REVISION, styleId: 'altTab-miniatures-normal', values: dominantBorder(50)},
        {revision: NO_GRAIN_REVISION, styleId: 'windowPopups-cards-attention',
            // As stored then: compared before anything reads it.
            values: {highlightEffect: {id: 'acrylic', options: {blurStrength: 60, luminosity: 60, grain: 30}}}},
        // Stored so too, when 100 % was gray.
        {revision: FULL_COLOR_REVISION, styleId: 'appButtons-buttons-active',
            values: {highlightEffect: {id: 'acrylic', options: {blurStrength: 100, luminosity: 100, grain: 0}}}},
        {revision: ATTENTION_BORDER_REVISION, styleId: 'appButtons-buttons-attention',
            values: {border: {source: 'dominant', color: 'rgb(255,255,255)', width: 1, colorTransparency: 83, transparency: 0}}},
    ],
    lightAcrylic: [
        {revision: ONE_SHADOW_REVISION, styleId: 'appButtons-buttons-hover', values: navyShadow(4)},
        {revision: ONE_SHADOW_REVISION, styleId: 'otherButtons-buttons-hover', values: navyShadow(4)},
        {revision: ONE_SHADOW_REVISION, styleId: 'trayPopups-popups-normal', values: navyShadow(8)},
    ],
};

// Sets of before this revision had the Transparency of a Background over a
// surface effect or a blur moved into its colors (fadeOnlyColors), which
// draws the same. (14 was never used.)
export const WHOLE_BACKGROUND_REVISION = 15;
const BADGE_STYLE = 'appButtons-badges-normal';
// Until this revision a progress fill in the color of the running indicators
// ignored the Color transparency an earlier choice of Icon Dominant left.
const INDICATOR_FILL_REVISION = 16;

export const SET_PARTS_REVISION = Math.max(WINDOW_POPUP_PARITY_REVISION, MINIATURE_MARGIN_REVISION, SURFACE_EFFECT_REVISION,
    CARD_HOVER_TEXT_REVISION, ONE_BORDER_REVISION, NO_GRAIN_REVISION, OPEN_STATE_REVISION, ONE_SHADOW_REVISION,
    WHOLE_BACKGROUND_REVISION, INDICATOR_FILL_REVISION, FULL_COLOR_REVISION, ATTENTION_BORDER_REVISION,
    ...SPLIT_PARTS.map(split => split.revision));

// The style of a set a state takes a field from: its own, or that of the
// nearest state it inherits from; null where none has the field.
function fieldOwner(styles, styleId, field) {
    for (let id = styleId; id; id = parentStyleId(id)) {
        if (styles[id] && !styles[id].inherit?.includes(field))
            return id;
    }
    return null;
}

// A Background whose Transparency goes into its colors, which draws the same
// color: into the alpha of the colors, and into the colorTransparency of
// those without a dialog. The colors parked behind another source or a
// gradient that is off take it too, so choosing them later shows what it
// did before; a second color never chosen stays that of a new style.
export function withColorsFaded(background) {
    const {transparency} = background;
    if (background.source === COLOR_SOURCE.THEME || !transparency)
        return background;
    const faded = end => ({
        ...end,
        color: withDrawnTransparency(end.color, transparency),
        ...FADED_COLOR_SOURCES.includes(end.source) ? {colorTransparency: transparency} : {},
    });
    const {gradient} = background;
    const fresh = newStyle('').background.gradient;
    const untouched = !gradient.enabled && gradient.source === fresh.source && gradient.color === fresh.color;
    return {...faded(background), transparency: 0, gradient: untouched ? gradient : faded(gradient)};
}

// The styles whose Background is drawn over a surface effect or a blur, by
// their own state or by one that inherits it.
export function layeredBackgrounds(styles) {
    const owners = new Set();
    for (const id of Object.keys(styles)) {
        const blurred = styles[fieldOwner(styles, id, 'blur')]?.blur?.enabled;
        const effect = styles[fieldOwner(styles, id, 'highlightEffect')]?.highlightEffect;
        if (blurred || effect)
            owners.add(fieldOwner(styles, id, 'background'));
    }
    owners.delete(null);
    return owners;
}

// Moves the Transparency of the layered Backgrounds of styles stored before
// WHOLE_BACKGROUND_REVISION into their colors, but of those of except.
// Without an effect or a blur the value stays. A Background that is off
// draws nothing and keeps its value too.
export function fadeOnlyColors(styles, except = new Set()) {
    for (const id of layeredBackgrounds(styles)) {
        if (!except.has(id))
            styles[id] = {...styles[id], background: withColorsFaded(styles[id].background)};
    }
}

// Before WHOLE_BACKGROUND_REVISION a bar that follows the windows touching it
// drew no border while its Normal Background was fully transparent or off. Its
// border shows there now, so one that did not is switched off, its color parked,
// and Window touching keeps its own.
function hideUntouchedBorders(styles) {
    for (const [bar, place] of [['taskbar-bar', 'taskbar'], ['dock-bar', 'dock']]) {
        const [normalId, touchedId] = [`${bar}-normal`, `${bar}-touched`];
        const [normal, touched] = [styles[normalId], styles[touchedId]];
        const clear = () => drawnPlaceStyle(place, effectiveStyle(styles, normalId)).background.transparency === 100;
        if (!normal || !touched || normal.border.source === COLOR_SOURCE.THEME || !clear() ||
            isUntouchedStyle(effectiveStyle(styles, touchedId)))
            continue;
        if (touched.inherit?.includes('border')) {
            const own = {...touched, border: {...normal.border}, inherit: touched.inherit.filter(field => field !== 'border')};
            if (!own.inherit.length)
                delete own.inherit;
            styles[touchedId] = own;
        }
        styles[normalId] = {...normal, border: {...normal.border, source: COLOR_SOURCE.THEME}};
        // A style with nothing else left would take the look of the theme.
        if (!clear())
            styles[normalId] = {...normal, border: {...normal.border, source: COLOR_SOURCE.NONE}};
    }
}

// Before WHOLE_BACKGROUND_REVISION a badge drew its blur only with a
// Transparency, not for a color with an alpha of its own.
function dropHiddenBadgeBlur(styles) {
    const badge = styles[BADGE_STYLE];
    if (badge?.blur?.enabled && !badge.background.transparency)
        styles[BADGE_STYLE] = {...badge, blur: {...badge.blur, enabled: false}};
}

// Before WHOLE_BACKGROUND_REVISION a text and a running indicator in the color
// of the icon ignored their Transparency. They take it now, so a stored one
// goes; the states that inherit the color follow.
function dropIgnoredTransparency(styles) {
    for (const [id, style] of Object.entries(styles)) {
        const fields = id.startsWith('appButtons-indicators-') ? ['text', 'background'] : ['text'];
        for (const field of fields) {
            if (style[field]?.source === COLOR_SOURCE.DOMINANT && style[field].transparency)
                styles[id] = {...styles[id], [field]: {...style[field], transparency: 0}};
        }
    }
}

// A Color transparency the progress fill ignored goes.
function dropIgnoredFillTransparency(styles) {
    const options = styles[PROGRESS_STYLE_ID]?.options;
    if (options?.['progress-bar-fill-color-transparency'] && !options['progress-bar-fill-icon-color']) {
        styles[PROGRESS_STYLE_ID] = {...styles[PROGRESS_STYLE_ID],
            options: {...options, 'progress-bar-fill-color-transparency': 0}};
    }
}

// Brings the styles of a set stored before WHOLE_BACKGROUND_REVISION to what
// they mean now, drawn the same, but the Backgrounds of the styles of except.
export function takeWholeBackgrounds(styles, except) {
    dropIgnoredTransparency(styles);
    hideUntouchedBorders(styles);
    dropHiddenBadgeBlur(styles);
    fadeOnlyColors(styles, except);
}

// A hover card style stored before its text was drawn inherits the text,
// font and alignment it leaves empty, so the hovered card follows Normal.
function inheritCardHoverText(styles) {
    const fresh = newStyle('');
    for (const id of CARD_HOVER_STYLES) {
        const style = styles[id];
        const empty = CARD_HOVER_TEXT_FIELDS.filter(field => style && !style.inherit?.includes(field) &&
            sameValue(inheritableValue(style, field), inheritableValue(fresh, field)));
        if (empty.length)
            style.inherit = inheritList([...style.inherit ?? [], ...empty]);
    }
}

// The window miniature has no margins any more: the margin of each state
// (its own, or the one it inherited) goes into its padding, side by side,
// so the window keeps its place. A state that inherits both from Normal
// keeps inheriting the new Normal padding.
const SIDES = ['top', 'right', 'bottom', 'left'];

function moveMiniatureMargins(styles) {
    for (const group of ['windowPopups', 'altTab']) {
        const prefix = `${group}-miniatures-`;
        const ids = Object.keys(styles).filter(id => id.startsWith(prefix));
        const normalId = `${prefix}normal`;
        const inherits = (id, field) => id !== normalId && Boolean(styles[id].inherit?.includes(field));
        const before = Object.fromEntries(ids.map(id => [id, {
            margin: styles[id].margin, padding: styles[id].padding,
        }]));
        const normal = before[normalId] ?? {margin: null, padding: null};
        const margin = id => inherits(id, 'margin') ? normal.margin : before[id].margin;
        for (const id of ids) {
            const style = styles[id];
            const added = margin(id);
            const sameAsNormal = JSON.stringify(added) === JSON.stringify(normal.margin);
            if (inherits(id, 'padding') && sameAsNormal) {
                // Normal's new padding already holds this margin.
            } else if (added) {
                const padding = inherits(id, 'padding') ? normal.padding : before[id].padding;
                style.padding = Object.fromEntries(SIDES.map(side =>
                    [side, Math.min((padding?.[side] ?? 0) + added[side], MAX_PADDING)]));
                if (style.inherit)
                    style.inherit = style.inherit.filter(field => field !== 'padding');
            }
            style.margin = null;
            if (style.inherit)
                style.inherit = style.inherit.filter(field => field !== 'margin');
            if (style.inherit && !style.inherit.length)
                delete style.inherit;
        }
    }
}

// A bar now follows the windows that touch it whenever its Window touching
// state has a style. A set that kept the retired switch off drew none, so it
// drops that style; an old dock copy of the taskbar style never had the
// dock's switch on.
const TOUCHING_SWITCHES = Object.freeze([
    {id: 'taskbar-bar-touched', place: 'taskbarTouched', key: 'transparency-on-unmaximized'},
    {id: 'dock-bar-touched', place: 'dockTouched', key: 'dock-transparency-on-unmaximized'},
]);

function retireTouchingSwitch(raw, styles, elements) {
    const rawStyles = object(raw.styles);
    const stored = key => {
        try {
            return GLib.Variant.parse(null, object(raw.settings)[key], null, null).deepUnpack();
        } catch {
            return false;
        }
    };
    for (const {id, place, key} of TOUCHING_SWITCHES) {
        // Before the dock split the taskbar bar styles held the dock's keys.
        const option = [rawStyles[id], rawStyles[elements[place]], rawStyles['taskbar-bar-touched']]
            .map(style => object(object(style).options)[key]).find(value => value !== undefined);
        if ((option ?? stored(key)) === true)
            continue;
        delete styles[id];
        delete elements[place];
    }
}

function splitParts(styles, revision) {
    for (const {from, to, keys = {}} of SPLIT_PARTS.filter(split => split.revision > revision)) {
        for (const id of Object.keys(styles).filter(styleId => styleId.startsWith(`${from}-`))) {
            const target = `${to}${id.slice(from.length)}`;
            if (target in styles)
                continue;
            const copy = normalizeStyle(JSON.parse(JSON.stringify(styles[id])));
            for (const [key, moved] of Object.entries(keys)) {
                if (key in copy.options && !(moved in copy.options))
                    copy.options[moved] = copy.options[key];
            }
            styles[target] = copy;
        }
    }
}

const ALT_TAB_CARD_STATES = Object.freeze(['normal', 'hover', 'pressed', 'attention']);

function isBlankStyle(style) {
    return JSON.stringify({...style, name: ''}) === JSON.stringify(newStyle(''));
}

// The text look of a style: its text colour and transparency, its font and
// its text shadow.
const TEXT_LOOK = Object.freeze({
    text: style => style.text.source !== COLOR_SOURCE.THEME || style.text.transparency !== 0,
    font: style => Boolean(style.font.family || style.font.size || style.font.weight || style.font.italic),
    textShadow: style => Boolean(style.textShadow),
});

// The styles a title took a text field from in a state of its card, first
// first. The highlighted card (hover) drew no text of its own. A text
// shadow came from the title, else the card, else the switcher.
function textSources(field, state, {title, titled, card, popup}) {
    const own = state !== 'hover' ? card : null;
    return field === 'textShadow' ? [title, own, popup] : [titled ? title : null, titled ? null : own, popup];
}

// The Alt-Tab switcher and its cards gave their text to the window titles.
// Each title state takes the text its title showed before in that state of
// the card; the switcher and the cards then keep none. Before, a title
// showed its own text colour and font; a title with no look of its own
// those of the card state; else those of the switcher.
function moveAltTabText(styles) {
    const popup = styles['altTab-popups-normal'];
    const card = state => styles[`altTab-cards-${state}`];
    const hover = card('hover');
    const holders = [popup, ...ALT_TAB_CARD_STATES.map(card)].filter(Boolean);
    if (!holders.some(style => Object.values(TEXT_LOOK).some(has => has(style))))
        return;

    const title = styles['altTab-titles-normal'];
    const titled = title && !isBlankStyle(title) && !isShapeOnlyStyle(title);
    for (const state of ALT_TAB_CARD_STATES) {
        for (const [field, has] of Object.entries(TEXT_LOOK)) {
            const shown = textSources(field, state, {title, titled, card: card(state), popup})
                .find(style => style && has(style));
            const id = `altTab-titles-${state}`;
            if (!shown || (styles[id] && has(styles[id])))
                continue;
            // A new title state inherits the rest of its look.
            styles[id] ??= newStateStyle(id);
            styles[id][field] = JSON.parse(JSON.stringify(shown[field]));
            if (styles[id].inherit) {
                styles[id].inherit = styles[id].inherit.filter(name => name !== field);
                if (!styles[id].inherit.length)
                    delete styles[id].inherit;
            }
        }
    }
    for (const style of holders) {
        style.text = newStyle('').text;
        style.font = newStyle('').font;
        if (style !== hover)
            style.textShadow = null;
    }
}

// A style that took another id: it moves there unless a style has that id
// already, and the places that used it use the new id.
function renameStyle(styles, elements, from, to) {
    if (!(to in styles))
        styles[to] = styles[from];
    delete styles[from];
    for (const [elementId, styleId] of Object.entries(elements)) {
        if (styleId === from)
            elements[elementId] = to;
    }
}

// Styles of parts that moved to another group take the new id.
function renameParts(styles, elements) {
    for (const [from, to] of RENAMED_PARTS) {
        for (const id of Object.keys(styles).filter(styleId => styleId.startsWith(`${from}-`)))
            renameStyle(styles, elements, id, `${to}${id.slice(from.length)}`);
    }
}

// The Attention of the application buttons was a part of its own; it is a
// state of the Buttons part now.
const OLD_ATTENTION_STYLE = 'appButtons-attention-normal';
const ATTENTION_STYLE = 'appButtons-buttons-attention';

function moveAttentionStyle(styles, elements) {
    if (OLD_ATTENTION_STYLE in styles)
        renameStyle(styles, elements, OLD_ATTENTION_STYLE, ATTENTION_STYLE);
}

// The Attention styles of the icons, with their option keys.
const ICON_ATTENTION_STYLES = Object.freeze({
    [ATTENTION_STYLE]: ATTENTION_PLACE_KEYS.attention,
    'appPopups-items-attention': ATTENTION_PLACE_KEYS.folderItemAttention,
});
// The animation an icon plays when its style picks none.
const DEFAULT_ICON_ANIMATION = RETIRED_ANIMATION_MOTIONS.bounce;

// The retired Mark the Icon switch, its extra effect and the animation of
// every icon (windowAttentionSettings.js:RETIRED_ATTENTION_SETTINGS), given
// by value(key), move into the Attention styles of the icons: a mark that
// was off draws nothing, the border effect is the spark, the glow a glow
// effect of the style, and the animation that of the style. The line effect
// has no counterpart and is dropped. Folder items without an Attention style
// of their own draw and play that of the application buttons, so they get
// none here.
export function migrateAttentionValues(styles, value) {
    const enabled = value(RETIRED_ATTENTION_SETTINGS.highlightEnabled);
    const effect = value(RETIRED_ATTENTION_SETTINGS.highlightEffect);
    const animation = RETIRED_ANIMATION_MOTIONS[value(RETIRED_ATTENTION_SETTINGS.animation)];
    const none = {source: COLOR_SOURCE.CUSTOM, color: 'rgb(0,0,0)', transparency: 100};
    for (const [id, keys] of Object.entries(ICON_ATTENTION_STYLES)) {
        const options = {};
        if (animation && animation !== DEFAULT_ICON_ANIMATION)
            options[keys.animation] = animation;
        if (enabled !== false && effect === 'border')
            options[keys.spark] = true;
        const glow = enabled !== false && effect === 'glow';
        if ((!Object.keys(options).length && !glow && enabled !== false) ||
            (id !== ATTENTION_STYLE && !(id in styles)))
            continue;
        let style = styles[id] ?? newStyle('');
        if (enabled === false)
            style = {...normalizeStyle({background: none, border: none}), options: style.options};
        if (glow && !style.glow) {
            // It had the color of the border, else of the running indicator.
            const color = style.border.source === COLOR_SOURCE.CUSTOM ? style.border.color : 'rgb(255,255,255)';
            style = {...style, glow: normalizeEffect({color, transparency: 40, size: 1, spread: 12})};
        }
        styles[id] = {...style, options: {...options, ...style.options}};
    }
}

// A retired Attention setting kept in a style's options or among the
// settings of a set.
function retiredAttentionValue(raw, key) {
    for (const style of Object.values(object(raw.styles))) {
        const value = object(object(style).options)[key];
        if (value !== undefined)
            return value;
    }
    const text = object(raw.settings)[key];
    if (typeof text !== 'string')
        return undefined;
    try {
        return GLib.Variant.parse(null, text, null, null).deepUnpack();
    } catch {
        return undefined;
    }
}

// The folder popup had a switch that hid the highlight of its items. A
// set that turned it off draws the items' hover, pressed and focused states
// with no colour instead, unless it styles them itself.
export function hideFolderHighlights(styles) {
    const none = {source: COLOR_SOURCE.CUSTOM, color: 'rgb(0,0,0)', transparency: 100};
    for (const state of ['hover', 'pressed', 'active']) {
        const id = `appPopups-items-${state}`;
        if (!(id in styles))
            styles[id] = normalizeStyle({background: none, border: none});
    }
}

function retiredHighlightOff(raw) {
    return Object.values(object(raw.styles)).some(style =>
        object(object(style).options)[FOLDER_HIGHLIGHT_KEY] === false) ||
        object(raw.settings)[FOLDER_HIGHLIGHT_KEY] === 'false';
}

// An option kept by a style that no longer holds it (its row moved to
// another part or state) moves to the style that does.
function relocateOptions(styles) {
    for (const id of Object.keys(styles)) {
        for (const [key, value] of Object.entries(styles[id].options)) {
            const owner = optionStyleId(key);
            if (!owner || owner === id)
                continue;
            giveOption(styles, key, value);
            delete styles[id].options[key];
        }
    }
}

// The icon size was one setting of the other buttons (RETIRED_ICON_SIZE_KEY,
// 0 for the theme's size); it is the size of their Normal state now. Their
// other states stored before the field inherit it, so they keep drawing the
// Normal size, and so does any style stored inheriting every field there was,
// so it stays empty (isEmptyStyle).
const FIELDS_BEFORE_ICON_SIZE = INHERIT_FIELDS.filter(field => !['iconSize', 'highlightEffect'].includes(field));

function inheritIconSize(id, rawStyle, style) {
    if ('iconSize' in rawStyle)
        return;
    if (ICON_SIZE_STATE_STYLES.includes(id) && !style.inherit)
        style.inherit = ['iconSize'];
    else if (ICON_SIZE_STATE_STYLES.includes(id) || FIELDS_BEFORE_ICON_SIZE.every(field => style.inherit?.includes(field)))
        style.inherit = [...INHERIT_FIELDS.filter(field => field === 'iconSize' || style.inherit.includes(field)),
            ...style.inherit.filter(name => !INHERIT_FIELDS.includes(name))];
}

function moveRetiredIconSize(raw, styles) {
    const value = legacySetValue(raw, RETIRED_ICON_SIZE_KEY);
    if (!Number.isInteger(value) || value <= 0)
        return;
    styles[ICON_SIZE_NORMAL_STYLE] = {...styles[ICON_SIZE_NORMAL_STYLE] ?? newStyle(''), iconSize: retiredIconSize(value)};
}

export function normalizeSet(raw, {groups = true, wholeBackgrounds = true} = {}) {
    raw = object(raw);
    const styles = {};
    for (const [id, value] of Object.entries(object(raw.styles))) {
        if (!/^[\w-]+$/.test(id))
            continue;

        styles[id] = normalizeStyle(value);
        inheritIconSize(id, object(value), styles[id]);
    }
    const revision = Number.isInteger(raw.partsRevision) ? raw.partsRevision : 0;
    const rawElements = {...object(raw.elements)};
    if (groups) {
        moveShowDesktopStyle(styles);
        moveAttentionStyle(styles, rawElements);
        migrateAttentionValues(styles, key => retiredAttentionValue(raw, key));
        renameParts(styles, rawElements);
        splitParts(styles, revision);
        if (revision < WINDOW_POPUP_PARITY_REVISION)
            moveAltTabText(styles);
        if (revision < MINIATURE_MARGIN_REVISION)
            moveMiniatureMargins(styles);
        if (retiredHighlightOff(raw))
            hideFolderHighlights(styles);
        retireStyles(styles);
        relocateOptions(styles);
        moveRetiredIconSize(raw, styles);
        moveProgressLook(styles);
        if (revision < TOUCHING_SWITCH_REVISION)
            retireTouchingSwitch(raw, styles, rawElements);
        if (revision < SURFACE_EFFECT_REVISION)
            moveLegacyEffect(raw, styles);
        if (revision < CARD_HOVER_TEXT_REVISION)
            inheritCardHoverText(styles);
        if (revision < INDICATOR_FILL_REVISION)
            dropIgnoredFillTransparency(styles);
    }
    // Only a state that inherits from another takes fields from it.
    for (const [id, style] of Object.entries(styles)) {
        if (style.inherit && !parentStyleId(id))
            delete style.inherit;
        if (id !== OPEN_STYLE_ID)
            delete style.startOnly;
    }
    const order = Object.keys(styles);
    const requestedOrder = Array.isArray(raw.order) ? raw.order.filter(id => id in styles) : [];
    const elements = {};
    for (const [elementId, id] of Object.entries(rawElements)) {
        if (STYLE_PLACE_IDS.includes(elementId) && id in styles)
            elements[elementId] = id;
    }
    const set = {
        name: typeof raw.name === 'string' ? raw.name.trim() : '',
        styles,
        order: [...new Set([...requestedOrder, ...order])],
        elements,
        settings: normalizeSettings(raw.settings, {keepOptions: !groups}),
        partsRevision: groups ? SET_PARTS_REVISION : revision,
        ...SET_THEMES.includes(raw.theme) ? {theme: raw.theme} : {},
    };
    if (!groups)
        return set;
    const grouped = withSettingOptions(toGroupSet(set), raw.settings);
    if (revision < OPEN_STATE_REVISION)
        keepOpenLook(grouped.styles);
    // Last: the steps before it write the Transparency of before.
    if (wholeBackgrounds && revision < WHOLE_BACKGROUND_REVISION)
        takeWholeBackgrounds(grouped.styles);
    return toGroupSet(grouped);
}

const GROUP_STYLE_IDS = new Set(GROUP_STYLES.map(entry => entry.id));

// Whether a style looks like a new one, whatever its name, or takes every
// field from the state it inherits from and holds no option of its own.
// Parked option values (a section switched off) keep it, so switching the
// section on again brings them back.
export function isEmptyStyle(style) {
    return !normalizeStyle(style).parkedOptions && drawsNothing(style);
}

// Whether a style draws as no style: it looks like a new one, or takes
// every field from the state it inherits from and holds no option of its own
// (parked values draw nothing).
function drawsNothing(style) {
    const {inherit, startOnly: _startOnly, ...own} = normalizeStyle(style);
    if (inherit)
        return INHERIT_FIELDS.every(field => inherit.includes(field)) && !Object.keys(own.options).length;
    return JSON.stringify({...own, name: ''}) === JSON.stringify(newStyle(''));
}

// The places each style of a group set draws.
function groupElements(styles) {
    const elements = {};
    for (const {id, places} of GROUP_STYLES) {
        if (!styles[id] || drawsNothing(styles[id]))
            continue;

        for (const placeId of styles[id].startOnly ? [OPEN_HIGHLIGHT_PLACE] : places)
            elements[placeId] = id;
    }
    return elements;
}

export function isGroupSet(set) {
    return Object.keys(set.styles).every(id => GROUP_STYLE_IDS.has(id));
}

// A set made of styles of its own choosing, turned into a group set: each
// state takes the style its first place had. A group set is returned as it
// is, with its places made to match its styles.
export function toGroupSet(set) {
    const styles = {};
    if (isGroupSet(set)) {
        for (const id of Object.keys(set.styles)) {
            if (!isEmptyStyle(set.styles[id]))
                styles[id] = set.styles[id];
        }
    } else {
        for (const {id, places} of GROUP_STYLES) {
            const placeId = places.find(candidate => set.elements[candidate] in set.styles);
            if (placeId)
                styles[id] = {...set.styles[set.elements[placeId]], name: ''};
        }
    }
    const order = GROUP_STYLES.map(entry => entry.id).filter(id => id in styles);
    return {...set, styles, order, elements: groupElements(styles)};
}

export function newSet(name) {
    return normalizeSet({name});
}

// The user's sets and changed built-in sets, read from the stored JSON.
// Anything that does not parse is left out.
export function parseLibrary(text, options = {}) {
    let raw;
    try {
        raw = JSON.parse(text || '{}');
    } catch {
        raw = {};
    }
    const library = {sets: {}, builtinSets: {}};
    if (raw?.version !== STYLE_SET_FORMAT_VERSION)
        return library;

    for (const [id, value] of Object.entries(object(raw.sets)))
        library.sets[id] = normalizeSet(value, options);
    for (const [id, value] of Object.entries(object(raw.builtinSets))) {
        const set = id in BUILTIN_SETS ? builtinSet(id, value, options) : null;
        if (set)
            library.builtinSets[id] = set;
    }
    return library;
}

// The changes of the user to a built-in set laid over the set as it ships
// now, or null when nothing differs. The set keeps the shipped name and
// theme. With groups false (styleGroups.js:migrateStyleGroups) a full copy
// reads as it was stored.
function builtinSet(id, value, options) {
    const named = set => ({...set, name: BUILTIN_SETS[id].name, theme: BUILTIN_SETS[id].theme});
    if (options.groups === false && !isBuiltinChanges(value))
        return normalizeSet(named({theme: BUILTIN_SETS[id].theme, ...value}), options);
    const changes = isBuiltinChanges(value) ? withoutReplacedValues(id, value) : ownCopyChanges(id, value);
    if (!changes)
        return null;
    const set = normalizeSet(named(layBuiltinChanges(originalBuiltinSet(id), changes)));
    if (sameValue(set, originalBuiltinSet(id)))
        return null;
    return options.groups === false ? {...set, partsRevision: changes.partsRevision} : set;
}

// The own changes of a stored full copy, the last few remembered: reading
// the library is frequent, and a copy stays until the library is written.
const copyChanges = new Map();

function ownCopyChanges(id, value) {
    const key = `${id}\u0000${JSON.stringify(value)}`;
    if (!copyChanges.has(key)) {
        if (copyChanges.size >= 8)
            copyChanges.delete(copyChanges.keys().next().value);
        // The values of a copy are compared as it stored them: whether a
        // Background is converted depends on the effect and the blur of the
        // copy, which the user may have changed. What is the user's converts
        // over the set as it ships now (layBuiltinChanges).
        const older = !(object(value).partsRevision >= WHOLE_BACKGROUND_REVISION);
        const changes = ownChanges(id, normalizeSet({...object(value), name: BUILTIN_SETS[id].name},
            {wholeBackgrounds: false}));
        copyChanges.set(key, changes && older ? {...changes, partsRevision: WHOLE_BACKGROUND_REVISION - 1} : changes);
    }
    return copyChanges.get(key);
}

// The library as stored: the user's sets, and of each built-in set only
// what the user changed.
export function serializeLibrary(library) {
    const builtinSets = {};
    for (const [id, set] of Object.entries(library.builtinSets ?? {})) {
        const changes = id in BUILTIN_SETS && set ? builtinSetChanges(id, normalizeSet(set)) : null;
        if (changes)
            builtinSets[id] = changes;
    }
    return JSON.stringify({version: STYLE_SET_FORMAT_VERSION, ...library, builtinSets});
}

function cloneLibrary(library) {
    const next = JSON.parse(JSON.stringify(library));
    next.sets ??= {};
    next.builtinSets ??= {};
    return next;
}

// Values parsed from JSON, with the keys of objects in any order.
export function sameValue(a, b) {
    if (a === b)
        return true;
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b ||
        Array.isArray(a) !== Array.isArray(b))
        return false;

    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length &&
        keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

function originalBuiltinSet(id) {
    const set = BUILTIN_SETS[id];
    return set ? normalizeSet(set) : null;
}

// The changes of the user to a built-in set. The library stores only what
// differs from the set as it ships (builtinSetChanges), and reading lays
// that over the set as this version ships it (layBuiltinChanges), so what
// the user never touched follows the shipped set. A style is compared by
// unit: its name, each field of INHERIT_FIELDS and each option key, each
// own, inherited or (an option) absent. Stored:
//   {changes: 1, partsRevision, styles: {<id>: {own: {<unit>: value},
//    inherit: [units], drop: [option keys]} or null for a style the user
//    removed}, settings: {<key>: printed value}, dropSettings: [keys]}
// A full copy stored before is read as the changes it holds that no
// version ever shipped (builtinSetHistory.js).
const CHANGES_FORMAT = 1;
const INHERITED = Object.freeze({inherit: true});
const ABSENT = Object.freeze({absent: true});

function unitNames(...styles) {
    const keys = new Set();
    for (const style of styles) {
        for (const key of [...Object.keys(style.options), ...style.inherit ?? []]) {
            if (!INHERIT_FIELDS.includes(key))
                keys.add(key);
        }
    }
    return ['name', ...INHERIT_FIELDS, ...[...keys].sort(), PARKED_UNIT, START_ONLY_UNIT];
}

// The options a style keeps parked (newStyle), one unit of its changes.
const PARKED_UNIT = 'parkedOptions';
// Whether an Open style draws only as before (keepOpenLook), one too.
export const START_ONLY_UNIT = 'startOnly';

// A unit of a normalized style: {value}, INHERITED or, for an option the
// style does not hold, ABSENT.
export function styleUnit(style, unit) {
    if (style.inherit?.includes(unit))
        return INHERITED;
    if (unit === 'name')
        return {value: style.name};
    if (unit === PARKED_UNIT)
        return {value: style.parkedOptions ?? {}};
    if (unit === START_ONLY_UNIT)
        return {value: style.startOnly === true};
    if (INHERIT_FIELDS.includes(unit))
        return {value: inheritableValue(style, unit)};
    return unit in style.options ? {value: style.options[unit]} : ABSENT;
}

// The style a state has where a set holds none.
function emptyStyle(styleId) {
    return normalizeStyle(newStateStyle(styleId));
}

function styleChanges(style, base) {
    const changes = {own: {}, inherit: [], drop: []};
    for (const unit of unitNames(style, base)) {
        const mine = styleUnit(style, unit);
        if (sameValue(mine, styleUnit(base, unit)))
            continue;
        if (mine === INHERITED)
            changes.inherit.push(unit);
        else if (mine === ABSENT)
            changes.drop.push(unit);
        else
            changes.own[unit] = mine.value;
    }
    return Object.fromEntries(Object.entries(changes)
        .filter(([, value]) => Array.isArray(value) ? value.length : Object.keys(value).length));
}

function withStyleChanges(base, changes) {
    const style = JSON.parse(JSON.stringify(base));
    const inherit = new Set(style.inherit ?? []);
    for (const [unit, value] of Object.entries(object(changes.own))) {
        inherit.delete(unit);
        if (unit === 'name')
            style.name = value;
        else if (unit === PARKED_UNIT)
            style.parkedOptions = value;
        else if (unit === START_ONLY_UNIT)
            style.startOnly = value;
        else if (unit === 'textAlign')
            Object.assign(style, {textHalign: object(value).textHalign, textValign: object(value).textValign});
        else if (INHERIT_FIELDS.includes(unit) || isOptionKey(unit))
            setInheritableValue(style, unit, value);
    }
    for (const unit of Array.isArray(changes.inherit) ? changes.inherit : [])
        inherit.add(unit);
    for (const key of Array.isArray(changes.drop) ? changes.drop : []) {
        inherit.delete(key);
        delete style.options[key];
    }
    style.inherit = [...inherit];
    return normalizeStyle(style);
}

// What a normalized set changes in the built-in set id, or null when it
// is the set as it ships.
export function builtinSetChanges(id, set) {
    const original = originalBuiltinSet(id);
    const styles = {};
    for (const styleId of new Set([...Object.keys(original.styles), ...Object.keys(set.styles)])) {
        if (!set.styles[styleId]) {
            styles[styleId] = null;
            continue;
        }
        const changes = styleChanges(normalizeStyle(set.styles[styleId]),
            original.styles[styleId] ? normalizeStyle(original.styles[styleId]) : emptyStyle(styleId));
        if (Object.keys(changes).length)
            styles[styleId] = changes;
    }
    const settings = Object.fromEntries(Object.entries(set.settings)
        .filter(([key, value]) => original.settings[key] !== value));
    const dropSettings = Object.keys(original.settings).filter(key => !(key in set.settings));
    if (!Object.keys(styles).length && !Object.keys(settings).length && !dropSettings.length)
        return null;
    return {
        changes: CHANGES_FORMAT,
        partsRevision: SET_PARTS_REVISION,
        ...Object.keys(styles).length ? {styles} : {},
        ...Object.keys(settings).length ? {settings} : {},
        ...dropSettings.length ? {dropSettings} : {},
    };
}

function isBuiltinChanges(value) {
    return value?.changes === CHANGES_FORMAT;
}

// Moves the changes of a style id to another, unless that one has some.
function moveChanges(styles, from, to) {
    if (!(to in styles))
        styles[to] = styles[from];
    delete styles[from];
}

// Gives the changes of an option unit to the style that holds the option,
// unless that style changes the option itself.
function relocateChanges(styles) {
    for (const [id, changes] of Object.entries(styles)) {
        if (!changes)
            continue;
        const units = [...Object.keys(object(changes.own)), ...changes.inherit ?? [], ...changes.drop ?? []];
        for (const key of units.filter(unit => isOptionKey(unit) && optionStyleId(unit) !== id)) {
            const owner = optionStyleId(key);
            const target = styles[owner] ?? {};
            const taken = [...Object.keys(object(target.own)), ...target.inherit ?? [], ...target.drop ?? []];
            if (owner && styles[owner] !== null && !taken.includes(key)) {
                if (key in object(changes.own))
                    target.own = {...target.own, [key]: changes.own[key]};
                else if (changes.inherit?.includes(key))
                    target.inherit = [...target.inherit ?? [], key];
                else
                    target.drop = [...target.drop ?? [], key];
                styles[owner] = target;
            }
            if (changes.own)
                delete changes.own[key];
            changes.inherit = changes.inherit?.filter(unit => unit !== key);
            changes.drop = changes.drop?.filter(unit => unit !== key);
        }
    }
}

// The stored changes brought to the parts of this version, as normalizeSet
// brings a set: parts renamed or split off since (the copy of a split part
// takes the changes of the part it came from), retired styles and options
// that moved to another style.
function upgradeChanges(raw) {
    const styles = JSON.parse(JSON.stringify(object(raw.styles)));
    const revision = Number.isInteger(raw.partsRevision) ? raw.partsRevision : 0;
    for (const [from, to] of RENAMED_PARTS) {
        for (const id of Object.keys(styles).filter(styleId => styleId.startsWith(`${from}-`)))
            moveChanges(styles, id, `${to}${id.slice(from.length)}`);
    }
    if (OLD_ATTENTION_STYLE in styles)
        moveChanges(styles, OLD_ATTENTION_STYLE, ATTENTION_STYLE);
    for (const {from, to, keys = {}} of SPLIT_PARTS.filter(split => split.revision > revision)) {
        for (const id of Object.keys(styles).filter(styleId => styleId.startsWith(`${from}-`))) {
            const target = `${to}${id.slice(from.length)}`;
            if (target in styles)
                continue;
            const copy = JSON.parse(JSON.stringify(styles[id]));
            for (const [key, moved] of Object.entries(keys)) {
                if (copy && key in object(copy.own) && !(moved in copy.own))
                    copy.own[moved] = copy.own[key];
            }
            styles[target] = copy;
        }
    }
    for (const id of RETIRED_STYLE_IDS.filter(retired => styles[retired])) {
        const {own = {}} = styles[id];
        styles[id] = {own: Object.fromEntries(Object.entries(own).filter(([key]) => isOptionKey(key)))};
    }
    relocateChanges(styles);
    for (const id of RETIRED_STYLE_IDS)
        delete styles[id];
    if (revision < OPEN_STATE_REVISION)
        keepOpenChanges(styles);
    return {...raw, styles};
}

// The stored changes of a built-in set without the values a later version
// replaced (REPLACED_VALUES).
function withoutReplacedValues(id, changes) {
    const replaced = (REPLACED_VALUES[id] ?? []).filter(({revision}) => !(changes.partsRevision >= revision));
    if (!replaced.length)
        return changes;
    const styles = {...object(changes.styles)};
    for (const {styleId, values} of replaced) {
        const own = object(styles[styleId]?.own);
        const kept = Object.entries(own).filter(([unit, value]) => !(unit in values && sameValue(value, values[unit])));
        if (kept.length < Object.keys(own).length)
            styles[styleId] = {...styles[styleId], own: Object.fromEntries(kept)};
    }
    return {...changes, styles};
}

// A built-in set with the stored changes laid over it, as a raw set.
function layBuiltinChanges(original, raw) {
    const styles = {...original.styles};
    for (const [styleId, changes] of Object.entries(upgradeChanges(raw).styles)) {
        if (!/^[\w-]+$/.test(styleId))
            continue;
        if (changes === null)
            delete styles[styleId];
        else
            styles[styleId] = withStyleChanges(styles[styleId] ?? emptyStyle(styleId), object(changes));
    }
    // The changes hold the Transparency of the version that stored them; the
    // original is that of now: a Background it draws over an effect or a blur
    // stays as it is unless the changes hold another.
    if (!(raw.partsRevision >= WHOLE_BACKGROUND_REVISION)) {
        const shipped = [...layeredBackgrounds(original.styles)]
            .filter(id => sameValue(styles[id]?.background, original.styles[id].background));
        takeWholeBackgrounds(styles, new Set(shipped));
    }
    if (!(raw.partsRevision >= INDICATOR_FILL_REVISION))
        dropIgnoredFillTransparency(styles);
    const settings = {...original.settings};
    for (const [key, value] of Object.entries(object(raw.settings))) {
        if (typeof value === 'string')
            settings[key] = value;
    }
    for (const key of Array.isArray(raw.dropSettings) ? raw.dropSettings : [])
        delete settings[key];
    return {...original, styles, settings};
}

// A shipped set of any version, normalized, with the changes the library
// stores for it (retiredBuiltinSets.js).
export function setWithChanges(shipped, changes) {
    const set = normalizeSet(shipped);
    return isBuiltinChanges(changes) ? normalizeSet(layBuiltinChanges(set, changes)) : set;
}

// The changes a full copy of a built-in set holds that no version of the
// set shipped (builtinSetHistory.js). A copy stored before the library
// kept only the changes kept the values of the version it was made of,
// which would otherwise count as changes and hide every later change of
// the shipped set.
function ownChanges(id, set) {
    const changes = builtinSetChanges(id, set);
    if (!changes)
        return null;
    const styles = {};
    for (const [styleId, styleChange] of Object.entries(changes.styles ?? {})) {
        const absentBefore = shippedBefore(id, `style/${styleId}`, ABSENT);
        if (styleChange === null) {
            if (!absentBefore)
                styles[styleId] = null;
            continue;
        }
        const style = normalizeStyle(set.styles[styleId]);
        const empty = emptyStyle(styleId);
        const shipped = unit => shippedBefore(id, `style/${styleId}/${unit}`, styleUnit(style, unit)) ||
            (absentBefore && sameValue(styleUnit(style, unit), styleUnit(empty, unit)));
        const kept = {
            own: Object.fromEntries(Object.entries(styleChange.own ?? {}).filter(([unit]) => !shipped(unit))),
            inherit: (styleChange.inherit ?? []).filter(unit => !shipped(unit)),
            drop: (styleChange.drop ?? []).filter(unit => !shipped(unit)),
        };
        if (Object.keys(kept.own).length || kept.inherit.length || kept.drop.length)
            styles[styleId] = kept;
    }
    const settingShipped = key => shippedBefore(id, `setting/${key}`,
        key in set.settings ? {value: set.settings[key]} : ABSENT);
    return {
        ...changes,
        styles,
        settings: Object.fromEntries(Object.entries(changes.settings ?? {}).filter(([key]) => !settingShipped(key))),
        dropSettings: (changes.dropSettings ?? []).filter(key => !settingShipped(key)),
    };
}

// Whether a set holds anything no version of the built-in set id shipped,
// whatever its name.
export function holdsOwnChanges(id, set) {
    const {styles = {}, settings = {}, dropSettings = []} =
        ownChanges(id, {...set, name: BUILTIN_SETS[id].name}) ?? {};
    return Object.keys(styles).length + Object.keys(settings).length + dropSettings.length > 0;
}

// Whether the stored library holds a full copy of a built-in set
// (migrateBuiltinCopies stores its changes instead, once).
function storesBuiltinCopies(text) {
    try {
        const raw = JSON.parse(text || '{}');
        return Object.entries(object(raw?.builtinSets))
            .some(([id, value]) => id in BUILTIN_SETS && !isBuiltinChanges(value));
    } catch {
        return false;
    }
}

// Stores only the user's changes of the built-in sets stored as full
// copies.
export function migrateBuiltinCopies(settings) {
    const text = settings.get_string(STYLE_LIBRARY_KEY);
    if (storesBuiltinCopies(text))
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(parseLibrary(text)));
}

// A set as it is now, with the user's changes to a built-in one.
export function librarySet(library, ref) {
    if (typeof ref !== 'string')
        return null;

    if (isBuiltinRef(ref)) {
        const id = refId(ref);
        return library.builtinSets?.[id] ?? originalBuiltinSet(id);
    }
    return ref.startsWith(USER) ? library.sets[refId(ref)] ?? null : null;
}

export function libraryStyle(library, ref) {
    const parts = splitStyleRef(ref);
    if (!parts)
        return null;

    return librarySet(library, parts.setRef)?.styles[parts.styleId] ?? null;
}

// A changed copy saved before it was changed back still counts as unchanged.
export function isBuiltinSetChanged(library, ref) {
    if (!isBuiltinRef(ref))
        return false;

    const changed = library.builtinSets?.[refId(ref)];
    return Boolean(changed) && !sameValue(changed, originalBuiltinSet(refId(ref)));
}

// The sets in the order they are listed: built-in ones first.
export function listSets(library) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    return [
        ...Object.keys(BUILTIN_SETS).map(id => {
            const ref = builtinSetRef(id);
            const set = librarySet(library, ref);
            return {ref, name: set.name, builtin: true, set,
                changed: isBuiltinSetChanged(library, ref)};
        }),
        ...Object.entries(library.sets).map(([id, set]) =>
            ({ref: userSetRef(id), name: set.name, builtin: false, set, changed: false}))
            .sort(byName),
    ];
}

// Replaces a set with a changed copy. A built-in set keeps its name.
export function putSet(library, ref, set) {
    const next = cloneLibrary(library);
    const normalized = normalizeSet(set);
    if (isBuiltinRef(ref)) {
        const id = refId(ref);
        if (!(id in BUILTIN_SETS))
            return next;

        // A built-in set changed back to how it ships is no longer changed.
        const changed = {...normalized, name: BUILTIN_SETS[id].name};
        if (sameValue(changed, originalBuiltinSet(id)))
            delete next.builtinSets[id];
        else
            next.builtinSets[id] = changed;
    } else if (ref.startsWith(USER)) {
        next.sets[refId(ref)] = normalized;
    }
    return next;
}

export function addSet(library, set) {
    const id = newId();
    return {library: putSet(library, userSetRef(id), set), ref: userSetRef(id)};
}

// The set a migration makes for values the desktop stored while no set was
// in use: always the same one, so a migration that was interrupted before
// its places used the set goes on with it.
export function migratedSet(library, id, name) {
    const ref = userSetRef(id);
    return {library: librarySet(library, ref) ? library : putSet(library, ref, {name}), ref};
}

export function duplicateSet(library, ref, name) {
    const set = librarySet(library, ref);
    return set ? addSet(library, {...set, name}) : null;
}

export function deleteSet(library, ref) {
    const next = cloneLibrary(library);
    if (!isBuiltinRef(ref))
        delete next.sets[refId(ref)];
    return next;
}

// A style as it was made: a built-in one as it ships, or null for a style
// the user added.
export function originalStyle(setRef, styleId) {
    const style = isBuiltinRef(setRef) ? originalBuiltinSet(refId(setRef))?.styles[styleId] : null;
    return style ? normalizeStyle(style) : null;
}

// A built-in set as it was made, without the user's changes.
export function restoreSet(library, ref) {
    const next = cloneLibrary(library);
    delete next.builtinSets[refId(ref)];
    return next;
}

// The style each element uses, read from the stored assignments. A
// reference to a style that no longer exists is left out.
export function parseAssignments(library, unpacked) {
    const assignments = {};
    for (const [elementId, ref] of Object.entries(object(unpacked))) {
        if (STYLE_PLACE_IDS.includes(elementId) && libraryStyle(library, ref))
            assignments[elementId] = ref;
    }
    return assignments;
}

export function readAssignments(settings, library) {
    return parseAssignments(library, settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack());
}

export function writeAssignments(settings, assignments) {
    settings.set_value(STYLE_ASSIGNMENTS_KEY, new GLib.Variant('a{ss}', assignments));
}

// Sets the style of an element, or clears it with a null reference so the
// element has its original look.
export function setElementStyle(settings, elementId, ref) {
    const assignments = {...settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack()};
    if ((assignments[elementId] ?? null) === (ref ?? null))
        return;

    if (ref)
        assignments[elementId] = ref;
    else
        delete assignments[elementId];
    writeAssignments(settings, assignments);
}

// The style references a set gives its elements.
export function setAssignments(setRef, set) {
    return Object.fromEntries(Object.entries(set.elements)
        .map(([elementId, id]) => [elementId, styleRef(setRef, id)]));
}

// The keys a set carries, from the settings as the user sees them.
export function carriedKeys(settings) {
    return settings.settings_schema.list_keys().filter(isCarriedKey);
}

// The settings that differ from their defaults, printed.
export function captureSettings(settings) {
    const values = {};
    for (const key of carriedKeys(settings)) {
        const value = settings.get_user_value(key);
        if (value && !value.equal(settings.get_default_value(key)))
            values[key] = value.print(true);
    }
    return values;
}

// Runs write(settings) with its writes sent together, through settings
// objects of its own: GSettings never leaves delay mode, and the caller's
// object must keep saving each later change.
export function batched(settings, write) {
    if (settings.batch) {
        settings.batch(write);
        return;
    }
    const copy = settings instanceof Gio.Settings
        ? newSettings({settings_schema: settings.settings_schema, path: settings.path}) : null;
    if (!copy) {
        write(settings);
        return;
    }
    try {
        writeChanges(copy, write);
    } finally {
        releaseSettings(copy);
    }
}

// The icon sizes are options of the styles (styleOptions.js), and the
// stored setting draws wherever the styles in use leave one out. A set
// that never recorded a size keeps the one the desktop shows, not a stored
// value nobody saw for a while: before a set takes over, the stored
// settings take the shown sizes (keepSizes). Before this, Restore Original
// of an edited built-in set brought back a 30 px icon size.
const KEPT_SIZE_KEYS = Object.freeze([
    'icon-size',
    'dock-min-icon-size',
    'app-folder-popup-icon-size',
    'tray-overflow-menu-icon-size',
    'window-preview-icon-size',
    'grid-alt-tab-icon-size',
]);

// The sizes the desktop shows, with their default panel window twins, and
// the size the user chose where the thickness of the bar changed the icon
// size (chosenSizes.js).
export function shownSizes(settings) {
    const sizes = Object.fromEntries(KEPT_SIZE_KEYS
        .flatMap(key => [key, `${WINDOW_TWIN_PREFIX}${key}`])
        .filter(key => settings.settings_schema.has_key(key))
        .map(key => [key, settings.get_int(key)]));
    return {[CHOSEN_SIZE_KEYS['icon-size']]: shownSizeRecord(settings, 'icon-size'), ...sizes};
}

// Stores the shown sizes. Nothing changes on the desktop: a style that
// holds a size hides the stored one, and where none does, the stored size
// is the shown one already.
export function keepSizes(settings, {[CHOSEN_SIZE_KEYS['icon-size']]: iconRecord, ...sizes}) {
    writeSizeRecord(settings, 'icon-size', iconRecord);
    for (const [key, size] of Object.entries(sizes)) {
        if (size === settings.get_default_value(key).deepUnpack()) {
            if (settings.get_user_value(key))
                settings.reset(key);
        } else if (settings.get_user_value(key)?.deepUnpack() !== size) {
            settings.set_int(key, size);
        }
    }
}

// The panel and Dock theme a set can name (set.theme). A style option of
// the bar sets the theme only by styling the bar, which draws it
// differently (bar padding, transparency), so the Original sets, whose bars
// keep the unstyled look, name their theme instead and applySet stores it
// in these settings, which draw where no style sets them.
const SET_THEMES = Object.freeze(['light', 'dark']);
const SET_THEME_KEYS = Object.freeze({
    'panel-theme-follow-system': () => false,
    'panel-theme': theme => theme,
    'dock-panel-theme-follow-system': () => false,
    'dock-panel-theme': theme => theme,
});
export const SET_THEME_KEY_NAMES = Object.freeze(Object.keys(SET_THEME_KEYS));

// Stores the theme the set names, or the defaults for a set that names
// none, so the theme of a set applied before does not stay. The Windows XP
// and macOS Dock looks keep the theme they wrote. A preview shows the theme
// the same way (styleSetState.js:startPreview).
export function applySetTheme(settings, theme) {
    if (SETTING_OVERRIDE_LOCKS.some(key => settings.get_boolean(key)))
        return;
    for (const [key, value] of Object.entries(SET_THEME_KEYS)) {
        if (!settings.settings_schema.has_key(key))
            continue;
        if (theme)
            settings.set_value(key, new GLib.Variant(settings.get_default_value(key).get_type_string(), value(theme)));
        else if (settings.get_user_value(key))
            settings.reset(key);
    }
}

// Gives every carried key the value of the set, or its default when the
// set leaves it out, the panel and Dock the theme the set names, and the
// elements the styles of the set. The sizes the set leaves out stay as
// shown: pass the sizes read before the set changed when it already has
// (Restore Original).
export function applySet(settings, setRef, set, sizes = shownSizes(settings)) {
    batched(settings, target => {
        keepSizes(target, sizes);
        applySetTheme(target, set.theme);
        for (const key of new Set(carriedKeys(target))) {
            const text = set.settings[key];
            let value = null;
            if (text !== undefined) {
                try {
                    const type = target.get_default_value(key).get_type_string();
                    value = GLib.Variant.parse(new GLib.VariantType(type), text, null, null);
                } catch {
                    value = null;
                }
            }
            if (value)
                target.set_value(key, value);
            else if (target.get_user_value(key))
                target.reset(key);
        }
        writeAssignments(target, setAssignments(setRef, set));
    });
}

// Whether the elements use exactly the styles of the set.
export function isSetInUse(setRef, set, assignments) {
    const expected = setAssignments(setRef, set);
    // A set that styles nothing matches a desktop with no styles, but
    // applying it changes nothing, so it is never the one in use.
    if (Object.keys(expected).length === 0)
        return false;
    return STYLE_PLACE_IDS.every(id => (expected[id] ?? null) === (assignments[id] ?? null));
}

// A set as a file.
export function exportSet(set) {
    return {
        format: STYLE_SET_FORMAT,
        version: STYLE_SET_FORMAT_VERSION,
        ...normalizeSet(set),
    };
}

// Adds the set of an exported file to the library. Returns the new library
// and the reference of the new set, or null when the file is not a set.
export function importSet(library, data) {
    if (data?.format !== STYLE_SET_FORMAT || data.version !== STYLE_SET_FORMAT_VERSION)
        return null;

    const set = normalizeSet(data);
    set.name ||= 'Imported';
    return addSet(library, set);
}
