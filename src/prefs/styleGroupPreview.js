// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import Cairo from 'cairo';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {folderIconMembers} from '../shared/folderIconStyles.js';
import {drawRunningIndicatorMarks} from '../shared/runningIndicatorSettings.js';
import {
    ALT_TAB_CLOSE_BUTTON_KEYS,
    ALT_TAB_ICON_KEYS,
    WINDOW_CLOSE_BUTTON_KEYS,
    WINDOW_PREVIEW_ICON_KEYS,
    WINDOW_MINIATURE_HEIGHT_KEY,
    WINDOW_MINIATURE_WIDTH_KEY,
} from '../shared/styleOptionPages/windowPopups.js';
import {OPTION_KEYS} from '../shared/styleOptions.js';
import {GROUP_STYLES, groupStyleId, stateTitle} from '../shared/styleGroups.js';
import {STYLE_LIBRARY_KEY, librarySet} from '../shared/styles.js';
import {effectiveStyle} from '../shared/styleInheritance.js';
import {drawnPlaceStyle} from '../shared/stylePlaces.js';
import {THEME_SURFACE} from '../shared/surfaceStyle.js';
import {DEFAULT_PANEL_BACKGROUND} from '../shared/styleUtils.js';
import {outlinePoint} from '../shared/iconOutline.js';
import {ATTENTION_PLACE_KEYS, SPARK_PATH} from '../shared/windowAttentionSettings.js';
import {usesLightAppearance} from './barAppearancePreview.js';
import {roundedRectangle} from './choiceCards.js';
import {createPreviewArea} from './featurePreview.js';
import {
    EXTRA_APP_ICONS,
    PREVIEW_APP_ICONS,
    createPreviewIconLookup,
    paintPreviewIcon,
    sampleIconColor,
    sampleIconOutline,
} from './previewIcons.js';
import {readLibrary} from './styleNames.js';
import {
    accentColor,
    cairoColor,
    insetRect,
    labelSize,
    paintElement,
    paintIconShadow,
    paintLabel,
    resolveLook,
} from './stylePreviewPaint.js';
import {newSettings} from '../shared/settingsRegistry.js';

// The preview at the top of a style group page: a small mock of the desktop
// objects of the group, each part drawn in its states with the styles of the
// set. The pointer draws the hover and pressed looks, a click picks the part
// and state below, and a tooltip names them. A scene is a list of elements
// laid out apart from painting, so painting, the pointer and the tests read
// the same boxes; the last element on a point is the one on top.

export const PREVIEW_HEIGHT = 170;
const INSET = 12;
const ICON = 26;
const APPS = [
    PREVIEW_APP_ICONS.editor, PREVIEW_APP_ICONS.files, PREVIEW_APP_ICONS.mail, PREVIEW_APP_ICONS.settings,
    PREVIEW_APP_ICONS.browser, PREVIEW_APP_ICONS.calculator, PREVIEW_APP_ICONS.software, EXTRA_APP_ICONS.music,
];
const STATE_TINT = {normal: 0, running: 0.05, hover: 0.12, pressed: 0.2, active: 0.15, focusedHover: 0.25,
    open: 0.2, attention: 0.08, touched: 0};
const ATTENTION = [1, 0.62, 0.16, 1];
const BADGE = [0.88, 0.2, 0.22, 1];
// The look of the bar in use: that of the Taskbar or of the Dock group.
const barLook = ctx => [ctx.bar === 'dock' ? 'dock' : 'taskbar', 'bar', 'normal'];
// Menus keep the look of the theme: no group styles them.
const MENU_LOOK = ['menus', 'popups', 'normal'];

const box = (x, y, width, height) => ({x, y, width, height});
const grow = (rect, by) => box(rect.x - by, rect.y - by, rect.width + 2 * by, rect.height + 2 * by);
// The wallpaper behind popups, so their transparency shows.
const desktop = (width, height) => ({kind: 'screen', part: null, state: null, rect: box(4, 4, width - 8, height - 8)});
const contains = (rect, x, y) => x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height;
const vertical = padding => padding.top + padding.bottom;
const horizontal = padding => padding.left + padding.right;

// An element: kind says how it is painted; part and state make it pickable,
// look [group, part, state] styles a decoration from another group.
function element(kind, part, state, rect, extra = {}) {
    return {kind, part, state, rect, ...extra};
}

// The look of each part without a style, as the stylesheet draws it.
function themeLook(groupId, partId, state, light) {
    const ink = light ? [0, 0, 0] : [1, 1, 1];
    const text = light ? [0.14, 0.14, 0.15, 1] : [0.96, 0.96, 0.96, 1];
    const tint = alpha => alpha ? [...ink, alpha] : null;
    const surface = THEME_SURFACE[light ? 'light' : 'dark'];
    const channels = ([red, green, blue, alpha]) => [red / 255, green / 255, blue / 255, alpha];
    const plain = {fill: null, border: null, text};
    if (groupId === 'tooltips')
        return {...plain, fill: [0.12, 0.12, 0.13, 0.95], text: [0.96, 0.96, 0.96, 1]};
    if (partId === 'popups') {
        return {
            fill: {start: channels(surface.start), end: channels(surface.end), angle: 180, midpoint: 50},
            border: {color: channels(surface.border), width: 1},
            text,
        };
    }
    // The attention mark of an application button draws over the button.
    if (groupId === 'appButtons' && state === 'attention')
        return {...plain, border: {color: ATTENTION, width: 2}};
    switch (`${groupId}-${partId}`) {
    case 'taskbar-bar':
    case 'dock-bar':
        return {...plain, fill: [...DEFAULT_PANEL_BACKGROUND[light ? 'light' : 'dark'].map(c => c / 255), 1]};
    case 'appPopups-titles':
    case 'windowPopups-titles':
    case 'altTab-titles':
    case 'startMenu-headings':
        return {...plain, text: [...text.slice(0, 3), 0.7]};
    case 'startMenu-footer':
        return {...plain, fill: light ? cairoColor('#e0e5ee') : [24 / 255, 24 / 255, 27 / 255, 0.98]};
    case 'startMenu-search':
        return {...plain, fill: tint(0.08), border: state === 'active'
            ? {color: accentColor(), width: 2} : {color: [...ink, 0.12], width: 1}};
    case 'appButtons-indicators':
        return {...plain, fill: cairoColor(state === 'active'
            ? light ? '#2b82d0' : '#60aef7'
            : light ? '#555a60' : '#8d8d8d')};
    case 'appButtons-badges':
        return {...plain, fill: BADGE, text: [1, 1, 1, 1]};
    // The close button of the preview stylesheet: dark, red while hovered.
    case 'windowPopups-closeButtons':
    case 'altTab-closeButtons':
        return {...plain, fill: state === 'hover' ? [0.88, 0.22, 0.24, 0.92] : [0.08, 0.08, 0.09, 0.72],
            text: [1, 1, 1, 1]};
    case 'appButtons-progress':
        return {...plain, fill: accentColor()};
    case 'appButtons-folderIcons':
        return {...plain, fill: tint(0.1)};
    case 'otherButtons-showDesktop':
        return {...plain, line: [...ink, 0.35], fill: state === 'active' ? [0.38, 0.68, 0.97, 0.25]
            : tint({hover: 0.15, pressed: 0.2}[state] ?? 0)};
    default:
        return {...plain, fill: tint(STATE_TINT[state]),
            border: state === 'attention' ? {color: ATTENTION, width: 2} : null};
    }
}

