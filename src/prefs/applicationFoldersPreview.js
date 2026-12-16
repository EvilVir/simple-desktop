// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';

import Cairo from 'cairo';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    FOLDER_HOVER_ANIMATION_SETTINGS,
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
    hoverAnimationProfile,
} from '../shared/applicationAnimations.js';
import {folderHoverTargets} from '../shared/folderHoverAnimation.js';
import {appFolderStyleOverlaps} from '../shared/pinnedItemFormat.js';
import {POPUP_SPACING_KEYS, popupLength} from '../shared/popupSpacing.js';
import {taskbarIconButtonWidth} from '../shared/panelSizing.js';
import {EXTRA_FOLDER_LAYOUTS} from '../taskbar/taskbarAppFolderLayouts.js';
import {fillRoundedRectangle, roundedRectangle, setColor} from './choiceCards.js';
import {previewBarThickness, previewIconSize, previewStripCornerRadius} from './barAppearancePreview.js';
import {addFeaturePreview, drawPreviewFolder, drawPreviewPointer, PREVIEW_SELECTED} from './featurePreview.js';
import {barPreviewShape, barShapeKeys} from './panelShapeRows.js';
import {PREVIEW_APP_ICONS, paintPreviewIcon, snapToPixel} from './previewIcons.js';

const PREVIEW_HEIGHT = 300;
const PREVIEW_INSET = 16;
const BAR_INSET = 10;
// The member of the folder that is running; the others are marked inactive.
const RUNNING_MEMBER = 1;
// Cairo.Operator of older GJS releases lacks the blend modes.
const HSL_SATURATION = Cairo.Operator.HSL_SATURATION ?? 26;
// The member of the popup under the preview pointer.
const HOVERED_MEMBER = 1;

// Mirrors the stylesheet rules of the folder popup.
const POPUP = Object.freeze({
    padding: 10,
    spacing: 2,
    contentSpacing: 4,
    radius: 14,
    headerHeight: 24,
    labelHeight: 14,
    labelSize: 9,
    cellRadius: 10,
    gridCellMinWidth: 84,
    gridMaxColumns: 4,
    listMinWidth: 220,
    dark: {background: [0.14, 0.14, 0.16], foreground: [0.957, 0.957, 0.957], border: [1, 1, 1], borderAlpha: 0.1},
    light: {background: [0.98, 0.98, 0.98], foreground: [0.141, 0.141, 0.153], border: [0, 0, 0], borderAlpha: 0.12},
});

function slot(app, x, y, size, rotation = 0) {
    return {app, x, y, size, rotation};
}

const GRID_POSITIONS = [[0.1, 0.1], [0.53, 0.1], [0.1, 0.53], [0.53, 0.53]];
const GRID_PAIR_POSITIONS = [[0.1, 0.315], [0.53, 0.315]];

// The shell widens a fan until enough of the rear icons shows; the preview
// uses a typical spread.
const FAN_SPREAD = 1.5;

function fanSlots(count) {
    const spread = FAN_SPREAD;
    if (count < 2)
        return [slot(0, 0, 0, 1)];
    return count < 3
        ? [slot(1, 0, 0, 1, -10), slot(0, 0.2 * spread, 0.14 * spread, 1, 10)]
        : [
            slot(2, 0.31 * spread, -0.23 * spread, 0.82, 10),
            slot(1, -0.13 * spread, -0.23 * spread, 0.82, -10),
            slot(0, 0, 0, 1),
        ];
}

