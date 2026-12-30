// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {usesPanelName} from './shared/panelModeSettings.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);

// The parameter of the open and close of a menu, which Shell 51 changed.
export function popupAnimation(animate) {
    if (SHELL_VERSION >= 51)
        return {animate};

    return animate
        ? BoxPointer.PopupAnimation.FULL
        : BoxPointer.PopupAnimation.NONE;
}

// Whether a menu opened or closed with this parameter animates.
export function popupAnimates(params) {
    return SHELL_VERSION >= 51 ? params?.animate !== false : Boolean(params);
}

export function addBarSettingsAction(menu, settings, openPreferences) {
    const isDock = settings.isDock;
    const label = () => isDock ? _('Dock Settings')
        : usesPanelName(settings) ? _('Panel Settings') : _('Taskbar Settings');
    const item = menu.addAction(label(), () => {
        settings.set_string('target-prefs-page', isDock ? 'dock' : 'taskbar');
        openPreferences();
    });
    return () => {
        item.label.text = label();
    };
}

export function openPopupMenu(menu, animate = true) {
    return menu.open(popupAnimation(animate));
}

export function extentsRect(actor) {
    const bounds = actor.get_transformed_extents();
    return {
        x1: bounds.get_x(),
        y1: bounds.get_y(),
        x2: bounds.get_x() + bounds.get_width(),
        y2: bounds.get_y() + bounds.get_height(),
    };
}

export function restingStagePosition(actor) {
    let [x, y] = actor.get_transformed_position();
    for (let ancestor = actor; ancestor.get_parent() !== Main.layoutManager.uiGroup; ancestor = ancestor.get_parent()) {
        x -= ancestor.translation_x;
        y -= ancestor.translation_y;
    }
    return [x, y];
}

// The resting actor, grown to take in the given stage rect when there is one.
export function pinnedPopupSource(actor, rect = null) {
    const [x, y] = restingStagePosition(actor);
    const [width, height] = actor.get_transformed_size();
    let [x1, y1, x2, y2] = [x, y, x + width, y + height];
    if (rect) {
        x1 = Math.min(x1, rect.x1);
        y1 = Math.min(y1, rect.y1);
        x2 = Math.max(x2, rect.x2);
        y2 = Math.max(y2, rect.y2);
    }
    Main.layoutManager.setDummyCursorGeometry(
        Math.round(x1), Math.round(y1), Math.round(x2 - x1), Math.round(y2 - y1)
    );
    return Main.layoutManager.dummyCursor;
}

export function openPopupMenuAtRestingPosition(menu, actor) {
    openPopupMenu(menu);
    menu._boxPointer.setPosition(pinnedPopupSource(actor), 0.5);
}

export function openPanelPopupMenu(menu, actor, pinned) {
    if (pinned)
        openPopupMenuAtRestingPosition(menu, actor);
    else
        openPopupMenu(menu);
}

export function togglePopupMenu(menu, actor, pinned) {
    if (pinned && !menu.isOpen)
        openPopupMenuAtRestingPosition(menu, actor);
    else
        menu.toggle();
}

export function closePopupMenu(menu, animate = true) {
    return menu.close(popupAnimation(animate));
}

export function watchTaskbarAppMenuOptions(settings, owner, refresh, ...extraKeys) {
    const keys = ['app-menu-window-management-enabled', 'app-menu-kill-process-enabled', ...extraKeys];
    settings.connectObject(...keys.flatMap(key => [`changed::${key}`, refresh]), owner);
}

export function watchPopupMenuWorkspaces(owner, refresh) {
    global.workspace_manager.connectObject(
        'workspace-added', refresh,
        'workspace-removed', refresh,
        'notify::n-workspaces', refresh,
        owner
    );
}

export function popupActorContains(actor, target) {
    return Boolean(actor && target && (actor === target || actor.contains(target)));
}

// The menus of a taskbar item are its app menu and its window preview, with
// the copy of its icon above the preview when includePreviewTop is set.
export function taskbarItemMenusContain(menus, target, includePreviewTop = false) {
    return menus.some(menu => popupActorContains(menu?.actor, target) ||
        (includePreviewTop && popupActorContains(menu?.previewTop, target)));
}

function flattenedMenuItems(menu) {
    return menu._getMenuItems().flatMap(item => {
        if (!(item instanceof PopupMenu.PopupMenuSection))
            return [item];

        return item.actor.visible ? flattenedMenuItems(item) : [];
    });
}

export function normalizePopupMenuSeparators(menu) {
    let pendingSeparator = null;
    let afterContent = false;
    for (const item of flattenedMenuItems(menu)) {
        if (!(item instanceof PopupMenu.PopupSeparatorMenuItem)) {
            if (!item.visible)
                continue;

            pendingSeparator?.show();
            pendingSeparator = null;
            afterContent = true;
            continue;
        }

        // Labelled separators are headings whose visibility is owned by the
        // menu, but they still end the preceding group like GNOME's own logic.
        if (item.label.text) {
            if (item.visible) {
                pendingSeparator = null;
                afterContent = false;
            }
            continue;
        }

        item.hide();
        if (afterContent && !pendingSeparator)
            pendingSeparator = item;
    }
}
