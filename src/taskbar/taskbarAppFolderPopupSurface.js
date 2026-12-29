// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Building the popup surface of a taskbar app folder: the wrapper, the list of
// member cells and its grid, and the style, theme and blur of the surface. The
// functions take the popup controller that owns the surface.

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {dispatchItemButtonPress} from '../inputUtils.js';
import {folderPopupShows, knownFolderLayout} from '../shared/pinnedItemFormat.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {systemSettings} from '../shared/settingsUtils.js';
import {fadeBlursWith} from '../panel/nativeBlurSurface.js';
import {PopupBlurSurface} from '../panel/popupBlurSurface.js';
import {popupSurfaceStyle} from '../panel/menuPopupStyler.js';
import {FOLDER_TITLE_RADIUS_KEY} from '../shared/cornerRadius.js';
import {FOLDER_TITLE_PADDING_KEY} from '../shared/stylePadding.js';
import {syncTitleStyle} from '../windowSwitching/windowThumbnailStyle.js';
import {panelUsesLightTheme} from '../themeUtils.js';
import {shadowRoom, syncPaintRoom, watchShadowReach} from '../shared/shadowRoom.js';
import {FOLDER_POPUP_PLACES} from './taskbarIconStyles.js';
import {
    gridSpacing,
    POPUP_SPACING_KEYS,
    popupLengthStyle,
    spacingStyle,
} from '../shared/popupSpacing.js';
import {
    FOLDER_HOVER_ANIMATION_SETTINGS,
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
    hoverAnimationProfile,
} from '../shared/applicationAnimations.js';

export const FOLDER_TITLE_PLACE = 'folderPopupTitle';
const GRID_CELL_MIN_WIDTH = 84;
const GRID_CELL_PADDING = 16;
// The size of a name without a font of its own at the standard text size:
// 0.9em of the 11 pt of the Shell theme.
const NAME_FONT_SIZE = 13.2;
const GRID_MAX_COLUMNS = 4;
const LIST_MIN_WIDTH = 220;