// A simplified copy of the folder icon layouts of the shell: slots are tile
// fractions listed in paint order, so the front icon comes last.
const STYLE_LAYOUTS = {
    grid: {
        maxApps: 4,
        slots: count => (count === 2 ? GRID_PAIR_POSITIONS : GRID_POSITIONS)
            .slice(0, count).map(([x, y], app) => slot(app, x, y, 0.37)),
    },
    stack: {
        maxApps: 4,
        slots: count => Array.from({length: count}, (_unused, index) => {
            const depth = count - 1 - index;
            const position = 0.3 * index;
            return slot(depth, position, position, 1);
        }),
    },
    fan: {maxApps: 3, slots: fanSlots},
    'fan-pair': {maxApps: 2, slots: fanSlots},
    duo: {
        maxApps: 2,
        slots: count => [slot(1, 0, 0, 1), slot(0, 0.5, 0.5, 1)].slice(2 - count),
    },
    center: {
        maxApps: 5,
        slots: count => [
            slot(4, 0.25, 0.56, 0.5),
            slot(3, 0.25, -0.06, 0.5),
            slot(2, 0.62, 0.42, 0.5),
            slot(1, -0.12, 0.08, 0.5),
            slot(0, 0.15, 0.15, 0.7),
        ].slice(5 - count),
    },
    lead: {maxApps: 1, badge: true, slots: () => [slot(0, 0, 0, 1)]},
    first: {maxApps: 1, slots: () => [slot(0, 0, 0, 1)]},
    custom: {maxApps: 1, slots: () => [slot(0, 0, 0, 1)]},
};

function slotCorners({x, y, size, rotation = 0}) {
    const angle = rotation * Math.PI / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [centerX, centerY] = [x + size / 2, y + size / 2];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
        const [dx, dy] = [u * size / 2, v * size / 2];
        return [centerX + dx * cos - dy * sin, centerY + dx * sin + dy * cos];
    });
}

// Centres the slots in the tile and scales them to fill the given extent.
function fitSlots(slots, extent) {
    const points = slots.flatMap(slotCorners);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = extent / Math.max(right - left, bottom - top);
    const [centerX, centerY] = [(left + right) / 2, (top + bottom) / 2];
    return slots.map(item => ({
        ...item,
        x: 0.5 + (item.x - centerX) * scale,
        y: 0.5 + (item.y - centerY) * scale,
        size: item.size * scale,
    }));
}

function paintIconPattern(cr, image, {x, y, size, rotation = 0, clip, brightness = 1}) {
    cr.save();
    cr.pushGroup();
    if (rotation) {
        cr.translate(x + size / 2, y + size / 2);
        cr.rotate(rotation * Math.PI / 180);
        cr.translate(-(x + size / 2), -(y + size / 2));
    }
    if (clip) {
        cr.rectangle(x + clip.start * size, y, clip.width * size, size);
        cr.clip();
    }
    paintPreviewIcon(cr, image, {x, y, size});
    if (brightness < 1) {
        cr.setOperator(Cairo.Operator.ATOP);
        cr.setSourceRGBA(0, 0, 0, 1 - brightness);
        cr.paint();
    }
    const pattern = cr.popGroup();
    cr.restore();
    return pattern;
}

function paintInactive(cr, pattern, style, opacity) {
    if (style === 'transparency') {
        cr.setSource(pattern);
        cr.paintWithAlpha(opacity);
        return;
    }
    cr.pushGroup();
    cr.setSource(pattern);
    cr.paint();
    if (style === 'grayscale') {
        cr.setOperator(HSL_SATURATION);
        cr.setSourceRGB(0.5, 0.5, 0.5);
        cr.mask(pattern);
    }
    cr.popGroupToSource();
    cr.paint();
}

function drawBadge(cr, text, tile) {
    const height = tile.size * 0.4;
    const layout = createTextLayout(cr, text, height * 0.65, true);
    const [width] = layout.get_pixel_size();
    const badgeWidth = Math.max(height, width + height * 0.5);
    const x = tile.x + tile.size - badgeWidth;
    const y = tile.y + tile.size - height;
    fillRoundedRectangle(cr, x, y, badgeWidth, height, height / 2, PREVIEW_SELECTED);
    const [, textHeight] = layout.get_pixel_size();
    setColor(cr, [1, 1, 1]);
    cr.moveTo(...snapToPixel(cr, x + (badgeWidth - width) / 2, y + (height - textHeight) / 2));
    PangoCairo.show_layout(cr, layout);
}