// A bar along the bottom holding items of the given widths, centred.
function barWith(width, height, widths, ctx, {gap = 4, bottom = 16} = {}) {
    const look = barLook(ctx);
    const {padding} = ctx.shape(...look);
    const inner = Math.max(...widths.map(item => item.height)) + 8;
    const length = widths.reduce((sum, item) => sum + item.width + gap, -gap) + 16 + horizontal(padding);
    const bar = box((width - length) / 2, height - bottom - inner - vertical(padding), length, inner + vertical(padding));
    let x = bar.x + 8 + padding.left;
    const rects = widths.map(item => {
        const rect = box(x, bar.y + padding.top + (inner - item.height) / 2, item.width, item.height);
        x += item.width + gap;
        return rect;
    });
    return {bar: element('bar', null, null, bar, {look, icons: 0}), rects};
}

function appButtonSize(ctx, state) {
    const {padding} = ctx.shape('appButtons', 'buttons', state);
    return {width: ICON + horizontal(padding), height: ICON + vertical(padding)};
}

function indicatorRect(button, ctx, state) {
    const option = key => ctx.option('appButtons', 'indicators', 'running', key);
    const position = option('running-indicator-position');
    const size = option('running-indicator-size');
    const offset = option('running-indicator-offset');
    const length = ICON * 0.8;
    if (position === 'left' || position === 'right') {
        const x = position === 'left' ? button.x + 1 + offset : button.x + button.width - size - 1 - offset;
        return box(x, button.y + (button.height - length) / 2, size, length);
    }
    const y = position === 'top' ? button.y + 1 + offset : button.y + button.height - size - 1 - offset;
    return box(button.x + (button.width - length) / 2, y, length, size);
}

