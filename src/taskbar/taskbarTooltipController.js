// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {taskbarItemHighlightTest} from '../shared/highlightSettings.js';
import {panelIsTop, panelPosition, positionIsVertical} from '../shared/panelPositionUtils.js';
import {connectTooltipStyles, TooltipBlur, tooltipLook} from '../panel/tooltipStyle.js';
import {panelUsesLightTheme} from '../themeUtils.js';

const APP_TOOLTIP_DELAY = 300;
const APP_TOOLTIP_SHOW_TIME = 150;
const APP_TOOLTIP_HIDE_TIME = 100;
const APP_TOOLTIP_CLOSE_DELAY = 300;
const APP_TOOLTIP_GAP = 8;
// From one icon to the next the tooltip waits only this long. It then still
// waits until the pointer moves no further than the distance within a check:
// slower than that, the tooltip has faded in before the pointer is across
// an icon.
const APP_TOOLTIP_SWITCH_DELAY = 100;
const REST_CHECK_TIME = 50;
const REST_DISTANCE = 8;

export class TaskbarTooltipController {
    constructor({settings, getItemAtPointer, getHoverAnimationOutwardReserve,
        getHoverAnimationTooltipRect, isHoverAnimating, isPointerInMagnifyBounds, raiseOverlays}) {
        this._settings = settings;
        this._getItemAtPointer = getItemAtPointer;
        this._getHoverAnimationOutwardReserve = getHoverAnimationOutwardReserve;
        this._getHoverAnimationTooltipRect = getHoverAnimationTooltipRect;
        this._isHoverAnimating = isHoverAnimating;
        this._isPointerInMagnifyBounds = isPointerInMagnifyBounds;
        this._raiseOverlays = raiseOverlays;
        this._appTooltip = null;
        this._tooltipBlur = null;
        this._tooltipItem = null;
        this._tooltipItemDestroyId = 0;
        this._tooltipTimeoutId = 0;
        this._tooltipCloseId = 0;
        this._followId = 0;
        this._cursorTracker = global.backend.get_cursor_tracker();
        this._cursorChangedId = 0;
        connectTooltipStyles(settings, () => {
            if (this._appTooltip?.visible)
                this._syncLook();
        }, this);
        settings.connectObject('changed::animate-appicon-hover-animation-type', () => {
            if (this._cursorChangedId)
                this._syncCloseTimer();
        }, this);
    }

    get item() {
        return this._tooltipItem;
    }

    destroy() {
        this._settings.disconnectObject(this);
        this.hide(false);
        this._tooltipBlur?.destroy();
        this._tooltipBlur = null;
        this._appTooltip?.destroy();
        this._appTooltip = null;
        this._cursorTracker = null;
        this._settings = null;
        this._getItemAtPointer = null;
        this._getHoverAnimationOutwardReserve = null;
        this._getHoverAnimationTooltipRect = null;
        this._isHoverAnimating = null;
        this._isPointerInMagnifyBounds = null;
        this._raiseOverlays = null;
    }

    raise() {
        if (this._appTooltip) {
            Main.uiGroup.set_child_above_sibling(this._appTooltip, null);
            this._tooltipBlur.restack();
        }
    }

    _clearTimeout(name) {
        if (this[name])
            GLib.Source.remove(this[name]);
        this[name] = 0;
    }

    schedule(item) {
        this._stopCloseWatch();
        this._clearTimeout('_tooltipCloseId');
        if (this._tooltipItem === item &&
            (this._tooltipTimeoutId || this._appTooltip?.visible))
            return;

        this._clearTimeout('_tooltipTimeoutId');
        const switching = this._appTooltip?.visible;
        // The tooltip of the icon before fades out where it is.
        if (switching)
            this._hide(true);
        this._setTooltipItem(item);
        this._showAtRest(item, (switching ? APP_TOOLTIP_SWITCH_DELAY : APP_TOOLTIP_DELAY) - REST_CHECK_TIME);
    }