function drawFolderIcon(cr, settings, tile, members, lookupIcon, accent) {
    const style = settings.get_string('app-folder-icon-style');
    const layout = STYLE_LAYOUTS[style] ?? EXTRA_FOLDER_LAYOUTS[style] ?? STYLE_LAYOUTS.grid;
    if (style === 'custom') {
        const inset = tile.size * 0.1;
        drawPreviewFolder(cr, tile.x + inset, tile.y + inset * 1.2, tile.size - 2 * inset, accent);
        return;
    }
    const inactiveStyle = settings.get_string('app-folder-icon-inactive-style');
    const overlaps = appFolderStyleOverlaps(style);
    let apps = members.map((app, index) => ({app, running: index === RUNNING_MEMBER}));
    if (inactiveStyle === 'hide')
        apps = apps.filter(({running}) => running);
    if (settings.get_boolean('app-folder-icon-reorder') && overlaps)
        apps.sort((first, second) => Number(second.running) - Number(first.running));
    const shown = apps.slice(0, layout.maxApps);
    const padding = settings.get_int('app-folder-icon-padding') / 100;
    const slots = fitSlots(layout.slots(shown.length), 1 - 2 * padding);
    const cutout = overlaps && settings.get_boolean('app-folder-icon-cutout')
        ? settings.get_double('app-folder-icon-cutout-width') : 0;
    const opacity = settings.get_int('app-folder-icon-inactive-opacity') / 100;
    cr.pushGroup();
    slots.forEach((item, index) => {
        const member = shown[item.app];
        const size = item.size * tile.size;
        const pattern = paintIconPattern(cr, lookupIcon(member.app, size), {
            x: tile.x + item.x * tile.size, y: tile.y + item.y * tile.size, size,
            rotation: item.rotation, clip: item.clip, brightness: item.brightness,
        });
        if (cutout && index > 0) {
            // Cut a transparent outline around the icon out of the icons behind it.
            cr.save();
            cr.setOperator(Cairo.Operator.DEST_OUT);
            for (let step = 0; step < 12; step++) {
                const angle = step * Math.PI / 6;
                cr.save();
                cr.translate(Math.cos(angle) * cutout, Math.sin(angle) * cutout);
                cr.setSource(pattern);
                cr.paint();
                cr.restore();
            }
            cr.restore();
        }
        if (member.running || inactiveStyle === 'none') {
            cr.setSource(pattern);
            cr.paint();
        } else {
            paintInactive(cr, pattern, inactiveStyle, opacity);
        }
    });
    cr.popGroupToSource();
    cr.paint();
    if (layout.badge && members.length > 1)
        drawBadge(cr, `${members.length}`, tile);
}

function createTextLayout(cr, text, size, bold = false, width = -1) {
    const layout = PangoCairo.create_layout(cr);
    const font = Pango.FontDescription.from_string('Sans');
    font.set_absolute_size(Math.max(1, size) * Pango.SCALE);
    if (bold)
        font.set_weight(Pango.Weight.BOLD);
    layout.set_font_description(font);
    layout.set_text(text, -1);
    if (width > 0) {
        layout.set_width(Math.floor(width * Pango.SCALE));
        layout.set_ellipsize(Pango.EllipsizeMode.END);
    }
    return layout;
}

function drawText(cr, text, x, y, width, {size, color, bold = false, center = false}) {
    const layout = createTextLayout(cr, text, size, bold, width);
    if (center)
        layout.set_alignment(Pango.Alignment.CENTER);
    const [, height] = layout.get_pixel_size();
    setColor(cr, color);
    cr.moveTo(...snapToPixel(cr, x, y - height / 2));
    PangoCairo.show_layout(cr, layout);
}