export function buildSurface(controller, surface) {
    const folderApp = surface.folderApp;
    // A folder can have its own layout and names, which override the settings.
    const folder = controller._taskbarController.getAppFolderModel().getFolder(folderApp.folderId);
    const layout = knownFolderLayout(folder?.layout) ||
        controller._settings.get_string('app-folder-popup-layout');
    surface.layout = layout;
    surface.hoverType = controller._settings.get_string(FOLDER_HOVER_ANIMATION_TYPE_KEY);
    surface.hoverProfile = hoverAnimationProfile(controller._settings,
        FOLDER_HOVER_ANIMATION_SETTINGS, surface.hoverType);
    surface.iconScale =
        controller._settings.get_int('app-folder-popup-icon-size') / 100;
    surface.showAppNames = folderPopupShows(folder, 'showAppNames', controller._settings);
    surface.wrapper = new St.Widget({
        style_class: 'simple-taskbar-app-folder-popup',
        layout_manager: new Clutter.BinLayout(),
        reactive: true,
        accessible_name: folderApp.get_name(),
    });
    surface.content = new St.BoxLayout({
        style_class: 'simple-taskbar-app-folder-popup-content ' +
            `simple-taskbar-app-folder-popup-${layout}`,
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        y_expand: true,
    });
    if (!surface.showAppNames) {
        surface.content.add_style_class_name(
            'simple-taskbar-app-folder-popup-names-hidden'
        );
    }
    if (folderPopupShows(folder, 'showFolderName', controller._settings)) {
        const header = new St.Label({
            style_class: 'simple-taskbar-app-folder-popup-header',
            text: folderApp.get_name(),
            x_align: layout === 'grid'
                ? Clutter.ActorAlign.CENTER
                : Clutter.ActorAlign.START,
        });
        header.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        surface.content.add_child(header);
        surface.header = header;
    }
    const spacing = gridSpacing(controller._settings, POPUP_SPACING_KEYS.folderPopup);
    const list = new St.BoxLayout({
        style_class: 'simple-taskbar-app-folder-popup-list',
        style: spacingStyle(layout === 'grid' ? spacing.vertical : spacing.horizontal),
        orientation: Clutter.Orientation.VERTICAL,
    });
    surface.scrollView = new St.ScrollView({
        style_class: 'simple-taskbar-app-folder-popup-scroll',
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.AUTOMATIC,
        overlay_scrollbars: true,
        enable_mouse_scrolling: true,
        child: list,
    });
    surface.content.add_child(surface.scrollView);
    surface.wrapper.add_child(surface.content);
    // A hovered application is drawn here, above the scroll view's clip
    // and above its neighbours.
    surface.overlay = new Clutter.Actor({
        layout_manager: new Clutter.FixedLayout(),
        x_expand: true,
        y_expand: true,
        reactive: false,
    });
    surface.wrapper.add_child(surface.overlay);
    surface.wrapper._delegate = {
        acceptDrop: source => controller._acceptMemberDrop(surface, source),
    };
    fadeBlursWith(surface.wrapper);
    Main.uiGroup.add_child(surface.wrapper);
    syncStyle(controller, surface);

    const apps = folderApp.getMemberApps();
    for (const app of apps) {
        const item = controller._taskbarController.createAppFolderMemberItem(
            app,
            folderApp
        );
        item.show(false);
        controller._scaleMemberIcon(surface, item);
        item._taskbarAppFolderPopupActor = () => surface.wrapper;
        item._taskbarAppFolderBadgeOverlay = surface.overlay;
        item._taskbarAppFolderAttachCopy = clone =>
            controller._attachMemberCopy(surface, item, clone);
        item._taskbarAppFolderIconRect = () =>
            controller._memberIconRect(surface, item);
        item._taskbarAppFolderTopSource = () => {
            const entry = surface.raised.get(item);
            // The raised clone already shows the icon in the overlay; a
            // separate top clone would duplicate it.
            if (entry)
                return null;

            const source = item._taskbarIconContainer;
            return surface === controller._surface && source?.get_stage() ? source : null;
        };
        item._taskbarAppFolderTooltipRect = () =>
            controller._memberTooltipRect(surface, item);
        item._taskbarAppFolderReleaseHover = () => {
            const member = surface.members.find(entry => entry.item === item);
            if (member)
                controller._syncHoverAnimation(surface);
        };
        const cell = createCell(controller, surface, item, app);
        // Its own handler, connected first, has synced the running state.
        app.connectObject('windows-changed', () => reserveNames(controller, surface), surface.wrapper);
        surface.members.push({
            item,
            cell,
            dragSignals: controller._connectMemberDrag(surface, item),
        });
    }
    controller._taskbarController.syncAppFolderMemberOverlays();
    layoutCells(controller, surface, list);
    reserveNames(controller, surface);
    const queueRaisedSync = () => controller._queueRaisedSync(surface);
    for (const actor of [surface.content, surface.scrollView, list])
        actor.connect('notify::allocation', queueRaisedSync);
    for (const adjustment of [surface.scrollView.hadjustment, surface.scrollView.vadjustment])
        adjustment.connectObject('notify::value', queueRaisedSync, surface.wrapper);
    for (const {item, cell} of surface.members) {
        for (let actor = item._taskbarSlot; actor && actor !== cell; actor = actor.get_parent())
            actor.connect('notify::allocation', queueRaisedSync);
        cell.connect('notify::allocation', queueRaisedSync);
    }
    watchItemShadows(controller, surface, list);
    surface.wrapper.connectObject('notify::allocation', () => {
        queueRaisedSync();
        const box = surface.wrapper.allocation;
        const size = `${Math.round(box.get_width())}x` +
            `${Math.round(box.get_height())}`;
        if (surface.lastSize !== null && surface.lastSize !== size)
            controller._queuePosition();
        surface.lastSize = size;
    }, controller);
}

