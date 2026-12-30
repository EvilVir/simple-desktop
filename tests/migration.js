// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {
    INHERIT_FIELDS,
    SET_PARTS_REVISION,
    captureSettings,
    exportSet,
    importSet,
    isCarriedKey,
    isEmptyStyle,
    isSetInUse,
    librarySet,
    newStyle,
    normalizeSet,
    normalizeStyle,
    parseLibrary,
    serializeLibrary,
    setAssignments,
} from '../src/shared/styles.js';
import {effectiveStyle, parentStyleId} from '../src/shared/styleInheritance.js';
import {elementStyleKey} from '../src/shared/elementStylePlaces.js';
import {setPanelMode} from '../src/shared/panelModeProfiles.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {CORNER_RADIUS_KEYS, placeRadius} from '../src/shared/cornerRadius.js';
import {PADDING_KEYS} from '../src/shared/stylePadding.js';
import {appFolderMemberMetrics} from '../src/shared/panelSizing.js';
import {styleFieldValue, stylePlace} from '../src/shared/stylePlaces.js';
import {elementEffects, elementStyleAssigned} from '../src/shared/elementStyle.js';
import {POPUP_EFFECT_KEYS, iconShadowCss, normalizeEffect, readEffect, shadowOffset, textShadowCss} from '../src/shared/styleEffects.js';
import {BUILTIN_SETS} from '../src/shared/builtinStyleSets.js';
import {RETIRED_HIGHLIGHT_KEYS, optionStyleId} from '../src/shared/styleOptions.js';
import {ATTENTION_PLACE_KEYS, RETIRED_ATTENTION_SETTINGS} from '../src/shared/windowAttentionSettings.js';

const schema = 'org.gnome.shell.extensions.simple-taskbar';
const main = new Gio.Settings({schema_id: schema});
const legacy = new Gio.Settings({schema_id: `${schema}.legacy`});
const dock = main.get_child('dock');
legacy.set_string('dock-position', 'left');
legacy.set_boolean('dock-mode', true);
dock.set_boolean('dock-mode', false);

const getChild = main.get_child.bind(main);
main.get_child = name => name === 'dock' ? dock : getChild(name);
dock.set_value = () => false;
createRoutedSettings(main, legacy).destroy();
if (legacy.get_string('dock-position') !== 'left')
    throw new Error('Rejected migration lost the saved position');

delete dock.set_value;
createRoutedSettings(main, legacy).destroy();
if (dock.get_string('dock-position') !== 'left' || dock.get_boolean('dock-mode') ||
    legacy.get_user_value('dock-position') || legacy.get_user_value('dock-mode'))
    throw new Error('Retry must migrate missing values and preserve existing ones');

// A set of free styles becomes a group set, and the elements that used it
// use its group styles.
const style = (color, transparency) => ({
    background: {source: 'custom', color, transparency},
    border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 80},
});
main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {
    name: 'Mine',
    styles: {bar: style('rgb(1,2,3)', 20), glow: style('rgb(9,9,9)', 50)},
    order: ['bar', 'glow'],
    elements: {taskbar: 'bar', highlightHover: 'glow', iconRestIdle: 'glow'},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    taskbar: 'user:mine/bar',
    highlightHover: 'user:mine/glow',
    iconRestIdle: 'user:mine/glow',
}));
createRoutedSettings(main, legacy).destroy();
const migrated = JSON.parse(main.get_string('style-library')).sets.mine;
const assignments = main.get_value('style-assignments').deepUnpack();
if (Object.keys(migrated.styles).sort().join() !==
    'appButtons-buttons-hover,appButtons-buttons-normal,taskbar-bar-normal' ||
    migrated.styles['taskbar-bar-normal'].background.color !== 'rgb(1,2,3)' ||
    // The dock has a group of its own; the old set never styled it.
    'dock' in assignments ||
    assignments.iconHoverIdle !== 'user:mine/appButtons-buttons-hover' ||
    assignments.topPanelIconRestIdle !== 'user:mine/appButtons-buttons-normal' ||
    'iconRestRunning' in assignments)
    throw new Error(`Style groups migration gave ${JSON.stringify(migrated)} ${JSON.stringify(assignments)}`);

const before = main.get_string('style-library');
createRoutedSettings(main, legacy).destroy();
if (main.get_string('style-library') !== before)
    throw new Error('A migrated library must stay as it is');

// The Menu popups group is gone: its style leaves the sets, an option it
// kept moves to the style that holds it now, and the elements that used the style
// take the styles of the set again.
main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {
    name: 'Mine',
    styles: {
        'taskbar-bar-normal': style('rgb(1,2,3)', 20),
        'menus-popups-normal': {...style('rgb(4,5,6)', 0), options: {'tray-overflow-menu-spacing': 7}},
    },
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    taskbar: 'user:mine/taskbar-bar-normal',
    popups: 'user:mine/menus-popups-normal',
}));
createRoutedSettings(main, legacy).destroy();
const retired = JSON.parse(main.get_string('style-library')).sets.mine;
const retiredAssignments = main.get_value('style-assignments').deepUnpack();
if ('menus-popups-normal' in retired.styles ||
    retired.styles['trayPopups-popups-normal']?.options['tray-overflow-menu-spacing'] !== 7 ||
    'popups' in retiredAssignments || retiredAssignments.taskbar !== 'user:mine/taskbar-bar-normal')
    throw new Error(`Retiring Menu popups gave ${JSON.stringify(retired)} ${JSON.stringify(retiredAssignments)}`);

// An option whose row moved to another part or state moves to the style
// that holds it now, unless that style has a value of its own.
const relocated = normalizeSet({name: 'Moved', styles: {
    'otherButtons-buttons-normal': {...newStyle(''), options: {'tray-overflow-menu-icon-size': 24}},
    'appButtons-buttons-normal': {...newStyle(''), options: {'classic-highlight-appicon-hover': false,
        'classic-focus-highlight': false, 'icon-size': 40}},
    'appButtons-buttons-active': {...newStyle(''), options: {'classic-focus-highlight': true}},
}});
if (relocated.styles['trayPopups-popups-normal']?.options['tray-overflow-menu-icon-size'] !== 24 ||
    'tray-overflow-menu-icon-size' in (relocated.styles['otherButtons-buttons-normal']?.options ?? {}) ||
    relocated.styles['appButtons-buttons-hover']?.options['classic-highlight-appicon-hover'] !== false ||
    relocated.styles['appButtons-buttons-active'].options['classic-focus-highlight'] !== true ||
    JSON.stringify(relocated.styles['appButtons-buttons-normal'].options) !== JSON.stringify({'icon-size': 40}))
    throw new Error(`Moved options stayed or were lost: ${JSON.stringify(relocated.styles)}`);

// The Show desktop button left its group for the other buttons, and the
// background that drew its line became its border.
const showDesktop = normalizeSet({name: 'Line', styles: {
    'showDesktop-line-normal': {...newStyle(''), background: {...newStyle('').background, source: 'custom',
        color: 'rgb(9,8,7)', transparency: 30}},
}});
const showDesktopStyle = showDesktop.styles['otherButtons-showDesktop-normal'];
if ('showDesktop-line-normal' in showDesktop.styles || showDesktopStyle?.border.source !== 'custom' ||
    showDesktopStyle.border.color !== 'rgb(9,8,7)' || showDesktopStyle.border.transparency !== 30 ||
    showDesktopStyle.background.source !== 'theme' ||
    styleFieldValue(showDesktopStyle, 'borderAlpha', '', {}) === '' ||
    showDesktop.elements.showDesktop !== 'otherButtons-showDesktop-normal')
    throw new Error(`The Show desktop line did not become a border: ${JSON.stringify(showDesktop)}`);
// The Progress part has no look: the background that filled its bars
// becomes the fill options the style lacks, and its look goes (its shadow
// too). Icon Dominant followed the indicators, an Accent color takes the
// default accent.
const progressStyle = (source, options = {}) => normalizeSet({name: 'Progress', styles: {
    'appButtons-progress-normal': {
        background: {source, color: 'rgb(1,2,3)', transparency: 50,
            gradient: {enabled: true, source: 'custom', color: 'rgb(9,9,9)', angle: 90, midpoint: 50}},
        shadow: {color: 'rgb(0,0,0)', transparency: 0, size: 2, spread: 4, offset: 1, angle: 180},
        options: {'progress-bar-thickness': 4, ...options},
    },
}}).styles['appButtons-progress-normal'];
for (const [source, options, expected] of [
    ['custom', {}, {'progress-bar-color': 'rgba(1,2,3,0.5)', 'progress-bar-follow-indicator-colors': false}],
    ['accent', {}, {'progress-bar-color': 'rgba(53,132,228,0.5)', 'progress-bar-follow-indicator-colors': false}],
    ['dominant', {}, {'progress-bar-follow-indicator-colors': true}],
    ['theme', {}, {}],
    ['custom', {'progress-bar-color': '#00ff00'}, {'progress-bar-color': '#00ff00', 'progress-bar-follow-indicator-colors': false}],
]) {
    const style = progressStyle(source, options);
    const {'progress-bar-thickness': thickness, ...fill} = style.options;
    const sorted = values => JSON.stringify(Object.entries(values).sort());
    if (thickness !== 4 || sorted(fill) !== sorted(expected) ||
        !isEmptyStyle({...style, options: {}}) ||
        JSON.stringify(progressStyle(source, options)) !== JSON.stringify(normalizeSet({name: 'Again',
            styles: {'appButtons-progress-normal': style}}).styles['appButtons-progress-normal']))
        throw new Error(`A ${source} Progress background gave ${JSON.stringify(style)}`);
}