const SCENES = {
    taskbar(width, height, ctx) {
        const split = Math.round(width * 0.6);
        const screens = [box(INSET, INSET, split - INSET * 1.5, height - 2 * INSET),
            box(split + INSET / 2, INSET, width - split - INSET * 1.5, height - 2 * INSET)];
        const elements = [];
        // A dock that does not span the screen is as long as its icons.
        const dock = ctx.bar === 'dock';
        const fits = dock && !ctx.dockSpans;
        ['normal', 'touched'].forEach((state, index) => {
            const screen = screens[index];
            const {padding, margin} = ctx.shape(ctx.group, 'bar', state);
            const icons = index ? 2 : 4;
            const clock = dock ? null : ctx.text('10:24', [ctx.group, 'bar', state], {bold: true});
            const barHeight = Math.max(ICON + 10, clock?.height ?? 0) + vertical(padding);
            const bottom = Math.min(margin.bottom, screen.height - barHeight);
            const y = screen.y + screen.height - bottom - barHeight;
            const width = fits
                ? Math.min(16 + icons * (ICON + 6) + horizontal(padding), screen.width - 16)
                : Math.max(screen.width - margin.left - margin.right, screen.width / 3);
            const x = fits ? screen.x + (screen.width - width) / 2 : screen.x + Math.min(margin.left, screen.width / 3);
            const bar = box(x, y, width, barHeight);
            elements.push(element('screen', null, null, screen));
            if (state === 'touched')
                elements.push(element('window', null, null, box(screen.x + 14, screen.y + 10, screen.width - 28, bar.y - screen.y - 10)));
            elements.push(element('bar', 'bar', state, bar, {icons, clockWidth: clock && Math.max(44, clock.width)}));
        });
        return elements;
    },

    appButtons(width, height, ctx) {
        const states = ['normal', 'running', 'hover', 'pressed', 'active', 'focusedHover', 'open'];
        const sizes = [...states.map(state => appButtonSize(ctx, state)),
            appButtonSize(ctx, 'normal'), appButtonSize(ctx, 'running')];
        const {bar, rects} = barWith(width, height, sizes, ctx, {gap: 6, bottom: 40});
        const buttons = states.map((state, index) =>
            element('appButton', 'buttons', state, rects[index], {app: APPS[index % APPS.length]}));
        const folder = element('folder', 'folderIcons', 'normal', rects[states.length]);
        const attentionRect = rects[states.length + 1];
        const attentionBase = element('appButton', null, null, attentionRect, {look: ['appButtons', 'buttons', 'running'], app: APPS[5]});
        const attention = element('attention', 'buttons', 'attention', attentionRect, {app: APPS[5]});
        const indicators = ['running', 'active'].map(state => {
            const rect = indicatorRect(rects[states.indexOf(state)], ctx, state);
            return element('indicator', 'indicators', state, rect, {hit: grow(rect, 4), count: state === 'running' ? 2 : 1});
        });
        const normal = rects[0];
        const badgeOption = key => ctx.option('appButtons', 'badges', 'normal', `notification-badge-${key}`);
        const position = badgeOption('position');
        const badgeX = position.endsWith('left') ? normal.x - 5
            : position.endsWith('center') ? normal.x + (normal.width - 17) / 2 : normal.x + normal.width - 12;
        const badgeY = position.startsWith('bottom') ? normal.y + normal.height - 12 : normal.y - 5;
        const offsetScale = ICON / 48;
        const badge = element('badge', 'badges', 'normal', box(
            badgeX + badgeOption('offset-x') * offsetScale,
            badgeY + badgeOption('offset-y') * offsetScale,
            17, 17));
        const hover = rects[2];
        const progress = element('progress', 'progress', 'normal', box(hover.x + 4, hover.y + hover.height - 9, hover.width - 8, 5));
        progress.hit = grow(progress.rect, 3);
        return [desktop(width, height), bar, ...buttons, folder, attentionBase, attention, ...indicators, badge, progress];
    },

    otherButtons(width, height, ctx) {
        const items = [['tray', 'normal', 44], ['clock', 'hover', 46], ['system', 'pressed', 44], ['menu', 'active', 60],
            ['system', 'open', 44]];
        const sizes = items.map(([content, state, contentWidth]) => {
            const {padding} = ctx.shape('otherButtons', 'buttons', state);
            const text = content === 'clock' ? ctx.text('10:24', ['otherButtons', 'buttons', state], {bold: true})
                : content === 'menu' ? ctx.text(_('Applications'), ['otherButtons', 'buttons', state])
                    : {width: 0, height: 0};
            return {width: Math.max(contentWidth, text.width) + horizontal(padding),
                height: Math.max(18, text.height) + vertical(padding)};
        });
        const app = appButtonSize(ctx, 'normal');
        // The Show desktop button ends the bar, in the state being edited.
        const {bar, rects} = barWith(width, height, [app, app, ...sizes, {width: 10, height: ICON + 8}], ctx,
            {gap: 6});
        const buttons = items.map(([content, state], index) =>
            element('button', 'buttons', state, rects[index + 2], {content}));
        const anchor = rects[5];
        const menuItems = [_('Documents'), _('Music'), _('Pictures')];
        const menuWidth = Math.max(120, ...menuItems.map(text => ctx.text(text, MENU_LOOK).width + 20 +
            horizontal(ctx.shape(...MENU_LOOK).padding)));
        const menu = element('menu', null, null, box(Math.max(INSET, anchor.x + anchor.width - menuWidth), INSET, menuWidth,
            bar.rect.y - INSET - 8), {look: MENU_LOOK, items: menuItems});
        const showDesktop = rects.at(-1);
        showDesktop.width = bar.rect.x + bar.rect.width - showDesktop.x;
        showDesktop.y = bar.rect.y;
        showDesktop.height = bar.rect.height;
        const showDesktopState = ctx.selection.part === 'showDesktop' ? ctx.selection.state : 'normal';
        return [desktop(width, height), bar, element('appButton', null, null, rects[0], {look: ['appButtons', 'buttons', 'normal'], app: APPS[0]}),
            element('appButton', null, null, rects[1], {look: ['appButtons', 'buttons', 'normal'], app: APPS[1]}),
            menu, ...buttons,
            element('showDesktop', 'showDesktop', showDesktopState, showDesktop, {hit: grow(showDesktop, 2)})];
    },

    appPopups(width, height, ctx) {
        const states = ['normal', 'running', 'hover', 'pressed', 'active', 'focusedHover', 'attention'];
        const {padding} = ctx.shape('appPopups', 'popups', 'normal');
        // Each item as large as its name needs in the font of its state.
        const labels = states.map(state => ctx.text(_('Files'), ['appPopups', 'items', state], {size: 7}));
        const labelHeight = Math.max(12, ...labels.map(label => label.height));
        const cell = states.reduce((size, state, index) => {
            const itemPadding = ctx.shape('appPopups', 'items', state).padding;
            return Math.max(size, labels[index].width + horizontal(itemPadding),
                ICON + labelHeight + vertical(itemPadding));
        }, 50);
        const titleText = ctx.text(_('Office'), ['appPopups', 'titles', 'normal'], {bold: true});
        const titleHeight = Math.max(20, titleText.height);
        // Wide enough for the title, and for the columns that keep every
        // item inside the popup.
        const rowsFit = Math.max(Math.floor((height - 2 * INSET - vertical(padding) - titleHeight) / (cell + 4)), 1);
        const columnsNeeded = Math.ceil(states.length / rowsFit);
        const popup = box(INSET, INSET, Math.min(width - 2 * INSET, Math.max(
            Math.min(width * 0.62, 4 * cell + 24 + horizontal(padding)),
            columnsNeeded * (cell + 4) + 20 + horizontal(padding),
            titleText.width + 12 + horizontal(padding))), height - 2 * INSET);
        const content = insetRect(popup, padding);
        const title = element('title', 'titles', 'normal', box(content.x, content.y, content.width, titleHeight), {text: _('Office')});
        const columns = Math.max(Math.floor((content.width + 4) / (cell + 4)), 1);
        const items = states.map((state, index) => element('item', 'items', state,
            box(content.x + (index % columns) * (cell + 4), content.y + titleHeight + 4 + Math.floor(index / columns) * (cell + 4),
                cell, cell),
            {app: APPS[index], label: true, labelHeight}));
        return [desktop(width, height), element('popup', 'popups', 'normal', popup), title, ...items];
    },

    // The tray icon arrow menu and the application overflow popup, whose
    // items are taskbar buttons.
    trayPopups(width, height, ctx) {
        const {padding} = ctx.shape('trayPopups', 'popups', 'normal');
        const trayStates = ['normal', 'hover', 'pressed', 'active'];
        const trayPopup = box(INSET, INSET, 2 * 36 + 4 + horizontal(padding), 2 * 36 + 4 + vertical(padding));
        const trayContent = insetRect(trayPopup, padding);
        const tray = trayStates.map((state, index) => element('trayItem', 'trayItems', state,
            box(trayContent.x + (index % 2) * 40, trayContent.y + Math.floor(index / 2) * 40, 36, 36), {glyph: index}));
        const app = 40;
        const overflow = box(trayPopup.x + trayPopup.width + 16, INSET,
            3 * app + 2 * 4 + horizontal(padding), app + vertical(padding));
        const overflowContent = insetRect(overflow, padding);
        const apps = [0, 1, 2].map(index => element('appButton', null, null,
            box(overflowContent.x + index * (app + 4), overflowContent.y, app, app),
            {look: ['appButtons', 'buttons', 'running'], app: APPS[index + 3]}));
        return [desktop(width, height), element('popup', 'popups', 'normal', trayPopup), ...tray,
            element('popup', 'popups', 'normal', overflow), ...apps];
    },

    startMenu(width, height, ctx) {
        const {padding} = ctx.shape('startMenu', 'popups', 'normal');
        const menu = box(INSET, INSET, Math.min(width * 0.6, 360), height - 2 * INSET);
        const content = insetRect(menu, padding);
        const appStates = ['normal', 'running', 'hover', 'pressed', 'active', 'attention'];
        // The All apps button and the heading beside it as large as their
        // text needs.
        const allApps = ctx.text(_('All apps'), ['startMenu', 'buttons', 'normal']);
        const allAppsPadding = ctx.shape('startMenu', 'buttons', 'normal').padding;
        const allAppsWidth = Math.min(content.width, Math.max(62, allApps.width + 8 + horizontal(allAppsPadding)));
        const heading = ctx.text(_('Pinned'), ['startMenu', 'headings', 'normal'], {bold: true});
        const headingHeight = Math.max(16, heading.height, allApps.height + vertical(allAppsPadding));
        const appsY = content.y + 28 + headingHeight;
        const appWidth = Math.min(40, (content.width - 5 * 4) / 6);
        const apps = appStates.map((state, index) => element('item', 'apps', state,
            box(content.x + index * (appWidth + 4), appsY, appWidth, 38), {app: APPS[index]}));
        const footerPadding = ctx.shape('startMenu', 'footer', 'normal').padding;
        const footerHeight = Math.min(22 + vertical(footerPadding), Math.max(22, content.height - (appsY - content.y) - 38));
        const footer = box(content.x, content.y + content.height - footerHeight, content.width, footerHeight);
        const footerContent = insetRect(footer, footerPadding);
        const footerButtonWidth = Math.min(30, footerContent.width / 4);
        const buttonStart = footerContent.x + footerContent.width - 2 * footerButtonWidth;
        const buttons = [
            element('button', 'buttons', 'normal', box(content.x + content.width - allAppsWidth, content.y + 28,
                allAppsWidth, headingHeight), {content: 'label', text: _('All apps')}),
            ...['hover', 'pressed'].map((state, index) => element('button', 'buttons', state,
                box(buttonStart + index * footerButtonWidth, footerContent.y, footerButtonWidth, footerContent.height),
                {content: index ? 'power' : 'settings'})),
        ];
        const spotlight = box(menu.x + menu.width + 16, INSET + 10, width - menu.x - menu.width - 16 - INSET, 100);
        const spotlightContent = insetRect(spotlight, padding);
        // Spotlight shows where it has room for its search text and the
        // names of its results.
        const searchNeeds = ctx.text(_('Search'), ['startMenu', 'search', 'active']).width + 18 + 16;
        const resultNeeds = Math.max(...['normal', 'active'].map(state => ctx.text(_('Files'), ['startMenu', 'apps', state])
            .width + 32 + horizontal(ctx.shape('startMenu', 'apps', state).padding)));
        const spotlightFits = spotlight.width > 80 && spotlightContent.width >= Math.max(searchNeeds, resultNeeds);
        const results = ['normal', 'active'].map((state, index) => element('item', 'apps', state,
            box(spotlightContent.x, spotlightContent.y + 30 + index * 30, spotlightContent.width, 28),
            {app: APPS[index + 6], label: true, row: true}));
        return [
            desktop(width, height),
            element('popup', 'popups', 'normal', menu),
            element('search', 'search', 'normal', box(content.x, content.y, content.width, 24)),
            element('heading', 'headings', 'normal', box(content.x, content.y + 28,
                Math.max(heading.width + 12, content.width - allAppsWidth - 4), headingHeight), {text: _('Pinned')}),
            ...apps,
            element('footer', 'footer', 'normal', footer, {text: _('User'), buttonStart}),
            ...buttons,
            ...spotlightFits ? [element('popup', 'popups', 'normal', spotlight),
                element('search', 'search', 'active', box(spotlightContent.x, spotlightContent.y, spotlightContent.width, 24)),
                ...results] : [],
        ];
    },

    // The hover previews: a preview popup above a taskbar icon. Alt-Tab:
    // the grid of window cards.
    windowPopups(width, height, ctx) {
        const hover = ctx.group === 'windowPopups';
        const [popups, titlesPart, cards] = ['popups', 'titles', 'cards'];
        const {padding, margin} = ctx.shape(ctx.group, popups, 'normal');
        const states = ['normal', 'hover', 'pressed', 'attention'];
        const names = [_('Documents'), _('Music'), _('Pictures'), _('Files')];
        // Each card as wide as its title needs.
        const titles = states.map((state, index) => cardTitle(ctx, hover, state, names[index]));
        const cardNeeds = Math.max(...titles.map(title => title.width));
        const elements = [desktop(width, height)];
        let popup = box(INSET, INSET, width - 2 * INSET, height - 2 * INSET);
        if (hover) {
            const icons = [0, 1, 2, 3].map(() => appButtonSize(ctx, 'normal'));
            const {bar, rects} = barWith(width, height, icons, ctx, {gap: 6, bottom: 8});
            const anchor = rects[1];
            const popupWidth = Math.min(width - 2 * INSET, Math.max(4 * 96 + 3 * 8 + horizontal(padding),
                4 * cardNeeds + 3 * 8 + horizontal(padding) + horizontal(margin)));
            const x = Math.min(Math.max(anchor.x + anchor.width / 2 - popupWidth / 2, INSET), width - INSET - popupWidth);
            popup = insetRect(box(x, INSET, popupWidth, bar.rect.y - 6 - INSET), margin);
            elements.push(bar, ...rects.map((rect, index) => element('appButton', null, null, rect,
                {look: ['appButtons', 'buttons', index === 1 ? 'hover' : 'normal'], app: APPS[index]})));
        }
        elements.push(element('popup', popups, 'normal', popup));
        const content = insetRect(popup, padding);
        // Two rows of cards, or one column, where four titles do not fit
        // side by side.
        const columns = [4, 2, 1].find(count => count * cardNeeds + (count - 1) * 8 <= content.width) ?? 1;
        const rows = states.length / columns;
        const cardWidth = Math.min((content.width - (columns - 1) * 8) / columns, Math.max(150, cardNeeds));
        const slotHeight = (content.height - (rows - 1) * 8) / rows;
        const start = content.x + (content.width - columns * cardWidth - (columns - 1) * 8) / 2;
        const limit = key => hover ? ctx.option(ctx.group, 'miniatures', 'normal', key) : 0;
        const [maxWidth, maxHeight] = [limit(WINDOW_MINIATURE_WIDTH_KEY), limit(WINDOW_MINIATURE_HEIGHT_KEY)];
        states.forEach((state, index) => {
            const miniature = ctx.shape(ctx.group, 'miniatures', state);
            const shape = ctx.shape(ctx.group, cards, state);
            const slot = box(start + (index % columns) * (cardWidth + 8),
                content.y + Math.floor(index / columns) * (slotHeight + 8), cardWidth, slotHeight);
            const titleHeight = Math.max(18, titles[index].height);
            const card = hover ? insetRect(slot, shape.margin) : slot;
            const inner = insetRect(card, shape.padding);
            const app = APPS[index];
            const iconKeys = hover ? WINDOW_PREVIEW_ICON_KEYS : ALT_TAB_ICON_KEYS;
            const close = closeButton(ctx, hover, card, state);
            if (!hover || ctx.option(ctx.group, 'icons', 'normal', iconKeys.visible)) {
                elements.push(...windowCard(ctx, state, card, inner, app, names[index], miniature, iconKeys, titleHeight),
                    ...close);
                return;
            }
            elements.push(element('card', cards, state, card, {inner, app, separateMiniature: hover}));
            elements.push(element('title', titlesPart, state, box(inner.x, inner.y, inner.width, titleHeight), {text: names[index]}));
            if (miniature) {
                const slot = cardThumbnailRect(inner, titleHeight + 4);
                const image = insetRect(slot, miniature.padding);
                const scale = Math.min(maxWidth ? maxWidth / 260 : 1, maxHeight ? maxHeight / 260 : 1, 1);
                const thumb = box(slot.x + image.width * (1 - scale) / 2, slot.y,
                    slot.width - image.width * (1 - scale), slot.height - image.height * (1 - scale));
                elements.push(element('miniature', 'miniatures', state, thumb,
                    {inner: insetRect(thumb, miniature.padding), app}));
            }
            elements.push(...close);
        });
        return elements;
    },

    // The dock draws as the taskbar does, with the look of the Dock group.
    dock(width, height, ctx) {
        return SCENES.taskbar(width, height, ctx);
    },

    altTab(width, height, ctx) {
        return SCENES.windowPopups(width, height, ctx);
    },

    tooltips(width, height, ctx) {
        const icons = [0, 1, 2, 3].map(() => appButtonSize(ctx, 'normal'));
        const {bar, rects} = barWith(width, height, icons, ctx, {gap: 6});
        const anchor = rects[1];
        const {padding} = ctx.shape('tooltips', 'tooltips', 'normal');
        const text = ctx.text(_('Files'), ['tooltips', 'tooltips', 'normal']);
        const tipWidth = Math.max(64, text.width + 8) + horizontal(padding);
        const tipHeight = Math.max(22, text.height) + vertical(padding);
        const tip = box(Math.max(INSET, anchor.x + anchor.width / 2 - tipWidth / 2), bar.rect.y - 12 - tipHeight, tipWidth, tipHeight);
        return [element('screen', null, null, box(INSET, INSET, width - 2 * INSET, height - 2 * INSET)), bar,
            ...rects.map((rect, index) => element('appButton', null, null, rect,
                {look: ['appButtons', 'buttons', index === 1 ? 'hover' : 'normal'], app: APPS[index]})),
            element('tooltip', 'tooltips', 'normal', tip, {text: _('Files')})];
    },
};