function createCell(controller, surface, item, app) {
    const grid = surface.layout === 'grid';
    const cell = new St.BoxLayout({
        style_class: grid
            ? 'simple-taskbar-app-folder-popup-cell'
            : 'simple-taskbar-app-folder-popup-row',
        orientation: grid
            ? Clutter.Orientation.VERTICAL
            : Clutter.Orientation.HORIZONTAL,
        reactive: true,
        track_hover: true,
        x_expand: !grid,
    });
    const content = controller._memberContent(surface, item);
    content.x_align = Clutter.ActorAlign.CENTER;
    content.y_align = Clutter.ActorAlign.CENTER;
    cell.add_child(content);
    if (surface.showAppNames) {
        const label = new St.Label({
            style_class: 'simple-taskbar-app-folder-popup-label',
            style: (item._taskbarAttentionTextCss ?? item._taskbarStateTextCss) || null,
            text: app.get_name(),
            x_align: grid
                ? Clutter.ActorAlign.CENTER
                : Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        cell.add_child(label);
        item._taskbarFolderLabel = label;
    }

    let pressed = false;
    cell.connect('button-press-event', (_actor, event) => {
        if (item.contains(global.stage.get_event_actor(event)))
            return Clutter.EVENT_PROPAGATE;

        const result = dispatchItemButtonPress(event, {
            modifierClick: actionKey =>
                controller._taskbarController.handleItemModifierClick(
                    item,
                    actionKey
                ),
            middleClick: shifted =>
                controller._taskbarController.handleItemMiddleClick(
                    item,
                    shifted
                ),
            secondaryClick: () =>
                controller._taskbarController.popupItemMenu(item),
        });
        pressed = result === Clutter.EVENT_PROPAGATE &&
            event.get_button() === Clutter.BUTTON_PRIMARY;
        if (pressed) {
            item._taskbarFolderCellPressed = true;
            controller._taskbarController.syncAppFolderMemberHighlight(item);
        }
        return pressed ? Clutter.EVENT_STOP : result;
    });
    cell.connect('button-release-event', (_actor, event) => {
        if (!pressed || event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;

        pressed = false;
        item._taskbarFolderCellPressed = false;
        controller._taskbarController.syncAppFolderMemberHighlight(item);
        if (cell.hover)
            controller._taskbarController.activateItem(item);
        return Clutter.EVENT_STOP;
    });
    // The whole cell counts as the item's hover area, so moving onto the
    // label keeps its tooltip or preview. A list row is highlighted as a
    // whole, so its icon does not get a highlight of its own.
    item.track_hover = false;
    item._taskbarHoverHighlightHidden = !grid;
    item._taskbarFocusHighlightHidden = false;
    controller._taskbarController.syncAppFolderMemberHighlight(item);
    item._taskbarButton.connect('notify::pressed', button => {
        if (!button.pressed && controller.holdPress(surface, item)) {
            item._taskbarFolderCellPressed = true;
            controller._taskbarController.syncAppFolderMemberHighlight(item);
        }
    });
    cell.connect('notify::hover', () => {
        // The press of the icon can be held already when the row leaves too.
        item._taskbarFolderCellPressed = surface.heldPress?.item === item || (pressed &&
            (cell.hover || controller.holdPress(surface, item, () => pressed && cell.hover)));
        controller._syncMemberPointer(surface, item);
    });
    return cell;
}

// Each cell keeps room for the largest font its name takes while the pointer
// is on it. A larger Hover or Pressed font made the popup grow and move the
// item from under the pointer, which dropped the state, so the popup shrank
// back and the state returned, over and over (N33).
export function reserveNames(controller, surface) {
    if (surface.gridCellWidth) {
        const width = gridCellWidth(controller, surface);
        for (const {cell} of surface.members)
            cell.width = width;
    }
    for (const {item, cell} of surface.members) {
        const label = item._taskbarFolderLabel;
        const fonts = label ? new Set(controller._taskbarController.folderMemberFontStyles(item)) : null;
        const style = fonts?.size > 1 ? reservedSize(surface, cell, label, fonts) : null;
        if ((cell.get_style() ?? null) !== style)
            cell.set_style(style);
    }
}

// The cells of a grid grow with the size of the names, which a larger font or
// text size cut off sooner: each name shows as much as at the standard size.
function gridCellWidth(controller, surface) {
    let cellWidth = surface.gridCellWidth;
    // Text sizes in px grow with the text size of the desktop too.
    const standardSize = NAME_FONT_SIZE / systemSettings('org.gnome.desktop.interface')
        .get_double('text-scaling-factor');
    for (const {item, cell} of surface.members) {
        const label = item._taskbarFolderLabel;
        const shown = label.get_style();
        const measure = style => {
            label.set_style(style || null);
            label.ensure_style();
            return label.get_preferred_width(-1)[1];
        };
        const padding = cell.get_theme_node().get_horizontal_padding();
        const room = surface.gridCellWidth - padding;
        for (const font of new Set([shown, ...controller._taskbarController.folderMemberFontStyles(item)])) {
            const standard = measure(`${font ? `${font}; ` : ''}font-size: ${standardSize}px;`);
            const width = measure(font) * Math.min(1, room / Math.max(1, standard));
            cellWidth = Math.max(cellWidth, Math.ceil(width) + padding);
        }
        measure(shown);
    }
    return cellWidth;
}

function reservedSize(surface, cell, label, fonts) {
    const shown = label.get_style();
    cell.set_style(null);
    let width = 0;
    let height = 0;
    for (const font of fonts) {
        label.set_style(font || null);
        label.ensure_style();
        width = Math.max(width, cell.get_preferred_width(-1)[1]);
        height = Math.max(height, cell.get_preferred_height(-1)[1]);
    }
    label.set_style(shown);
    label.ensure_style();
    // The lengths of a style leave out the padding and the theme scale.
    const node = cell.get_theme_node();
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const length = (size, padding) => `${Math.ceil((size - padding) / scale)}px`;
    const tall = length(height, node.get_vertical_padding());
    // The cells of a grid have a width of their own.
    return `min-height: ${tall}; height: ${tall};${surface.layout === 'grid'
        ? '' : ` width: ${length(width, node.get_horizontal_padding())};`}`;
}

function layoutCells(controller, surface, list) {
    const cells = surface.members.map(({cell}) => cell);
    surface.list = list;
    if (surface.layout !== 'grid') {
        for (const cell of cells)
            list.add_child(cell);
        controller._sizeMemberHolders(surface);
        if (surface.showAppNames)
            surface.scrollView.set_style(`min-width: ${LIST_MIN_WIDTH}px;`);
        return;
    }

    const customColumns = controller._settings.get_int('app-folder-popup-columns');
    arrangeGrid(controller, surface, customColumns > 0
        ? Math.min(customColumns, cells.length)
        : Math.min(GRID_MAX_COLUMNS, Math.ceil(Math.sqrt(cells.length))));
    controller._sizeMemberHolders(surface);
    if (!surface.showAppNames)
        return;

    const itemWidth = Math.max(
        0,
        ...surface.members.map(({cell}) =>
            cell.get_first_child().get_preferred_width(-1)[1])
    );
    // reserveNames gives the cells their width.
    surface.gridCellWidth = Math.max(
        GRID_CELL_MIN_WIDTH,
        Math.ceil(itemWidth + GRID_CELL_PADDING)
    );
}

export function arrangeGrid(controller, surface, columns) {
    const list = surface.list;
    for (const row of list.get_children()) {
        for (const cell of row.get_children())
            row.remove_child(cell);
        row.destroy();
    }
    surface.columns = columns;
    const style = spacingStyle(gridSpacing(controller._settings, POPUP_SPACING_KEYS.folderPopup).horizontal);
    let row = null;
    surface.members.forEach(({cell}, index) => {
        if (index % columns === 0) {
            row = new St.BoxLayout({
                style_class: 'simple-taskbar-app-folder-popup-grid-row',
                style,
            });
            row.connect('notify::allocation', () => controller._queueRaisedSync(surface));
            list.add_child(row);
        }
        row.add_child(cell);
    });
}

// The shadows of the outer items show past the scroll view, but not at an end
// the list scrolls past (shadowRoom.js). The list takes the clip: the scroll
// view draws the edge light of the surface effect of the popup
// (highlightEffectPaint.js:HighlightRimEffect), which its own clip cut off.
function watchItemShadows(controller, surface, list) {
    const {scrollView} = surface;
    let reach = 0;
    const sync = () => {
        if (!reach) {
            if (list.has_clip)
                list.remove_clip();
            return;
        }
        const [width, height] = scrollView.get_allocation_box().get_size();
        const {left, right, top, bottom} = shadowRoom(scrollView, reach);
        // The box of the view, in the list that scrolls in it.
        const x = scrollView.hadjustment.value - list.allocation.x1;
        const y = scrollView.vadjustment.value - list.allocation.y1;
        list.set_clip(x - left, y - top, width + left + right, height + top + bottom);
    };
    watchShadowReach(controller._settings, FOLDER_POPUP_PLACES, value => {
        reach = value;
        list.clip_to_view = reach === 0;
        for (const actor of [scrollView, list])
            syncPaintRoom(actor, reach);
        sync();
    }, surface.wrapper);
    surface.wrapper.connect('destroy', () => controller._settings?.disconnectObject(surface.wrapper));
    scrollView.connect('notify::allocation', sync);
    list.connect('notify::allocation', sync);
    // Plain connections, which end with the adjustments of the view.
    for (const adjustment of [scrollView.hadjustment, scrollView.vadjustment]) {
        for (const property of ['value', 'upper', 'page-size'])
            adjustment.connect(`notify::${property}`, sync);
    }
}

export function syncStyle(controller, surface) {
    const light = panelUsesLightTheme(controller._settings);
    const scope = POPUP_STYLE_SCOPES.folderPopup;
    // Blur My Shell does not reach the folder popup, which keeps its own
    // blur and, without a style, the built-in look. Without a custom border
    // colour the stylesheet keeps the theme border. The padding of a style
    // part wins over that of the folder popup.
    const {css, blur} = popupSurfaceStyle(controller._settings, scope, light, surface.content, {
        important: false,
        keepBlur: true,
        fallbackToDefault: true,
        paddingFallback: popupLengthStyle(controller._settings, POPUP_SPACING_KEYS.folderPopup.padding, 'padding'),
    });
    syncTheme(surface, light);
    surface.content.set_style(css);
    syncBlur(controller, surface, blur);
    if (surface.header) {
        syncTitleStyle(controller._settings, surface.header, FOLDER_TITLE_PLACE,
            {radiusKey: FOLDER_TITLE_RADIUS_KEY, paddingKey: FOLDER_TITLE_PADDING_KEY});
    }
}

function syncTheme(surface, light) {
    surface.wrapper.remove_style_class_name(
        light
            ? 'simple-taskbar-app-folder-popup-dark'
            : 'simple-taskbar-app-folder-popup-light'
    );
    surface.wrapper.add_style_class_name(
        light
            ? 'simple-taskbar-app-folder-popup-light'
            : 'simple-taskbar-app-folder-popup-dark'
    );
}

function syncBlur(controller, surface, blur) {
    if (!blur) {
        destroyBlur(controller, surface);
        return;
    }

    if (!surface.blur) {
        surface.blur = new PopupBlurSurface({
            target: surface.content,
            getMonitorIndex: () => surface.monitor.index,
        });
        surface.blur.enable();
    }
    surface.blur.update(blur);
}

export function destroyBlur(controller, surface) {
    surface.blur?.destroy();
    surface.blur = null;
}