// Alt-Tab was split from the hover window previews into a group of its
// own: a set stored before draws both kinds as it did, through styles of
// their own, and the assignments follow.
main.set_string('style-library', JSON.stringify({version: 2, sets: {split: {
    name: 'Split',
    styles: {
        'windowPopups-cards-hover': style('rgb(7,8,9)', 10),
        'windowPopups-titles-normal': {radius: 5},
        'windowPopups-popups-normal': {...style('rgb(3,3,3)', 0), options: {'grid-alt-tab-max-card-size': 200}},
    },
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    previewHighlight: 'user:split/windowPopups-cards-hover',
    gridAltTabHighlight: 'user:split/windowPopups-cards-hover',
    previewTitle: 'user:split/windowPopups-titles-normal',
    altTabTitle: 'user:split/windowPopups-titles-normal',
    previewPopup: 'user:split/windowPopups-popups-normal',
    gridAltTabPopup: 'user:split/windowPopups-popups-normal',
}));
const splitSettings = createRoutedSettings(main, legacy);
const titleRadii = ['window-title-corner-radius', 'alt-tab-title-corner-radius'].map(key => splitSettings.get_int(key));
splitSettings.destroy();
const split = JSON.parse(main.get_string('style-library')).sets.split;
const splitAssignments = main.get_value('style-assignments').deepUnpack();
if (split.styles['altTab-cards-hover']?.background.color !== 'rgb(7,8,9)' ||
    split.styles['windowPopups-cards-hover']?.background.color !== 'rgb(7,8,9)' ||
    splitAssignments.previewHighlight !== 'user:split/windowPopups-cards-hover' ||
    splitAssignments.gridAltTabHighlight !== 'user:split/altTab-cards-hover' ||
    splitAssignments.altTabTitle !== 'user:split/altTab-titles-normal' ||
    splitAssignments.gridAltTabPopup !== 'user:split/altTab-popups-normal' ||
    split.styles['altTab-miniatures-normal'].options['grid-alt-tab-max-card-size'] !== 200 ||
    'grid-alt-tab-max-card-size' in split.styles['altTab-popups-normal'].options ||
    'grid-alt-tab-max-card-size' in split.styles['windowPopups-popups-normal'].options ||
    JSON.stringify(titleRadii) !== '[5,5]')
    throw new Error(`Splitting the Alt-Tab parts gave ${JSON.stringify(split)} ${JSON.stringify(splitAssignments)} ${titleRadii}`);
// A style cleared from an Alt-Tab part later stays cleared.
delete split.styles['altTab-cards-hover'];
if (normalizeSet(split).styles['altTab-cards-hover'])
    throw new Error('A cleared Alt-Tab style came back from the hover previews');
// Each kind then has corners of its own. A set split while Alt-Tab was a
// part of Window popups takes the ids of the Alt-Tab group.
main.set_string('style-library', JSON.stringify({version: 2, sets: {split: {
    name: 'Split', partsRevision: 1,
    styles: {'windowPopups-cards-normal': {radius: 4}, 'windowPopups-altTabCards-normal': {radius: 9},
        'windowPopups-altTabTitles-normal': {radius: 2}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}',
    setAssignments('user:split', normalizeSet(JSON.parse(main.get_string('style-library')).sets.split))));
const splitShapes = createRoutedSettings(main, legacy);
const cardRadii = ['previewItemRest', 'previewHighlight', 'altTabItemRest', 'gridAltTabHighlight']
    .map(id => placeRadius(splitShapes, id, 99));
const titleKeys = ['window-title-corner-radius', 'alt-tab-title-corner-radius'].map(key => splitShapes.get_int(key));
splitShapes.destroy();
if (JSON.stringify(cardRadii) !== '[4,4,9,9]' || JSON.stringify(titleKeys) !== '[-1,2]')
    throw new Error(`Alt-Tab and preview corners gave ${cardRadii} ${titleKeys}`);
main.reset('style-library');
main.reset('style-assignments');

// The Alt-Tab switcher and its cards have no text any more: each title
// state takes the text its title showed in that state of its card, and the
// new title states inherit the rest of the title look (styleInheritance.js),
// so a set stored before draws as it did.
const text = color => ({source: 'custom', color, transparency: 0});
const fromPopup = normalizeSet({name: 'P', partsRevision: 2, styles: {
    'altTab-popups-normal': {...style('rgb(9,9,9)', 0), text: text('rgb(1,2,3)')},
}});
if (fromPopup.styles['altTab-titles-normal']?.text.color !== 'rgb(1,2,3)' ||
    fromPopup.styles['altTab-titles-hover']?.text.color !== 'rgb(1,2,3)' ||
    fromPopup.styles['altTab-popups-normal'].text.source !== 'theme' ||
    fromPopup.styles['altTab-popups-normal'].background.color !== 'rgb(9,9,9)')
    throw new Error(`The Alt-Tab popup text did not move to the titles: ${JSON.stringify(fromPopup.styles)}`);
const fromCards = normalizeSet({name: 'C', partsRevision: 2, styles: {
    'altTab-titles-normal': {...style('rgb(200,0,0)', 0), radius: 6},
    'altTab-cards-normal': {text: text('rgb(0,200,0)')},
    'altTab-cards-hover': {...style('rgb(5,5,5)', 0), text: text('rgb(0,0,200)')},
    'altTab-cards-pressed': {font: {size: 14}},
}});
const titleOf = state => effectiveStyle(fromCards.styles, `altTab-titles-${state}`);
// A title with a look of its own showed its own text, and the highlight
// (hover) drew no text, so its text is dropped. The corners of the new
// states follow Normal, as its shape keys made them before.
if (titleOf('normal').text.source !== 'theme' || titleOf('hover')?.text.source !== 'theme' ||
    titleOf('hover').background.color !== 'rgb(200,0,0)' || titleOf('hover').radius !== 6 ||
    titleOf('pressed')?.background.color !== 'rgb(200,0,0)' || titleOf('pressed').font.size !== null ||
    titleOf('attention')?.background.color !== 'rgb(200,0,0)' ||
    'altTab-cards-normal' in fromCards.styles || fromCards.styles['altTab-cards-hover'].text.source !== 'theme' ||
    'altTab-cards-pressed' in fromCards.styles)
    throw new Error(`The Alt-Tab card text did not move to the title states: ${JSON.stringify(fromCards.styles)}`);
const untitled = normalizeSet({name: 'U', partsRevision: 2, styles: {
    'altTab-cards-pressed': {text: text('rgb(0,200,0)'), font: {size: 14}},
    'altTab-cards-attention': {...style('rgb(5,5,5)', 0), text: text('rgb(7,7,7)')},
    'altTab-cards-hover': {...style('rgb(6,6,6)', 0), text: text('rgb(8,8,8)')},
}});
if (untitled.styles['altTab-titles-pressed']?.text.color !== 'rgb(0,200,0)' ||
    untitled.styles['altTab-titles-pressed'].font.size !== 14 ||
    untitled.styles['altTab-titles-attention']?.text.color !== 'rgb(7,7,7)' ||
    'altTab-titles-normal' in untitled.styles || 'altTab-titles-hover' in untitled.styles)
    throw new Error(`An unstyled Alt-Tab title did not take the card text: ${JSON.stringify(untitled.styles)}`);
// Text shadows: the title's own, else the card state's (not under the
// highlight), else the switcher's.
const titleShadow = color => ({color, transparency: 0, size: 1, spread: 2, offset: 0, angle: 180});
const shadows = normalizeSet({name: 'S', partsRevision: 2, styles: {
    'altTab-popups-normal': {textShadow: titleShadow('rgb(1,1,1)')},
    'altTab-cards-pressed': {textShadow: titleShadow('rgb(2,2,2)')},
}});
const titledShadow = normalizeSet({name: 'T', partsRevision: 2, styles: {
    'altTab-titles-normal': {radius: 3, textShadow: titleShadow('rgb(3,3,3)')},
}});
const shadowOf = (set, state) => effectiveStyle(set.styles, `altTab-titles-${state}`)?.textShadow?.color;
if (JSON.stringify(['normal', 'hover', 'pressed'].map(state => shadowOf(shadows, state))) !==
        '["rgb(1,1,1)","rgb(1,1,1)","rgb(2,2,2)"]' || shadows.styles['altTab-popups-normal'] ||
    JSON.stringify(['hover', 'attention'].map(state => shadowOf(titledShadow, state))) !== '["rgb(3,3,3)","rgb(3,3,3)"]' ||
    effectiveStyle(titledShadow.styles, 'altTab-titles-hover').radius !== 3)
    throw new Error(`The Alt-Tab text shadows did not move to the titles: ${JSON.stringify([shadows, titledShadow])}`);
// Read again, a migrated set stays as it is, and a title state cleared
// later stays cleared.
if (JSON.stringify(normalizeSet(fromCards)) !== JSON.stringify(fromCards))
    throw new Error('Reading a migrated Alt-Tab set again changed it');
// A window miniature margin moves into its padding, side by side, in both
// groups and every state; a Hover that inherits both keeps inheriting the
// new Normal padding, one with its own padding adds Normal's margin.
const sides = (top, right, bottom, left) => ({top, right, bottom, left});
const margins = normalizeSet({name: 'Margins', partsRevision: 6, styles: {
    'windowPopups-miniatures-normal': {margin: sides(6, 4, 6, 4), padding: sides(2, 2, 2, 2)},
    'windowPopups-miniatures-hover': {inherit: ['margin', 'padding'], shadow: {size: 3, spread: 5}},
    'altTab-miniatures-normal': {margin: sides(6, 4, 6, 4), padding: sides(2, 2, 2, 2)},
    'altTab-miniatures-hover': {inherit: ['margin'], padding: sides(1, 1, 1, 1)},
    'altTab-miniatures-pressed': {margin: sides(1, 2, 3, 4)},
}});
const movedMargin = id => JSON.stringify([margins.styles[id].padding, margins.styles[id].margin,
    margins.styles[id].inherit ?? []]);
const expected = {
    'windowPopups-miniatures-normal': [sides(8, 6, 8, 6), null, []],
    'windowPopups-miniatures-hover': [null, null, ['padding']],
    'altTab-miniatures-normal': [sides(8, 6, 8, 6), null, []],
    'altTab-miniatures-hover': [sides(7, 5, 7, 5), null, []],
    'altTab-miniatures-pressed': [sides(1, 2, 3, 4), null, []],
};
for (const [id, want] of Object.entries(expected)) {
    if (movedMargin(id) !== JSON.stringify(want))
        throw new Error(`The miniature margin of ${id} did not move into its padding: ${movedMargin(id)}`);
}
if (JSON.stringify(effectiveStyle(margins.styles, 'windowPopups-miniatures-hover').padding) !==
    JSON.stringify(sides(8, 6, 8, 6)))
    throw new Error('A Hover miniature that inherits padding lost the moved margin');
const plainMiniature = {name: 'Plain', partsRevision: 6, styles: {
    'altTab-miniatures-normal': {padding: sides(2, 3, 4, 5)},
}};
if (JSON.stringify(normalizeSet(plainMiniature).styles['altTab-miniatures-normal']) !==
    JSON.stringify(normalizeSet({...plainMiniature, partsRevision: 7}).styles['altTab-miniatures-normal']) ||
    JSON.stringify(normalizeSet(plainMiniature).styles['altTab-miniatures-normal'].padding) !==
    JSON.stringify(sides(2, 3, 4, 5)))
    throw new Error('A miniature without margins changed');
if (JSON.stringify(normalizeSet(margins)) !== JSON.stringify(margins))
    throw new Error('Reading a set with moved miniature margins again changed it');
const cleared = JSON.parse(JSON.stringify(fromCards));
delete cleared.styles['altTab-titles-hover'];
if (normalizeSet(cleared).styles['altTab-titles-hover'])
    throw new Error('A cleared Alt-Tab title state came back');
// The set in use draws the new title states on the desktop.
main.set_string('style-library', JSON.stringify({version: 2, sets: {t: {name: 'T', partsRevision: 2, styles: {
    'altTab-titles-normal': style('rgb(200,0,0)', 0),
}}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {altTabTitle: 'user:t/altTab-titles-normal'}));
// The new states have no style of their own: they draw Normal's, which they
// inherit.
const titleStates = createRoutedSettings(main, legacy);
const titleAssigned = ['altTabTitle', 'altTabTitleHover', 'altTabTitlePressed', 'altTabTitleAttention']
    .map(placeId => [elementStyleAssigned(titleStates, placeId),
        titleStates.get_string(elementStyleKey(placeId, 'bg'))]);
titleStates.destroy();
if (titleAssigned.some(([assigned, bg]) => !assigned || bg !== 'rgb(200,0,0)'))
    throw new Error(`The new Alt-Tab title states are not drawn: ${JSON.stringify(titleAssigned)}`);
main.reset('style-library');
main.reset('style-assignments');

// Per-field inheritance (styleInheritance.js:effectiveStyle): a style takes
// the fields it lists in inherit from the state it inherits from, and holds
// the rest itself. A style without inherit keeps its own look.
const paint = color => ({source: 'custom', color, transparency: 0});
const line = color => ({source: 'custom', color, width: 2, transparency: 0});
const fieldSet = normalizeSet({name: 'F', styles: {
    'appButtons-buttons-normal': {background: paint('rgb(255,0,0)'), radius: 4, inherit: ['border']},
    'appButtons-buttons-running': {background: paint('rgb(0,0,255)'), border: line('rgb(0,0,255)')},
    'appButtons-buttons-hover': {inherit: ['border', 'nonsense'], background: paint('rgb(1,1,1)'),
        border: line('rgb(9,9,9)')},
    'appButtons-buttons-pressed': {background: paint('rgb(2,2,2)')},
    'appButtons-buttons-attention': {inherit: [...INHERIT_FIELDS]},
}});
const fieldOf = state => effectiveStyle(fieldSet.styles, `appButtons-buttons-${state}`);
const storedHover = fieldSet.styles['appButtons-buttons-hover'];
if (JSON.stringify(storedHover.inherit) !== '["border"]' || storedHover.border.source !== 'theme' ||
    fieldOf('hover').border.color !== 'rgb(0,0,255)' || fieldOf('hover').background.color !== 'rgb(1,1,1)' ||
    'inherit' in fieldOf('hover') || fieldOf('hover').radius !== null ||
    // A style without inherit keeps every field of its own.
    fieldOf('pressed').border.source !== 'theme' || fieldOf('pressed').background.color !== 'rgb(2,2,2)' ||
    // A Normal style never inherits.
    'inherit' in fieldSet.styles['appButtons-buttons-normal'] || fieldOf('normal').border.source !== 'theme' ||
    // A style that inherits every field and holds no option is dropped: the
    // state inherits whole.
    'appButtons-buttons-attention' in fieldSet.styles ||
    fieldOf('attention').background.color !== 'rgb(0,0,255)')
    throw new Error(`Per-field inheritance gave ${JSON.stringify(fieldSet.styles)}`);
// A part without Running, such as the menu buttons, has Active (a menu
// held open) follow Pressed; the app buttons keep Active under Running.
const menuSet = normalizeSet({name: 'M', styles: {
    'otherButtons-buttons-normal': {background: paint('rgb(1,1,1)')},
    'otherButtons-buttons-pressed': {background: paint('rgb(3,3,3)'), blur: {enabled: true}},
    'otherButtons-buttons-active': {inherit: ['background', 'blur'], radius: 2},
}});
const activeMenu = effectiveStyle(menuSet.styles, 'otherButtons-buttons-active');
if (parentStyleId('otherButtons-buttons-active') !== 'otherButtons-buttons-pressed' ||
    parentStyleId('appButtons-buttons-active') !== 'appButtons-buttons-running' ||
    activeMenu?.background.color !== 'rgb(3,3,3)' || !activeMenu.blur.enabled || activeMenu.radius !== 2)
    throw new Error(`An open menu button inherits ${JSON.stringify(activeMenu)}`);
// Reset to inherited: a field listed again draws the parent's value.
const resetHover = normalizeSet({...fieldSet, styles: {...fieldSet.styles,
    'appButtons-buttons-hover': {...storedHover, inherit: ['background', 'border']}}});
if (effectiveStyle(resetHover.styles, 'appButtons-buttons-hover').background.color !== 'rgb(0,0,255)' ||
    resetHover.styles['appButtons-buttons-hover'].background.source !== 'theme')
    throw new Error(`Resetting a field to inherited gave ${JSON.stringify(resetHover.styles)}`);
// Options inherit per key; one listed is not held, others stay own.
const optionStyles = {
    'appButtons-buttons-normal': normalizeStyle({options: {'app-folder-popup-show-app-names': false}}),
    'appButtons-buttons-hover': normalizeStyle({inherit: ['app-folder-popup-show-app-names'],
        options: {'app-folder-popup-show-app-names': true, 'running-indicator-full-length': true}}),
};
const ownOptions = optionStyles['appButtons-buttons-hover'].options;
const inheritedOptions = effectiveStyle(optionStyles, 'appButtons-buttons-hover')?.options;
if ('app-folder-popup-show-app-names' in ownOptions ||
    inheritedOptions?.['app-folder-popup-show-app-names'] !== false || inheritedOptions['running-indicator-full-length'] !== true)
    throw new Error(`Option inheritance gave ${JSON.stringify([ownOptions, inheritedOptions])}`);
// The desktop draws the effective style: Normal red, Running unstyled and a
// Hover of its own border only give a hovered running button a red
// background and a green border.
const hoverSet = normalizeSet({name: 'H', styles: {
    'appButtons-buttons-normal': {background: paint('rgb(255,0,0)')},
    'appButtons-buttons-hover': {inherit: INHERIT_FIELDS.filter(field => field !== 'border'),
        border: line('rgb(0,255,0)')},
}});
main.set_string('style-library', JSON.stringify({version: 2, sets: {h: hoverSet}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:h', hoverSet)));
const hovered = createRoutedSettings(main, legacy);
const hoverLook = ['bgSource', 'bg', 'borderSource', 'border', 'borderWidth']
    .map(name => hovered[name === 'borderWidth' ? 'get_int' : 'get_string'](elementStyleKey('iconHoverRunning', name)));
hovered.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(hoverLook) !== JSON.stringify(['custom', 'rgb(255,0,0)', 'custom', 'rgb(0,255,0)', 2]))
    throw new Error(`A hovered button with an own border only drew ${hoverLook}`);
for (const group of ['windowPopups', 'altTab']) {
    for (const part of ['titles', 'miniatures']) {
        const prefix = `${group}-${part}`;
        const looks = normalizeSet({name: 'States', styles: {
            [`${prefix}-normal`]: {radius: 6},
            [`${prefix}-hover`]: {radius: 14},
            [`${prefix}-pressed`]: {shadow: {spread: 4}, inherit: ['radius']},
        }}).styles;
        if (effectiveStyle(looks, `${prefix}-hover`).radius !== 14 ||
            effectiveStyle(looks, `${prefix}-pressed`).radius !== 6 ||
            effectiveStyle(looks, `${prefix}-attention`).radius !== 6)
            throw new Error(`${prefix} does not inherit from Normal independently`);
    }
}

// The card and popup can supply text to their titles.
// The icons and miniature show only the fields they draw.
const altTabFields = part => groupStyleFields(`altTab-${part}-normal`);
const altTabHoverFields = groupStyleFields('altTab-cards-hover');
if (['popups', 'cards'].some(part => !['text', 'font', 'hasText', 'textShadow']
    .every(field => altTabFields(part).has(field))) ||
    !['shadow', 'glow', 'iconShadow', 'textShadow', 'blurEnabled'].every(field => altTabHoverFields.has(field)) ||
    !groupStyleFields('altTab-titles-hover').has('text') ||
    !altTabFields('icons').has('iconShadow') || !altTabFields('icons').has('padding') ||
    altTabFields('icons').has('shadow') || altTabFields('icons').has('bgSource') ||
    !['shadow', 'radius', 'padding'].every(field => altTabFields('miniatures').has(field)) ||
    altTabFields('miniatures').has('iconShadow') || !altTabFields('cards').has('padding'))
    throw new Error(`The Alt-Tab parts show the wrong fields: ${[...altTabFields('icons')]} ${[...altTabFields('miniatures')]}`);

// The dock was split from the taskbar into a group of its own: a set stored
// before gives the dock a copy of the bar's look, the dock's options move
// to it, and options the dock now keeps under keys of its own follow.
const barSplit = normalizeSet({name: 'Bars', partsRevision: 1, styles: {
    'taskbar-bar-normal': {...style('rgb(5,6,7)', 0), options: {'panel-group-spacing': 9, 'panel-height': 50,
        'dock-panel-height': 70}},
    'taskbar-bar-touched': {radius: 6, options: {'transparency-on-unmaximized': true,
        'dock-transparency-on-unmaximized': true}},
}});
const taskbarBar = barSplit.styles['taskbar-bar-normal'];
const dockBar = barSplit.styles['dock-bar-normal'];
if (dockBar?.background.color !== 'rgb(5,6,7)' || barSplit.styles['dock-bar-touched']?.radius !== 6 ||
    dockBar.options['dock-panel-group-spacing'] !== 9 || dockBar.options['dock-panel-height'] !== 70 ||
    'panel-height' in dockBar.options || 'panel-group-spacing' in dockBar.options ||
    taskbarBar.options['panel-group-spacing'] !== 9 || taskbarBar.options['panel-height'] !== 50 ||
    'dock-panel-height' in taskbarBar.options)
    throw new Error(`Splitting the dock from the taskbar gave ${JSON.stringify(barSplit.styles)}`);
// A dock style cleared later stays cleared.
delete barSplit.styles['dock-bar-touched'];
if (normalizeSet(barSplit).styles['dock-bar-touched'])
    throw new Error('A cleared dock style came back from the taskbar');

// The tray menu left the folder popups for a group of its own, with the
// overflow popup: a set stored before gives both groups the popup style,
// each keeps its own options, the tray items move, and the overflow popup
// takes the popup look through keys of its own.
main.set_string('style-library', JSON.stringify({version: 2, sets: {popups: {
    name: 'Popups', partsRevision: 2,
    styles: {
        'appPopups-popups-normal': {...style('rgb(200,10,20)', 0), radius: 7,
            options: {'app-folder-popup-gap': 12, 'tray-overflow-menu-icon-size': 30}},
        'appPopups-titles-normal': {radius: 3},
        'appPopups-trayItems-hover': style('rgb(1,2,3)', 0),
    },
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    folderPopupPopup: 'user:popups/appPopups-popups-normal',
    trayPopup: 'user:popups/appPopups-popups-normal',
    trayItemHover: 'user:popups/appPopups-trayItems-hover',
}));
const popupSettings = createRoutedSettings(main, legacy);
const popupKeys = ['app-folder-popup', 'tray-overflow', 'app-overflow-popup'].map(scope => [
    popupSettings.get_boolean(`${scope}-style-override`), popupSettings.get_string(`${scope}-color`),
    popupSettings.get_int(`${scope}-corner-radius`)]);
popupSettings.destroy();
const popupSplit = JSON.parse(main.get_string('style-library')).sets.popups;
const popupAssignments = main.get_value('style-assignments').deepUnpack();
const folderPopup = popupSplit.styles['appPopups-popups-normal'];
const trayPopup = popupSplit.styles['trayPopups-popups-normal'];
if (trayPopup?.background.color !== 'rgb(200,10,20)' || trayPopup.radius !== 7 ||
    folderPopup?.background.color !== 'rgb(200,10,20)' ||
    trayPopup.options['tray-overflow-menu-icon-size'] !== 30 || 'app-folder-popup-gap' in trayPopup.options ||
    folderPopup.options['app-folder-popup-gap'] !== 12 || 'tray-overflow-menu-icon-size' in folderPopup.options ||
    'appPopups-trayItems-hover' in popupSplit.styles ||
    popupSplit.styles['trayPopups-trayItems-hover']?.background.color !== 'rgb(1,2,3)' ||
    'trayPopups-titles-normal' in popupSplit.styles ||
    popupAssignments.folderPopupPopup !== 'user:popups/appPopups-popups-normal' ||
    popupAssignments.trayPopup !== 'user:popups/trayPopups-popups-normal' ||
    popupAssignments.overflowPopup !== 'user:popups/trayPopups-popups-normal' ||
    popupAssignments.trayItemHover !== 'user:popups/trayPopups-trayItems-hover' ||
    JSON.stringify(popupKeys) !== JSON.stringify(Array(3).fill([true, 'rgb(200,10,20)', 7])))
    throw new Error(`Splitting the tray popups gave ${JSON.stringify(popupSplit)} ` +
        `${JSON.stringify(popupAssignments)} ${JSON.stringify(popupKeys)}`);
// A tray popup style cleared later stays cleared, and the folder popup
// keeps its own.
delete popupSplit.styles['trayPopups-popups-normal'];
const popupCleared = normalizeSet(popupSplit);
if (popupCleared.styles['trayPopups-popups-normal'] || !popupCleared.styles['appPopups-popups-normal'])
    throw new Error('A cleared tray popup style came back from the folder popup');
main.reset('style-library');
main.reset('style-assignments');

// A set that styles nothing is never the set in use, even on a desktop
// with no styles, so editing a new set leaves the desktop alone.
if (isSetInUse('user:empty', normalizeSet({name: 'Empty'}), {}))
    throw new Error('A set that styles nothing must not count as in use');
if (!isSetInUse('user:mine', migrated, setAssignments('user:mine', normalizeSet(migrated))))
    throw new Error('A set whose styles the desktop uses must count as in use');

// The running indicators of a set override their stored colors in both
// themes and on the GNOME top panel, and leave them alone under the
// Windows XP and macOS Dock themes and without a style. A style of Focused
// app colours only the focused indicator: the running ones keep the colour
// of the theme (no colour stored), though the switch of the custom colours
// is on (audit F5, 2026-12-24: every running indicator took it).
const indicatorSet = (source, color) => JSON.stringify({version: 2, sets: {ind: {
    name: 'Indicators',
    styles: {'appButtons-indicators-active': {background: {source, color, transparency: 0}}},
}}});
const indicatorKeys = () => {
    const routed = createRoutedSettings(main, legacy);
    const values = {
        custom: routed.get_boolean('custom-indicator-colors-enabled'),
        customLight: routed.get_boolean('custom-indicator-colors-enabled-light'),
        match: routed.get_boolean('match-icon-color'),
        focused: routed.get_string('focused-indicator-color'),
        focusedLight: routed.get_string('focused-indicator-color-light'),
        unfocused: routed.get_string('unfocused-indicator-color'),
        topPanel: routed.get_string('default-panel-window-focused-indicator-color'),
        variant: routed.get_value('focused-indicator-color').get_type_string(),
    };
    routed.destroy();
    return values;
};
main.set_string('style-library', indicatorSet('custom', 'rgb(10,20,30)'));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    indicatorFocused: 'user:ind/appButtons-indicators-active',
}));
let indicators = indicatorKeys();
if (!indicators.custom || !indicators.customLight || indicators.match ||
    indicators.focused !== 'rgba(10,20,30,1)' || indicators.focusedLight !== 'rgba(10,20,30,1)' ||
    indicators.unfocused !== '' || indicators.topPanel !== 'rgba(10,20,30,1)' ||
    indicators.variant !== 's' || main.get_user_value('focused-indicator-color'))
    throw new Error(`A custom indicator style gave ${JSON.stringify(indicators)}`);

main.set_string('style-library', indicatorSet('dominant', 'rgb(10,20,30)'));
indicators = indicatorKeys();
if (indicators.custom || !indicators.match || indicators.focused !== '#60aef7')
    throw new Error(`An Icon Dominant indicator style gave ${JSON.stringify(indicators)}`);

for (const theme of ['windows-xp-theme-enabled', 'macos-dock-theme-enabled']) {
    main.set_boolean(theme, true);
    indicators = indicatorKeys();
    main.reset(theme);
    if (indicators.match !== main.get_boolean('match-icon-color') || indicators.custom)
        throw new Error(`${theme} must keep the stored indicator colors: ${JSON.stringify(indicators)}`);
}

main.set_value('style-assignments', new GLib.Variant('a{ss}', {}));
indicators = indicatorKeys();
if (indicators.custom || indicators.match !== main.get_boolean('match-icon-color') || indicators.focused !== '#60aef7')
    throw new Error(`Without a style the stored indicator colors must stay: ${JSON.stringify(indicators)}`);

// The badge part of Dark Acrylic (with its border) draws the badges, here
// and on the GNOME top panel, and a progress bar style replaces the
// indicator color.
main.set_string('style-library', JSON.stringify({version: 2, sets: {bar: {
    name: 'Bars',
    styles: {'appButtons-progress-normal': {background: {source: 'custom', color: 'rgb(1,2,3)', transparency: 50}}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    notificationBadges: 'builtin:darkAcrylic/appButtons-badges-normal',
    progressBars: 'user:bar/appButtons-progress-normal',
}));
const overlay = createRoutedSettings(main, legacy);
const badge = {
    color: overlay.get_string('notification-badge-color'),
    gradient: overlay.get_boolean('default-panel-window-notification-badge-gradient-enabled'),
    gradientColor: overlay.get_string('notification-badge-gradient-color'),
    font: overlay.get_boolean('notification-badge-custom-font-enabled') && overlay.get_string('notification-badge-font'),
    fontSize: overlay.get_boolean('notification-badge-custom-font-size-enabled'),
    border: overlay.get_boolean('notification-badge-border-enabled'),
    text: overlay.get_string('notification-badge-text-color'),
    follow: overlay.get_boolean('progress-bar-follow-indicator-colors'),
    progress: overlay.get_string('progress-bar-color'),
};
overlay.destroy();
if (badge.color !== 'rgb(224,27,36)' || !badge.gradient || badge.gradientColor !== 'rgb(122,0,16)' ||
    badge.font !== 'Sans Bold' || badge.fontSize || !badge.border || badge.text !== 'rgba(255,255,255,1)' ||
    badge.follow || badge.progress !== 'rgba(1,2,3,0.5)')
    throw new Error(`The badge and progress styles gave ${JSON.stringify(badge)}`);

const badgeOptions = {'notification-badge-offset-x': 64, 'notification-badge-offset-y': -64};
const progressOptions = {
    'progress-bar-track-border-color': 'rgb(12,34,56)',
    'progress-bar-fill-border-color': 'rgb(255,255,255)',
    'progress-bar-track-border-width': 2, 'progress-bar-track-border-transparency': 25,
    'progress-bar-fill-border-width': 3, 'progress-bar-fill-border-transparency': 75,
};
const styledOverlays = (badgeValues, progressValues) => ({
    name: 'Overlay controls',
    styles: {
        'appButtons-badges-normal': {
            border: {source: 'custom', color: '#ffffff', width: 3, transparency: 50},
            options: badgeValues,
        },
        'appButtons-progress-normal': {options: progressValues},
    },
});
const overlaySet = normalizeSet(styledOverlays(badgeOptions, progressOptions));
const invalidOverlays = normalizeSet(styledOverlays({
    'notification-badge-offset-x': 65, 'notification-badge-offset-y': -65,
}, {
    'progress-bar-track-border-width': -1, 'progress-bar-track-border-transparency': 101,
    'progress-bar-fill-border-width': 17, 'progress-bar-fill-border-transparency': -1,
}));
for (const part of ['badges', 'progress']) {
    if (Object.keys(invalidOverlays.styles[`appButtons-${part}-normal`]?.options ?? {}).length)
        throw new Error(`Out-of-range ${part} options survived normalization`);
}
main.set_string('style-library', JSON.stringify({version: 2, sets: {overlaySet}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:overlaySet', overlaySet)));
const styledOverlaySettings = createRoutedSettings(main, legacy);
for (const prefix of ['', 'default-panel-window-']) {
    for (const [key, expected] of Object.entries({
        ...badgeOptions, ...progressOptions,
        'notification-badge-border-width': 3, 'notification-badge-border-transparency': 50,
    })) {
        const actual = styledOverlaySettings.get_value(prefix + key).deepUnpack();
        if (actual !== expected)
            throw new Error(`Wrong style value for ${prefix}${key}: ${actual}`);
    }
}
styledOverlaySettings.destroy();

// Saving the look or switching panel modes stores the stored values, never
// what a style overrides them with.
main.set_string('style-library', indicatorSet('custom', 'rgb(10,20,30)'));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    indicatorFocused: 'user:ind/appButtons-indicators-active',
}));
const saving = createRoutedSettings(main, legacy);
const captured = captureSettings(saving);
setPanelMode(saving, 'default-panel');
setPanelMode(saving, 'taskbar');
saving.destroy();
const indicatorStoredKeys = ['custom-indicator-colors-enabled', 'custom-indicator-colors-enabled-light',
    'focused-indicator-color', 'focused-indicator-color-light', 'match-icon-color',
    'default-panel-window-focused-indicator-color'];
const leaked = indicatorStoredKeys.filter(key => key in captured ||
    (key.startsWith('default-panel-') ? main.get_child('default-panel') : main).get_user_value(key) !== null);
if (leaked.length)
    throw new Error(`Overridden values were stored: ${leaked.join(', ')}`);

// The colors a desktop and a set still store move into part styles of the
// set in use, and the stored keys go back to their defaults.
main.set_string('style-library', JSON.stringify({version: 2, sets: {old: {
    name: 'Old',
    styles: {'taskbar-bar-normal': {background: {source: 'custom', color: 'rgb(1,1,1)', transparency: 0}}},
    settings: {'match-icon-color': 'true', 'notification-badge-gradient-enabled': 'true',
        'highlight-transition-duration': '300'},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    taskbar: 'user:old/taskbar-bar-normal',
    dock: 'user:old/taskbar-bar-normal',
}));
main.set_boolean('match-icon-color', true);
main.set_boolean('notification-badge-gradient-enabled', true);
main.set_string('notification-badge-gradient-color', 'rgb(122,0,16)');
main.set_boolean('notification-badge-custom-font-enabled', true);
const moved = createRoutedSettings(main, legacy);
const movedSet = JSON.parse(main.get_string('style-library')).sets.old;
const movedAssignments = main.get_value('style-assignments').deepUnpack();
const movedValues = {
    match: moved.get_boolean('match-icon-color'),
    gradient: moved.get_string('notification-badge-gradient-color'),
    font: moved.get_boolean('notification-badge-custom-font-enabled') && moved.get_string('notification-badge-font'),
};
moved.destroy();
const badgeStyle = movedSet.styles['appButtons-badges-normal'];
if (['match-icon-color', 'notification-badge-gradient-enabled', 'notification-badge-gradient-color',
    'notification-badge-custom-font-enabled'].some(key => main.get_user_value(key) !== null) ||
    'match-icon-color' in movedSet.settings || movedSet.settings['highlight-transition-duration'] !== '300' ||
    movedSet.styles['appButtons-indicators-active']?.background.source !== 'dominant' ||
    badgeStyle?.background.gradient.color !== 'rgb(122,0,16)' || badgeStyle.font.weight !== 700 ||
    movedAssignments.notificationBadges !== 'user:old/appButtons-badges-normal' ||
    movedAssignments.indicatorFocused !== 'user:old/appButtons-indicators-active' ||
    !movedValues.match || movedValues.gradient !== 'rgb(122,0,16)' || movedValues.font !== 'Sans Bold')
    throw new Error(`Moving stored colors gave ${JSON.stringify({movedSet, movedAssignments, movedValues})}`);

// Under the macOS Dock theme the indicator colors stay the theme's.
main.set_boolean('macos-dock-theme-enabled', true);
main.set_boolean('custom-indicator-colors-enabled-light', true);
createRoutedSettings(main, legacy).destroy();
const kept = main.get_user_value('custom-indicator-colors-enabled-light');
main.reset('macos-dock-theme-enabled');
main.reset('custom-indicator-colors-enabled-light');
if (!kept)
    throw new Error('The macOS Dock theme must keep its indicator colors');

// A part's corner radius is a key of its normal state, -1 while unset, and
// every other state has a key of its own. A state without a style takes the
// style of the state it inherits from (styleInheritance.js): Pressed takes
// Hover's.
if (Object.keys(CORNER_RADIUS_KEYS).some(id => !stylePlace(id)))
    throw new Error('Every corner radius key needs a place');
if (!['normal', 'hover', 'pressed'].every(state => groupStyleFields(`appButtons-buttons-${state}`).has('radius')) ||
    !groupStyleFields('startMenu-apps-hover').has('padding') ||
    ['normal', 'running', 'hover', 'pressed', 'active', 'focusedHover', 'attention'].some(state =>
        ['appButtons-buttons', 'appPopups-items'].some(part => !groupStyleFields(`${part}-${state}`).has('padding'))))
    throw new Error('Every state of a part offers its corners and padding');
main.set_string('style-library', JSON.stringify({version: 2, sets: {round: {
    name: 'Round',
    styles: {'appButtons-buttons-normal': {radius: 3}, 'appButtons-buttons-hover': {radius: 11}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    iconRestIdle: 'user:round/appButtons-buttons-normal',
    iconRestRunning: 'user:round/appButtons-buttons-normal',
    iconHoverIdle: 'user:round/appButtons-buttons-hover',
    iconHoverRunning: 'user:round/appButtons-buttons-hover',
}));
const stated = createRoutedSettings(main, legacy);
const stateRadii = ['iconRestRunning', 'iconHoverRunning', 'iconPressedIdle'].map(id => placeRadius(stated, id, 99));
stated.destroy();
if (JSON.stringify(stateRadii) !== '[3,11,11]')
    throw new Error(`State corners gave ${stateRadii}`);
main.set_string('style-library', JSON.stringify({version: 2, sets: {round: {
    name: 'Round',
    styles: {'appButtons-buttons-normal': {radius: 3}, 'otherButtons-buttons-normal': {radius: 99}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    iconRestIdle: 'user:round/appButtons-buttons-normal',
}));
const rounded = createRoutedSettings(main, legacy);
const radii = [rounded.get_int('app-button-corner-radius'), rounded.get_int('panel-button-highlight-corner-radius')];
rounded.destroy();
if (radii[0] !== 3 || radii[1] !== -1)
    throw new Error(`Corner radius keys gave ${radii}`);

// A style that only gives corners still shows its Background off, so the
// popup and the button state alike draw no background (stylePlaces.js:
// drawnPlaceStyle; the user asked on 2026-12-21 that Background off be
// transparent on popups too, where it kept the stylesheet look before).
main.set_string('style-library', JSON.stringify({version: 2, sets: {round: {
    name: 'Round',
    styles: {'appPopups-popups-normal': {radius: 5}, 'appButtons-buttons-normal': {radius: 4}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    folderPopupPopup: 'user:round/appPopups-popups-normal',
    iconRestIdle: 'user:round/appButtons-buttons-normal',
}));
const cornered = createRoutedSettings(main, legacy);
const popupLook = [
    cornered.get_boolean('app-folder-popup-style-override'),
    cornered.get_int('app-folder-popup-corner-radius'),
    elementStyleAssigned(cornered, 'iconRestIdle'),
    cornered.get_int('app-button-corner-radius'),
];
cornered.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(popupLook) !== JSON.stringify([true, 5, true, 4]))
    throw new Error(`A style of corners only gave ${popupLook}`);

// Padding works the same way, with the four sides in one key.
if (Object.keys(PADDING_KEYS).some(id => !stylePlace(id)))
    throw new Error('Every padding key needs a place');
main.set_string('style-library', JSON.stringify({version: 2, sets: {pad: {
    name: 'Pad',
    styles: {'tooltips-tooltips-normal': {padding: {top: 1, right: 2, bottom: 3, left: 4}}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {tooltipPopup: 'user:pad/tooltips-tooltips-normal'}));
const padded = createRoutedSettings(main, legacy);
const paddedLook = [padded.get_boolean('popup-dark-style-enabled'), padded.get_string('popup-style-padding'),
    padded.get_string('tooltip-style-padding')];
padded.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(paddedLook) !== JSON.stringify([false, '', '1 2 3 4']))
    throw new Error(`A style of padding only gave ${paddedLook}`);

// The padding of a folder popup item is the space around its icon: Normal
// sizes the tile and another state only the icon in it, so nothing moves.
// Unset, and in the Windows XP theme, the tile is a square of icon plus 12.
const folderTiles = (styles, xp = false) => {
    const ids = ['folderItemRestIdle', 'folderItemRestRunning', 'folderItemHoverIdle', 'folderPopupHighlight'];
    const styleOf = {folderItemRestIdle: 'normal', folderItemRestRunning: 'running', folderItemHoverIdle: 'hover',
        folderPopupHighlight: 'active'};
    main.set_string('style-library', JSON.stringify({version: 2, sets: {tile: {name: 'Tile', styles}}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', Object.fromEntries(ids
        .filter(id => styles[`appPopups-items-${styleOf[id]}`])
        .map(id => [id, `user:tile/appPopups-items-${styleOf[id]}`]))));
    if (xp)
        main.set_boolean('windows-xp-theme-enabled', true);
    const routed = createRoutedSettings(main, legacy);
    const tiles = ids.map(id => {
        const {width, height, iconSize, across, along} = appFolderMemberMetrics(routed, 32, id);
        return [width, height, iconSize, ...across, ...along].join();
    });
    routed.destroy();
    main.reset('windows-xp-theme-enabled');
    main.reset('style-library');
    main.reset('style-assignments');
    return tiles.join(' ');
};
const evenSides = value => ({top: value, right: value, bottom: value, left: value});
const stockTile = '44,44,32,6,6,6,6';
for (const [name, tiles, expected] of [
    ['no style', folderTiles({}), Array(4).fill(stockTile).join(' ')],
    ['the padding it is drawn with', folderTiles({'appPopups-items-normal': {padding: evenSides(6)}}),
        Array(4).fill(stockTile).join(' ')],
    ['an even Normal', folderTiles({'appPopups-items-normal': {padding: evenSides(10)}}),
        Array(4).fill('52,52,32,10,10,10,10').join(' ')],
    ['uneven sides', folderTiles({'appPopups-items-normal': {padding: {top: 1, right: 2, bottom: 3, left: 4}}}),
        Array(4).fill('38,36,32,1,3,4,2').join(' ')],
    ['a wider Hover', folderTiles({'appPopups-items-normal': {padding: evenSides(6)},
        'appPopups-items-hover': {padding: evenSides(10)}}),
    [stockTile, stockTile, '44,44,24,10,10,10,10', stockTile].join(' ')],
    ['the Windows XP theme', folderTiles({'appPopups-items-normal': {padding: evenSides(10)}}, true),
        Array(4).fill(stockTile).join(' ')],
]) {
    if (tiles !== expected)
        throw new Error(`Folder items with ${name} gave ${tiles}, not ${expected}`);
}

// The bar takes padding and margins from keys of its own (the touched state
// falls back to them), and an option of
// a style wins over its stored setting while one a style leaves out keeps
// the stored value.
main.set_string('running-indicator-position', 'top');
main.set_string('style-library', JSON.stringify({version: 2, sets: {bar: {
    name: 'Bar',
    styles: {
        'taskbar-bar-normal': {padding: {top: 1, right: 2, bottom: 3, left: 4},
            margin: {top: 5, right: 6, bottom: 7, left: 8}, glow: {color: 'rgb(1,2,3)', size: 3}},
        'appButtons-indicators-running': {options: {'running-indicator-style': 'dashes', 'unknown-key': 1,
            'running-indicator-size': 99}},
        'appButtons-buttons-normal': {options: {'taskbar-highlight-size-enabled': true,
            'taskbar-highlight-size': 40}},
    },
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    taskbar: 'user:bar/taskbar-bar-normal',
    dock: 'user:bar/taskbar-bar-normal',
    indicatorRunning: 'user:bar/appButtons-indicators-running',
    iconRestIdle: 'user:bar/appButtons-buttons-normal',
}));
const barred = createRoutedSettings(main, legacy);
const barLook = [barred.get_string('bar-style-padding'), barred.get_string('bar-style-margin'),
    Boolean(barred.get_string('bar-style-glow')), barred.get_string('bar-style-padding-touched'),
    barred.get_string('running-indicator-style'), barred.get_string('running-indicator-position'),
    barred.get_int('running-indicator-size'), barred.get_boolean('taskbar-highlight-size-enabled'),
    barred.get_int('taskbar-highlight-size')];
barred.destroy();
main.reset('style-library');
main.reset('style-assignments');
const unoptioned = createRoutedSettings(main, legacy);
const storedStyle = unoptioned.get_string('running-indicator-style');
unoptioned.destroy();
main.reset('running-indicator-position');
if (JSON.stringify(barLook) !== JSON.stringify(['1 2 3 4', '5 6 7 8', true, '1 2 3 4', 'dashes', 'top', 4, true, 40]))
    throw new Error(`The bar style and options gave ${barLook}`);
if (storedStyle !== 'rounded')
    throw new Error(`Without a style the indicator style was ${storedStyle}`);

// The Look sliders of the style editor go to twice their former ends, and the
// values survive the set being read and the keys a style feeds; a value above
// the new end is cut back to it (a radius, which has no end value to cut to,
// returns to the theme's).
const wide = {
    border: {source: 'custom', color: 'rgb(1,2,3)', width: 15},
    radius: 70,
    padding: {top: 60, right: 61, bottom: 62, left: 63},
    margin: {top: 120, right: 121, bottom: 122, left: 123},
    shadow: {color: 'rgb(1,2,3)', transparency: 20, size: 60, spread: 61, offset: 30},
    textShadow: {color: 'rgb(1,2,3)', transparency: 20, size: 79, spread: 80, offset: 40},
    blur: {enabled: true, radius: 150, mode: 'static'},
    font: {size: 100},
};
const widened = normalizeSet({name: 'Wide', styles: {'taskbar-bar-normal': wide}}).styles['taskbar-bar-normal'];
const widenedLook = [widened.border.width, widened.radius, JSON.stringify(widened.padding), JSON.stringify(widened.margin),
    widened.shadow.size, widened.shadow.spread, widened.shadow.offset, widened.textShadow.size, widened.textShadow.spread,
    widened.textShadow.offset, widened.blur.radius, widened.font.size];
if (JSON.stringify(widenedLook) !== JSON.stringify([15, 70, '{"top":60,"right":61,"bottom":62,"left":63}',
    '{"top":120,"right":121,"bottom":122,"left":123}', 60, 61, 30, 79, 80, 40, 150, 100]))
    throw new Error(`A style above the old ends of the sliders lost values: ${widenedLook}`);
const over = normalizeSet({name: 'Over', styles: {'taskbar-bar-normal': {
    ...wide, border: {...wide.border, width: 99}, radius: 81, padding: {top: 99, right: 99, bottom: 99, left: 99},
    margin: {top: 999, right: 999, bottom: 999, left: 999}, shadow: {size: 99, spread: 99, offset: 99},
    blur: {enabled: true, radius: 999}, font: {size: 145},
}}}).styles['taskbar-bar-normal'];
const overLook = [over.border.width, over.radius, over.padding.top, over.margin.top, over.shadow.size, over.shadow.spread,
    over.shadow.offset, over.blur.radius, over.font.size];
if (JSON.stringify(overLook) !== JSON.stringify([20, null, 80, 128, 80, 80, 40, 200, null]))
    throw new Error(`A style above the new ends of the sliders was not cut back: ${overLook}`);
// The offset of a shadow goes as far below zero, to the other side of its angle.
const opposite = normalizeSet({name: 'Opposite', styles: {'taskbar-bar-normal': {
    shadow: {size: 1, offset: -30}, iconShadow: {size: 1, offset: -40}, textShadow: {size: 1, offset: -99},
}}}).styles['taskbar-bar-normal'];
const oppositeOffsets = [opposite.shadow.offset, opposite.iconShadow.offset, opposite.textShadow.offset];
const oppositeShift = shadowOffset({offset: -30, angle: 90}).map(Math.round);
if (JSON.stringify([oppositeOffsets, oppositeShift]) !== JSON.stringify([[-30, -40, -40], [-30, 0]]))
    throw new Error(`Negative shadow offsets became ${oppositeOffsets}, drawn at ${oppositeShift}`);
main.set_string('style-library', JSON.stringify({version: 2, sets: {wide: {name: 'Wide', styles: {'tooltips-tooltips-normal': wide}}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {tooltipPopup: 'user:wide/tooltips-tooltips-normal'}));
const wideKeys = createRoutedSettings(main, legacy);
const wideKeyLook = [wideKeys.get_int('tooltip-border-width'), wideKeys.get_int('tooltip-corner-radius'),
    wideKeys.get_string('tooltip-style-padding'), JSON.parse(wideKeys.get_string('tooltip-style-shadow')).size,
    wideKeys.get_int('tooltip-blur-radius')];
wideKeys.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(wideKeyLook) !== JSON.stringify([15, 70, '60 61 62 63', 60, 150]))
    throw new Error(`A wide style fed the keys ${wideKeyLook}`);

// Shadows work the same way: a popup takes them from keys of its own, an
// element from its element keys. A button state and the tooltip popup with
// shadows only are styled, so their Background off draws no background
// (stylePlaces.js:drawnPlaceStyle; before 2026-12-21 the popup kept its
// stylesheet look).
if (Object.keys(POPUP_EFFECT_KEYS).some(id => !stylePlace(id)))
    throw new Error('Every popup shadow key needs a place');
const shadow = {color: 'rgb(1,2,3)', transparency: 20, size: 6, offset: 2};
main.set_string('style-library', JSON.stringify({version: 2, sets: {shade: {
    name: 'Shade',
    styles: {
        'tooltips-tooltips-normal': {shadow},
        'appButtons-buttons-normal': {glow: shadow, iconShadow: shadow},
    },
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    tooltipPopup: 'user:shade/tooltips-tooltips-normal',
    iconRestIdle: 'user:shade/appButtons-buttons-normal',
}));
const shaded = createRoutedSettings(main, legacy);
const shadedLook = [
    shaded.get_boolean('popup-dark-style-enabled'),
    // A shadow saved before spread existed kept its blur in its size.
    JSON.parse(shaded.get_string('tooltip-style-shadow') || 'null')?.size,
    JSON.parse(shaded.get_string('tooltip-style-shadow') || 'null')?.spread,
    shaded.get_string('tooltip-style-glow'),
    elementStyleAssigned(shaded, 'iconRestIdle'),
    elementEffects(shaded, 'iconRestIdle').glow?.color.join(),
    elementEffects(shaded, 'iconRestIdle').iconShadow?.offset,
    elementEffects(shaded, 'iconRestIdle').shadow,
    shaded.get_boolean('tooltip-style-override'),
];
shaded.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(shadedLook) !== JSON.stringify([false, 0, 6, '', true, '1,2,3,0.8', 2, null, true]))
    throw new Error(`A style of shadows only gave ${shadedLook}`);

// A shadow has a solid outline (size) and a blur (spread); icons and text
// keep plain CSS shadows at size 0 and draw an outline property above 0.
const outlined = normalizeEffect({color: 'rgb(1,2,3)', size: 3, spread: 5, offset: 1});
const blurred = normalizeEffect({color: 'rgb(1,2,3)', size: 0, spread: 5, offset: 1});
const outlinedLook = [
    outlined.size,
    outlined.spread,
    normalizeEffect({}).size,
    normalizeEffect({}).spread,
    textShadowCss(readEffect(JSON.stringify(blurred))),
    iconShadowCss(readEffect(JSON.stringify(blurred))),
    textShadowCss(readEffect(JSON.stringify(outlined))),
    iconShadowCss(readEffect(JSON.stringify(outlined))),
];
if (JSON.stringify(outlinedLook) !== JSON.stringify([
    3, 5, 0, 8,
    'text-shadow: 0 1px 5px rgba(1, 2, 3, 0.500); ',
    'icon-shadow: 0 1px 5px rgba(1, 2, 3, 0.500); ',
    'text-shadow: none; -simple-taskbar-text-shadow: 0 1px 5px 3px rgba(1, 2, 3, 0.500); ',
    'icon-shadow: none; -simple-taskbar-icon-shadow: 0 1px 5px 3px rgba(1, 2, 3, 0.500); ',
]))
    throw new Error(`A shadow with a spread gave ${JSON.stringify(outlinedLook)}`);

// A shadow takes its own color or the accent color of GNOME, which its keys
// hold as a plain color, with the transparency, and which they follow. One
// without a source is stored and read as before there was one.
const oldEffect = {color: 'rgb(1,2,3)', transparency: 20, size: 1, spread: 5, offset: 2, angle: 90};
const accentEffect = {...oldEffect, source: 'accent'};
const glowing = normalizeSet({name: 'Glowing', styles: {
    'appButtons-buttons-normal': {shadow: accentEffect, glow: accentEffect, iconShadow: accentEffect, textShadow: oldEffect},
    'tooltips-tooltips-normal': {shadow: accentEffect, textShadow: accentEffect},
    'taskbar-bar-normal': {shadow: accentEffect, glow: {...oldEffect, source: 'dominant'}},
}});
const glowingLibrary = serializeLibrary({sets: {glowing}, builtinSets: {}});
const reread = parseLibrary(glowingLibrary);
const imported = importSet({sets: {}, builtinSets: {}}, JSON.parse(JSON.stringify(exportSet(glowing))));
const glowingStyles = set => JSON.stringify(['appButtons-buttons-normal', 'taskbar-bar-normal']
    .map(id => ['shadow', 'glow', 'iconShadow', 'textShadow'].map(field => set.styles[id][field])));
const wantedStyles = JSON.stringify([[accentEffect, accentEffect, accentEffect, oldEffect],
    [accentEffect, oldEffect, null, null]]);
for (const set of [glowing, reread.sets.glowing, librarySet(imported.library, imported.ref)]) {
    if (glowingStyles(set) !== wantedStyles)
        throw new Error(`The sources of shadows came back as ${glowingStyles(set)}`);
}
if (serializeLibrary(reread) !== glowingLibrary)
    throw new Error('Reading a library with shadows of the accent color changed it');
main.set_string('style-library', glowingLibrary);
main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:glowing', glowing)));
const desktop = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
const settle = () => {
    while (GLib.MainContext.default().pending())
        GLib.MainContext.default().iteration(false);
};
desktop.set_string('accent-color', 'blue');
const glowKeys = createRoutedSettings(main, legacy);
const glowLook = () => {
    const effects = elementEffects(glowKeys, 'iconRestIdle');
    return JSON.stringify([effects.shadow, effects.glow, effects.iconShadow, effects.textShadow,
        readEffect(glowKeys.get_string('tooltip-style-shadow')), readEffect(glowKeys.get_string('tooltip-style-text-shadow')),
        readEffect(glowKeys.get_string('bar-style-shadow')), readEffect(glowKeys.get_string('bar-style-glow'))]
        .map(effect => effect.color.join()));
};
const glowWanted = accent => JSON.stringify([accent, accent, accent, '1,2,3,0.8', accent, accent, accent, '1,2,3,0.8']);
const glowChanges = [];
for (const key of ['bar-style-shadow', 'bar-style-glow'])
    glowKeys.connect(`changed::${key}`, () => glowChanges.push(key));
const blueLook = glowLook();
desktop.set_string('accent-color', 'orange');
settle();
const orangeLook = glowLook();
const plainText = glowKeys.get_string('bar-style-glow');
glowKeys.destroy();
desktop.reset('accent-color');
main.reset('style-library');
main.reset('style-assignments');
if (blueLook !== glowWanted('53,132,228,0.8') || orangeLook !== glowWanted('237,91,0,0.8') ||
    glowChanges.join() !== 'bar-style-shadow' || plainText !== JSON.stringify(oldEffect))
    throw new Error(`Accent shadows gave ${blueLook}, then ${orangeLook}, changed ${glowChanges}, custom ${plainText}`);

// The search box of the Start menu takes a style for each of its states,
// and the headings one of their own, with their own corners.
const searchFields = [...groupStyleFields('startMenu-search-active'), ...groupStyleFields('startMenu-search-normal')];
if (!['bg', 'border', 'radius', 'padding', 'shadow'].every(field => searchFields.includes(field)))
    throw new Error(`The search box draws only ${searchFields}`);
const searchSet = {name: 'Search', styles: {
    'startMenu-search-active': {background: {source: 'custom', color: 'rgb(0,0,140)', transparency: 0}},
    'startMenu-headings-normal': {radius: 6},
}};
main.set_string('style-library', JSON.stringify({version: 2, sets: {search: searchSet}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:search', normalizeSet(searchSet))));
const searched = createRoutedSettings(main, legacy);
const searchLook = [
    elementStyleAssigned(searched, 'startMenuSearchRest'),
    elementStyleAssigned(searched, 'startMenuSearchFocused'),
    searched.get_int(CORNER_RADIUS_KEYS.startMenuHeading),
];
searched.destroy();
main.reset('style-library');
main.reset('style-assignments');
if (JSON.stringify(searchLook) !== JSON.stringify([false, true, 6]))
    throw new Error(`The search box and headings gave ${searchLook}`);

// Titles and Start menu headings are text only and have no icon.
for (const id of ['appPopups-titles-normal', 'windowPopups-titles-normal', 'startMenu-headings-normal']) {
    const fields = groupStyleFields(id);
    if (!fields.has('text') || !fields.has('radius') || !fields.has('textShadow') || fields.has('iconShadow'))
        throw new Error(`${id} draws ${[...fields]}`);
}

// Only parts whose renderer draws a blur offer one.
for (const id of ['startMenu-search-normal', 'startMenu-headings-normal', 'startMenu-apps-hover',
    'appPopups-titles-normal', 'windowPopups-titles-normal', 'trayPopups-trayItems-hover']) {
    if (groupStyleFields(id).has('blurEnabled'))
        throw new Error(`${id} offers a blur it does not draw`);
}
for (const id of ['appButtons-buttons-hover', 'otherButtons-buttons-hover', 'windowPopups-cards-normal']) {
    if (!groupStyleFields(id).has('blurEnabled'))
        throw new Error(`${id} lost its blur`);
}

// The removed built-in sets (Midnight Glass, Midnight Glass Boxes, Midday
// Glass): a desktop that used one uses the Acrylic set that replaced it. A
// changed removed set becomes a set of the user, unless converted to
// Acrylic it is the replacing set (the user's set Dark Acrylic was made of).
{
    const {librarySet, parseLibrary} = await import('../src/shared/styles.js');
    const dump = new GLib.KeyFile();
    dump.load_from_file('tests/fixtures/dark-acrylic-dconf.ini', GLib.KeyFileFlags.NONE);
    const unpack = text => GLib.Variant.parse(null, text, null, null).deepUnpack();
    const userLibrary = JSON.parse(unpack(dump.get_value('/', 'style-library')));
    const userAssignments = unpack(dump.get_value('/', 'style-assignments'));
    const renamed = (assignments, from, to) => Object.fromEntries(Object.entries(assignments)
        .map(([placeId, ref]) => [placeId, ref.replace(`builtin:${from}/`, `builtin:${to}/`)]));
    const migrate = (library, assignments, preview = '') => {
        main.set_string('style-library', JSON.stringify(library));
        main.set_value('style-assignments', new GLib.Variant('a{ss}', assignments));
        main.set_string('style-preview', preview);
        createRoutedSettings(main, legacy).destroy();
        const stored = JSON.parse(main.get_string('style-library'));
        const result = {
            sets: Object.values(stored.sets ?? {}),
            changed: Object.keys(stored.builtinSets ?? {}),
            assignments: main.get_value('style-assignments').deepUnpack(),
            preview: main.get_string('style-preview'),
        };
        for (const key of ['style-library', 'style-assignments', 'style-preview', 'style-options-migrated'])
            main.reset(key);
        return result;
    };
    const inUse = (ref, assignments) =>
        isSetInUse(ref, librarySet(parseLibrary(''), ref), assignments);

    // The user's own changed Midnight Glass: on plain Dark Acrylic, no copy.
    const own = migrate(userLibrary, userAssignments);
    if (own.sets.length || own.changed.length || !inUse('builtin:darkAcrylic', own.assignments))
        throw new Error(`The user's Midnight Glass gave ${JSON.stringify([own.sets.map(set => set.name), own.changed])}`);

    // Unchanged Midnight Glass, Midnight Glass Boxes and Midday Glass.
    for (const [from, to] of [['midnight', 'darkAcrylic'], ['midnightBoxes', 'darkAcrylic'], ['midday', 'lightAcrylic']]) {
        const plain = migrate({version: 2, sets: {}, builtinSets: {}}, renamed(userAssignments, 'midnight', from));
        if (plain.sets.length || plain.changed.length || !inUse(`builtin:${to}`, plain.assignments))
            throw new Error(`An unchanged ${from} did not end on ${to}: ${JSON.stringify(plain)}`);
    }

    // A changed Midnight Glass that differs keeps its changes as a set of
    // the user named like it, the Glass included; the desktop uses Dark
    // Acrylic.
    const edited = JSON.parse(JSON.stringify(userLibrary));
    edited.builtinSets.midnight.styles['taskbar-bar-normal'].background.color = 'rgb(10,20,30)';
    const kept = migrate(edited, userAssignments);
    const copy = kept.sets[0];
    if (kept.sets.length !== 1 || copy.name !== 'Midnight Glass' || kept.changed.length ||
        !/^rgba?\(10,20,30\b/.test(copy.styles['taskbar-bar-normal'].background.color) ||
        copy.styles['altTab-cards-hover'].highlightEffect?.id !== 'liquid-glass' ||
        !inUse('builtin:darkAcrylic', kept.assignments))
        throw new Error(`A changed Midnight Glass gave ${JSON.stringify([kept.sets.length, copy?.name, kept.changed])}`);

    // A single style of a removed set becomes the same style of its
    // replacement; the styles of other sets stay.
    const mixed = migrate({version: 2, sets: {}, builtinSets: {}}, {
        taskbar: 'builtin:midday/taskbar-bar-normal',
        tooltipPopup: 'user:gone/tooltips-tooltips-normal',
    });
    // (Later migrations may give the set more places, see migrateStyleParts.)
    if (mixed.assignments.taskbar !== 'builtin:lightAcrylic/taskbar-bar-normal' ||
        mixed.assignments.tooltipPopup !== 'user:gone/tooltips-tooltips-normal')
        throw new Error(`Single styles of a removed set gave ${JSON.stringify(mixed.assignments)}`);

    // A preview left behind names the replacing sets.
    const previewed = migrate({version: 2, sets: {}, builtinSets: {}}, renamed(userAssignments, 'midnight', 'midday'),
        JSON.stringify({ref: 'builtin:midday', restore: userAssignments}));
    const preview = JSON.parse(previewed.preview || '{}');
    if (preview.ref !== 'builtin:lightAcrylic' || !inUse('builtin:darkAcrylic', preview.restore))
        throw new Error(`A preview of a removed set gave ${previewed.preview}`);
}

// The built-in sets removed without a replacement (retiredBuiltinSets.js):
// a desktop that uses one keeps its look, the user's changes included, as an
// own set of that name; one only previewed is not kept.
{
    const styles = await import('../src/shared/styles.js');
    const {readShippedJson} = await import('../src/shared/builtinSetHistory.js');
    const {RETIRED_BUILTIN_SETS} = await import('../src/shared/retiredBuiltinSets.js');
    const shipped = readShippedJson('retiredBuiltinSets.json');
    const whole = id => styles.normalizeSet({...shipped.sets[id], settings: {...shipped.settings, ...shipped.sets[id].settings}});
    const read = () => {
        const library = styles.parseLibrary(main.get_string('style-library'));
        return {library, own: Object.entries(library.sets).map(([id, set]) => ({ref: `user:${id}`, set})),
            assignments: main.get_value('style-assignments').deepUnpack()};
    };
    const start = (library, assignments, preview = '') => {
        main.set_string('style-library', JSON.stringify({version: 2, sets: {}, ...library}));
        main.set_value('style-assignments', new GLib.Variant('a{ss}', assignments));
        main.set_string('style-preview', preview);
        createRoutedSettings(main, legacy).destroy();
        return read();
    };
    const wear = id => styles.setAssignments(`builtin:${id}`, whole(id));
    for (const id of RETIRED_BUILTIN_SETS) {
        const {own, assignments} = start({}, wear(id));
        if (own.length !== 1 || !styles.sameValue(own[0].set, whole(id)) ||
            !styles.isSetInUse(own[0].ref, own[0].set, assignments))
            throw new Error(`A desktop with the removed ${id} did not keep it: ${own.map(({set}) => set.name)}`);
    }
    // Changes that are no object stop nothing.
    for (const builtinSets of [false, 5, 'airDark'])
        start({builtinSets}, {});
    // The changes stay, a second start adds nothing, and a preview left
    // behind goes back to the kept set.
    const builtinSets = {airDark: {changes: 1, partsRevision: 10, styles: {'taskbar-bar-normal': {own: {radius: 3}}}}};
    const dark = styles.setAssignments('builtin:darkAcrylic', styles.librarySet(styles.parseLibrary(''), 'builtin:darkAcrylic'));
    // The library, the preview and the assignments change together.
    let halves = 0;
    const watchId = main.connect('changed::style-library', () => {
        const {own: [set], assignments} = read();
        if (set && !styles.isSetInUse(set.ref, set.set, assignments))
            halves++;
    });
    start({builtinSets}, wear('airDark'));
    main.disconnect(watchId);
    if (halves)
        throw new Error('A stop while keeping a removed set would leave the desktop on the old one');
    const {own: [kept]} = start({builtinSets}, dark, JSON.stringify({ref: 'builtin:darkAcrylic', restore: wear('airDark')}));
    createRoutedSettings(main, legacy).destroy();
    const again = read();
    const {restore} = JSON.parse(main.get_string('style-preview'));
    if (again.own.length !== 1 || kept.set.name !== 'Air Dark' || kept.set.styles['taskbar-bar-normal'].radius !== 3 ||
        !styles.isSetInUse(kept.ref, kept.set, restore) || Object.keys(again.library.builtinSets).length)
        throw new Error(`A changed Air Dark became ${JSON.stringify([again.own.length, kept.set.name])}`);
    if (start({}, wear('airDark'), JSON.stringify({ref: 'builtin:airDark', restore: dark})).own.length)
        throw new Error('A removed set that was only previewed was kept');
    for (const key of ['style-library', 'style-assignments', 'style-preview', 'style-options-migrated'])
        main.reset(key);
}

// The set in use keeps every setting the desktop gets, also while another
// set is previewed, and ending the preview puts the styles in use back.
{
    const {StyleSetCapture, startPreview, endPreview} = await import('../src/shared/styleSetState.js');
    const {applySet, librarySet, parseLibrary} = await import('../src/shared/styles.js');
    const library = () => parseLibrary(main.get_string('style-library'));
    applySet(main, 'builtin:darkAcrylic', librarySet(library(), 'builtin:darkAcrylic'));
    const inUse = JSON.stringify(main.get_value('style-assignments').deepUnpack());
    startPreview(main, 'builtin:lightAcrylic', librarySet(library(), 'builtin:lightAcrylic'));
    // A carried setting that is not an option of a style.
    const key = 'highlight-transition-duration';
    const lightDuration = librarySet(library(), 'builtin:lightAcrylic').settings[key];
    const capture = new StyleSetCapture(main);
    main.set_int(key, 300);
    capture.capture();
    capture.destroy();
    if (librarySet(library(), 'builtin:darkAcrylic').settings[key] !== '300' ||
        librarySet(library(), 'builtin:lightAcrylic').settings[key] !== lightDuration)
        throw new Error('The change was not kept in the set in use');
    endPreview(main);
    if (JSON.stringify(main.get_value('style-assignments').deepUnpack()) !== inUse || main.get_string('style-preview'))
        throw new Error('Ending the preview did not bring back the set in use');
    for (const name of ['style-library', 'style-assignments', key])
        main.reset(name);
}

// Options live in the styles. A set that kept one among its settings has it
// in the style of its part, and sets do not carry option settings.
{
    const converted = normalizeSet({name: 'Old', settings: {
        'app-folder-icon-style': "'fan'",
        'running-indicator-style': "'nonsense'",
        'icon-spacing': '3',
    }});
    const folderOptions = converted.styles['appButtons-folderIcons-normal']?.options;
    if (folderOptions?.['app-folder-icon-style'] !== 'fan' || 'app-folder-icon-style' in converted.settings ||
        converted.styles['appButtons-indicators-running'] ||
        converted.elements.folderIcon !== 'appButtons-folderIcons-normal')
        throw new Error(`Set settings did not become options: ${JSON.stringify(converted)}`);
    if (isCarriedKey('app-folder-icon-style') || isCarriedKey('default-panel-window-running-indicator-style') ||
        !isCarriedKey('application-click-action'))
        throw new Error('Option settings are carried by sets');
}

// Appearance sizes survive set normalization and writes to their routed schemas.
{
    const cases = [
        ['appButtons-buttons-normal', 'icon-size', 160, main],
        ['appButtons-buttons-normal', 'icon-spacing', 24, main],
        ['taskbar-bar-normal', 'panel-height', 210, main],
        ['dock-bar-normal', 'dock-panel-height', 220, dock],
        ['taskbar-bar-normal', 'panel-group-spacing', 72, main],
    ];
    const styles = {};
    for (const [id, key, value] of cases) {
        styles[id] ??= {options: {}};
        styles[id].options[key] = value;
    }
    const normalized = normalizeSet({name: 'Wide options', styles});
    for (const [id, key, value, settings] of cases) {
        if (normalized.styles[id]?.options[key] !== value)
            throw new Error(`Normalizing Appearance dropped ${key} = ${value}`);
        if (!settings.set_int(key, value) || settings.get_int(key) !== value)
            throw new Error(`The schema rejected ${key} = ${value}`);
        settings.reset(key);
    }
    const compact = normalizeSet({name: 'Compact options', styles: {
        'appButtons-buttons-normal': {options: {'icon-size': 8}},
        'taskbar-bar-normal': {options: {'panel-height': 25}},
    }});
    const defaultPanel = main.get_child('default-panel');
    if (compact.styles['appButtons-buttons-normal']?.options['icon-size'] !== 8 ||
        compact.styles['taskbar-bar-normal']?.options['panel-height'] !== 25 ||
        !defaultPanel.set_int('default-panel-window-icon-size', 8) ||
        defaultPanel.get_int('default-panel-window-icon-size') !== 8)
        throw new Error('Smaller Appearance sizes must survive normalization and the default-panel schema');
    defaultPanel.reset('default-panel-window-icon-size');
}

// Older style sets can have a Depth value either in a snapshot or in a style.
{
    const key = 'app-folder-icon-depth';
    const id = 'appButtons-folderIcons-normal';
    const converted = normalizeSet({
        name: 'Old depth',
        settings: {[key]: "'bevel'"},
        styles: {[id]: {options: {[key]: 'tilt', 'app-folder-icon-style': 'row'}}},
    });
    if (key in converted.settings || key in converted.styles[id].options ||
        converted.styles[id].options['app-folder-icon-style'] !== 'row')
        throw new Error('Retired folder icon depth must be ignored');
}

// The stored value of an option moves into the set in use once, and the
// stored setting goes back to its default.
{
    main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {
        name: 'Mine',
        styles: {'appButtons-buttons-normal': {background: {source: 'custom', color: 'rgb(1,2,3)'}}},
    }}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', {
        iconRestIdle: 'user:mine/appButtons-buttons-normal',
    }));
    main.set_string('running-indicator-style', 'dashes');
    main.set_string('app-folder-icon-style', 'fan');
    main.reset('style-options-migrated');
    const routed = createRoutedSettings(main, legacy);
    const mine = JSON.parse(main.get_string('style-library')).sets.mine;
    const look = [
        mine.styles['appButtons-indicators-running']?.options?.['running-indicator-style'],
        mine.styles['appButtons-folderIcons-normal']?.options?.['app-folder-icon-style'],
        main.get_user_value('running-indicator-style'),
        routed.get_string('running-indicator-style'),
        main.get_value('style-assignments').deepUnpack().folderIcon,
        main.get_strv('style-options-migrated').includes('running-indicator-style'),
        routed.styled('running-indicator-style'),
    ];
    routed.destroy();
    if (JSON.stringify(look) !== JSON.stringify(['dashes', 'fan', null, 'dashes',
        'user:mine/appButtons-folderIcons-normal', true, true]))
        throw new Error(`Stored options did not move into the set in use: ${JSON.stringify(look)}`);

    // Once moved, a later stored value stays where it is.
    main.set_string('app-folder-icon-style', 'grid');
    createRoutedSettings(main, legacy).destroy();
    if (main.get_string('app-folder-icon-style') !== 'grid')
        throw new Error('A moved option moved again');

    // Under the Windows XP theme the settings it writes are the theme's.
    main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {
        name: 'Mine',
        styles: {'appButtons-indicators-running': {options: {'running-indicator-style': 'dashes'}}},
    }}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', {
        indicatorRunning: 'user:mine/appButtons-indicators-running',
    }));
    main.set_boolean('windows-xp-theme-enabled', true);
    main.set_string('running-indicator-style', 'metro');
    const themed = createRoutedSettings(main, legacy);
    const themedStyle = themed.get_string('running-indicator-style');
    themed.destroy();
    for (const key of ['style-library', 'style-assignments', 'running-indicator-style', 'app-folder-icon-style',
        'windows-xp-theme-enabled', 'style-options-migrated'])
        main.reset(key);
    if (themedStyle !== 'metro')
        throw new Error(`The Windows XP theme lost its indicator style to a style: ${themedStyle}`);
}

// The options of the Bar style reach the taskbar and the Dock through the
// routed settings, and the bar takes the corners of the style of its state
// while it keeps its stored ones without a style.
{
    const {barRadius} = await import('../src/shared/cornerRadius.js');
    const routedLook = () => {
        const routed = createRoutedSettings(main, legacy);
        const look = [routed.get_int('panel-height'), routed.get_int('dock-panel-height'),
            barRadius(routed), barRadius(routed, {dock: true}), barRadius(routed, {touched: true})];
        routed.destroy();
        return look;
    };
    main.set_int('taskbar-corner-radius', 7);
    dock.set_int('dock-corner-radius', 5);
    const unstyled = routedLook();
    main.set_string('style-library', JSON.stringify({version: 2, sets: {bar: {name: 'Bar', styles: {
        'taskbar-bar-normal': {options: {'panel-height': 52, 'dock-panel-height': 61}},
        'taskbar-bar-touched': {radius: 3, options: {'transparency-on-unmaximized': true}},
    }}}}));
    // The set was stored when its bar style drew the dock too, and Window
    // touching had a switch, here on.
    main.set_value('style-assignments', new GLib.Variant('a{ss}', {
        taskbar: 'user:bar/taskbar-bar-normal',
        taskbarTouched: 'user:bar/taskbar-bar-touched',
        dock: 'user:bar/taskbar-bar-normal',
    }));
    const styled = routedLook();
    const stored = [main.get_int('panel-height'), dock.get_int('dock-panel-height')];
    for (const key of ['style-library', 'style-assignments', 'taskbar-corner-radius', 'style-options-migrated'])
        main.reset(key);
    dock.reset('dock-corner-radius');
    const defaults = [main.get_default_value('panel-height').deepUnpack(),
        dock.get_default_value('dock-panel-height').deepUnpack()];
    if (JSON.stringify(unstyled) !== JSON.stringify([...defaults, 7, 5, 7]) ||
        JSON.stringify(styled) !== JSON.stringify([52, 61, 7, 5, 3]) ||
        JSON.stringify(stored) !== JSON.stringify(defaults))
        throw new Error(`The Bar options gave ${JSON.stringify({unstyled, styled, stored})}`);
}

// The folder icon has no theme look: a background or border left at Theme
// draws nothing, an own one draws as set, and with no style the defaults.
{
    const folder = stylePlace('folderIcon');
    const drawn = style => ['app-folder-icon-background-transparency', 'app-folder-icon-border-width'].map(key =>
        styleFieldValue(style, folder.entries.find(([entry]) => entry === key)[1], 'default'));
    const own = newStyle('');
    own.background = {...own.background, source: 'custom', transparency: 30};
    own.border = {...own.border, source: 'accent', width: 2};
    const looks = [drawn(newStyle('')), drawn(own), drawn(null)];
    if (JSON.stringify(looks) !== JSON.stringify([[100, 0], [30, 2], ['default', 'default']]))
        throw new Error(`The folder icon draws ${JSON.stringify(looks)}`);
    if (!groupStyleFields('appButtons-folderIcons-normal').has('transparency'))
        throw new Error('The folder icon editor lost its Transparency row');
}

// The retired Highlight Items switch: a set or desktop that turned it off
// gets folder item styles that draw no highlight, and keeps its own ones.
{
    const none = s => s?.background.source === 'custom' && s.background.transparency === 100 &&
        s.border.source === 'custom' && s.border.transparency === 100;
    const own = {background: {source: 'custom', color: 'rgb(1,2,3)'}};
    const fromOption = normalizeSet({name: 'Off', styles: {
        'appPopups-items-normal': {options: {'app-folder-popup-highlight-enabled': false}},
        'appPopups-items-pressed': own,
    }});
    const fromSettings = normalizeSet({name: 'Off', settings: {'app-folder-popup-highlight-enabled': 'false'}});
    const kept = normalizeSet({name: 'On', settings: {'app-folder-popup-highlight-enabled': 'true'}});
    const look = [
        none(fromOption.styles['appPopups-items-hover']), none(fromOption.styles['appPopups-items-active']),
        fromOption.styles['appPopups-items-pressed'].background.color,
        none(fromSettings.styles['appPopups-items-pressed']),
        'appPopups-items-hover' in kept.styles,
        'app-folder-popup-highlight-enabled' in fromSettings.settings,
        isCarriedKey('app-folder-popup-highlight-enabled'),
    ];
    if (JSON.stringify(look) !== JSON.stringify([true, true, 'rgb(1,2,3)', true, false, false, false]))
        throw new Error(`Sets with the folder highlight off gave ${JSON.stringify(look)}`);

    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    main.set_boolean('app-folder-popup-highlight-enabled', false);
    createRoutedSettings(main, legacy).destroy();
    const library = JSON.parse(main.get_string('style-library'));
    const set = Object.values(library.sets)[0];
    const placed = main.get_value('style-assignments').deepUnpack();
    const desktop = [
        none(set?.styles['appPopups-items-hover']),
        Object.entries(placed).some(([, ref]) => ref.endsWith('/appPopups-items-hover')),
        main.get_user_value('app-folder-popup-highlight-enabled'),
    ];
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    if (JSON.stringify(desktop) !== JSON.stringify([true, true, null]))
        throw new Error(`The folder highlight switch did not move into the styles: ${JSON.stringify(desktop)}`);
}

// The miniature's longest edge limit becomes a height and a width limit;
// Alt-Tab takes a preview height below 120 px and a width limit.
{
    const sized = normalizeSet({name: 'Sizes', partsRevision: 2, styles: {
        'windowPopups-miniatures-normal': {options: {'window-preview-miniature-max-size': 140}},
        'altTab-popups-normal': {options: {'grid-alt-tab-max-card-size': 60, 'grid-alt-tab-max-card-width': 90}},
    }});
    const options = [sized.styles['windowPopups-miniatures-normal'].options, sized.styles['altTab-miniatures-normal'].options];
    if (JSON.stringify(options) !== JSON.stringify([
        {'window-preview-miniature-max-height': 140, 'window-preview-miniature-max-width': 140},
        {'grid-alt-tab-max-card-size': 60, 'grid-alt-tab-max-card-width': 90}]))
        throw new Error(`The size limits gave ${JSON.stringify(options)}`);
    main.set_int('grid-alt-tab-max-card-size', 60);
    main.set_int('window-preview-miniature-max-width', 1000);
    main.reset('grid-alt-tab-max-card-size');
    main.reset('window-preview-miniature-max-width');
}

// Text alignment is part of a style: it survives the set being read, an
// unknown value reads as Default, a style that only aligns text is a style,
// and the keys reach the text places only (not containers, the search box
// or the Show desktop button).
{
    const aligned = normalizeSet({name: 'Aligned', partsRevision: 2, styles: {
        'tooltips-tooltips-normal': {textHalign: 'right', textValign: 'bottom'},
        'startMenu-apps-normal': {textHalign: 'center', textValign: 'sideways'},
    }}).styles;
    const read = [aligned['tooltips-tooltips-normal'].textHalign, aligned['tooltips-tooltips-normal'].textValign,
        aligned['startMenu-apps-normal'].textHalign, aligned['startMenu-apps-normal'].textValign,
        newStyle('').textHalign, newStyle('').textValign];
    if (JSON.stringify(read) !== JSON.stringify(['right', 'bottom', 'center', null, null, null]))
        throw new Error(`Text alignment did not survive normalizeSet: ${read}`);
    if (!styleFieldValue(aligned['tooltips-tooltips-normal'], 'assigned', false) ||
        styleFieldValue(aligned['startMenu-apps-normal'], 'textAlign', '') !== 'center -')
        throw new Error('An aligned style must count as a style and feed its alignment');
    const shown = id => groupStyleFields(id).has('textAlign');
    const rows = ['tooltips-tooltips-normal', 'appButtons-buttons-normal', 'startMenu-apps-normal',
        'startMenu-headings-normal', 'appPopups-titles-normal', 'altTab-titles-normal', 'windowPopups-titles-normal',
        'otherButtons-buttons-normal', 'startMenu-popups-normal', 'appPopups-popups-normal', 'taskbar-bar-normal',
        'startMenu-search-normal', 'otherButtons-showDesktop-normal', 'appButtons-badges-normal'].map(shown);
    if (JSON.stringify(rows) !== JSON.stringify([true, true, true, true, true, true, true, true,
        false, false, false, false, false, false]))
        throw new Error(`Text alignment rows show in the wrong parts: ${rows}`);
    main.set_string('style-library', JSON.stringify({version: 2, sets: {a: {name: 'A', styles: {
        'tooltips-tooltips-normal': {textHalign: 'right', textValign: 'bottom'},
    }}}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', {tooltipPopup: 'user:a/tooltips-tooltips-normal'}));
    const alignKeys = createRoutedSettings(main, legacy);
    const alignKey = alignKeys.get_string('tooltip-text-align');
    alignKeys.destroy();
    main.reset('style-library');
    main.reset('style-assignments');
    if (alignKey !== 'right bottom')
        throw new Error(`The tooltip alignment key read ${alignKey}`);
}

// The surface effects come from their registry
// (src/shared/highlightEffects/index.js): each module declares its options
// once, with no settings key of its own; a stored effect keeps only known,
// valid options (clamped to their range, the default for the rest), an id
// no effect has reads as None, and the text of a style key round-trips.
// Every place of surfaceEffectPlaces.js has a style key, with '' (None) as
// its default.
{
    const {HIGHLIGHT_EFFECTS, chosenHighlightEffect, effectDefaults, effectNeeds, highlightEffect, highlightEffectText, normalizeHighlightEffect,
        readHighlightEffect} = await import('../src/shared/highlightEffects/index.js');
    const {SURFACE_EFFECT_KEYS} = await import('../src/shared/surfaceEffectPlaces.js');
    const {STYLE_KEY_DEFAULTS} = await import('../src/shared/styleKeyDefaults.js');
    const problems = [];
    for (const effect of HIGHLIGHT_EFFECTS) {
        if (highlightEffect(effect.id) !== effect)
            problems.push(`lookup ${effect.id}`);
        if (effect.options.some(option => 'key' in option || 'dockKey' in option))
            problems.push(`${effect.id} declares keys`);
        // The Strength of 100 %, and what follows the pointer or not as it did
        // before there was a switch, are left out, so an effect stored before
        // it had them reads the same.
        const normal = chosenHighlightEffect(effect.id);
        const defaults = {...effectDefaults(effect)};
        if (effect.options[0].name !== 'strength' || effect.id !== 'iridescent' && defaults.strength !== 100)
            problems.push(`${effect.id} has no Strength of 100 % first`);
        effect.options.filter(option => option.leftOut).forEach(option => delete defaults[option.name]);
        const follows = options => Boolean(effectNeeds(effect, options).pointer);
        if (follows({}) !== ['reveal', 'iridescent'].includes(effect.id) || follows({followPointer: false}) ||
            follows({followPointer: true}) !== ['liquid-glass', 'reveal', 'iridescent'].includes(effect.id))
            problems.push(`${effect.id} follows the pointer against its switch`);
        if (highlightEffectText({id: effect.id, options: {strength: 0}}) !== '' ||
            normalizeHighlightEffect({id: effect.id, options: {strength: 50}}).options.strength !== 50)
            problems.push(`${effect.id} at Strength 0 or 50`);
        if (JSON.stringify(normal) !== JSON.stringify({id: effect.id, options: defaults}))
            problems.push(`${effect.id} defaults ${JSON.stringify(normal)}`);
        const outOfRange = Object.fromEntries(effect.options.filter(option => option.kind === 'int')
            .map(option => [option.name, option.upper + 1000]));
        const clamped = normalizeHighlightEffect({id: effect.id, options: {...outOfRange, noSuchOption: 1}});
        if ('noSuchOption' in clamped.options || effect.options.some(option =>
            option.kind === 'int' && (clamped.options[option.name] ?? option.default) !== option.upper))
            problems.push(`${effect.id} clamps to ${JSON.stringify(clamped)}`);
        const read = readHighlightEffect(highlightEffectText(clamped));
        if (read?.definition !== effect || JSON.stringify(read.options) !== JSON.stringify(clamped.options))
            problems.push(`${effect.id} reads back ${JSON.stringify(read?.options)}`);
    }
    for (const value of [null, 'liquid-glass', {id: 'none'}, {id: 'no-such-effect'}, {id: 'glass'}]) {
        if (normalizeHighlightEffect(value) !== null || highlightEffectText(value) !== '')
            problems.push(`value ${JSON.stringify(value)}`);
    }
    if (readHighlightEffect('') !== null || readHighlightEffect('{bad') !== null)
        problems.push('unreadable text');
    for (const [place, key] of Object.entries(SURFACE_EFFECT_KEYS)) {
        if (JSON.stringify(STYLE_KEY_DEFAULTS.get(key)) !== JSON.stringify(['s', '']))
            problems.push(`${place} key ${key}`);
        if (!stylePlace(place)?.entries.some(([placeKey, field]) => placeKey === key && field === 'highlightEffect'))
            problems.push(`${place} place`);
    }
    if (problems.length)
        throw new Error(`The surface effect registry: ${problems.join('; ')}`);
}

// The Luminosity of Acrylic ran the other way until 2026-12-30: each stored
// value converts once, wherever it is stored, and one left out was the
// default of then; an Acrylic chosen now starts in full color.
{
    const {chosenHighlightEffect} = await import('../src/shared/highlightEffects/index.js');
    const {addSet, builtinSetRef, exportSet, importSet, librarySet, parseLibrary, serializeLibrary, setWithChanges} =
        await import('../src/shared/styles.js');
    const {readShippedJson} = await import('../src/shared/builtinSetHistory.js');
    const id = 'taskbar-bar-normal';
    const style = options => ({highlightEffect: {id: 'acrylic', options}});
    const kept = set => set.styles[id].highlightEffect?.options.saturation;
    const own = options => ({name: 'Own', partsRevision: 15, styles: {[id]: style(options)}});
    const changed = options => ({changes: 1, partsRevision: 15, styles: {[id]: {own: style(options)}}});
    const twice = text => serializeLibrary(parseLibrary(serializeLibrary(parseLibrary(text))));
    const problems = [];
    for (const [options, expected] of [[{luminosity: 0}, 100], [{luminosity: 60}, 40], [{luminosity: 85}, 15],
        [{luminosity: 100}, 0], [{blurStrength: 30}, 40], [{saturation: 60}, 60]]) {
        const library = parseLibrary(twice(JSON.stringify(
            {version: 2, sets: {own: own(options)}, builtinSets: {originalDark: changed(options)}})));
        const file = JSON.parse(JSON.stringify({format: 'simple-taskbar-style-set', version: 2, ...own(options)}));
        const imported = importSet(library, file);
        const again = importSet(library, JSON.parse(JSON.stringify(exportSet(librarySet(imported.library, imported.ref)))));
        const found = [librarySet(library, 'user:own'), librarySet(library, builtinSetRef('originalDark')),
            librarySet(again.library, again.ref)].map(kept);
        if (found.some(value => value !== expected))
            problems.push(`${JSON.stringify(options)} reads ${found}`);
    }
    const {library, ref} = addSet(parseLibrary('{}'), setWithChanges({name: 'Air', partsRevision: 15,
        styles: {[id]: style({luminosity: 60})}}, null));
    if (kept(librarySet(library, ref)) !== 40)
        problems.push('a removed set');
    if (Object.values(readShippedJson('retiredBuiltinSets.json').sets).some(set =>
        JSON.stringify(set).includes('"saturation"')))
        problems.push('the removed sets are not as they shipped');
    if (chosenHighlightEffect('acrylic').options.saturation !== 100)
        problems.push('a new Acrylic is not in full color');
    // The keys of the Hover and Focus Effect of before, one unset.
    for (const [value, expected] of [[25, 75], [undefined, 40]]) {
        const {legacyHighlightEffect} = await import('../src/shared/legacyHighlightEffect.js');
        const stored = {'taskbar-highlight-style': 'acrylic', 'taskbar-acrylic-luminosity': value};
        if (legacyHighlightEffect(key => stored[key]).options.saturation !== expected)
            problems.push(`the key of before at ${value}`);
    }
    if (problems.length)
        throw new Error(`The Luminosity of before: ${problems.join('; ')}`);
}

// A progress fill in the color of the running indicators takes the Color
// transparency since parts revision 16: one it ignored before goes, one of
// Icon Dominant and one set since stay.
{
    const {parseLibrary} = await import('../src/shared/styles.js');
    const key = 'progress-bar-fill-color-transparency';
    const read = (partsRevision, icon) => parseLibrary(JSON.stringify({version: 2, sets: {own: {name: 'Own', partsRevision,
        styles: {'appButtons-progress-normal': {options: {[key]: 50, 'progress-bar-fill-icon-color': icon}}}}}}))
        .sets.own.styles['appButtons-progress-normal'].options[key];
    const found = [read(15, false), read(15, true), read(16, false)];
    if (found.join() !== '0,50,50')
        throw new Error(`The Color transparency of the progress fill reads ${found}`);
}

// The retired Match Application Highlight switch is reset. The Hover and
// Focus Effect of the taskbar and the dock (with the options of its effect)
// moves to the states that drew it, in the set in use: the bar in use
// first. A Glass of before ('glass') and Classic drew what None draws, so
// they give no effect. Every retired key is reset.
{
    const {LEGACY_EFFECT_SETTING_KEYS, LEGACY_EFFECT_STATES} = await import('../src/shared/legacyHighlightEffect.js');
    const {librarySet, parseLibrary} = await import('../src/shared/styles.js');
    const {setInUse} = await import('../src/shared/stylePartMigration.js');
    const twin = main.get_child('default-panel');
    const owner = key => key.startsWith('dock-') ? dock : key.startsWith('default-panel-') ? twin : main;
    const reset = () => {
        for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
            main.reset(key);
        dock.reset('dock-mode');
    };
    const migrate = (values, dockMode = false) => {
        for (const [key, value] of Object.entries(values))
            owner(key).set_value(key, new GLib.Variant(typeof value === 'number' ? 'i' : 's', value));
        dock.set_boolean('dock-mode', dockMode);
        const routed = createRoutedSettings(main, legacy);
        const set = librarySet(parseLibrary(main.get_string('style-library')), setInUse(routed));
        routed.destroy();
        const stored = LEGACY_EFFECT_SETTING_KEYS.filter(key => owner(key).settings_schema.has_key(key) &&
            owner(key).get_user_value(key));
        const effects = Object.fromEntries(Object.entries(set?.styles ?? {})
            .filter(([, style]) => style.highlightEffect)
            .map(([id, style]) => [id, JSON.stringify(style.highlightEffect)]));
        reset();
        return {stored, effects};
    };
    main.set_boolean('panel-buttons-follow-app-highlight', false);
    twin.set_boolean('default-panel-buttons-follow-app-highlight', true);
    const glass = migrate({'taskbar-highlight-style': 'liquid-glass', 'taskbar-glass-refraction-width': 40,
        'taskbar-glass-chromatic-aberration': 10, 'dock-highlight-style': 'frosted', 'dock-frosted-blur': 5,
        'default-panel-window-taskbar-highlight-style': 'liquid-glass'});
    const switches = [main.get_user_value('panel-buttons-follow-app-highlight'),
        twin.get_user_value('default-panel-buttons-follow-app-highlight')];
    const docked = migrate({'taskbar-highlight-style': 'liquid-glass', 'dock-highlight-style': 'frosted',
        'dock-frosted-blur': 5}, true);
    const old = migrate({'taskbar-highlight-style': 'glass', 'dock-highlight-style': 'classic',
        'taskbar-glass-refraction-width': 40});
    const glassEffect = JSON.stringify({id: 'liquid-glass', options: {refractionWidth: 40, distortion: 50, chromaticAberration: 10}});
    const problems = [];
    if (switches.some(Boolean))
        problems.push(`switches ${switches}`);
    if (Object.keys(glass.effects).sort().join() !== [...LEGACY_EFFECT_STATES].sort().join() ||
        Object.values(glass.effects).some(effect => effect !== glassEffect))
        problems.push(`glass ${JSON.stringify(glass.effects)}`);
    if (Object.keys(docked.effects).length !== LEGACY_EFFECT_STATES.length ||
        Object.values(docked.effects).some(effect => JSON.parse(effect).id !== 'frosted' ||
            JSON.parse(effect).options.blur !== 5))
        problems.push(`dock in use ${JSON.stringify(docked.effects)}`);
    if (Object.keys(old.effects).length)
        problems.push(`old glass ${JSON.stringify(old.effects)}`);
    if ([glass, docked, old].some(result => result.stored.length))
        problems.push(`kept ${JSON.stringify([glass.stored, docked.stored, old.stored])}`);
    if (problems.length)
        throw new Error(`Moving the Hover and Focus Effect off the desktop: ${problems.join('; ')}`);
}

// The hover, pressed and focus highlight strengths, the Classic focus
// opacity and the Classic hover, pressed and focus colours are retired
// (highlights draw at 100 %): a stored value is reset on the desktop, on its
// default-panel twin and when it comes from the legacy schema, and a set drops them, as options of a style or as settings it
// carries. The built-in sets hold none.
{
    const twin = main.get_child('default-panel');
    main.set_int('classic-highlight-appicon-hover-opacity', 95);
    main.set_int('classic-highlight-appicon-pressed-opacity', 140);
    main.set_int('classic-focus-highlight-opacity', 50);
    main.set_int('glass-focus-highlight-opacity', 300);
    main.set_string('classic-highlight-appicon-hover-background-color', 'rgba(1, 2, 3, 0.5)');
    main.set_string('classic-highlight-appicon-pressed-background-color', 'rgba(4, 5, 6, 0.5)');
    main.set_string('classic-focus-highlight-color', 'rgb(7, 8, 9)');
    twin.set_string('default-panel-window-classic-highlight-appicon-hover-background-color', 'rgb(1, 1, 1)');
    legacy.set_string('default-panel-window-classic-focus-highlight-color', 'rgb(2, 2, 2)');
    twin.set_int('default-panel-window-glass-focus-highlight-opacity', 150);
    twin.set_int('default-panel-window-classic-highlight-appicon-hover-opacity', 60);
    twin.set_int('default-panel-window-classic-highlight-appicon-pressed-opacity', 200);
    legacy.set_int('default-panel-window-classic-focus-highlight-opacity', 30);
    createRoutedSettings(main, legacy).destroy();
    const stored = [...RETIRED_HIGHLIGHT_KEYS.filter(key =>
        (key.startsWith('default-panel-') ? twin : main).get_user_value(key)),
    ...['default-panel-window-classic-focus-highlight-opacity', 'default-panel-window-classic-focus-highlight-color']
        .filter(key => legacy.get_user_value(key))];
    const set = normalizeSet({partsRevision: SET_PARTS_REVISION,
        styles: {'appButtons-buttons-normal': {options: {'classic-highlight-appicon-hover-opacity': 95,
            'classic-highlight-appicon-pressed-opacity': 140, 'glass-focus-highlight-opacity': 200,
            'icon-spacing': 8}}},
        settings: {'classic-highlight-appicon-hover-opacity': '95',
            'default-panel-window-classic-highlight-appicon-pressed-opacity': '140',
            'classic-focus-highlight-opacity': '50', 'glass-focus-highlight-opacity': '250',
            'classic-highlight-appicon-hover-background-color': "'rgb(1, 2, 3)'",
            'default-panel-window-classic-focus-highlight-color': "'rgb(4, 5, 6)'"}});
    const result = {
        stored,
        kept: [...Object.keys(set.styles['appButtons-buttons-normal'].options), ...Object.keys(set.settings)],
        carried: RETIRED_HIGHLIGHT_KEYS.filter(isCarriedKey),
        builtin: RETIRED_HIGHLIGHT_KEYS.filter(key => JSON.stringify(BUILTIN_SETS).includes(`"${key}"`)),
    };
    const expected = {stored: [], kept: ['icon-spacing'], carried: [], builtin: []};
    if (JSON.stringify(result) !== JSON.stringify(expected))
        throw new Error(`The retired highlight settings gave ${JSON.stringify(result)}`);
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
}

// A set stored before the surface effect gives the states that drew its
// Hover and Focus Effect that effect, with its options, from an option of
// a style (on the bar, or on the app buttons before revision 8) or a
// setting it carried, once; a state with a style keeps its look, a state
// without one inherits every other field, and a style that inherited every
// field inherits the effect too (or is dropped as empty). The taskbar value comes first, then the
// dock's. Glass of before, Classic and an unknown id give none, and a set
// of the current revision is not changed.
{
    const {LEGACY_EFFECT_STATES} = await import('../src/shared/legacyHighlightEffect.js');
    const effects = set => Object.fromEntries(Object.entries(set.styles)
        .filter(([, style]) => style.highlightEffect)
        .map(([id, style]) => [id, style.highlightEffect]));
    const ids = set => Object.keys(effects(set)).sort().join();
    const states = [...LEGACY_EFFECT_STATES].sort().join();
    const problems = [];
    const onBar = normalizeSet({partsRevision: 8, styles: {
        'taskbar-bar-normal': {options: {'taskbar-highlight-style': 'liquid-glass',
            'taskbar-glass-refraction-width': 40}},
        'appButtons-buttons-hover': {background: {source: 'custom', color: 'rgb(1,2,3)', transparency: 0}},
        'appButtons-buttons-attention': {inherit: INHERIT_FIELDS.filter(field => field !== 'highlightEffect')},
    }});
    const glass = {id: 'liquid-glass', options: {refractionWidth: 40, distortion: 50, chromaticAberration: 50}};
    if (ids(onBar) !== states || Object.values(effects(onBar)).some(effect =>
        JSON.stringify(effect) !== JSON.stringify(glass)))
        problems.push(`bar ${JSON.stringify(effects(onBar))}`);
    if (onBar.styles['appButtons-buttons-hover'].background.color !== 'rgb(1,2,3)' ||
        onBar.styles['appButtons-buttons-hover'].inherit?.length ||
        JSON.stringify(onBar.styles['appButtons-buttons-pressed'].inherit) !==
            JSON.stringify(INHERIT_FIELDS.filter(field => field !== 'highlightEffect')) ||
        !(onBar.styles['appButtons-buttons-attention']?.inherit.includes('highlightEffect') ?? true))
        problems.push(`looks ${JSON.stringify(onBar.styles)}`);
    if (JSON.stringify(Object.values(onBar.styles).flatMap(style => Object.keys(style.options ?? {}))
        .filter(key => key.includes('highlight-style') || key.includes('-glass-'))) !== '[]')
        problems.push('kept the retired options');
    const again = normalizeSet(JSON.parse(JSON.stringify(onBar)));
    if (JSON.stringify(again.styles) !== JSON.stringify(onBar.styles))
        problems.push('not stable');
    const older = normalizeSet({partsRevision: 5, styles: {'appButtons-buttons-normal': {
        options: {'taskbar-highlight-style': 'frosted'}}}});
    const carried = normalizeSet({partsRevision: 8, settings: {'taskbar-highlight-style': "'none'",
        'dock-highlight-style': "'frosted'", 'dock-frosted-blur': '5'}});
    if (ids(older) !== states || Object.values(effects(older)).some(effect => effect.id !== 'frosted'))
        problems.push(`older ${JSON.stringify(effects(older))}`);
    if (ids(carried) !== states || Object.values(effects(carried)).some(effect =>
        effect.id !== 'frosted' || effect.options.blur !== 5))
        problems.push(`carried ${JSON.stringify(effects(carried))}`);
    for (const value of ['glass', 'classic', 'no-such-effect']) {
        const none = normalizeSet({partsRevision: 8, styles: {'taskbar-bar-normal': {
            options: {'taskbar-highlight-style': value}}}});
        if (ids(none))
            problems.push(`${value} ${ids(none)}`);
    }
    const current = normalizeSet({partsRevision: SET_PARTS_REVISION, settings: {
        'taskbar-highlight-style': "'liquid-glass'"}});
    if (ids(current) || isCarriedKey('taskbar-highlight-style') || isCarriedKey('dock-frosted-blur'))
        problems.push(`current ${ids(current)}`);
    if (problems.length)
        throw new Error(`Moving the Hover and Focus Effect into the sets: ${problems.join('; ')}`);
}

// Attention: the part of the application buttons became a state of their
// Buttons part, the retired Mark the Icon settings and the animation of
// every icon moved into the Attention styles, and each place keeps its own
// animation and spark keys.
{
    const own = {background: {source: 'custom', color: 'rgb(4,5,6)', transparency: 0},
        border: {source: 'custom', color: 'rgb(200,10,10)', transparency: 0, width: 2}};
    const moved = normalizeSet({name: 'Moved', elements: {attention: 'appButtons-attention-normal'}, styles: {
        'appButtons-attention-normal': {...own, options: {
            'window-attention-highlight-effect': 'border', 'window-attention-spark-size': 9}},
        'appPopups-items-attention': {background: {source: 'custom', color: 'rgb(7,7,7)'}},
    }, settings: {'window-attention-animation': "'wiggle'"}});
    const app = moved.styles['appButtons-buttons-attention'];
    const folder = moved.styles['appPopups-items-attention'];
    const movedLook = [
        'appButtons-attention-normal' in moved.styles, app?.background.color, moved.elements.attention,
        app?.options['window-attention-spark-size'], app?.options['window-attention-spark-enabled'],
        app?.options['app-attention-animation'], folder?.options['folder-item-attention-spark-enabled'],
        folder?.options['folder-item-attention-animation'],
        'window-attention-animation' in moved.settings, isCarriedKey('window-attention-highlight-effect'),
    ];
    if (JSON.stringify(movedLook) !== JSON.stringify([false, 'rgb(4,5,6)', 'appButtons-buttons-attention', 9, true,
        'wiggle', true, 'wiggle', false, false]))
        throw new Error(`Moving the Attention style gave ${JSON.stringify(movedLook)}`);

    // A mark that was off draws nothing; a glow is a glow of the style; the
    // line has no counterpart; the default animation leaves the styles alone.
    // Folder items without a style of their own keep drawing that of the
    // application buttons, so they get none.
    const off = normalizeSet({name: 'Off', styles: {'appButtons-attention-normal': {...own,
        options: {'window-attention-highlight-enabled': false, 'window-attention-highlight-effect': 'border'}},
    'appPopups-items-attention': own}});
    const glow = normalizeSet({name: 'Glow', styles: {'appButtons-attention-normal': {...own,
        options: {'window-attention-highlight-effect': 'glow'}}}});
    const line = normalizeSet({name: 'Line', settings: {'window-attention-highlight-effect': "'line'",
        'window-attention-animation': "'bounce'"}});
    const offStyle = off.styles['appButtons-buttons-attention'];
    const otherLook = [
        offStyle.background.transparency, offStyle.border.transparency,
        offStyle.options['window-attention-spark-enabled'] ?? null,
        off.styles['appPopups-items-attention']?.background.transparency,
        glow.styles['appButtons-buttons-attention'].glow?.color,
        glow.styles['appPopups-items-attention'] ?? null,
        Object.keys(line.styles).filter(id => id.includes('attention')).length,
    ];
    if (JSON.stringify(otherLook) !== JSON.stringify([100, 100, null, 100, 'rgb(200,10,10)', null, 0]))
        throw new Error(`The retired attention mark gave ${JSON.stringify(otherLook)}`);

    // The built-in Midnight Glass sets before the rework drew the border
    // effect: their icons run the spark.
    const midnight = normalizeSet({name: 'Midnight Glass', styles: {'appButtons-attention-normal': {
        name: 'Attention', background: {source: 'dominant', transparency: 70},
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'dominant', width: 1, transparency: 80},
    }}, settings: {'window-attention-action': "'mark'", 'window-attention-highlight-effect': "'border'"}});
    if (midnight.styles['appButtons-buttons-attention']?.options['window-attention-spark-enabled'] !== true ||
        setAssignments('user:midnight', midnight).folderItemAttention)
        throw new Error('The built-in border effect did not become the spark of the application buttons alone');

    // Each place keeps keys of its own.
    const keys = Object.values(ATTENTION_PLACE_KEYS).flatMap(placeKeys => Object.values(placeKeys));
    if (new Set(keys).size !== keys.length || keys.some(key => optionStyleId(key) === null))
        throw new Error(`The Attention keys are shared or not options: ${keys.join(', ')}`);
    const owners = ['app-attention-animation', 'folder-item-attention-spark-color', 'start-menu-attention-animation',
        'window-preview-attention-animation', 'alt-tab-attention-animation'].map(optionStyleId);
    if (JSON.stringify(owners) !== JSON.stringify(['appButtons-buttons-attention', 'appPopups-items-attention',
        'startMenu-apps-attention', 'windowPopups-cards-attention', 'altTab-cards-attention']))
        throw new Error(`The Attention options live in ${owners.join(', ')}`);

    // A stored assignment of the old style follows it, and a desktop that
    // kept the retired settings moves them into the set in use.
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    main.set_string('style-library', JSON.stringify({version: 2, sets: {att: {name: 'Att',
        styles: {'appButtons-attention-normal': own}}}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', {attention: 'user:att/appButtons-attention-normal'}));
    main.set_boolean('window-attention-highlight-enabled', true);
    main.set_string('window-attention-highlight-effect', 'border');
    main.set_string('window-attention-animation', 'shake');
    createRoutedSettings(main, legacy).destroy();
    const library = JSON.parse(main.get_string('style-library'));
    const placed = main.get_value('style-assignments').deepUnpack();
    const stored = Object.values(library.sets).map(set => set.styles['appButtons-buttons-attention']?.options ?? {});
    const desktop = [
        placed.attention,
        stored.some(options => options['window-attention-spark-enabled'] === true &&
            options['app-attention-animation'] === 'shake'),
        ...Object.values(RETIRED_ATTENTION_SETTINGS).map(key => main.get_user_value(key)),
    ];
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    if (JSON.stringify(desktop) !== JSON.stringify(['user:att/appButtons-buttons-attention', true, null, null, null]))
        throw new Error(`The retired attention settings did not move into the styles: ${JSON.stringify(desktop)}`);
}

// Window touching has no switch any more: a bar follows the windows that
// touch it while its Window touching state has a style of its own. A set
// from before that kept the switch off drops the style it never drew; an
// old dock copy of the taskbar style drops too, as the dock's switch was off.
{
    const look = {background: {source: 'custom', color: 'rgb(10,20,30)', transparency: 40}};
    const touched = (revision, options, extra = {}) => normalizeSet({name: 'T', partsRevision: revision, styles: {
        'taskbar-bar-normal': look,
        'taskbar-bar-touched': {...look, options},
        ...extra,
    }}).styles;
    const off = touched(4, {'transparency-on-unmaximized': false});
    const unset = touched(4, {});
    const on = touched(4, {'transparency-on-unmaximized': true});
    const current = touched(5, {});
    const oldDock = touched(1, {'transparency-on-unmaximized': true});
    const dockOn = touched(4, {'transparency-on-unmaximized': false},
        {'dock-bar-touched': {...look, options: {'dock-transparency-on-unmaximized': true}}});
    const fromSettings = normalizeSet({name: 'S', partsRevision: 4, styles: {'taskbar-bar-touched': look},
        settings: {'transparency-on-unmaximized': 'true'}}).styles;
    const kept = [
        'taskbar-bar-touched' in off, 'taskbar-bar-touched' in unset, 'taskbar-bar-touched' in on,
        'transparency-on-unmaximized' in (on['taskbar-bar-touched']?.options ?? {}),
        'taskbar-bar-touched' in current, 'taskbar-bar-touched' in oldDock, 'dock-bar-touched' in oldDock,
        'taskbar-bar-touched' in dockOn, 'dock-bar-touched' in dockOn, 'taskbar-bar-touched' in fromSettings,
        'taskbar-bar-normal' in off,
    ];
    if (JSON.stringify(kept) !== JSON.stringify([false, false, true, false, true, true, false, false, true, true, true]))
        throw new Error(`The retired Window touching switch gave ${JSON.stringify(kept)}`);

    // The routed setting follows the Window touching style in use.
    const routedTouching = styles => {
        main.set_string('style-library', JSON.stringify({version: 2, sets: {t: {name: 'T', partsRevision: 5, styles}}}));
        main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:t',
            normalizeSet({name: 'T', partsRevision: 5, styles}))));
        const routed = createRoutedSettings(main, legacy);
        const values = [routed.get_boolean('transparency-on-unmaximized'),
            routed.get_boolean('dock-transparency-on-unmaximized')];
        routed.destroy();
        return values;
    };
    const routedValues = [
        ...routedTouching({'taskbar-bar-normal': look}),
        ...routedTouching({'taskbar-bar-normal': look, 'taskbar-bar-touched': look}),
        ...routedTouching({'dock-bar-touched': look}),
    ];
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    if (JSON.stringify(routedValues) !== JSON.stringify([false, false, true, false, false, true]))
        throw new Error(`Window touching followed the windows as ${JSON.stringify(routedValues)}`);
}

// No module of the extension imports itself through others: an import cycle
// works only while every use waits for a function call, and a value computed
// at load time on the cycle would find the other module not yet run.
{
    const root = Gio.File.new_for_path(GLib.get_current_dir());
    const graph = new Map();
    const read = file => {
        const text = new TextDecoder().decode(file.load_contents(null)[1]);
        graph.set(file.get_path(), [...text.matchAll(/^(?:import\s*|(?:import|export)\b[^;]*?\bfrom\s*)['"](\.[^'"]+)['"]/gms)]
            .map(([, path]) => file.get_parent().resolve_relative_path(path).get_path()));
    };
    const scan = dir => {
        const children = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
        for (let info; (info = children.next_file(null));) {
            const child = dir.get_child(info.get_name());
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                scan(child);
            else if (info.get_name().endsWith('.js'))
                read(child);
        }
    };
    scan(root.get_child('src'));
    read(root.get_child('extension.js'));
    read(root.get_child('prefs.js'));
    const done = new Set();
    const visit = (path, trail) => {
        const start = trail.indexOf(path);
        if (start >= 0) {
            const cycle = [...trail.slice(start), path].map(file => root.get_relative_path(Gio.File.new_for_path(file)));
            throw new Error(`Import cycle: ${cycle.join(' → ')}`);
        }
        if (done.has(path) || !graph.has(path))
            return;
        for (const next of graph.get(path))
            visit(next, [...trail, path]);
        done.add(path);
    };
    for (const path of graph.keys())
        visit(path, []);

    // The preferences load only `src/prefs` and `src/shared`, and `src/shared`
    // reaches into no Shell-side folder, so a file's folder tells where it runs.
    const relative = file => root.get_relative_path(Gio.File.new_for_path(file)) ?? file;
    const shared = path => path.startsWith('src/shared/');
    const reached = new Set();
    const reach = path => {
        if (reached.has(path))
            return;
        reached.add(path);
        for (const next of graph.get(path) ?? [])
            reach(next);
    };
    reach(root.get_child('prefs.js').get_path());
    const outside = [...reached].map(relative)
        .filter(path => path !== 'prefs.js' && !path.startsWith('src/prefs/') && !shared(path));
    for (const [path, imports] of graph) {
        if (shared(relative(path)))
            outside.push(...imports.map(relative).filter(next => !shared(next)).map(next => `${relative(path)} → ${next}`));
    }
    if (outside.length)
        throw new Error(`Imports outside the preferences boundary: ${outside.join(', ')}`);
}

// Every Gio.Settings the extension makes goes through src/shared/settingsRegistry.js,
// which disposes them on disable: one the garbage collector finalizes could
// hang Shell (the GJS toggle queue and settings backend locks, see
// .agents/knowledge/shell.md). Children (get_child) are checked in Shell.
{
    const root = Gio.File.new_for_path(GLib.get_current_dir());
    const offenders = [];
    const read = file => {
        const path = root.get_relative_path(file);
        if (path === 'src/shared/settingsRegistry.js')
            return;
        const text = new TextDecoder().decode(file.load_contents(null)[1]);
        if (/new\s+Gio\.Settings\b|Gio\.Settings\.new/.test(text))
            offenders.push(`${path}: constructs Gio.Settings`);
        const fetched = text.match(/\bgetSettings\(/g)?.length ?? 0;
        const adopted = text.match(/\badoptSettings\(this\.getSettings\(/g)?.length ?? 0;
        if (fetched !== adopted)
            offenders.push(`${path}: getSettings() outside adoptSettings()`);
    };
    const scan = dir => {
        const children = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
        for (let info; (info = children.next_file(null));) {
            const child = dir.get_child(info.get_name());
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                scan(child);
            else if (info.get_name().endsWith('.js'))
                read(child);
        }
    };
    scan(root.get_child('src'));
    read(root.get_child('extension.js'));
    read(root.get_child('prefs.js'));
    if (offenders.length)
        throw new Error(`Settings made outside the registry: ${offenders.join(', ')}`);
}

// The icon size of the other buttons is a field of the style of each state
// (styleIconSize.js). Normal defaults to the 16 px GNOME gives a panel status
// icon. The retired setting of a set (0 for the theme's size) becomes the
// Normal size, the other states stored before the field inherit it, and a
// value stored on the desktop moves into the set in use. Only the Buttons
// part of the other buttons has the field.
{
    const normalId = 'otherButtons-buttons-normal';
    const old = normalizeSet({name: 'Old', partsRevision: SET_PARTS_REVISION, styles: {
        [normalId]: {options: {'other-button-icon-size': 24}},
        'otherButtons-buttons-hover': {background: {source: 'custom', color: 'rgb(1,2,3)'}},
        'otherButtons-buttons-pressed': {inherit: ['padding'], radius: 2},
    }});
    const theme = normalizeSet({name: 'Theme', styles: {[normalId]: {options: {'other-button-icon-size': 0}}}});
    const carried = normalizeSet({name: 'Carried', settings: {'other-button-icon-size': '30'}});
    const own = normalizeSet({name: 'Own', styles: {'otherButtons-buttons-hover': {iconSize: 16, radius: 1}}});
    const sizeOf = (set, id) => effectiveStyle(set.styles, id)?.iconSize ?? newStyle('').iconSize;
    const migrated = [newStyle('').iconSize, ...['normal', 'hover', 'pressed', 'active']
        .map(state => sizeOf(old, `otherButtons-buttons-${state}`)),
    'other-button-icon-size' in old.styles[normalId].options, sizeOf(theme, normalId), sizeOf(carried, normalId),
    old.styles['otherButtons-buttons-pressed'].inherit.join(), 'other-button-icon-size' in carried.settings,
    own.styles['otherButtons-buttons-hover'].inherit ?? null,
    JSON.stringify(normalizeSet(old)) === JSON.stringify(old)];
    if (JSON.stringify(migrated) !== JSON.stringify([16, 24, 24, 24, 24, false, 16, 30, 'padding,iconSize', false, null,
        true]))
        throw new Error(`The icon size of the other buttons did not move into their styles: ${JSON.stringify(migrated)}`);

    // The slider runs from 8 to 128 px, the ends of the setting of before.
    const clamped = [200, 2, 'x', 128].map(iconSize => normalizeStyle({iconSize}).iconSize);
    if (JSON.stringify(clamped) !== JSON.stringify([128, 8, 16, 128]))
        throw new Error(`An icon size was not kept within the slider: ${clamped}`);
    const fields = ['otherButtons-buttons-normal', 'otherButtons-buttons-active', 'otherButtons-showDesktop-normal',
        'trayPopups-trayItems-normal', 'appButtons-buttons-normal'].map(id => groupStyleFields(id).has('iconSize'));
    if (JSON.stringify(fields) !== JSON.stringify([true, true, false, false, false]))
        throw new Error(`The icon size row shows on the wrong parts: ${fields}`);
    // An icon size alone leaves the look of the place to the theme.
    if (styleFieldValue(normalizeStyle({iconSize: 24}), 'assigned', null) !== false)
        throw new Error('A style with only an icon size took the look of its place');

    // Each state feeds its key; a state without a style of its own feeds the
    // size it inherits.
    const sized = normalizeSet({name: 'Sized', partsRevision: SET_PARTS_REVISION, styles: {
        [normalId]: {iconSize: 128},
        'otherButtons-buttons-hover': {iconSize: 40, inherit: INHERIT_FIELDS.filter(field => field !== 'iconSize')},
    }});
    main.set_string('style-library', JSON.stringify({version: 2, sets: {sized}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:sized', sized)));
    const sizedKeys = createRoutedSettings(main, legacy);
    const fed = ['', '-hover', '-pressed', '-active'].map(state => sizedKeys.get_int(`other-button-style-icon-size${state}`));
    sizedKeys.destroy();
    for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
        main.reset(key);
    if (JSON.stringify(fed) !== JSON.stringify([128, 40, 40, 40]))
        throw new Error(`The icon size keys were fed ${fed}`);

    // A desktop value of before moves into the set in use; 0 only resets.
    const desktop = [];
    for (const value of [22, 0]) {
        main.set_int('other-button-icon-size', value);
        createRoutedSettings(main, legacy).destroy();
        const sets = Object.values(JSON.parse(main.get_string('style-library')).sets ?? {});
        desktop.push(sets.map(set => set.styles[normalId]?.iconSize ?? null).join(), main.get_user_value('other-button-icon-size'));
        for (const key of ['style-library', 'style-assignments', 'style-options-migrated'])
            main.reset(key);
    }
    if (JSON.stringify(desktop) !== JSON.stringify(['22', null, '', null]))
        throw new Error(`The desktop icon size of before did not move into the set in use: ${JSON.stringify(desktop)}`);
}

// A hover card style stored before the hovered or selected window card drew
// the text of its style (parts revision 10) inherits the text, font and
// alignment it left empty, so the card follows Normal; a field it holds
// stays its own, and a set of the new revision is left as it is. A stored
// copy of a built-in set follows too.
{
    const {librarySet, parseLibrary} = await import('../src/shared/styles.js');
    const red = {source: 'custom', color: 'rgb(255,0,0)', transparency: 0};
    const stored = revision => ({name: 'Cards', partsRevision: revision, styles: {
        'altTab-cards-normal': {textHalign: 'left', text: red},
        'altTab-cards-hover': {radius: 4},
        'windowPopups-cards-hover': {radius: 4, font: {family: 'Serif', size: null, weight: null, italic: false},
            inherit: ['border']},
    }});
    const before = normalizeSet(stored(9)).styles;
    if (JSON.stringify(before['altTab-cards-hover'].inherit) !== JSON.stringify(['text', 'font', 'textAlign']) ||
        JSON.stringify(before['windowPopups-cards-hover'].inherit) !== JSON.stringify(['border', 'text', 'textAlign']))
        throw new Error(`Hover cards of before inherit ${JSON.stringify([before['altTab-cards-hover'].inherit,
            before['windowPopups-cards-hover'].inherit])}`);
    const hover = effectiveStyle(before, 'altTab-cards-hover');
    if (hover.textHalign !== 'left' || hover.text.color !== 'rgb(255,0,0)')
        throw new Error('A hover card of before does not draw the text of Normal');
    const current = normalizeSet(stored(SET_PARTS_REVISION)).styles;
    if (current['altTab-cards-hover'].inherit ||
        JSON.stringify(current['windowPopups-cards-hover'].inherit) !== JSON.stringify(['border']))
        throw new Error('A hover card of the current revision with fields reset on purpose was changed');
    const copy = JSON.parse(JSON.stringify(BUILTIN_SETS.darkAcrylic));
    copy.partsRevision = 9;
    copy.styles['altTab-cards-hover'] = {...copy.styles['altTab-cards-hover'], inherit: ['blur']};
    const library = parseLibrary(JSON.stringify({version: 2, sets: {}, builtinSets: {darkAcrylic: copy}}));
    const card = effectiveStyle(librarySet(library, 'builtin:darkAcrylic').styles, 'altTab-cards-hover');
    if (card.textHalign !== 'left')
        throw new Error(`A stored copy of Dark Acrylic of before aligns the hovered title ${card.textHalign}`);
}

// A built-in set stores only what the user changed (styles.js:
// builtinSetChanges), laid over the set as it ships now when read. A full
// copy stored before keeps only the values no version of the set shipped
// (builtinSetHistory.json): the user's library of 2026-12-24 held Light
// Acrylic with 24 values of older versions and one own change (the taskbar
// Acrylic with grain 30), and Original Light with 90 older values and a
// Start menu footer style it never shipped.
{
    const {StyleSetCapture} = await import('../src/shared/styleSetState.js');
    const {ORIGINAL_SETS} = await import('../src/shared/builtinOriginalSets.js');
    const {
        applySet, builtinSetRef, duplicateSet, editedStyle, exportSet, isBuiltinSetChanged, librarySet, parseLibrary,
        putSet, restoreSet, serializeLibrary,
    } = await import('../src/shared/styles.js');
    const dump = new GLib.KeyFile();
    dump.load_from_file(`${GLib.get_current_dir()}/tests/fixtures/user-library-2026-12-24.ini`, GLib.KeyFileFlags.NONE);
    const dumped = key => GLib.Variant.parse(null, dump.get_value('/', key), null, null);
    main.set_string('style-library', dumped('style-library').deepUnpack());
    main.set_value('style-assignments', dumped('style-assignments'));
    createRoutedSettings(main, legacy).destroy();
    const stored = () => JSON.parse(main.get_string('style-library')).builtinSets;
    const expectStored = (id, expected, what) => {
        if (JSON.stringify(stored()[id]) !== JSON.stringify(expected))
            throw new Error(`${what}: ${JSON.stringify(stored()[id])}`);
    };
    const changes = styles => ({changes: 1, partsRevision: SET_PARTS_REVISION, styles});
    const acrylic = {own: {highlightEffect: {id: 'acrylic', options: {blurStrength: 60, saturation: 40, grain: 30}}}};
    expectStored('lightAcrylic', changes({'taskbar-bar-normal': acrylic}),
        'The stored Light Acrylic of the user kept more than the taskbar Acrylic');
    const footer = stored().originalLight?.styles?.['startMenu-footer-normal']?.own ?? {};
    if (JSON.stringify(Object.keys(stored().originalLight.styles)) !== '["startMenu-footer-normal"]' ||
        JSON.stringify(Object.keys(footer)) !== '["background","text"]' || footer.background.color !== 'rgb(154,153,150)')
        throw new Error(`The stored Original Light of the user: ${JSON.stringify(stored().originalLight)}`);
    const library = () => parseLibrary(main.get_string('style-library'));
    const light = builtinSetRef('lightAcrylic');
    if (!isBuiltinSetChanged(library(), light) || !isBuiltinSetChanged(library(), builtinSetRef('originalLight')) ||
        isBuiltinSetChanged(library(), builtinSetRef('darkAcrylic')))
        throw new Error('The sets the user changed do not read as changed');

    // The stored copy of Original Light holds the Open style of the other
    // buttons, a state that went (N8): it is dropped quietly when the set is
    // read, applied, exported and imported, and an older full copy of an
    // Original set that differs from the shipped one only in that style
    // reads as unchanged.
    if (!dumped('style-library').deepUnpack().includes('"otherButtons-buttons-open"'))
        throw new Error('The user library no longer holds the Open style of the other buttons');
    {
        const {importSet} = await import('../src/shared/styles.js');
        const retiredId = 'otherButtons-buttons-open';
        const originalLight = builtinSetRef('originalLight');
        const read = librarySet(library(), originalLight);
        const exportedOriginal = exportSet(read);
        const imported = importSet(parseLibrary(''), JSON.parse(JSON.stringify({
            ...exportedOriginal, styles: {...exportedOriginal.styles, [retiredId]: {background: {source: 'custom', color: 'rgb(255,0,0)'}}},
        })));
        applySet(main, originalLight, read);
        const assigned = Object.values(main.get_value('style-assignments').deepUnpack());
        if (retiredId in read.styles || retiredId in exportedOriginal.styles ||
            retiredId in librarySet(imported.library, imported.ref).styles || assigned.some(ref => ref.endsWith(retiredId)))
            throw new Error('The Open style of the other buttons stayed in a set read, exported, imported or applied');
        for (const id of Object.keys(ORIGINAL_SETS)) {
            const ref = builtinSetRef(id);
            const copy = JSON.parse(JSON.stringify(librarySet(parseLibrary(''), ref)));
            copy.styles[retiredId] = {background: {source: 'custom', color: 'rgba(255,255,255,0.2785)'}};
            const old = parseLibrary(JSON.stringify({version: 2, sets: {}, builtinSets: {[id]: copy}}));
            if (isBuiltinSetChanged(old, ref) || retiredId in librarySet(old, ref).styles)
                throw new Error(`An older copy of ${id} with the Open style of the other buttons reads as changed`);
        }
        main.set_string('style-library', dumped('style-library').deepUnpack());
        main.set_value('style-assignments', dumped('style-assignments'));
        createRoutedSettings(main, legacy).destroy();
    }

    // The stored copy held the blur of the bars and popups and their empty
    // surface effects, values Light Acrylic shipped before (user report
    // 2026-12-24): read now, it draws Acrylic and no blur on every surface
    // as it ships, the taskbar with the user's own grain 30.
    const {drawsSurfaceEffect} = await import('../src/shared/builtinSetUpgrade.js');
    const readLight = librarySet(library(), light).styles;
    const shippedLight = librarySet(parseLibrary(''), light).styles;
    const surfaceIds = Object.keys(shippedLight).filter(drawsSurfaceEffect);
    const misdrawn = surfaceIds.filter(id => {
        const drawn = effectiveStyle(readLight, id);
        const expected = id === 'taskbar-bar-normal'
            ? acrylic.own.highlightEffect : effectiveStyle(shippedLight, id).highlightEffect;
        const surface = /-(bar|popups|tooltips)-normal$/.test(id);
        return drawn.blur.enabled || !sameJson(drawn.highlightEffect, expected) ||
            (surface && drawn.highlightEffect?.id !== 'acrylic');
    });
    if (surfaceIds.length < 10 || misdrawn.length)
        throw new Error(`The stored Light Acrylic of the user draws a blur or no Acrylic on ${misdrawn.join(' ')}`);

    // A later change of the shipped set reaches the fields the user never
    // touched, of a stored copy of before too, even in the style the user
    // changed.
    const shippedBar = BUILTIN_SETS.lightAcrylic.styles['taskbar-bar-normal'];
    const shippedCards = BUILTIN_SETS.lightAcrylic.styles['altTab-cards-normal'];
    BUILTIN_SETS.lightAcrylic.styles['taskbar-bar-normal'] = {...shippedBar, radius: 21};
    BUILTIN_SETS.lightAcrylic.styles['altTab-cards-normal'] = {...shippedCards, textHalign: 'right'};
    try {
        const bar = librarySet(library(), light).styles['taskbar-bar-normal'];
        const cards = librarySet(library(), light).styles['altTab-cards-normal'];
        if (bar.radius !== 21 || bar.highlightEffect?.options.grain !== 30 || cards.textHalign !== 'right')
            throw new Error(`A shipped change did not reach the changed Light Acrylic: ${JSON.stringify([bar, cards.textHalign])}`);
        const copy = JSON.parse(JSON.stringify(librarySet(parseLibrary(''), light)));
        copy.styles['altTab-cards-normal'].textHalign = 'center';
        copy.styles['taskbar-bar-normal'].radius = 7;
        const oldCopy = parseLibrary(JSON.stringify({version: 2, sets: {}, builtinSets: {lightAcrylic: copy}}));
        const read = librarySet(oldCopy, light).styles;
        if (read['altTab-cards-normal'].textHalign !== 'right' || read['taskbar-bar-normal'].radius !== 7)
            throw new Error('A stored copy of before kept an older shipped value or lost the own one');
    } finally {
        BUILTIN_SETS.lightAcrylic.styles['taskbar-bar-normal'] = shippedBar;
        BUILTIN_SETS.lightAcrylic.styles['altTab-cards-normal'] = shippedCards;
    }

    // A field the user turns inherited or own is a change, a removed style
    // and a removed or changed setting too; changed back, nothing is stored.
    const edited = JSON.parse(JSON.stringify(librarySet(parseLibrary(''), builtinSetRef('darkAcrylic'))));
    const hover = edited.styles['appButtons-buttons-hover'];
    const inheritedField = INHERIT_FIELDS.find(field => hover.inherit?.includes(field));
    const ownField = INHERIT_FIELDS.find(field => !hover.inherit?.includes(field));
    hover.inherit = [...hover.inherit.filter(field => field !== inheritedField), ownField];
    delete edited.styles['tooltips-tooltips-normal'];
    const [settingKey] = Object.keys(edited.settings);
    delete edited.settings[settingKey];
    edited.settings['panel-group-spacing-test'] = "'x'";
    const dark = builtinSetRef('darkAcrylic');
    const withEdits = putSet(parseLibrary(''), dark, edited);
    const darkChanges = JSON.parse(serializeLibrary(withEdits)).builtinSets.darkAcrylic;
    if (JSON.stringify(darkChanges.styles['appButtons-buttons-hover'].inherit) !== JSON.stringify([ownField]) ||
        !(inheritedField in darkChanges.styles['appButtons-buttons-hover'].own) ||
        darkChanges.styles['tooltips-tooltips-normal'] !== null ||
        JSON.stringify(darkChanges.dropSettings) !== JSON.stringify([settingKey]) ||
        Object.keys(darkChanges.styles).length !== 2)
        throw new Error(`Dark Acrylic stored its changes as ${JSON.stringify(darkChanges)}`);
    const reread = librarySet(parseLibrary(serializeLibrary(withEdits)), dark);
    if (!sameJson(reread.styles, normalizeSet(edited).styles) || settingKey in reread.settings)
        throw new Error('The stored changes of Dark Acrylic read back differently');
    const back = putSet(withEdits, dark, librarySet(parseLibrary(''), dark));
    if ('darkAcrylic' in JSON.parse(serializeLibrary(back)).builtinSets)
        throw new Error('Dark Acrylic changed back still stores changes');

    // A duplicate and an export of a changed built-in set are complete.
    const exported = exportSet(librarySet(library(), light));
    if (!exported.styles['tooltips-tooltips-normal'] || exported.styles['taskbar-bar-normal'].highlightEffect?.options.grain !== 30)
        throw new Error('The export of a changed built-in set is not the whole set');
    const twin = duplicateSet(library(), light, 'Twin');
    if (!sameJson(librarySet(twin.library, twin.ref).styles, librarySet(library(), light).styles))
        throw new Error('The duplicate of a changed built-in set is not the whole set');

    // A desktop with Dark or Light Acrylic from before their new designs
    // (2026-12-26), whose styles had fewer places, and one no longer in
    // them: it draws the new design in full, still in use, and keeps the
    // user's own changes on it.
    const older = ref => ({
        ...Object.fromEntries(Object.entries(setAssignments(ref, librarySet(parseLibrary(''), ref)))
            .filter(([, styleRef]) => !/-(open|running)$|\/(startMenu-|trayPopups-trayItems-active$)/.test(styleRef))),
        highlightFocusHover: `${ref}/appButtons-buttons-focusedHover`,
    });
    for (const id of ['darkAcrylic', 'lightAcrylic']) {
        const ref = builtinSetRef(id);
        for (const own of [null, {radius: 3}]) {
            const builtinSets = own ? {[id]: changes({'tooltips-tooltips-normal': {own}})} : {};
            main.set_string('style-library', JSON.stringify({version: 2, sets: {}, builtinSets}));
            main.set_value('style-assignments', new GLib.Variant('a{ss}', older(ref)));
            createRoutedSettings(main, legacy).destroy();
            const set = librarySet(library(), ref);
            const tooltip = {...librarySet(parseLibrary(''), ref).styles['tooltips-tooltips-normal'], ...own};
            if (!isSetInUse(ref, set, main.get_value('style-assignments').deepUnpack()) ||
                isBuiltinSetChanged(library(), ref) !== Boolean(own) ||
                !sameJson(set.styles['tooltips-tooltips-normal'], tooltip))
                throw new Error(`A desktop with the old ${id}, own changes ${JSON.stringify(own)}, did not take the new design`);
        }
    }

    // Two borders the user gave Dark Acrylic were replaced by the white one
    // of the whole set, and a grain by none, each at its own revision
    // (2026-12-28): stored before, they follow the set; another border, or
    // the same one chosen since, stays.
    const border = (source, transparency) => ({own: {border: {source, color: 'rgb(255,255,255)', width: 1, transparency}}});
    const bordered = (partsRevision, miniature) => {
        const grain = {own: {highlightEffect: {id: 'acrylic', options: {blurStrength: 60, luminosity: 60, grain: 30}}}};
        const styles = {'appPopups-items-active': border('dominant', 80), 'altTab-miniatures-normal': miniature,
            'windowPopups-cards-attention': grain};
        const text = JSON.stringify({version: 2, sets: {}, builtinSets: {darkAcrylic: {...changes(styles), partsRevision}}});
        return Object.keys(JSON.parse(serializeLibrary(parseLibrary(text))).builtinSets.darkAcrylic?.styles ?? {});
    };
    if (bordered(10, border('dominant', 50)).length ||
        !sameJson(bordered(10, border('accent', 50)), ['altTab-miniatures-normal']) ||
        !sameJson(bordered(11, border('dominant', 50)), ['appPopups-items-active', 'altTab-miniatures-normal']) ||
        bordered(SET_PARTS_REVISION, border('dominant', 50)).length !== 3)
        throw new Error('The replaced values of Dark Acrylic do not follow the set, or a chosen one went');

    // The values Dark Acrylic took from the user (2026-12-30) leave no change
    // where they are stored, nor does the gray they had given the focused app,
    // which is full color now; another luminosity stays.
    const taken = luminosity => {
        const own = value => ({own: {highlightEffect: {id: 'acrylic', options: {blurStrength: 100, luminosity: value, grain: 0}}}});
        const text = JSON.stringify({version: 2, sets: {}, builtinSets: {darkAcrylic: {...changes({
            'taskbar-bar-normal': {own: {...own(0).own, background: {source: 'custom', color: 'rgb(0,0,0)', transparency: 20,
                gradient: {enabled: false, source: 'custom', color: 'rgba(0,0,0,0.651)', angle: 180, midpoint: 5}}}},
            'appButtons-buttons-hover': own(0), 'appButtons-buttons-active': own(luminosity),
            'trayPopups-popups-normal': {own: {'tray-overflow-menu-icon-size': 18}},
        }), partsRevision: 15}}});
        const effect = librarySet(parseLibrary(text), dark).styles['appButtons-buttons-active'].highlightEffect;
        return [isBuiltinSetChanged(parseLibrary(text), dark), effect.options.saturation];
    };
    if (!sameJson([100, 90].map(taken), [[false, 100], [true, 10]]))
        throw new Error(`The new values of Dark Acrylic left ${JSON.stringify([100, 90].map(taken))}`);

    // The faint border of an app button asking for attention that the set
    // shipped that day follows the stronger one; another, or the same chosen
    // since, stays.
    const attentionBorder = (partsRevision, colorTransparency) => {
        const own = {border: {source: 'dominant', color: 'rgb(255,255,255)', width: 1, colorTransparency, transparency: 0}};
        const text = JSON.stringify({version: 2, sets: {}, builtinSets: {darkAcrylic:
            {...changes({'appButtons-buttons-attention': {own}}), partsRevision}}});
        return librarySet(parseLibrary(text), dark).styles['appButtons-buttons-attention'].border.colorTransparency;
    };
    const borders = [attentionBorder(17, 83), attentionBorder(17, 60), attentionBorder(SET_PARTS_REVISION, 83)];
    if (!sameJson(borders, [40, 60, 83]))
        throw new Error(`The stored attention borders of Dark Acrylic are ${JSON.stringify(borders)}`);

    // The navy shadows the user had set in Light Acrylic follow the one black
    // shadow of the set (2026-12-29); any other shadow stays.
    const shaded = transparency => {
        const shadow = {color: 'rgb(38,58,104)', transparency, size: 0, spread: 4, offset: 0, angle: 180};
        const text = JSON.stringify({version: 2, sets: {}, builtinSets: {lightAcrylic:
            {...changes({'appButtons-buttons-hover': {own: {shadow}}}), partsRevision: 12}}});
        return isBuiltinSetChanged(parseLibrary(text), light);
    };
    if (shaded(75) || !shaded(74))
        throw new Error('The replaced shadow of Light Acrylic does not follow the set, or a chosen one went');

    // Tray menu sizes the user had changed to what the Acrylic sets ship now
    // (2026-12-29) leave no change; other sizes stay.
    const traySized = spacing => {
        const sides = side => ({top: side, right: side, bottom: side, left: side});
        const text = JSON.stringify({version: 2, sets: {}, builtinSets: {darkAcrylic: changes({
            'trayPopups-popups-normal': {own: {padding: sides(8), 'tray-overflow-menu-spacing': spacing}},
            'trayPopups-trayItems-normal': {own: {padding: sides(6)}}})}});
        return isBuiltinSetChanged(parseLibrary(text), builtinSetRef('darkAcrylic'));
    };
    if (traySized(12) || !traySized(11))
        throw new Error('A tray menu size equal to the shipped one stays a change, or another one went');

    // An Open style stored while only the Start button drew it, and only its
    // Background and Border, keeps those and stays on the Start button, so an
    // open folder keeps its Hover or Focused hover; an edit gives it to both.
    const openId = 'appButtons-buttons-open';
    const openShadow = {color: 'rgb(1,2,3)', transparency: 0, size: 1, spread: 1, offset: 0, angle: 180};
    const openStyle = {background: {source: 'custom', color: 'rgb(9,9,9)', transparency: 0},
        shadow: openShadow, radius: 20, inherit: ['border']};
    const openPlaces = set => Object.keys(set.elements).filter(place => set.elements[place] === openId).sort();
    const openSet = (style, partsRevision) => normalizeSet({name: 'Open', partsRevision, styles: {[openId]: style}});
    const kept = openSet(openStyle, 12);
    const keptStyle = kept.styles[openId];
    if (!sameJson(openPlaces(kept), ['startButtonHighlightOpen']) || keptStyle.background.color !== 'rgb(9,9,9)' ||
        !['border', 'shadow', 'radius'].every(field => keptStyle.inherit.includes(field)) ||
        openId in openSet({shadow: openShadow, inherit: INHERIT_FIELDS.filter(field => field !== 'shadow')}, 12).styles)
        throw new Error(`An Open style of before reads as ${JSON.stringify(keptStyle)} on ${openPlaces(kept)}`);
    const editedOpen = editedStyle({...keptStyle, radius: 9, inherit: keptStyle.inherit.filter(field => field !== 'radius')},
        keptStyle, null);
    if (!sameJson(openPlaces(openSet(editedOpen, SET_PARTS_REVISION)),
        ['iconOpen', 'startButtonHighlightOpen', 'topPanelIconOpen']) ||
        !editedStyle(keptStyle, editedOpen, keptStyle).startOnly)
        throw new Error('An edited Open style does not draw on folders, or one put back does');
    const originalDark = builtinSetRef('originalDark');
    const openChange = partsRevision => librarySet(parseLibrary(JSON.stringify({version: 2, sets: {}, builtinSets:
        {originalDark: {...changes({[openId]: {own: {background: openStyle.background, shadow: openShadow,
            ...partsRevision > 12 ? {startOnly: false} : {}}}}), partsRevision}}})), originalDark);
    if (openPlaces(openChange(12)).length !== 1 || !openChange(12).styles[openId].inherit.includes('shadow') ||
        openPlaces(openChange(SET_PARTS_REVISION)).length !== 3 ||
        !openChange(SET_PARTS_REVISION).styles[openId].shadow)
        throw new Error('The stored changes of the Open style of Original Dark read back wrong');

    // Applying the set as it ships and capturing the desktop into it keeps
    // it unchanged: nothing is stored.
    main.set_string('style-library', serializeLibrary(restoreSet(library(), builtinSetRef('originalLight'))));
    for (const id of [...Object.keys(BUILTIN_SETS), ...Object.keys(ORIGINAL_SETS)]) {
        const ref = builtinSetRef(id);
        main.set_string('style-library', serializeLibrary(restoreSet(library(), ref)));
        applySet(main, ref, librarySet(library(), ref));
        const capture = new StyleSetCapture(main);
        capture.capture();
        capture.destroy();
        if (id in stored())
            throw new Error(`Applying ${id} as shipped stored changes: ${JSON.stringify(stored()[id])}`);
    }
    main.reset('style-library');
    main.reset('style-assignments');
}

// What the Transparency of a Background meant before parts revision 15 is
// converted once, however the value was stored (review of 2026-12-29).
{
    const {SET_PARTS_REVISION, WHOLE_BACKGROUND_REVISION, builtinSetChanges, builtinSetRef,
        importSet, librarySet, normalizeSet, parseLibrary} = await import('../src/shared/styles.js');
    const {STYLE_OPTIONS_MIGRATED_KEY} = await import('../src/shared/styleOptions.js');
    const {drawnPlaceStyle, styleFieldValue} = await import('../src/shared/stylePlaces.js');
    const {moveSetColors, setInUse} = await import('../src/shared/stylePartMigration.js');
    const {DESIGNS} = await import('../tools/builtin-sets.js');
    const problems = [];
    const expect = (what, actual, wanted) => {
        if (!sameJson(actual, wanted))
            problems.push(`${what}: ${JSON.stringify(actual)}, not ${JSON.stringify(wanted)}`);
    };
    const custom = (color, more = {}) => ({source: 'custom', color, transparency: 0, ...more});
    const reset = () => ['style-library', 'style-assignments', STYLE_OPTIONS_MIGRATED_KEY].forEach(key => main.reset(key));
    // The set in use after an upgrade of the desktop.
    const upgraded = () => {
        const routed = createRoutedSettings(main, legacy);
        const set = librarySet(parseLibrary(main.get_string('style-library')), setInUse(routed));
        routed.destroy();
        return set;
    };

    // A full copy of a built-in set without the effect of the bar, as one version
    // had it, and with a radius of its own: its Background is the shipped one
    // of its version, and no edit.
    const bar = 'taskbar-bar-normal';
    const shipped = normalizeSet({...BUILTIN_SETS.darkAcrylic, partsRevision: WHOLE_BACKGROUND_REVISION - 1, styles:
        {...BUILTIN_SETS.darkAcrylic.styles, [bar]: DESIGNS.darkAcrylic.styles[bar]}}, {wholeBackgrounds: false});
    Object.assign(shipped.styles[bar], {highlightEffect: null, radius: 77});
    const copied = parseLibrary(JSON.stringify({version: 2, sets: {}, builtinSets:
        {darkAcrylic: {...shipped, partsRevision: WHOLE_BACKGROUND_REVISION - 1}}}));
    expect('The edits of a full copy', Object.fromEntries(Object.entries(builtinSetChanges('darkAcrylic',
        librarySet(copied, builtinSetRef('darkAcrylic')))?.styles ?? {}).map(([id, {own}]) => [id, Object.keys(own)])),
    {[bar]: ['radius']});

    // An effect of before that the desktop still stores beside the set.
    reset();
    const hover = 'appButtons-buttons-hover';
    const hovered = normalizeSet({name: 'Hover', partsRevision: 8,
        styles: {[hover]: {background: custom('rgb(220,20,20)', {transparency: 75})}}}, {wholeBackgrounds: false});
    main.set_string('style-library', JSON.stringify({version: 2, sets: {hovered: {...hovered, partsRevision: 8}}, builtinSets: {}}));
    main.set_value('style-assignments', new GLib.Variant('a{ss}', setAssignments('user:hovered', hovered)));
    main.set_string('taskbar-highlight-style', 'mica');
    const {background: micaFill, highlightEffect: mica} = upgraded().styles[hover];
    expect('Under a stored effect', [micaFill.color, micaFill.transparency, mica?.id], ['rgba(220,20,20,0.251)', 0, 'mica']);

    // The colors of a badge keep their own alpha, and its border its width
    // and transparency; also where only the GNOME panel stored them, or a set
    // file does.
    reset();
    const badge = 'appButtons-badges-normal';
    const stored = {'notification-badge-color': "'rgba(255,0,0,0.5)'", 'notification-badge-gradient-enabled': 'true',
        'notification-badge-gradient-color': "'rgba(0,0,255,0.2)'", 'notification-badge-transparency': '40',
        'notification-badge-blur-enabled': 'true', 'notification-badge-border-enabled': 'true',
        'notification-badge-border-width': '3', 'notification-badge-border-transparency': '80'};
    const badgeLook = set => {
        const {background, border, blur} = set?.styles[badge] ?? normalizeSet({styles: {x: {}}}).styles.x;
        return [background.color, background.gradient.color, background.transparency, border.width, border.transparency, blur.enabled]
            .map(value => typeof value === 'string' ? Number(value.match(/([\d.]+)\)$/)[1]).toFixed(2) : value);
    };
    const wantedBadge = ['0.30', '0.12', 0, 3, 80, true];
    for (const [key, value] of Object.entries(stored))
        main.set_value(key, GLib.Variant.parse(null, value, null, null));
    expect('The badge of the desktop', badgeLook(upgraded()), wantedBadge);
    reset();
    new Gio.Settings({schema_id: `${main.schema_id}.default-panel`})
        .set_string('default-panel-window-notification-badge-color', 'rgb(33,22,11)');
    expect('A badge of the GNOME panel alone', upgraded()?.styles[badge]?.background.color, 'rgb(33,22,11)');
    // Interrupted before the places used the new set, it goes on with that set.
    main.reset('style-assignments');
    main.set_string('notification-badge-color', 'rgb(33,22,11)');
    upgraded();
    expect('The sets of an interrupted upgrade', Object.keys(parseLibrary(main.get_string('style-library')).sets).length, 1);
    reset();
    // A broken color of a set file is none.
    const {background: broken, shadow} = normalizeSet({styles: {[hover]: {
        background: custom('rgba(1,2,3,.)'), shadow: {color: 'rgba(,,,)'}}}}).styles[hover];
    expect('Broken colors', [broken.color === 'rgba(1,2,3,.)', shadow.color], [false, 'rgb(0,0,0)']);
    const imported = importSet(parseLibrary(''), {format: 'simple-taskbar-style-set', version: 2, name: 'File',
        partsRevision: 4, settings: stored});
    expect('The badge of a set file', badgeLook(librarySet(moveSetColors(imported.library, main), imported.ref)), wantedBadge);

    // An Open style drew nothing, or left the Start button the look of Hover,
    // because of fields that did not show; it still does.
    const open = 'appButtons-buttons-open';
    const opened = (hoverStyle, openStyle) => {
        const {styles} = normalizeSet({partsRevision: 12, styles: {[hover]: hoverStyle, [open]: openStyle}});
        const drawn = open in styles && drawnPlaceStyle('startButtonHighlightOpen', effectiveStyle(styles, open));
        return drawn && [drawn.background.color, drawn.background.transparency];
    };
    const allBut = (...own) => INHERIT_FIELDS.filter(field => !own.includes(field));
    expect('Open that drew nothing', opened({background: custom('rgb(11,22,33)'), highlightEffect: {id: 'mica'}},
        {inherit: ['border']}), ['rgba(0,0,0,0)', 0]);
    expect('Open that drew Hover', opened({background: custom('rgb(11,22,33)')},
        {highlightEffect: {id: 'mica'}, inherit: allBut('background', 'border', 'highlightEffect')}), false);

    // The border a bar without a touching window hid at 100 %.
    const {styles: bars} = normalizeSet({partsRevision: 12, styles: {
        [bar]: {background: custom('rgb(1,2,3)', {transparency: 100}), border: custom('rgb(255,255,255)'), highlightEffect: {id: 'mica'}},
        'taskbar-bar-touched': {background: custom('rgb(9,9,9)'), inherit: allBut('background')}}});
    expect('The borders of a dynamic bar', [bars[bar], bars['taskbar-bar-touched']].map(({border}) => [border.source, border.color]),
        [['theme', 'rgb(255,255,255)'], ['custom', 'rgb(255,255,255)']]);

    // A text and an indicator of Icon Dominant ignored their Transparency; a
    // state that inherits them follows, and a value of now stays.
    const faint = {source: 'dominant', color: 'rgb(9,9,9)', transparency: 60};
    const [running, active] = ['appButtons-indicators-running', 'appButtons-indicators-active'];
    const iconColors = partsRevision => {
        const {styles} = normalizeSet({partsRevision, styles: {
            [hover]: {text: faint, background: faint}, 'appButtons-buttons-pressed': {inherit: allBut('radius'), radius: 3},
            [running]: {background: faint}, [active]: {inherit: allBut('radius'), radius: 3}}});
        return [...['text', 'background'].map(field => effectiveStyle(styles, 'appButtons-buttons-pressed')[field].transparency),
            ...[running, active].map(id => styleFieldValue(effectiveStyle(styles, id), 'dominantOpacity', null))];
    };
    expect('Icon Dominant of before', iconColors(WHOLE_BACKGROUND_REVISION - 1), [0, 60, 100, 100]);
    expect('Icon Dominant of now', iconColors(SET_PARTS_REVISION), [60, 60, 40, 40]);
    reset();
    if (problems.length)
        throw new Error(`Converting the Transparency of before: ${problems.join('; ')}`);
}

function sameJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}