// The close button of a window card while shown, in the corner and at the
// offsets (at half scale, as the cards are) of its options; the hovered card
// shows the Hover look.
function closeButton(ctx, hover, card, state) {
    const keys = hover ? WINDOW_CLOSE_BUTTON_KEYS : ALT_TAB_CLOSE_BUTTON_KEYS;
    const option = key => ctx.option(ctx.group, 'closeButtons', 'normal', key);
    if (!option(keys.visible))
        return [];
    const size = 12;
    const position = option(keys.position);
    const x = position.endsWith('left') ? card.x + 3 : card.x + card.width - 3 - size;
    const y = position.startsWith('bottom') ? card.y + card.height - 3 - size : card.y + 3;
    return [element('closeButton', 'closeButtons', state === 'hover' ? 'hover' : 'normal',
        box(x + option(keys.offsetX) / 2, y + option(keys.offsetY) / 2, size, size))];
}

// The width a window card needs for its title in the font of its state,
// with the icon beside the title, and the height of the title.
function cardTitle(ctx, hover, state, name) {
    const iconKeys = hover ? WINDOW_PREVIEW_ICON_KEYS : ALT_TAB_ICON_KEYS;
    const option = key => ctx.option(ctx.group, 'icons', 'normal', key);
    const text = ctx.text(name, [ctx.group, 'titles', state], {bold: true});
    // Window previews without icons draw the title without its padding.
    const asCard = !hover || option(iconKeys.visible);
    let inner = text.width + (asCard ? horizontal(ctx.shape(ctx.group, 'titles', state).padding) : 12);
    if (option(iconKeys.visible) && option(iconKeys.position) !== 'preview')
        inner += Math.min(option(iconKeys.size), 48) + horizontal(ctx.shape(ctx.group, 'icons', 'normal').padding) + 4;
    const shape = ctx.shape(ctx.group, 'cards', state);
    return {width: inner + horizontal(shape.padding) + (hover ? horizontal(shape.margin) : 0), height: text.height};
}

