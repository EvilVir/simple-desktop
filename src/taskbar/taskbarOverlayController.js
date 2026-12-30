// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {gradientAxis} from '../shared/gradientAngle.js';
import {namedFont} from '../shared/fontStyle.js';
import {syncSurfaceGradient} from '../shared/gradientPaint.js';
import {cssRgba, parseColor, themeTextTransparencyCss, withAlpha} from '../shared/surfaceStyle.js';
import {NEUTRAL_ICON_COLOR} from '../shared/iconColor.js';
import {gradientBackgroundStyle, paintedBackgroundStyle} from '../shared/gradientStyle.js';
import {
    hoverRenderScale,
    iconRenderScale,
} from '../shared/applicationAnimations.js';
import {BADGE_EFFECT_KEYS, readEffect} from '../shared/styleEffects.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {
    INHERIT_NOTIFICATION_BADGE_SIZE,
    NOTIFICATION_BADGE_HIDDEN_APPS_KEY,
    NOTIFICATION_BADGE_POSITION,
    NOTIFICATION_BADGE_SETTINGS,
    NOTIFICATION_BADGE_SETTING_KEYS,
    PROGRESS_BAR_SETTINGS,
    PROGRESS_BAR_SETTING_KEYS,
} from '../shared/iconOverlaySettings.js';

const BADGE_SINGLE_DIGIT_ICON_SIZE = 31;
const BADGE_TWO_DIGIT_ICON_SIZE = 35;
const BADGE_LARGE_FONT_ICON_SIZE = 56;
const BADGE_REFERENCE_ICON_SIZE = 48;
const BADGE_MINIMUM_FONT_SIZE = 5;
const BADGE_FONT_SIZE = 11;
const BADGE_LARGE_FONT_SIZE = 12;
const BADGE_FONT_SIZE_RATIO = 0.25;
const BADGE_PADDING_RATIO = 0.07;
const BADGE_MINIMUM_PADDING = 1;
const BADGE_MAXIMUM_PADDING = 4;
const BADGE_SINGLE_DIGIT_MARGIN = 2;
const BADGE_MAXIMUM_OUTWARD_OFFSET = 4;
const BADGE_OUTWARD_OFFSET_DIVISOR = 4;
const BADGE_INWARD_OFFSET_ICON_SIZE = 63;
const BADGE_INWARD_OFFSET_DIVISOR = 8;
const BADGE_MAXIMUM_INWARD_OFFSET = 8;
const BADGE_SLOT_WIDTH_FACTOR = 2;
const PROGRESS_BAR_FILL_HEIGHT_RATIO = 0.05;
const PROGRESS_BAR_MINIMUM_FILL_HEIGHT = 1;
const PROGRESS_BAR_MAXIMUM_FILL_HEIGHT = 3;
const LEGACY_PROGRESS_FILL_BORDER_WIDTH = 1;
const PROGRESS_BAR_BOTTOM_GAP_RATIO = 0.08;
const PROGRESS_BAR_MINIMUM_BOTTOM_GAP = 1;
const PROGRESS_BAR_SIDE_GAP_RATIO = 0.2;
// The fill of stylesheet.css:.simple-taskbar-progress-bar-fill.
const PROGRESS_BAR_STYLESHEET_FILL = '#3584e4';

