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
import {knownFolderLayout} from '../shared/pinnedItemFormat.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {fadeBlursWith} from '../panel/nativeBlurSurface.js';
import {PopupBlurSurface} from '../panel/popupBlurSurface.js';
import {defaultPopupStyle, popupPadding, resolvePopupStyle} from '../panel/popupSurfaceStyle.js';
import {FOLDER_TITLE_RADIUS_KEY} from '../shared/cornerRadius.js';
import {FOLDER_TITLE_PADDING_KEY} from '../shared/stylePadding.js';
import {syncTitleStyle} from '../windowSwitching/windowThumbnailStyle.js';
import {panelUsesLightTheme} from '../themeUtils.js';
import {
    gridSpacing,
    POPUP_SPACING_KEYS,
    popupLengthStyle,
    spacingStyle,
} from '../shared/popupSpacing.js';
import {appendStyle} from '../shared/styleUtils.js';
import {
    FOLDER_HOVER_ANIMATION_SETTINGS,
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
    hoverAnimationProfile,
} from '../shared/applicationAnimations.js';

export const FOLDER_TITLE_PLACE = 'folderPopupTitle';
const GRID_CELL_MIN_WIDTH = 84;
const GRID_CELL_PADDING = 16;
const GRID_MAX_COLUMNS = 4;
const LIST_MIN_WIDTH = 220;

export function buildSurface(controller, surface) {
    const folderApp = surface.folderApp;
    // A folder can have its own layout, which overrides the setting.
    const layout = knownFolderLayout(controller._taskbarController.getAppFolderModel()
        .getFolder(folderApp.folderId)?.layout) ||
        controller._settings.get_string('app-folder-popup-layout');
    surface.layout = layout;
    surface.hoverType = controller._settings.get_string(FOLDER_HOVER_ANIMATION_TYPE_KEY);
    surface.hoverProfile = hoverAnimationProfile(controller._settings,
        FOLDER_HOVER_ANIMATION_SETTINGS, surface.hoverType);
    surface.iconScale =
        controller._settings.get_int('app-folder-popup-icon-size') / 100;
    surface.showAppNames = controller._settings.get_boolean(
        'app-folder-popup-show-app-names'
    );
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
    if (controller._settings.get_boolean('app-folder-popup-show-folder-name')) {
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
        surface.members.push({
            item,
            cell,
            dragSignals: controller._connectMemberDrag(surface, item),
        });
    }
    controller._taskbarController.syncAppFolderMemberOverlays();
    layoutCells(controller, surface, list);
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
    cell.connect('notify::hover', () => {
        item._taskbarFolderCellPressed = pressed && cell.hover;
        controller._syncMemberPointer(surface, item);
    });
    return cell;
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
    const cellWidth = Math.max(
        GRID_CELL_MIN_WIDTH,
        Math.ceil(itemWidth + GRID_CELL_PADDING)
    );
    for (const cell of cells)
        cell.width = cellWidth;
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

export function syncStyle(controller, surface) {
    const light = panelUsesLightTheme(controller._settings);
    const scope = POPUP_STYLE_SCOPES.folderPopup;
    let resolved = resolvePopupStyle(controller._settings, scope, light, {actor: surface.content});
    if (!resolved.style)
        resolved = defaultPopupStyle(controller._settings, scope, light, {actor: surface.content});
    syncTheme(controller, surface, light, (resolved.style ?? '') + resolved.shape);
    syncBlur(controller, surface, resolved.blur);
    if (surface.header) {
        syncTitleStyle(controller._settings, surface.header, FOLDER_TITLE_PLACE,
            {radiusKey: FOLDER_TITLE_RADIUS_KEY, paddingKey: FOLDER_TITLE_PADDING_KEY});
    }
}

function syncTheme(controller, surface, light, css) {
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
    // Without a custom border colour the stylesheet keeps the theme border.
    // The padding of a style part, already in the CSS, wins.
    const padding = popupPadding(controller._settings, POPUP_STYLE_SCOPES.folderPopup)
        ? ''
        : popupLengthStyle(controller._settings, POPUP_SPACING_KEYS.folderPopup.padding, 'padding');
    surface.content.set_style(padding ? appendStyle(css, padding) : css);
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