// A window card in a state: its title in the same state, its icon beside
// the title or over the miniature, and the miniature inside its padding.
function windowCard(ctx, state, card, inner, app, name, miniature, iconKeys, titleHeight = 18) {
    const option = key => ctx.option(ctx.group, 'icons', 'normal', key);
    const iconPadding = ctx.shape(ctx.group, 'icons', 'normal').padding;
    const shown = option(iconKeys.visible);
    const over = option(iconKeys.position) === 'preview';
    const size = Math.min(option(iconKeys.size), 48);
    const iconBox = size => ({width: size + horizontal(iconPadding), height: size + vertical(iconPadding)});
    const beside = shown && !over ? iconBox(size) : null;
    const titlePadding = ctx.shape(ctx.group, 'titles', state).padding;
    const header = Math.max(titleHeight + vertical(titlePadding), beside?.height ?? 0);
    const titleX = inner.x + (beside ? beside.width + 4 : 0);
    const elements = [element('card', 'cards', state, card, {inner, app, separateMiniature: true}),
        element('title', 'titles', state, box(titleX, inner.y + (header - titleHeight - vertical(titlePadding)) / 2,
            inner.x + inner.width - titleX, titleHeight + vertical(titlePadding)), {text: name, padded: true})];
    const thumb = box(inner.x, inner.y + header + 4, inner.width, Math.max(inner.height - header - 4, 10));
    const image = insetRect(thumb, miniature.padding);
    elements.push(element('miniature', 'miniatures', state, thumb, {inner: image, app: shown && over ? null : app}));
    if (!shown)
        return elements;
    const place = {start: 0, center: 0.5, end: 1};
    const {width, height} = iconBox(size);
    const area = over ? image : box(inner.x, inner.y, width, header);
    const x = over ? place[option(iconKeys.horizontal)] ?? 0.5 : 0;
    const y = over ? place[option(iconKeys.vertical)] ?? 1 : 0.5;
    const rect = box(area.x + (area.width - width) * x, area.y + (area.height - height) * y, width, height);
    elements.push(element('icon', 'icons', 'normal', rect, {inner: insetRect(rect, iconPadding), app, size}));
    return elements;
}

// The pickable element on a point, the last on top; its index or -1.
function hitIndex(elements, x, y) {
    for (let index = elements.length - 1; index >= 0; index--) {
        const {part, rect, hit} = elements[index];
        if (part && contains(hit ?? rect, x, y))
            return index;
    }
    return -1;
}

function paintIndicator(cr, rect, {style, count, color, focused}) {
    const horizontalMark = rect.width >= rect.height;
    const length = horizontalMark ? rect.width : rect.height;
    const size = horizontalMark ? rect.height : rect.width;
    cr.save();
    cr.translate(rect.x, rect.y);
    if (style === 'rounded') {
        const pill = length * (count > 1 ? 0.9 : 0.4);
        const along = (length - pill) / 2;
        roundedRectangle(cr, horizontalMark ? along : 0, horizontalMark ? 0 : along,
            horizontalMark ? pill : size, horizontalMark ? size : pill, size / 2);
        cr.setSourceRGBA(...color);
        cr.fill();
    } else {
        drawRunningIndicatorMarks(cr, {style, horizontal: horizontalMark, length, size, number: count, focused},
            scale => cr.setSourceRGBA(...color.slice(0, 3).map(channel => channel * scale), color[3]));
    }
    cr.restore();
}

// Small symbolic shapes for buttons without an application icon.
function paintGlyph(cr, kind, {x, y, width, height}, color) {
    const cx = x + width / 2;
    const cy = y + height / 2;
    cr.setSourceRGBA(...color);
    cr.setLineWidth(1.6);
    if (kind === 'power') {
        cr.arc(cx, cy, 5, -Math.PI / 3, Math.PI * 4 / 3);
        cr.stroke();
        cr.moveTo(cx, cy - 7);
        cr.lineTo(cx, cy - 1);
        cr.stroke();
    } else if (kind === 'settings') {
        cr.arc(cx, cy, 5, 0, 2 * Math.PI);
        cr.stroke();
        for (let i = 0; i < 8; i++) {
            const angle = i * Math.PI / 4;
            const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
            cr.moveTo(cx + 5 * dx, cy + 5 * dy);
            cr.lineTo(cx + 7 * dx, cy + 7 * dy);
        }
        cr.stroke();
    } else if (kind === 'user') {
        cr.arc(cx, cy - 3, 3, 0, 2 * Math.PI);
        cr.fill();
        cr.arc(cx, cy + 6, 5, Math.PI, 2 * Math.PI);
        cr.fill();
    } else if (kind === 'system') {
        cr.rectangle(cx - 16, cy - 3, 4, 6);
        cr.moveTo(cx - 12, cy - 3);
        cr.lineTo(cx - 8, cy - 6);
        cr.lineTo(cx - 8, cy + 6);
        cr.lineTo(cx - 12, cy + 3);
        cr.fill();
        roundedRectangle(cr, cx + 2, cy - 4, 13, 8, 2);
        cr.stroke();
        cr.rectangle(cx + 15, cy - 2, 2, 4);
        cr.fill();
    } else if (kind === 'tray') {
        for (const dx of [-12, 0, 12]) {
            cr.arc(cx + dx, cy, 3.5, 0, 2 * Math.PI);
            cr.fill();
        }
    } else {
        // A tray icon: one of a few shapes by number.
        const shapes = [
            () => cr.arc(cx, cy, 6, 0, 2 * Math.PI),
            () => roundedRectangle(cr, cx - 6, cy - 6, 12, 12, 3),
            () => {
                cr.moveTo(cx, cy - 7);
                cr.lineTo(cx + 7, cy + 6);
                cr.lineTo(cx - 7, cy + 6);
                cr.closePath();
            },
            () => roundedRectangle(cr, cx - 7, cy - 4, 14, 8, 4),
        ];
        shapes[kind % shapes.length]();
        cr.fill();
    }
}

// Where the arrangement of a folder icon puts its members: [x, y, size,
// angle] in fractions of the icon.
function folderSlots(arrangement) {
    switch (arrangement) {
    case 'row':
        return [[0.02, 0.34, 0.31], [0.345, 0.34, 0.31], [0.67, 0.34, 0.31]];
    case 'column':
        return [[0.34, 0.02, 0.31], [0.34, 0.345, 0.31], [0.34, 0.67, 0.31]];
    case 'stack':
    case 'center':
        return [[0.05, 0.05, 0.6], [0.2, 0.2, 0.6], [0.35, 0.35, 0.6]];
    case 'fan':
    case 'fan-pair':
    case 'carousel':
    case 'smile':
    case 'crown':
        return [[0.02, 0.25, 0.5, -0.3], [0.48, 0.25, 0.5, 0.3], [0.22, 0.18, 0.56, 0]];
    case 'first':
    case 'lead':
    case 'custom':
        return [[0.12, 0.12, 0.76]];
    case 'duo':
    case 'pair-row':
    case 'split':
        return [[0.04, 0.27, 0.45], [0.51, 0.27, 0.45]];
    case 'pair-column':
        return [[0.27, 0.04, 0.45], [0.27, 0.51, 0.45]];
    default:
        return [[0.1, 0.1, 0.37], [0.53, 0.1, 0.37], [0.1, 0.53, 0.37], [0.53, 0.53, 0.37]];
    }
}