// Only what the font text names: a style with only a family or Italic
// keeps the bold of the theme badge (from_string reads 'Serif' as Normal).
function badgeFontStyle(description) {
    const font = namedFont(description);
    const fields = font.get_set_fields();
    let style = '';
    if (fields & Pango.FontMask.FAMILY) {
        const family = font.get_family().replace(/[\r\n\f]/g, ' ').replace(/["\\]/g, '\\$&');
        style += `font-family: "${family}";`;
    }
    if (fields & Pango.FontMask.WEIGHT) {
        const weight = Math.clamp(Math.round(font.get_weight() / 100) * 100, 100, 900);
        style += `font-weight: ${weight};`;
    }
    if (fields & Pango.FontMask.STYLE) {
        const face = font.get_style();
        const value = face === Pango.Style.ITALIC ? 'italic' : face === Pango.Style.OBLIQUE ? 'oblique' : 'normal';
        style += `font-style: ${value};`;
    }
    return style;
}

function overlayColor(text, opacity = 1) {
    if (!text)
        return '';

    const [parsed, color] = Cogl.Color.from_string(text);
    return parsed
        ? `rgba(${color.red}, ${color.green}, ${color.blue}, ${(color.alpha / 255 * opacity).toFixed(3)})`
        : '';
}

function scaleEffect(effect, renderScale) {
    return effect && renderScale !== 1
        ? {
            ...effect,
            size: effect.size * renderScale,
            spread: effect.spread * renderScale,
            offset: effect.offset * renderScale,
        }
        : effect;
}

function readScaledEffects(settings, keys, renderScale) {
    return {
        shadow: scaleEffect(readEffect(settings.get_string(keys.shadow)), renderScale),
        glow: scaleEffect(readEffect(settings.get_string(keys.glow)), renderScale),
    };
}

// maxBorder is the widest border, in render pixels, the slot of the badge
// can hold around its content.
function badgeAppearanceStyle(actor, settings, renderScale, {hasStyleShadow = false, maxBorder = Infinity} = {}) {
    const keys = NOTIFICATION_BADGE_SETTINGS;
    const opacity = 1 - settings.get_int(keys.transparency) / 100;
    const colorText = settings.get_string(keys.color);
    const textColor = settings.get_string(keys.textColor);
    const gradientEnabled = settings.get_boolean(keys.gradientEnabled);
    // The shadow of a badge without one of its own is as strong as its fill.
    const alphaOf = text => parseColor(text)?.[3] ?? 1;
    const fill = opacity * (gradientEnabled
        ? (alphaOf(colorText) + alphaOf(settings.get_string(keys.gradientColor))) / 2 : alphaOf(colorText));
    const shadow = hasStyleShadow
        ? ''
        : `box-shadow: 0 ${renderScale}px ${2 * renderScale}px rgba(0, 0, 0, ${(0.45 * fill).toFixed(3)});`;
    if (
        !gradientEnabled &&
        !settings.get_boolean(keys.borderEnabled) &&
        opacity === 1 &&
        colorText.toLowerCase() === '#e01b24' &&
        textColor.toLowerCase() === '#ffffff'
    ) {
        syncSurfaceGradient(actor, null);
        return shadow;
    }
    const color = overlayColor(colorText, opacity) || overlayColor('#e01b24', opacity);
    const gradient = gradientEnabled
        ? overlayColor(settings.get_string(keys.gradientColor), opacity)
        : '';
    // A wider border squashed the digit and the round shape (fix list F17);
    // the stored width stays.
    const borderWidth = Math.min(settings.get_int(keys.borderWidth) * renderScale, maxBorder);
    const border = settings.get_boolean(keys.borderEnabled) && borderWidth > 0
        ? overlayColor(settings.get_string(keys.borderColor), 1 - settings.get_int(keys.borderTransparency) / 100)
        : '';
    const text = overlayColor(textColor);
    let style = `background-color: ${color};`;
    if (gradient) {
        const angle = settings.get_int(keys.gradientAngle);
        const midpoint = settings.get_int(keys.gradientMidpoint);
        const {direction, reversed} = gradientAxis(angle);
        const [start, end] = reversed ? [gradient, color] : [color, gradient];
        const painted = syncSurfaceGradient(actor, {
            start: parseColor(start), end: parseColor(end), gradient: {angle, midpoint},
        });
        // The badge's own shadow stays under the painted fill.
        style = painted ? paintedBackgroundStyle({shadowed: Boolean(shadow)})
            : gradientBackgroundStyle(direction, start, end);
    } else {
        syncSurfaceGradient(actor, null);
    }
    if (border)
        style += `border: ${borderWidth}px solid ${border};`;
    if (text)
        style += `color: ${text};`;
    return style + shadow;
}

export class TaskbarOverlayController {
    constructor({
        settings,
        overlayModel,
        attentionModel,
        appButtons,
        getAppFolderMemberItems,
        getOrderedApplicationItems,
        getIconSize,
        getBadgeOverlay,
        getPreviewBadgeSibling = null,
        appearanceController,
    }) {
        this._settings = settings;
        this._overlayModel = overlayModel;
        this._attentionModel = attentionModel;
        this._appButtons = appButtons;
        this._getAppFolderMemberItems = getAppFolderMemberItems;
        this._getOrderedApplicationItems = getOrderedApplicationItems;
        this._getIconSize = getIconSize;
        this._getBadgeOverlay = getBadgeOverlay;
        this._getPreviewBadgeSibling = getPreviewBadgeSibling;
        this._raisedBadges = new Map();
        this._badgeUpdateId = 0;
        this._appearanceController = appearanceController;
        this._progressBarKeys = Object.fromEntries(
            Object.entries(PROGRESS_BAR_SETTINGS).map(([name, key]) => [name, this._overlaySettingKey(key)])
        );
    }

    enable() {
        this._overlayModel.connectObject(
            'changed', () => this.sync(), this
        );
        this._attentionModel.connectObject('sample-changed', () => this.sync(), this);
        this._settings.connectObject(
            'changed::show-notification-badges',
            () => this._syncNotificationBadges(),
            'changed::notification-badge-hidden-apps',
            () => this._syncNotificationBadges(),
            'changed::show-progress-bars',
            () => this._syncProgressBars(),
            'changed::animate-appicon-hover-animation-type',
            () => this._syncOverlayGeometry(),
            'changed::application-click-animation',
            () => this._syncOverlayGeometry(),
            this
        );
        for (const key of PROGRESS_BAR_SETTING_KEYS) {
            this._settings.connectObject(`changed::${this._overlaySettingKey(key)}`, () => {
                for (const item of this._items())
                    this.syncProgressBarGeometry(item);
            }, this);
        }
        for (const key of NOTIFICATION_BADGE_SETTING_KEYS) {
            this._settings.connectObject(`changed::${this._overlaySettingKey(key)}`, () => {
                for (const item of this._items())
                    this.syncNotificationBadgeGeometry(item);
            }, this);
        }
        for (const key of ['notification-badge-theme-text-transparency', ...Object.values(BADGE_EFFECT_KEYS)]) {
            this._settings.connectObject(`changed::${key}`, () => {
                for (const item of this._items())
                    this.syncNotificationBadgeGeometry(item);
            }, this);
        }
    }

    destroy() {
        for (const item of this._raisedBadges.keys())
            this._removeRaisedBadge(item);
        for (const item of this._items()) {
            syncStyleEffects(item._taskbarNotificationBadge, {});
            syncSurfaceGradient(item._taskbarProgressBarFill, null);
        }
        this._overlayModel.disconnectObject(this);
        this._attentionModel.disconnectObject(this);
        this._attentionModel = null;
        this._settings.disconnectObject(this);
        this._overlayModel = null;
        this._settings = null;
        this._appButtons = null;
        this._getAppFolderMemberItems = null;
        this._getOrderedApplicationItems = null;
        this._getIconSize = null;
        this._getBadgeOverlay = null;
        this._getPreviewBadgeSibling = null;
        this._appearanceController = null;
    }

    sync() {
        this._syncNotificationBadges();
        this._syncProgressBars();
    }

    _overlaySettingKey(key) {
        // Overlay settings have a dedicated schema when the default panel
        // displays its own windows.
        return this._settings.isDefaultPanelWindows ? `default-panel-window-${key}` : key;
    }

    _items() {
        return [
            ...this._appButtons.values(),
            ...(this._getAppFolderMemberItems() ?? []),
        ];
    }

    _overlayTargets() {
        const targets = [...this._launcherOverlayTargets()];
        for (const item of this._getAppFolderMemberItems())
            targets.push([item._taskbarApp.get_id(), item]);
        return targets;
    }

    _launcherOverlayTargets() {
        const itemsByAppId = new Map();
        for (const item of this._getOrderedApplicationItems()) {
            if (!item._taskbarApp)
                continue;

            const appId = item._taskbarApp.get_id();
            let items = itemsByAppId.get(appId);
            if (!items) {
                items = [];
                itemsByAppId.set(appId, items);
            }
            items.push(item);
        }

        const targets = new Map();
        for (const [appId, items] of itemsByAppId) {
            targets.set(
                appId,
                items.find(item => item._taskbarIsLauncher) ??
                items.find(item => item._taskbarIsPinnedPrimary) ??
                items.find(item => item._taskbarIsCombinedApp) ??
                items[0]
            );
        }

        return targets;
    }

    _syncOverlayGeometry() {
        for (const item of this._items()) {
            this.syncNotificationBadgeGeometry(item);
            this.syncProgressBarGeometry(item);
        }
    }

    _syncNotificationBadges() {
        for (const item of this._items())
            item._taskbarNotificationBadge.hide();

        if (!this._settings.get_boolean('show-notification-badges')) {
            for (const item of this._raisedBadges.keys())
                this._removeRaisedBadge(item);
            return;
        }

        const sampleAppId = this._attentionModel.sampleAppId('badges');
        const hiddenApps = new Set(
            this._settings.get_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY)
        );
        for (const [appId, target] of this._overlayTargets()) {
            const app = target._taskbarApp;
            const count = appId === sampleAppId ? 3 : app._simpleTaskbarAppFolder
                ? app.getMemberIds().reduce((total, memberId) =>
                    hiddenApps.has(memberId)
                        ? total
                        : total + this._overlayModel.getCount(memberId), 0)
                : this._overlayModel.getCount(appId);
            if (count <= 0 || hiddenApps.has(appId))
                continue;

            target._taskbarNotificationBadgeLabel.text =
                this._notificationBadgeText(count, target);
            target._taskbarNotificationBadge.show();
            this.syncNotificationBadgeGeometry(target);
        }

        for (const item of this._raisedBadges.keys()) {
            if (!item._taskbarNotificationBadge.visible)
                this._removeRaisedBadge(item);
        }
    }

    _syncProgressBars() {
        for (const item of this._items())
            item._taskbarProgressBar.hide();

        if (!this._settings.get_boolean('show-progress-bars'))
            return;

        const sampleAppId = this._attentionModel.sampleAppId('progress');
        for (const [appId, target] of this._overlayTargets()) {
            const progress = appId === sampleAppId ? 0.6 : this._overlayModel.getProgress(appId);
            if (progress < 0)
                continue;

            target._taskbarProgress = progress;
            this.syncProgressBarGeometry(target);
            target._taskbarProgressBar.show();
        }
    }

    syncProgressBarGeometry(item) {
        const keys = this._progressBarKeys;
        const iconSize = this._itemIconSize(item);
        // The popup scales the whole button. Round the bar's geometry in the
        // smaller icon's pixels so its track border still paints a full pixel.
        const folderScale = item._taskbarAppFolderId
            ? this._settings.get_int('app-folder-popup-icon-size') / 100 : 1;
        const scale = Math.min(1, folderScale);
        const trackBorderWidth = this._settings.get_int(keys.trackBorderWidth) / scale;
        const requestedFillBorder = this._settings.get_int(keys.fillBorderWidth);
        const trackTransparency = this._settings.get_int(keys.trackBorderTransparency);
        const fillBorder = overlayColor(this._settings.get_string(keys.fillBorderColor),
            1 - this._settings.get_int(keys.fillBorderTransparency) / 100);
        const bottomGap = Math.max(
            PROGRESS_BAR_MINIMUM_BOTTOM_GAP,
            Math.round(iconSize * scale * PROGRESS_BAR_BOTTOM_GAP_RATIO)
        ) / scale;
        const {width, x} = this._progressBarSpan(iconSize, scale);
        const borderWidth = Math.max(0, Math.min(trackBorderWidth,
            (width - 1) / 2, (iconSize - bottomGap - 1) / 2));
        const minimumFillHeight = fillBorder && requestedFillBorder > LEGACY_PROGRESS_FILL_BORDER_WIDTH
            ? requestedFillBorder * 2 / scale : 0;
        const fillHeight = Math.max(1, Math.min(
            Math.max(this._progressBarFillHeight(item, iconSize, folderScale), minimumFillHeight),
            iconSize - bottomGap - borderWidth * 2
        ));
        const height = fillHeight + borderWidth * 2;
        const cornerRadius = this._settings.get_int(keys.cornerRadius);
        const radius = cornerRadius < 0 ? Math.floor(height / 2) : cornerRadius / folderScale;
        const fillRadius = Math.max(0, radius - borderWidth);
        const renderScale = hoverRenderScale(this._settings);
        // Icon Dominant fills with the colour of the item's icon (fix list
        // F9), a neutral one where it has none; Running indicators with
        // that of its running indicators.
        const fillTransparency = this._settings.get_int(keys.fillColorTransparency);
        const color = this._settings.get_boolean(keys.fillIconColor)
            ? cssRgba(withAlpha(this._appearanceController.dominantColor(item) ?? NEUTRAL_ICON_COLOR,
                1 - fillTransparency / 100))
            : this._settings.get_boolean(keys.followIndicatorColors)
                ? this._indicatorFill(item, fillTransparency)
                : this._settings.get_string(keys.color);
        const trackColor = overlayColor(this._settings.get_string(keys.trackColor));
        const trackBorderColor = this._settings.get_string(keys.trackBorderColor);
        const trackBorder = overlayColor(trackBorderColor || (trackTransparency ? 'rgba(0,0,0,0.85)' : ''),
            1 - trackTransparency / 100);
        // The offset moves the bar by screen pixels, as in the popup, which
        // scales the whole button. The bar stops at the edges of its button
        // at both ends; the stored offset stays (A11).
        const y = iconSize - height - bottomGap + this._settings.get_int(keys.offsetY) / folderScale;
        const range = this._progressBarRange(item, height);
        item._taskbarProgressBarTrack.set_position(
            x,
            range && (y < range.top || y > range.bottom) ? Math.round(Math.max(range.top, Math.min(range.bottom, y))) : y
        );
        item._taskbarProgressBarTrack.set_scale(
            1 / renderScale,
            1 / renderScale
        );
        item._taskbarProgressBarTrack.set_size(
            width * renderScale,
            height * renderScale
        );
        item._taskbarProgressBarTrack.set_style(
            `border-radius: ${radius * renderScale}px;` +
            `border-width: ${borderWidth * renderScale}px;` +
            (trackColor ? `background-color: ${trackColor};` : '') +
            (trackBorder ? `border-color: ${trackBorder};` : '')
        );
        const innerWidth = width - borderWidth * 2;
        const fillWidth = Math.min(innerWidth, Math.round(item._taskbarProgress * innerWidth * scale) / scale);
        const fillBorderWidth = Math.min(requestedFillBorder / scale, fillWidth / 2, fillHeight / 2);
        item._taskbarProgressBarFill.set_size(
            fillWidth * renderScale,
            fillHeight * renderScale
        );
        item._taskbarProgressBarFill.set_style(
            `border-radius: ${fillRadius * renderScale}px;` +
            this._progressBarFillBackground(item, color) +
            (fillBorder && fillBorderWidth > 0
                ? `border: ${fillBorderWidth * renderScale}px solid ${fillBorder};` : '')
        );
    }

    // The color of the running indicators as a fill, null for the stylesheet's.
    _indicatorFill(item, transparency) {
        const color = this._appearanceController.indicatorColor(item);
        return transparency ? overlayColor(color || PROGRESS_BAR_STYLESHEET_FILL, 1 - transparency / 100) : color;
    }

    // The background of the fill: its color, or with a gradient that color
    // running into the second one along the fill. Without a color of its own
    // the fill is the stylesheet's, where the gradient starts.
    _progressBarFillBackground(item, color) {
        const keys = this._progressBarKeys;
        const fill = item._taskbarProgressBarFill;
        const end = this._settings.get_boolean(keys.gradientEnabled)
            ? overlayColor(this._settings.get_string(keys.gradientColor)) : '';
        if (!end) {
            syncSurfaceGradient(fill, null);
            return color ? `background-color: ${color};` : '';
        }

        const start = overlayColor(color) || overlayColor(PROGRESS_BAR_STYLESHEET_FILL);
        // The painter mixes the plain channels, so an end of None takes those
        // of the other and the fill fades into nothing, not into black.
        const ends = [start, end].map(parseColor);
        const fading = (own, other) => own[3] === 0 ? withAlpha(other, 0) : own;
        const painted = syncSurfaceGradient(fill, {
            start: fading(...ends), end: fading(ends[1], ends[0]),
            gradient: {angle: 90, midpoint: this._settings.get_int(keys.gradientMidpoint)},
        });
        return painted ? 'background-color: transparent; background-gradient-direction: none;'
            : gradientBackgroundStyle('horizontal', start, end);
    }

    // The width of the bar and where it starts: centered, a percentage of
    // the icon width, or without a length a fifth of the icon short of each
    // side. Both are whole pixels of the scaled icon.
    _progressBarSpan(iconSize, scale) {
        const length = this._settings.get_int(this._progressBarKeys.length);
        if (!length) {
            const sideGap = Math.round(iconSize * scale * PROGRESS_BAR_SIDE_GAP_RATIO) / scale;
            return {width: Math.max(1, iconSize - sideGap * 2), x: sideGap};
        }

        const width = Math.max(1, Math.round(iconSize * scale * length / 100)) / scale;
        return {width, x: Math.round((iconSize - width) * scale / 2) / scale};
    }

    _progressBarFillHeight(item, iconSize, folderScale) {
        const keys = this._progressBarKeys;
        const inFolder = Boolean(item._taskbarAppFolderId);
        // A thickness of the folder popup wins; without one a folder app
        // has the thickness of the taskbar.
        const folderThickness = inFolder ? this._settings.get_int(keys.folderThickness) : 0;
        if (folderThickness)
            return folderThickness / folderScale;
        if (!this._settings.get_boolean(keys.automaticThickness))
            return this._settings.get_int(keys.thickness);

        const scale = Math.min(1, folderScale);
        const height = Math.round(iconSize * scale * PROGRESS_BAR_FILL_HEIGHT_RATIO);
        return Math.clamp(height, PROGRESS_BAR_MINIMUM_FILL_HEIGHT, PROGRESS_BAR_MAXIMUM_FILL_HEIGHT) / scale;
    }

    // The tops the track of the progress bar of an allocated item may take
    // in the bar's coordinates for the track to stay inside the item. The
    // allocation property, as get_allocation_box() may lay out the stage
    // again, here in the middle of a layout (the Shell crashed).
    _progressBarRange(item, height) {
        if (!item.has_allocation())
            return null;
        // An item point y of the bar: offset + factor * y.
        let offset = 0, factor = 1;
        let actor = item._taskbarProgressBar;
        for (; actor && actor !== item; actor = actor.get_parent()) {
            offset = actor.allocation.y1 + actor.scale_y * offset;
            factor *= actor.scale_y;
        }
        if (actor !== item || factor <= 0)
            return null;
        const top = -offset / factor;
        const bottom = (item.allocation.get_height() - offset) / factor - height;
        return Number.isFinite(top) && Number.isFinite(bottom) && bottom >= top ? {top, bottom} : null;
    }

    _itemIconSize(item = null) {
        return this._appearanceController?.itemIconSize
            ? this._appearanceController.itemIconSize(item)
            : this._getIconSize();
    }

    _notificationBadgeText(count, item = null) {
        const iconSize = this._itemIconSize(item);
        if (iconSize <= BADGE_SINGLE_DIGIT_ICON_SIZE && count > 9)
            return '9';

        if (count <= 99)
            return count.toString();

        return iconSize <= BADGE_TWO_DIGIT_ICON_SIZE ? '99' : '99+';
    }

    syncNotificationBadgeGeometry(item) {
        const iconSize = this._itemIconSize(item);
        const keys = NOTIFICATION_BADGE_SETTINGS;
        const folderSize = item._taskbarAppFolderId
            ? this._settings.get_int(this._overlaySettingKey(keys.folderSize))
            : INHERIT_NOTIFICATION_BADGE_SIZE;
        const badgeSize = folderSize === INHERIT_NOTIFICATION_BADGE_SIZE
            ? this._settings.get_int(keys.size) : folderSize;
        const badgeScale = badgeSize / 100;
        const customSize = this._settings.get_boolean(keys.customFontSizeEnabled);
        const customFont = this._settings.get_boolean(keys.customFontEnabled);
        const baseFontSize = customSize ? this._settings.get_int(keys.fontSize) : Math.min(
            iconSize < BADGE_LARGE_FONT_ICON_SIZE ? BADGE_FONT_SIZE : BADGE_LARGE_FONT_SIZE,
            Math.floor(iconSize * BADGE_FONT_SIZE_RATIO)
        );
        const fontSize = Math.max(BADGE_MINIMUM_FONT_SIZE, Math.round(badgeScale * baseFontSize));
        const horizontalPadding = Math.max(
            BADGE_MINIMUM_PADDING,
            Math.round(badgeScale * Math.min(
                BADGE_MAXIMUM_PADDING,
                Math.round(iconSize * BADGE_PADDING_RATIO)
            ))
        );
        const badgeTextLength =
            item._taskbarNotificationBadgeLabel.text.length;
        const singleDigit = badgeTextLength === 1;
        const singleDigitSize = fontSize + BADGE_SINGLE_DIGIT_MARGIN;
        const maximumOutwardOffset = Math.min(
            BADGE_MAXIMUM_OUTWARD_OFFSET,
            badgeTextLength + 1
        );
        const cornerOffset = iconSize < BADGE_REFERENCE_ICON_SIZE
            ? Math.min(
                maximumOutwardOffset,
                Math.round(
                    (BADGE_REFERENCE_ICON_SIZE - iconSize) /
                    BADGE_OUTWARD_OFFSET_DIVISOR
                )
            )
            : -Math.max(
                0,
                Math.min(
                    BADGE_MAXIMUM_INWARD_OFFSET,
                    Math.round(
                        (iconSize - BADGE_INWARD_OFFSET_ICON_SIZE) /
                        BADGE_INWARD_OFFSET_DIVISOR
                    )
                )
            );
        item._taskbarIconContainer.set_size(
            iconSize,
            iconSize
        );
        const renderScale = iconRenderScale(this._settings);
        const badgeLabel = item._taskbarNotificationBadgeLabel;
        // Measuring needs a theme node, which an actor outside the stage
        // (a folder popup member still being built) does not have yet.
        if (!badgeLabel.get_stage()) {
            badgeLabel.disconnectObject(this);
            badgeLabel.connectObject('notify::mapped', () => {
                if (!badgeLabel.mapped)
                    return;
                badgeLabel.disconnectObject(this);
                this.syncNotificationBadgeGeometry(item);
            }, this);
            return;
        }
        let fontStyle = `font-size: ${fontSize * renderScale}px;`;
        if (customFont)
            fontStyle += badgeFontStyle(this._settings.get_string(keys.font));
        item._taskbarNotificationBadge.set_style(fontStyle);
        badgeLabel.ensure_style();
        const [, labelWidth] = badgeLabel.get_preferred_width(-1);
        const [, labelHeight] = badgeLabel.get_preferred_height(-1);
        // The label is centred in the circle on whole pixels, so an odd
        // leftover width would push the digit half a pixel to the left.
        const circleWidth = Math.ceil(labelWidth);
        const circleSize = Math.max(
            Math.round(singleDigitSize * renderScale),
            circleWidth,
            Math.ceil(labelHeight)
        );
        const circleExtent = circleSize + (circleSize - circleWidth) % 2;
        const padding = singleDigit ? 0 : horizontalPadding * renderScale;
        const pillWidth = customFont || customSize
            ? Math.ceil(labelHeight)
            : 0;
        const effects = readScaledEffects(this._settings, BADGE_EFFECT_KEYS, renderScale);
        // The badge stays inside its slot, as high as the icon: its border
        // takes at most the room left around the content.
        const contentHeight = singleDigit ? circleExtent : Math.ceil(labelHeight);
        const maxBorder = Math.max(0, Math.floor((iconSize * renderScale - contentHeight) / 2));
        item._taskbarNotificationBadge.set_style(
            fontStyle +
            themeTextTransparencyCss(this._settings.get_int('notification-badge-theme-text-transparency'), true) +
            `min-width: ${singleDigit ? circleExtent : pillWidth}px;` +
            `min-height: ${singleDigit ? circleExtent : 0}px;` +
            `padding: 0 ${padding}px;` +
            badgeAppearanceStyle(item._taskbarNotificationBadge, this._settings, renderScale,
                {hasStyleShadow: Boolean(effects.shadow), maxBorder})
        );
        syncStyleEffects(item._taskbarNotificationBadge, effects);
        const position = this._settings.get_string(NOTIFICATION_BADGE_SETTINGS.position);
        const left = position === NOTIFICATION_BADGE_POSITION.TOP_LEFT ||
            position === NOTIFICATION_BADGE_POSITION.BOTTOM_LEFT;
        const center = position === NOTIFICATION_BADGE_POSITION.TOP_CENTER ||
            position === NOTIFICATION_BADGE_POSITION.BOTTOM_CENTER;
        const bottom = position === NOTIFICATION_BADGE_POSITION.BOTTOM_RIGHT ||
            position === NOTIFICATION_BADGE_POSITION.BOTTOM_LEFT ||
            position === NOTIFICATION_BADGE_POSITION.BOTTOM_CENTER;
        const badgeBin = item._taskbarNotificationBadgeBin;
        let badgeAlignX = Clutter.ActorAlign.END;
        if (left)
            badgeAlignX = Clutter.ActorAlign.START;
        else if (center)
            badgeAlignX = Clutter.ActorAlign.CENTER;
        const badgeAlignY = bottom ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
        item._taskbarNotificationBadge.x_expand = true;
        item._taskbarNotificationBadge.y_expand = true;
        item._taskbarNotificationBadge.x_align = badgeAlignX;
        item._taskbarNotificationBadge.y_align = badgeAlignY;
        // The slot is laid out in unscaled pixels while the badge is styled at
        // render scale, so it must grow with it or the label gets ellipsized.
        const slotWidth = iconSize * renderScale * BADGE_SLOT_WIDTH_FACTOR;
        const slotHeight = iconSize * renderScale;
        badgeBin.set_size(slotWidth, slotHeight);
        let slotX = iconSize - slotWidth;
        let pivotX = 1;
        let offsetX = cornerOffset;
        if (left) {
            slotX = 0;
            pivotX = 0;
            offsetX = -cornerOffset;
        } else if (center) {
            // A centred badge stays over the middle of the icon, so only the
            // edge it sits on moves it outwards or inwards.
            slotX = Math.round((iconSize - slotWidth) / 2);
            pivotX = 0.5;
            offsetX = 0;
        }
        badgeBin.set_position(slotX, bottom ? iconSize - slotHeight : 0);
        badgeBin.set_pivot_point(pivotX, bottom ? 1 : 0);
        badgeBin.set_scale(1 / renderScale, 1 / renderScale);
        // The popup scales the item as a whole. Offsets use the same pixels
        // in the popup and on the bar at rest.
        const folderScale = item._taskbarAppFolderId
            ? this._settings.get_int('app-folder-popup-icon-size') / 100 : 1;
        const x = this._settings.get_int(keys.offsetX);
        const y = this._settings.get_int(keys.offsetY);
        badgeBin.translation_x = offsetX +
            this._appearanceController.launcherIconOffset(item) + x / folderScale;
        badgeBin.translation_y = (bottom ? cornerOffset : -cornerOffset) + y / folderScale;
        this._syncRaisedBadge(item, x !== 0 || y !== 0);
        // A count of the same width as the last one does not lay the badge
        // out again, so the new digits are centred here.
        item._taskbarNotificationBadge.centerText();
    }

    _syncRaisedBadge(item, wanted) {
        if (!wanted || !item._taskbarNotificationBadge.visible) {
            this._removeRaisedBadge(item);
            return;
        }

        const source = item._taskbarNotificationBadge;
        if (this._raisedBadges.has(item))
            return;

        const clone = new Clutter.Clone({source, visible: false, reactive: false});
        this._raisedBadges.set(item, clone);
        clone.connect('destroy', () => this._removeRaisedBadge(item, false));
        source.connectObject('destroy', () => this._removeRaisedBadge(item), this);
        this._badgeUpdateId ||= global.stage.connect('before-update', () => {
            for (const [target, clone] of this._raisedBadges)
                this._positionRaisedBadge(target, clone);
        });
    }

    _removeRaisedBadge(item, destroyClone = true) {
        const clone = this._raisedBadges.get(item);
        if (!clone)
            return;

        this._raisedBadges.delete(item);
        item._taskbarNotificationBadge.disconnectObject(this);
        item._taskbarNotificationBadgeBin.opacity = 255;
        if (destroyClone)
            clone.destroy();
        if (!this._raisedBadges.size) {
            global.stage.disconnect(this._badgeUpdateId);
            this._badgeUpdateId = 0;
        }
    }

    _positionRaisedBadge(item, clone) {
        const badge = item._taskbarNotificationBadge;
        const bin = item._taskbarNotificationBadgeBin;
        const anchor = item._taskbarIconContainer;
        const previewSibling = this._getPreviewBadgeSibling?.(item) ?? null;
        const overlay = previewSibling?.get_parent() ?? this._getBadgeOverlay(item);
        // The top copy hides the icon face. Keep an already offset badge
        // above it until a hover clone takes over. Once the copy carries
        // the badge, leave it there through the last frame of the preview.
        const hasSource = badge.mapped && badge.has_allocation() && overlay?.mapped &&
            (previewSibling ? bin.opacity === 0 && anchor.get_paint_opacity() > 0
                : bin.get_parent()?.get_paint_opacity() > 0);
        // A badge restyled for this frame is laid out after this update, which
        // must then run once more: nothing else may draw another frame.
        if (!hasSource && badge.mapped && !badge.has_allocation())
            global.stage.queue_redraw();
        // A hover or attention clone already carries the badge when it
        // hides the source. Keep that badge on the animated icon.
        bin.opacity = hasSource ? 0 : 255;
        clone.visible = Boolean(hasSource && this._badgeAnchorVisible(anchor));
        if (!clone.visible)
            return;

        if (clone.get_parent() !== overlay) {
            clone.get_parent()?.remove_child(clone);
            overlay.add_child(clone);
            if (previewSibling)
                overlay.set_child_above_sibling(clone, previewSibling);
        } else if (previewSibling && clone.get_previous_sibling() !== previewSibling) {
            const siblings = overlay.get_children();
            if (siblings.indexOf(clone) <= siblings.indexOf(previewSibling))
                overlay.set_child_above_sibling(clone, previewSibling);
        }
        const rect = badge.get_transformed_extents();
        const [, x, y] = overlay.transform_stage_point(rect.get_x(), rect.get_y());
        const [, right, bottom] = overlay.transform_stage_point(
            rect.get_x() + rect.get_width(), rect.get_y() + rect.get_height());
        clone.set_position(x, y);
        clone.set_size(right - x, bottom - y);
    }

    _badgeAnchorVisible(anchor) {
        const icon = anchor.get_transformed_extents();
        for (let actor = anchor.get_parent(); actor; actor = actor.get_parent()) {
            if (!(actor instanceof St.ScrollView))
                continue;

            const clip = actor.get_transformed_extents();
            if (icon.get_x() >= clip.get_x() + clip.get_width() ||
                icon.get_x() + icon.get_width() <= clip.get_x() ||
                icon.get_y() >= clip.get_y() + clip.get_height() ||
                icon.get_y() + icon.get_height() <= clip.get_y())
                return false;
        }
        return true;
    }
}