    // Shows the tooltip after the delay once the pointer rests on the icon,
    // so an icon it only passes shows none.
    _showAtRest(item, delay, from = null) {
        this._tooltipTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._tooltipTimeoutId = 0;
            if (this._tooltipItem !== item || !item.mapped)
                return GLib.SOURCE_REMOVE;

            const [x, y] = global.get_pointer();
            if (from && Math.hypot(x - from.x, y - from.y) <= REST_DISTANCE)
                this._showTooltip(item);
            else
                this._showAtRest(item, REST_CHECK_TIME, {x, y});
            return GLib.SOURCE_REMOVE;
        });
    }

    // Whether the tooltip shows for its item, not for the one before it
    // while it waits.
    get _shows() {
        return Boolean(this._appTooltip?.visible && this._tooltipItem && !this._tooltipTimeoutId);
    }

    hide(animate = true) {
        this._stopCloseWatch();
        this._clearTimeout('_tooltipTimeoutId');
        this._clearTimeout('_tooltipCloseId');
        this._hide(animate);
    }

    scheduleClose() {
        if (!this._tooltipItem)
            return;
        if (!this._shows) {
            this.hide();
            return;
        }
        this._startCloseWatch();
        this._syncCloseTimer();
    }

    _startCloseWatch() {
        if (this._cursorChangedId)
            return;

        this._cursorChangedId = this._cursorTracker.connect(
            'position-invalidated',
            () => this._syncCloseTimer()
        );
    }

    _stopCloseWatch() {
        if (!this._cursorChangedId)
            return;

        this._cursorTracker.disconnect(this._cursorChangedId);
        this._cursorChangedId = 0;
    }

    _syncCloseTimer() {
        if (!this._shows) {
            this._stopCloseWatch();
            return;
        }
        if (this._isPointerInMagnifyBounds() &&
            this._getItemAtPointer() === this._tooltipItem) {
            this._clearTimeout('_tooltipCloseId');
            return;
        }
        if (this._tooltipCloseId)
            return;

        this._tooltipCloseId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            APP_TOOLTIP_CLOSE_DELAY,
            () => {
                this._tooltipCloseId = 0;
                if (!this._isPointerInMagnifyBounds() ||
                    this._getItemAtPointer() !== this._tooltipItem)
                    this.hide();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _setTooltipItem(item) {
        if (this._tooltipItem === item)
            return;
        if (this._tooltipItemDestroyId) {
            this._tooltipItem.disconnect(this._tooltipItemDestroyId);
            this._tooltipItemDestroyId = 0;
        }
        this._tooltipItem = item;
        if (item) {
            this._tooltipItemDestroyId = item.connect('destroy', () => {
                this._tooltipItemDestroyId = 0;
                this.hide(false);
            });
        }
    }

    _hide(animate) {
        // A fading tooltip stays where it is.
        this._stopFollow();
        this._setTooltipItem(null);

        const label = this._appTooltip;
        if (!label?.visible)
            return;

        label.remove_all_transitions();
        if (!animate) {
            label.hide();
            return;
        }

        label.ease({
            opacity: 0,
            duration: APP_TOOLTIP_HIDE_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (!this._tooltipItem)
                    label.hide();
            },
        });
    }

    _showTooltip(item) {
        this._clearTimeout('_tooltipTimeoutId');
        if (!this._appTooltip) {
            this._appTooltip = new St.Label({style_class: 'dash-label'});
            this._appTooltip.hide();
            Main.layoutManager.addChrome(this._appTooltip);
            this._tooltipBlur = new TooltipBlur(this._appTooltip);
        }

        const label = this._appTooltip;
        this._raiseOverlays();
        label.remove_all_transitions();
        label.set_text(item._taskbarApp.get_name());
        label.opacity = 0;
        label.show();
        this._syncLook();
        this._positionTooltip(item, this._magnifiedAnchorRect(item), true);
        label.ease({
            opacity: 255,
            duration: APP_TOOLTIP_SHOW_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        if (this._isHoverAnimating())
            this.follow();
    }

    _syncLook() {
        const label = this._appTooltip;
        const look = tooltipLook(this._settings, panelUsesLightTheme(this._settings), label);
        label.set_style(look.style);
        this._tooltipBlur.sync(look.blur);
    }

    syncPosition() {
        if (!this._shows)
            return;

        const magnifiedAnchor = this._magnifiedAnchorRect(this._tooltipItem);
        if (magnifiedAnchor || this._getHoverAnimationOutwardReserve() > 0)
            this._positionTooltip(this._tooltipItem, magnifiedAnchor);
    }

    // While a hover animation moves the icons the tooltip stands against its
    // icon as drawn, in each frame before it is laid out and painted; it
    // stops with the animation. Stage updates run only while something
    // animates, so this adds no frames.
    follow() {
        if (this._followId || !this._shows)
            return;

        this._followId = global.stage.connect('before-update', () => this._followFrame());
    }

    _followFrame() {
        if (!this._shows) {
            this._stopFollow();
            return;
        }
        this._positionTooltip(this._tooltipItem);
        if (!this._isHoverAnimating())
            this._stopFollow();
    }

    _stopFollow() {
        if (this._followId)
            global.stage.disconnect(this._followId);
        this._followId = 0;
    }

    _magnifiedAnchorRect(item) {
        return this._getHoverAnimationTooltipRect(item, taskbarItemHighlightTest(this._settings)(item));
    }

    _appFolderMemberAnchorRect(item) {
        const rect = item._taskbarAppFolderTooltipRect?.();
        return rect
            ? {
                x1: rect.x,
                y1: rect.y,
                x2: rect.x + rect.width,
                y2: rect.y + rect.height,
            }
            : null;
    }

    _restingAnchorRect(item, position) {
        const [x, y] = item.get_transformed_position();
        const outward = this._getHoverAnimationOutwardReserve();
        const anchor = {
            x1: x,
            y1: y,
            x2: x + item.allocation.get_width(),
            y2: y + item.allocation.get_height(),
        };
        if (position === 'top')
            anchor.y2 += outward;
        else if (position === 'bottom')
            anchor.y1 -= outward;
        else if (position === 'left')
            anchor.x2 += outward;
        else
            anchor.x1 -= outward;
        return anchor;
    }

    _positionTooltip(item, magnifiedAnchor = this._magnifiedAnchorRect(item), place = false) {
        const label = this._appTooltip;
        const [, labelWidth] = label.get_preferred_width(-1);
        const [, labelHeight] = label.get_preferred_height(labelWidth);
        const monitor = Main.layoutManager.findMonitorForActor(item) ??
            Main.layoutManager.primaryMonitor;
        const position = panelPosition(this._settings);
        const anchor = this._appFolderMemberAnchorRect(item) ?? magnifiedAnchor ??
            this._restingAnchorRect(item, position);
        let x;
        let y;
        if (positionIsVertical(position)) {
            x = position === 'left'
                ? Math.min(monitor.x + monitor.width - labelWidth, anchor.x2 + APP_TOOLTIP_GAP)
                : Math.max(monitor.x, anchor.x1 - labelWidth - APP_TOOLTIP_GAP);
            y = Math.clamp(
                Math.floor((anchor.y1 + anchor.y2 - labelHeight) / 2),
                monitor.y,
                monitor.y + monitor.height - labelHeight
            );
        } else {
            x = Math.clamp(
                Math.floor((anchor.x1 + anchor.x2 - labelWidth) / 2),
                monitor.x,
                monitor.x + monitor.width - labelWidth
            );
            y = panelIsTop(this._settings)
                ? Math.min(monitor.y + monitor.height - labelHeight, anchor.y2 + APP_TOOLTIP_GAP)
                : Math.max(monitor.y, anchor.y1 - labelHeight - APP_TOOLTIP_GAP);
        }
        this._moveTooltip(Math.round(x), Math.round(y), place);
    }

    // A showing tooltip is placed; later moves translate it, so nothing is
    // laid out again and its blur, which mirrors the translation, moves
    // along with it.
    _moveTooltip(x, y, place) {
        const label = this._appTooltip;
        if (place) {
            label.set_translation(0, 0, 0);
            if (label.x !== x || label.y !== y)
                label.set_position(x, y);
            return;
        }

        const translationX = x - label.x;
        const translationY = y - label.y;
        if (label.translation_x !== translationX)
            label.translation_x = translationX;
        if (label.translation_y !== translationY)
            label.translation_y = translationY;
    }
}