export class GroupPreview {
    // unstyled: {radius(placeId), padding(groupId, partId), margin()} give
    // the shape of a part without a style; selection() the part and state
    // being edited; bar() the bar it shows, 'taskbar' or 'dock';
    // onSelect(partId, state) picks them; sampleWidth the width the scene
    // needs, below which the whole picture shrinks.
    constructor({settings, setRef, group, unstyled, selection, bar = () => 'taskbar', onSelect, sampleWidth = 0}) {
        this._sampleWidth = sampleWidth;
        this._settings = settings;
        this._setRef = setRef;
        this._group = group;
        this._unstyled = unstyled;
        this._selection = selection;
        this._bar = bar;
        this._onSelect = onSelect;
        this._styles = null;
        this._hover = -1;
        this._pressed = false;
        this._signals = [];
        this._places = new Map(GROUP_STYLES.map(entry => [entry.id, entry.places[0]]));
        this._desktop = newSettings({schema_id: 'org.gnome.desktop.interface'});
        this.area = createPreviewArea(_(group.title), PREVIEW_HEIGHT);
        this.area._groupPreview = this;
        this.widget = new Adw.PreferencesGroup();
        this.widget.add(this.area);
        this._lookup = createPreviewIconLookup(this.area, (object, signal, callback) => this._connect(object, signal, callback));
        this.area.set_draw_func((_area, cr, width, height) => {
            this._scale = this._sampleWidth > width ? width / this._sampleWidth : 1;
            if (this._scale !== 1)
                cr.scale(this._scale, this._scale);
            this.paint(cr, width / this._scale, height / this._scale);
            cr.$dispose();
        });
        if (sampleWidth)
            this._connect(this.area, 'resize', () => this._fitHeight());
        this._connect(settings, `changed::${STYLE_LIBRARY_KEY}`, () => {
            this._styles = null;
            this.redraw();
        });
        for (const key of ['panel-theme', 'panel-theme-follow-system', 'dock-panel-mode', ...OPTION_KEYS])
            this._connect(settings, `changed::${key}`, () => this.redraw());
        this._connect(this._desktop, 'changed::color-scheme', () => this.redraw());
        this._connect(Adw.StyleManager.get_default(), 'notify::accent-color-rgba', () => this.redraw());
        this._trackPointer();
    }

    _connect(object, signal, callback) {
        this._signals.push([object, object.connect(signal, callback)]);
    }

    // The height follows the width of a shrunk picture, once the running
    // layout is done.
    _fitHeight() {
        this._fitId ??= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._fitId = null;
            this.area.content_height = Math.round(PREVIEW_HEIGHT * Math.min(1, this.area.get_width() / this._sampleWidth));
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._fitId)
            GLib.source_remove(this._fitId);
        this._fitId = null;
        for (const [object, id] of this._signals)
            object.disconnect(id);
        this._signals = [];
    }

    redraw() {
        this.area.queue_draw();
    }

    _trackPointer() {
        const hitAt = (x, y, indexOnly = false) => {
            const scale = this._scale ?? 1;
            const elements = this.elements(this.area.get_width() / scale, this.area.get_height() / scale);
            const index = hitIndex(elements, x / scale, y / scale);
            return indexOnly ? index : elements[index];
        };
        const motion = new Gtk.EventControllerMotion();
        const hover = index => {
            if (index === this._hover)
                return;
            this._hover = index;
            this.area.set_cursor_from_name(index >= 0 ? 'pointer' : null);
            this.redraw();
        };
        motion.connect('motion', (_controller, x, y) => hover(hitAt(x, y, true)));
        motion.connect('leave', () => hover(-1));
        this.area.add_controller(motion);
        const click = new Gtk.GestureClick();
        const press = pressed => {
            this._pressed = pressed;
            this.redraw();
        };
        click.connect('pressed', () => press(true));
        click.connect('stopped', () => press(false));
        click.connect('released', (_gesture, _count, x, y) => {
            press(false);
            const hit = hitAt(x, y);
            if (hit)
                this._onSelect(hit.part, hit.state);
        });
        this.area.add_controller(click);
        this.area.has_tooltip = true;
        this.area.connect('query-tooltip', (_area, x, y, _keyboard, tooltip) => {
            const hit = hitAt(x, y);
            if (!hit)
                return false;
            const part = this._group.parts.find(entry => entry.id === hit.part);
            tooltip.set_text(`${_(part.title)} · ${_(stateTitle(part, hit.state))}`);
            return true;
        });
    }

    // The elements of the scene at a size, by default the drawn one.
    elements(width = this.area.get_width(), height = this.area.get_height() || PREVIEW_HEIGHT) {
        return SCENES[this._group.id]?.(width, height, {
            shape: (...args) => this._shape(...args),
            option: (...args) => this._option(...args),
            group: this._group.id,
            bar: this._bar(),
            dockSpans: this._settings.get_boolean('dock-panel-mode'),
            selection: this._selection(),
            text: (text, look, options) => this._textSize(text, look, options),
        }) ?? [];
    }

    // The room a sample text takes in the font of [group, part, state],
    // and of the hover and pressed looks the pointer gives a part of this
    // group: the sample elements are as large as their text needs.
    _textSize(text, [groupId, partId, state], options = {}) {
        const states = new Set([state]);
        const part = groupId === this._group.id ? this._group.parts.find(entry => entry.id === partId) : null;
        for (const shown of ['hover', 'pressed']) {
            if (part && shown in part.states)
                states.add(shown);
        }
        let [width, height] = [0, 0];
        for (const shown of states) {
            const size = labelSize(text, this._style(groupId, partId, shown)?.font ?? null, options);
            width = Math.max(width, size.width);
            height = Math.max(height, size.height);
        }
        return {width, height};
    }

    // The part and state of the element on a point, or null.
    hitTest(x, y, width, height) {
        const hit = this.elements(width, height)[hitIndex(this.elements(width, height), x, y)];
        return hit ? {part: hit.part, state: hit.state} : null;
    }

    // Picks the part and state on a point in the switchers.
    select(x, y, width, height) {
        const hit = this.hitTest(x, y, width, height);
        if (hit)
            this._onSelect(hit.part, hit.state);
        return hit;
    }

    // The style a state draws, as the Shell draws it: its own fields over
    // those of the state it inherits from, with Background off drawing nothing in a
    // styled state (styleInheritance.js, stylePlaces.js:drawnPlaceStyle).
    _style(groupId, partId, state) {
        const stored = this._storedStyle(groupId, partId, state);
        return stored ? drawnPlaceStyle(this._places.get(groupStyleId(groupId, partId, state)) ?? '', stored) : null;
    }

    _storedStyle(groupId, partId, state) {
        this._styles ??= librarySet(readLibrary(this._settings), this._setRef)?.styles ?? {};
        return effectiveStyle(this._styles, groupStyleId(groupId, partId, state));
    }

    // The corners, padding and margins of a state, inherited as the editor
    // shows them: those of the state, of the normal state, or without a
    // style.
    _shape(groupId, partId, state) {
        const own = this._storedStyle(groupId, partId, state);
        const normal = state === 'normal' ? null : this._storedStyle(groupId, partId, 'normal');
        const pick = field => own?.[field] ?? normal?.[field] ?? null;
        return {
            radius: pick('radius') ?? this._unstyled.radius(this._places.get(groupStyleId(groupId, partId, state))),
            padding: pick('padding') ?? this._unstyled.padding(groupId, partId),
            margin: pick('margin') ?? this._unstyled.margin(),
        };
    }

    _option(groupId, partId, state, key) {
        return this._storedStyle(groupId, partId, state)?.options[key] ?? this._settings.get_value(key).deepUnpack();
    }

    _light() {
        return usesLightAppearance(this._settings, this._bar() === 'dock' ? 'dock-' : '', this._desktop);
    }

    _icon(cr, app, size) {
        const [deviceSize] = cr.userToDeviceDistance(size, 0);
        return this._lookup(app, Math.abs(deviceSize));
    }

    _shownState(element, index) {
        const {states} = this._group.parts.find(part => part.id === element.part) ?? {states: {}};
        if (index !== this._hover)
            return element.state;
        if (this._pressed && 'pressed' in states)
            return 'pressed';
        return 'hover' in states ? 'hover' : element.state;
    }

    _look(element, state, light, dominant) {
        const [groupId, partId, shownState] = element.part ? [this._group.id, element.part, state] : element.look;
        return resolveLook(this._style(groupId, partId, shownState), themeLook(groupId, partId, shownState, light),
            this._shape(groupId, partId, shownState), dominant);
    }

    paint(cr, width, height) {
        const light = this._light();
        roundedRectangle(cr, 0, 0, width, height, 12);
        cr.setSourceRGB(0.12, 0.1, 0.14);
        cr.fill();
        const elements = this.elements(width, height);
        elements.forEach((item, index) => this._paintElement(cr, item, this._shownState(item, index), light));
        const {part, state} = this._selection();
        for (const item of elements.filter(entry => entry.part === part && entry.state === state))
            this._paintFocus(cr, item);
    }

    _paintFocus(cr, {rect, hit}) {
        cr.save();
        cr.setSourceRGBA(...accentColor().slice(0, 3), 0.9);
        cr.setLineWidth(1.5);
        cr.setDash([4, 3], 0);
        const outline = grow(hit ?? rect, 3);
        roundedRectangle(cr, outline.x, outline.y, outline.width, outline.height, 6);
        cr.stroke();
        cr.restore();
    }

    _paintElement(cr, item, state, light) {
        const {kind, rect} = item;
        if (kind === 'screen') {
            const pattern = new Cairo.LinearGradient(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
            pattern.addColorStopRGB(0, ...light ? [0.55, 0.68, 0.86] : [0.16, 0.24, 0.42]);
            pattern.addColorStopRGB(1, ...light ? [0.86, 0.72, 0.78] : [0.36, 0.2, 0.36]);
            roundedRectangle(cr, rect.x, rect.y, rect.width, rect.height, 8);
            cr.setSource(pattern);
            cr.fill();
            return;
        }
        if (kind === 'window') {
            roundedRectangle(cr, rect.x, rect.y, rect.width, rect.height, 6);
            cr.setSourceRGBA(...light ? [0.97, 0.97, 0.98] : [0.22, 0.22, 0.25], 1);
            cr.fill();
            cr.rectangle(rect.x, rect.y + 14, rect.width, 1);
            cr.setSourceRGBA(0.5, 0.5, 0.5, 0.3);
            cr.fill();
            return;
        }
        const image = item.app ? this._icon(cr, item.app, ICON) : null;
        const look = this._look(item, state, light, image ? sampleIconColor(image) : accentColor());
        PAINTERS[kind](cr, item, look, {preview: this, light, state, image});
    }
}