// The size of the popup and the boxes of its members, relative to its corner.
function popupLayout(settings, iconSize, members) {
    const grid = settings.get_string('app-folder-popup-layout') === 'grid';
    const names = settings.get_boolean('app-folder-popup-show-app-names');
    const header = settings.get_boolean('app-folder-popup-show-folder-name');
    const padding = popupLength(settings, POPUP_SPACING_KEYS.folderPopup.padding) ?? POPUP.padding;
    const spacing = popupLength(settings, POPUP_SPACING_KEYS.folderPopup.spacing) ?? POPUP.spacing;
    const icon = Math.max(1, Math.round(iconSize * settings.get_int('app-folder-popup-icon-size') / 100));
    const count = members.length;
    const customColumns = settings.get_int('app-folder-popup-columns');
    const columns = !grid ? 1 : customColumns > 0 ? Math.min(customColumns, count)
        : Math.min(POPUP.gridMaxColumns, Math.ceil(Math.sqrt(count)));
    const cellWidth = grid
        ? names ? Math.max(POPUP.gridCellMinWidth, icon + 16) : icon + 8
        : names ? Math.max(POPUP.listMinWidth, icon + 8) : icon + 8;
    const cellHeight = grid
        ? icon + (names ? 4 + 3 + POPUP.labelHeight + 6 : 8)
        : Math.max(icon, names ? POPUP.labelHeight : 0) + 8;
    const rows = Math.ceil(count / columns);
    const top = padding + (header ? POPUP.headerHeight + POPUP.contentSpacing : 0);
    const cells = members.map((app, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        return {
            app,
            x: padding + column * (cellWidth + spacing),
            y: top + row * (cellHeight + spacing),
            width: cellWidth,
            height: cellHeight,
        };
    });
    return {
        grid, names, header, icon, cells, padding,
        width: 2 * padding + columns * cellWidth + (columns - 1) * spacing,
        height: top + padding + rows * cellHeight + (rows - 1) * spacing,
    };
}

// The look of each icon with the pointer on the hovered one.
function hoverLooks(settings, popup, {x, y}, position) {
    const type = settings.get_string(FOLDER_HOVER_ANIMATION_TYPE_KEY);
    const members = popup.cells.map((cell, index) => ({
        item: index,
        x: x + cell.x + (popup.grid ? cell.width / 2 : 4 + popup.icon / 2),
        y: y + cell.y + 4 + popup.icon / 2,
        size: popup.icon,
    }));
    const hovered = members[HOVERED_MEMBER];
    return folderHoverTargets(type, hoverAnimationProfile(settings, FOLDER_HOVER_ANIMATION_SETTINGS, type), members, {
        pointer: hovered && {x: hovered.x + popup.icon * 0.1, y: hovered.y + popup.icon * 0.1},
        hovered: HOVERED_MEMBER,
        position,
    });
}

function drawPopup(cr, settings, popup, {x, y}, {light, folderName, appNames, lookupIcon, position}) {
    const palette = light ? POPUP.light : POPUP.dark;
    roundedRectangle(cr, x + 0.5, y + 0.5, popup.width - 1, popup.height - 1, POPUP.radius);
    setColor(cr, palette.background);
    cr.fillPreserve();
    setColor(cr, palette.border, palette.borderAlpha);
    cr.setLineWidth(1);
    cr.stroke();
    if (popup.header) {
        drawText(cr, folderName, x + popup.padding + 8, y + popup.padding + POPUP.headerHeight / 2,
            popup.width - 2 * popup.padding - 16, {size: 11, color: palette.foreground, bold: true, center: popup.grid});
    }
    const highlight = settings.get_boolean('app-folder-popup-highlight-enabled');
    const looks = hoverLooks(settings, popup, {x, y}, position);
    let pointer = null;
    for (const [index, cell] of popup.cells.entries()) {
        const hovered = index === HOVERED_MEMBER;
        const cellX = x + cell.x;
        const cellY = y + cell.y;
        if (hovered && highlight)
            fillRoundedRectangle(cr, cellX, cellY, cell.width, cell.height, POPUP.cellRadius, palette.foreground, light ? 0.07 : 0.1);
        const look = looks.get(index);
        const size = popup.icon * look.scale;
        const iconX = popup.grid ? cellX + (cell.width - popup.icon) / 2 : cellX + 4;
        const iconY = cellY + 4;
        cr.save();
        cr.translate(iconX + popup.icon / 2 + look.translationX, iconY + popup.icon / 2 + look.translationY);
        cr.rotate(look.rotation * Math.PI / 180);
        paintPreviewIcon(cr, lookupIcon(cell.app, size), {x: -size / 2, y: -size / 2, size});
        cr.restore();
        if (popup.names) {
            const label = {size: POPUP.labelSize, color: palette.foreground};
            if (popup.grid) {
                drawText(cr, appNames[index], cellX + 4, cellY + 4 + popup.icon + 3 + POPUP.labelHeight / 2,
                    cell.width - 8, {...label, center: true});
            } else {
                drawText(cr, appNames[index], iconX + popup.icon + 6, cellY + cell.height / 2,
                    cell.width - popup.icon - 22, label);
            }
        }
        if (hovered)
            pointer = [iconX + popup.icon * 0.6 + look.translationX, iconY + popup.icon * 0.6 + look.translationY];
    }
    if (pointer)
        drawPreviewPointer(cr, ...pointer);
}

