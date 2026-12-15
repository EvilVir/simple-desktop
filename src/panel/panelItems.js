// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {isTrayIndicator} from '../overflow/trayOverflowController.js';
import {panelApplicationAlignment, panelStartButtonPosition} from '../shared/panelModeSettings.js';
import {panelApplicationsVisible} from '../shared/panelApplicationVisibility.js';
import {startButtonVisible} from '../shared/startButtonLocation.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';

export function refreshPanelBoxSizes(boxes) {
    for (const box of boxes) {
        for (const child of box.get_children())
            child.queue_relayout();
        box.queue_relayout();
    }
}

export function createPanelItems({
    settings,
    windowsXpThemeEnabled,
    actors,
    includeTrayOverflow,
    includeShowDesktop,
    isSecondary,
}) {
    const startButtonPosition = panelStartButtonPosition(settings);
    const applicationsVisible = panelApplicationsVisible(settings, isSecondary);
    const items = [
        {
            id: 'start-button',
            actor: actors.startButton,
            position: startButtonPosition,
            visible: startButtonVisible(settings),
        },
        {
            id: 'activities',
            actor: actors.activities,
            position: settings.get_string('activities-button-position'),
            visible: true,
        },
        {
            id: 'focused-app',
            actor: actors.focusedApp,
            position: settings.get_string('focused-app-position'),
            visible: settings.get_boolean('focused-app-visible') && !panelIsVertical(settings),
        },
        {
            id: 'applications',
            actor: actors.taskbar,
            position: panelApplicationAlignment(settings),
            visible: applicationsVisible,
        },
        {
            id: 'folder-menu',
            actor: actors.folderMenu,
            position: settings.get_string('folder-menu-position'),
            visible: settings.get_boolean('folder-menu-enabled'),
        },
    ];
    if (includeTrayOverflow) {
        items.push({
            id: 'tray-overflow',
            actor: actors.trayOverflow,
            position: settings.get_string('tray-overflow-position'),
            visible: true,
        });
    }
    if (windowsXpThemeEnabled) {
        items.push({
            id: 'clock',
            actor: actors.notificationArea,
            position: settings.get_string('clock-position'),
            visible: settings.get_boolean('clock-visible'),
        });
    } else {
        items.push(
            {
                id: 'system-menu',
                actor: actors.quickSettings,
                position: settings.get_string('system-menu-position'),
                visible: settings.get_boolean('system-menu-visible'),
            },
            {
                id: 'clock',
                actor: actors.dateMenu,
                position: settings.get_string('clock-position'),
                visible: settings.get_boolean('clock-visible'),
            }
        );
    }
    if (includeShowDesktop && !windowsXpThemeEnabled) {
        items.push({
            id: 'show-desktop',
            actor: actors.showDesktop,
            position: settings.get_string('show-desktop-button-position'),
            visible: settings.get_boolean('show-desktop-button-visible'),
        });
    }
    return items;
}

export class PanelGroupSpacing {
    constructor(settings, boxes, queueLayout, hasNativeTray = false) {
        this._settings = settings;
        this._boxes = boxes;
        this._hasNativeTray = hasNativeTray;
        this._margins = new Map();
        this._adjustedBoxes = new Set();
        this._watch = actor => actor.connectObject('notify::visible', queueLayout, this);
        for (const box of boxes) {
            for (const actor of box.get_children())
                this._watch(actor);
            box.connectObject(
                'child-added', (_box, actor) => {
                    this._watch(actor);
                    queueLayout();
                },
                'child-removed', (_box, actor) => {
                    actor.disconnectObject(this);
                    this._restoreMargin(actor);
                    queueLayout();
                },
                'style-changed', queueLayout,
                this
            );
        }
        settings.connectObject(
            'changed::panel-group-spacing', queueLayout,
            'changed::tray-icon-spacing', queueLayout,
            this
        );
    }

    sync() {
        const group = this._settings.get_int('panel-group-spacing');
        const tray = this._hasNativeTray ? this._settings.get_int('tray-icon-spacing') : -1;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const trayActors = new Set();
        if (group >= 0 || tray >= 0) {
            for (const [role, indicator] of Object.entries(Main.panel.statusArea)) {
                if (isTrayIndicator(role, indicator))
                    trayActors.add(indicator.container);
            }
        }
        for (const box of this._boxes)
            this._syncBox(box, group >= 0 ? group * scale : null,
                tray >= 0 ? tray * scale : null, trayActors);
    }

    _syncBox(box, groupSpacing, traySpacing, trayActors) {
        box._simpleTaskbarGroupSpacing = groupSpacing;
        if (groupSpacing === null && trayActors.size === 0 && !this._adjustedBoxes.has(box))
            return;

        const children = box.get_children();
        const vertical = box.orientation === Clutter.Orientation.VERTICAL;
        const getLength = vertical ? 'get_preferred_height' : 'get_preferred_width';
        // Some panel containers stay visible after their last item leaves.
        const items = children.filter(actor => {
            if (!actor.visible)
                return false;

            const gap = this._margins.get(actor)?.gap ?? 0;
            return actor[getLength](-1)[1] > gap;
        });
        const trayPairs = items.map((actor, index) =>
            trayActors.has(actor) && trayActors.has(items[index - 1]));
        const defaultSpacing = box.get_theme_node().get_length('spacing');
        const custom = groupSpacing !== null || (traySpacing !== null && trayPairs.some(Boolean));
        if (custom) {
            this._adjustedBoxes.add(box);
            box.layout_manager.spacing = 0;
        } else if (this._adjustedBoxes.delete(box)) {
            box.layout_manager.spacing = defaultSpacing;
        }

        // Put gaps only before rendered items, with an independent gap for
        // adjacent tray icons. The first item keeps its normal edge margin.
        const gaps = new Map();
        if (custom) {
            for (let index = 1; index < items.length; index++) {
                const spacing = trayPairs[index] ? traySpacing : groupSpacing;
                gaps.set(items[index], spacing ?? defaultSpacing);
            }
        }
        const property = vertical ? 'margin_top'
            : box.get_text_direction() === Clutter.TextDirection.RTL ? 'margin_right' : 'margin_left';
        for (const actor of children) {
            const gap = gaps.get(actor);
            if (gap > 0)
                this._setMargin(actor, property, gap);
            else
                this._restoreMargin(actor);
        }
        box._simpleTaskbarChildGaps = gaps;
    }

    destroy() {
        this._settings.disconnectObject(this);
        for (const box of this._boxes) {
            box.disconnectObject(this);
            for (const actor of box.get_children())
                actor.disconnectObject(this);
            if (this._adjustedBoxes.has(box))
                box.layout_manager.spacing = box.get_theme_node().get_length('spacing');
            delete box._simpleTaskbarGroupSpacing;
            delete box._simpleTaskbarChildGaps;
        }
        for (const actor of this._margins.keys())
            this._restoreMargin(actor);
    }

    _setMargin(actor, property, gap) {
        if (this._margins.get(actor)?.property !== property) {
            this._restoreMargin(actor);
            this._margins.set(actor, {property, margin: actor[property]});
        }
        const state = this._margins.get(actor);
        state.gap = gap;
        actor[property] = state.margin + gap;
    }

    _restoreMargin(actor) {
        const state = this._margins.get(actor);
        if (!state)
            return;

        this._margins.delete(actor);
        actor[state.property] = state.margin;
    }
}