function cardThumbnailRect(inner, top = 22) {
    return box(inner.x, inner.y + top, inner.width, Math.max(inner.height - top, 10));
}

function paintThumbnail(cr, thumb, radius, app, look, {preview, light}) {
    roundedRectangle(cr, thumb.x, thumb.y, thumb.width, thumb.height, radius);
    cr.setSourceRGBA(...light ? [0.96, 0.96, 0.97] : [0.25, 0.25, 0.28], 1);
    cr.fill();
    const size = Math.min(ICON, thumb.height - 8);
    // Without an app the icon of the Alt-Tab card is over the miniature.
    if (size > 0 && app)
        paintIcon(cr, preview, app, look, {x: thumb.x + (thumb.width - size) / 2, y: thumb.y + (thumb.height - size) / 2, size});
}

function paintIcon(cr, preview, app, look, {x, y, size}) {
    paintIconShadow(cr, {x, y, size}, look.iconShadow);
    paintPreviewIcon(cr, preview._icon(cr, app, size), {x, y, size});
}

function centeredIcon(rect, look, limit = ICON) {
    const content = insetRect(rect, look.padding);
    const size = Math.max(Math.min(content.width, content.height, limit), 8);
    return {x: content.x + (content.width - size) / 2, y: content.y + (content.height - size) / 2, size};
}