// Places the bar, the folder on it and the popup beside the bar, in real
// pixels with the bar's corner at the origin.
function sceneLayout(settings, dock, popup, iconSize) {
    const shape = barPreviewShape(settings, dock);
    const thickness = previewBarThickness(settings, dock);
    const item = taskbarIconButtonWidth(iconSize);
    const spacing = Math.max(0, settings.get_int('icon-spacing'));
    const itemCount = 3;
    const folderIndex = 1;
    const length = BAR_INSET * 2 + itemCount * item + (itemCount - 1) * spacing;
    const along = index => BAR_INSET + index * (item + spacing) + (item - iconSize) / 2;
    const cross = (thickness - iconSize) / 2;
    const horizontal = shape.horizontal;
    const bar = {x: 0, y: 0, width: horizontal ? length : thickness, height: horizontal ? thickness : length};
    const icons = Array.from({length: itemCount}, (_unused, index) => horizontal
        ? {x: along(index), y: cross, size: iconSize}
        : {x: cross, y: along(index), size: iconSize});
    const folder = icons[folderIndex];
    const highlight = horizontal
        ? {x: folder.x - (item - iconSize) / 2, y: 2, width: item, height: thickness - 4}
        : {x: 2, y: folder.y - (item - iconSize) / 2, width: thickness - 4, height: item};
    const gap = settings.get_int('app-folder-popup-gap');
    const centerX = folder.x + iconSize / 2;
    const centerY = folder.y + iconSize / 2;
    const popupAt = {
        bottom: {x: centerX - popup.width / 2, y: -gap - popup.height},
        top: {x: centerX - popup.width / 2, y: thickness + gap},
        left: {x: thickness + gap, y: centerY - popup.height / 2},
        right: {x: -gap - popup.width, y: centerY - popup.height / 2},
    }[shape.position] ?? {x: centerX - popup.width / 2, y: -gap - popup.height};
    return {shape, bar, icons, folder, highlight, popupAt, folderIndex, thickness};
}

function sceneBounds({bar, popupAt}, popup) {
    const left = Math.min(bar.x, popupAt.x);
    const top = Math.min(bar.y, popupAt.y);
    const right = Math.max(bar.x + bar.width, popupAt.x + popup.width);
    const bottom = Math.max(bar.y + bar.height, popupAt.y + popup.height);
    return {x: left, y: top, width: right - left, height: bottom - top};
}