const PAINTERS = {
    bar(cr, {rect, icons, clockWidth}, look, {preview}) {
        paintElement(cr, rect, look);
        const content = insetRect(rect, look.padding);
        const size = Math.min(ICON - 4, content.height - 4);
        for (let index = 0; index < icons; index++) {
            paintIcon(cr, preview, APPS[index], look,
                {x: content.x + 8 + index * (size + 10), y: content.y + (content.height - size) / 2, size});
        }
        if (clockWidth)
            paintLabel(cr, '10:24', box(content.x + content.width - clockWidth - 6, content.y, clockWidth, content.height), look, {bold: true});
    },
    appButton(cr, {rect, app}, look, {preview}) {
        paintElement(cr, rect, look);
        paintIcon(cr, preview, app, look, centeredIcon(rect, look));
    },
    folder(cr, {rect}, look, {preview}) {
        paintElement(cr, rect, look);
        const icon = centeredIcon(rect, look);
        const arrangement = preview._option('appButtons', 'folderIcons', 'normal', 'app-folder-icon-style');
        const position = preview._option('appButtons', 'folderIcons', 'normal', 'app-folder-icon-position');
        const members = folderIconMembers(arrangement, position, APPS.slice(1, 5));
        roundedRectangle(cr, icon.x, icon.y, icon.size, icon.size, icon.size * 0.22);
        cr.setSourceRGBA(...look.text.slice(0, 3), 0.12);
        cr.fill();
        folderSlots(arrangement).forEach(([x, y, size, angle = 0], index) => {
            const slot = {x: icon.x + x * icon.size, y: icon.y + y * icon.size, size: size * icon.size};
            cr.save();
            cr.translate(slot.x + slot.size / 2, slot.y + slot.size / 2);
            cr.rotate(angle);
            paintPreviewIcon(cr, preview._icon(cr, members[index], slot.size),
                {x: -slot.size / 2, y: -slot.size / 2, size: slot.size});
            cr.restore();
        });
    },
    attention(cr, {rect, app}, look, {preview}) {
        const keys = ATTENTION_PLACE_KEYS.attention;
        const option = key => preview._option('appButtons', 'buttons', 'attention', key);
        if (!option(keys.spark)) {
            paintElement(cr, rect, look);
            return;
        }
        const width = option(keys.borderWidth);
        const color = look.border?.color ?? (Array.isArray(look.fill) ? look.fill : ATTENTION);
        const icon = centeredIcon(rect, look);
        const outline = option(keys.sparkPath) === SPARK_PATH.ICON
            ? sampleIconOutline(preview._icon(cr, app, icon.size)) : null;
        let [x, y] = [rect.x + rect.width * 0.7, rect.y + width / 2];
        if (outline) {
            const at = ([left, top]) => [icon.x + left * icon.size, icon.y + top * icon.size];
            paintElement(cr, rect, {...look, fill: null, border: null});
            outline.points.forEach((point, index) => (index ? cr.lineTo(...at(point)) : cr.moveTo(...at(point))));
            cr.closePath();
            cr.setSourceRGBA(...color);
            cr.setLineWidth(width);
            cr.stroke();
            [x, y] = at(outlinePoint(outline, outline.length * 0.1));
        } else {
            paintElement(cr, rect, {...look, fill: null, border: {color, width}});
        }
        const spark = option(keys.sparkSize);
        const glow = option(keys.sparkGlow) / 100;
        const sparkColor = option(keys.sparkColorSource) === 'accent' ? accentColor() : color;
        cr.setSourceRGBA(...sparkColor.slice(0, 3), 0.35 * glow);
        cr.arc(x, y, spark * 1.6, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGBA(1, 1, 1, 0.95);
        cr.arc(x, y, spark / 2, 0, 2 * Math.PI);
        cr.fill();
    },
    indicator(cr, {rect, count, state}, look, {preview}) {
        paintIndicator(cr, rect, {
            style: preview._option('appButtons', 'indicators', 'running', 'running-indicator-style'),
            count,
            color: Array.isArray(look.fill) ? look.fill : look.fill?.start ?? [1, 1, 1, 0.6],
            focused: state === 'active',
        });
    },
    closeButton(cr, {rect}, look) {
        const border = look.border && {...look.border, width: Math.min(look.border.width, (rect.height - 1) / 2)};
        paintElement(cr, rect, {...look, border, radius: look.radius ?? rect.height / 2});
        const arm = rect.width / 5;
        const [cx, cy] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
        cr.setSourceRGBA(...look.text);
        cr.setLineWidth(1.2);
        cr.moveTo(cx - arm, cy - arm);
        cr.lineTo(cx + arm, cy + arm);
        cr.moveTo(cx + arm, cy - arm);
        cr.lineTo(cx - arm, cy + arm);
        cr.stroke();
    },
    badge(cr, {rect}, look) {
        const border = look.border && {...look.border, width: Math.min(look.border.width, (rect.height - 1) / 2)};
        paintElement(cr, rect, {...look, border, radius: look.radius ?? rect.height / 2});
        paintLabel(cr, '3', rect, look, {size: 7, bold: true});
    },
    progress(cr, {rect}, look, {preview}) {
        const option = key => preview._option('appButtons', 'progress', 'normal', `progress-bar-${key}`);
        const corner = option('corner-radius');
        const border = (part, area, fallback = null) => {
            const color = cairoColor(option(`${part}-border-color`), fallback);
            const width = Math.min(option(`${part}-border-width`), (area.width - 1) / 2, (area.height - 1) / 2);
            if (!color || width <= 0)
                return null;

            const opacity = 1 - option(`${part}-border-transparency`) / 100;
            return {color: [...color.slice(0, 3), color[3] * opacity], width};
        };
        const trackWidth = option('track-border-width');
        const showThemeBorder = trackWidth !== 1 || option('track-border-transparency') !== 0;
        const fillBorderWidth = option('fill-border-color') ? option('fill-border-width') : 0;
        const extraHeight = Math.max(0, trackWidth * 2 + fillBorderWidth * 2 + 1 - rect.height);
        const track = box(rect.x, rect.y - extraHeight, rect.width, rect.height + extraHeight);
        const radius = corner < 0 ? track.height / 2 : corner;
        const trackLook = border('track', track, showThemeBorder ? [0, 0, 0, 0.85] : null);
        const inset = trackLook?.width ?? 0;
        paintElement(cr, track, {...look, radius, border: trackLook,
            fill: cairoColor(option('track-color'), [...look.text.slice(0, 3), 0.25])});
        const fill = box(track.x + inset, track.y + inset, (track.width - inset * 2) * 0.6, track.height - inset * 2);
        // Icon Dominant fills with the color of the indicators, which the
        // theme look stands in for; a gradient runs along the fill.
        const start = option('follow-indicator-colors') ? look.fill : cairoColor(option('color'), look.fill);
        const fillPaint = option('gradient-enabled')
            ? {start, end: cairoColor(option('gradient-color'), start), angle: 90, midpoint: option('gradient-midpoint')}
            : start;
        paintElement(cr, fill, {...look, fill: fillPaint, radius: Math.max(0, radius - inset),
            shadow: null, glow: null, border: border('fill', fill)});
    },
    button(cr, {rect, content, text}, look) {
        paintElement(cr, rect, look);
        const inner = insetRect(rect, look.padding);
        if (content === 'clock')
            paintLabel(cr, '10:24', inner, look, {bold: true});
        else if (content === 'menu' || content === 'label')
            paintLabel(cr, text ?? _('Applications'), inner, look);
        else
            paintGlyph(cr, content, inner, look.text);
    },
    footer(cr, {rect, text, buttonStart}, look) {
        paintElement(cr, rect, look);
        const inner = insetRect(rect, look.padding);
        paintGlyph(cr, 'user', box(inner.x, inner.y, 14, inner.height), look.text);
        paintLabel(cr, text, box(inner.x + 18, inner.y, Math.max(1, buttonStart - inner.x - 18), inner.height),
            look, {align: 'start'});
    },
    popup(cr, {rect}, look) {
        paintElement(cr, rect, look);
    },
    menu(cr, {rect, items}, look, {light}) {
        paintElement(cr, rect, look);
        const content = insetRect(rect, look.padding);
        // The rows fit the menu, however short the preview is.
        const step = Math.min(26, (content.height - 8) / items.length);
        items.forEach((text, index) => {
            const row = box(content.x, content.y + 4 + index * step, content.width, step - 2);
            if (index === 0) {
                roundedRectangle(cr, row.x, row.y, row.width, row.height, 6);
                cr.setSourceRGBA(...light ? [0, 0, 0] : [1, 1, 1], 0.1);
                cr.fill();
            }
            paintLabel(cr, text, box(row.x + 10, row.y, row.width - 20, row.height), look, {align: 'start'});
        });
    },
    title(cr, {rect, text, padded}, look) {
        paintElement(cr, rect, look);
        paintLabel(cr, text, insetRect(rect, padded ? look.padding : {top: 0, bottom: 0, left: 6, right: 6}), look,
            {bold: true, align: 'start'});
    },
    icon(cr, {inner, app, size}, look, {preview}) {
        paintIcon(cr, preview, app, look, {x: inner.x, y: inner.y, size});
    },
    heading(cr, item, look) {
        PAINTERS.title(cr, item, look);
    },
    tooltip(cr, {rect, text}, look) {
        paintElement(cr, rect, look);
        paintLabel(cr, text, insetRect(rect, look.padding), look);
    },
    item(cr, {rect, app, label, row, labelHeight = 12}, look, {preview}) {
        paintElement(cr, rect, look);
        const content = insetRect(rect, look.padding);
        if (row) {
            const size = Math.min(content.height, 20);
            paintIcon(cr, preview, app, look, {x: content.x + 4, y: content.y + (content.height - size) / 2, size});
            paintLabel(cr, _('Files'), box(content.x + size + 10, content.y, content.width - size - 12, content.height), look, {align: 'start'});
            return;
        }
        const size = Math.max(Math.min(content.width, content.height - (label ? labelHeight : 0), ICON), 8);
        paintIcon(cr, preview, app, look, {x: content.x + (content.width - size) / 2, y: content.y, size});
        if (label)
            paintLabel(cr, _('Files'), box(content.x, content.y + size, content.width, content.height - size), look, {size: 7});
    },
    trayItem(cr, {rect, glyph}, look) {
        paintElement(cr, rect, look);
        paintGlyph(cr, glyph, rect, look.text);
    },
    search(cr, {rect, state}, look) {
        paintElement(cr, rect, look);
        const content = insetRect(rect, {top: 0, bottom: 0, left: 8, right: 8});
        cr.setSourceRGBA(...look.text.slice(0, 3), 0.7);
        cr.setLineWidth(1.5);
        cr.arc(content.x + 5, content.y + content.height / 2 - 1, 4, 0, 2 * Math.PI);
        cr.stroke();
        cr.moveTo(content.x + 8, content.y + content.height / 2 + 2);
        cr.lineTo(content.x + 11, content.y + content.height / 2 + 5);
        cr.stroke();
        const label = box(content.x + 18, content.y, content.width - 18, content.height);
        paintLabel(cr, _('Search'), label, {...look, text: [...look.text.slice(0, 3), look.text[3] * 0.6]}, {align: 'start'});
        if (state === 'active') {
            cr.setSourceRGBA(...look.text);
            cr.rectangle(label.x - 2, content.y + 6, 1.5, content.height - 12);
            cr.fill();
        }
    },
    card(cr, {rect, inner, app, separateMiniature}, look, ctx) {
        paintElement(cr, rect, look);
        if (!separateMiniature)
            paintThumbnail(cr, cardThumbnailRect(inner), 4, app, look, ctx);
    },
    miniature(cr, {rect, inner, app}, look, ctx) {
        paintElement(cr, rect, {radius: look.radius, shadow: look.shadow});
        paintThumbnail(cr, inner, look.radius, app, look, ctx);
        paintElement(cr, inner, {radius: look.radius, border: look.border});
    },
    // The Show desktop button: its background, and its border as the line
    // on its inner side.
    showDesktop(cr, {rect}, look) {
        paintElement(cr, rect, {...look, border: null});
        const color = look.border?.color ?? look.line;
        if (color) {
            cr.setSourceRGBA(...color);
            cr.rectangle(rect.x, rect.y + 6, look.border?.width ?? 1, rect.height - 12);
            cr.fill();
        }
    },
};