export function addApplicationFoldersPreview(page, settings, connectSettings, {dock, previewTheme}) {
    const members = [
        PREVIEW_APP_ICONS.editor,
        PREVIEW_APP_ICONS.files,
        PREVIEW_APP_ICONS.mail,
        PREVIEW_APP_ICONS.settings,
        PREVIEW_APP_ICONS.calculator,
    ];
    const appNames = [_('Text Editor'), _('Files'), _('Mail'), _('Settings'), _('Calculator')];
    const barApps = [PREVIEW_APP_ICONS.browser, null, PREVIEW_APP_ICONS.software];
    const folderName = _('Utilities');
    const keys = new Set([
        ...barShapeKeys(dock),
        'icon-size', 'icon-spacing', 'icon-edge-padding', 'panel-height', 'panel-height-follow-icon-size',
        'dock-panel-height', 'dock-panel-height-follow-icon-size', 'dock-highlight-edge-gap', 'taskbar-highlight-edge-gap',
        'app-folder-icon-style', 'app-folder-icon-padding', 'app-folder-icon-cutout', 'app-folder-icon-cutout-width',
        'app-folder-icon-inactive-style', 'app-folder-icon-inactive-opacity', 'app-folder-icon-reorder',
        'app-folder-keep-icon-highlight', 'app-folder-popup-layout', 'app-folder-popup-columns',
        'app-folder-popup-icon-size', 'app-folder-popup-gap', POPUP_SPACING_KEYS.folderPopup.padding,
        POPUP_SPACING_KEYS.folderPopup.spacing, 'app-folder-popup-show-app-names', 'app-folder-popup-show-folder-name',
        'app-folder-popup-highlight-enabled', FOLDER_HOVER_ANIMATION_TYPE_KEY,
        ...Object.values(FOLDER_HOVER_ANIMATION_SETTINGS),
    ]);
    const preview = addFeaturePreview(page, settings, connectSettings, {
        label: _('Preview of a folder and its open popup'),
        keys: [...keys],
        height: PREVIEW_HEIGHT,
        bottomMargin: 0,
        draw: (cr, _screen, width, height, _pointer, _icons, lookupIcon) => {
            const iconSize = previewIconSize(settings, dock);
            const popup = popupLayout(settings, iconSize, members);
            const scene = sceneLayout(settings, dock, popup, iconSize);
            const bounds = sceneBounds(scene, popup);
            const scale = Math.min(1.25, (width - 2 * PREVIEW_INSET) / bounds.width,
                (height - 2 * PREVIEW_INSET) / bounds.height);
            if (scale <= 0)
                return;
            const light = previewTheme.isLight();
            const lookup = (app, size) => lookupIcon(app, size * scale);
            const {shape, bar} = scene;
            cr.save();
            cr.translate((width - bounds.width * scale) / 2, (height - bounds.height * scale) / 2);
            cr.scale(scale, scale);
            cr.translate(-bounds.x, -bounds.y);
            // A panel that is neither floating nor dynamic spans the preview.
            const spans = !dock && !shape.floating && !shape.dynamic;
            const viewStart = shape.horizontal
                ? bounds.x - ((width - bounds.width * scale) / 2) / scale
                : bounds.y - ((height - bounds.height * scale) / 2) / scale;
            const viewLength = (shape.horizontal ? width : height) / scale;
            const paintedBar = {
                ...bar,
                ...(spans && shape.horizontal ? {x: viewStart, width: viewLength} : {}),
                ...(spans && !shape.horizontal ? {y: viewStart, height: viewLength} : {}),
                radius: Math.min(previewStripCornerRadius(shape, dock), scene.thickness / 2),
                horizontal: shape.horizontal,
                position: shape.position,
                floating: shape.floating || dock,
                dynamic: shape.dynamic,
            };
            previewTheme.paint(cr, paintedBar);
            if (settings.get_boolean('app-folder-keep-icon-highlight')) {
                const box = scene.highlight;
                fillRoundedRectangle(cr, box.x, box.y, box.width, box.height, 6, previewTheme.foreground(), 0.16);
            }
            for (const [index, icon] of scene.icons.entries()) {
                if (barApps[index])
                    paintPreviewIcon(cr, lookup(barApps[index], icon.size), icon);
            }
            drawPopup(cr, settings, popup, scene.popupAt, {light, folderName, appNames, lookupIcon: lookup, position: scene.shape.position});
            // Only the folder icon goes above a popup that overlaps it.
            drawFolderIcon(cr, settings, scene.folder, members, lookup, PREVIEW_SELECTED);
            cr.restore();
        },
    });
    previewTheme.watch(preview.redraw);
    return preview;
}
