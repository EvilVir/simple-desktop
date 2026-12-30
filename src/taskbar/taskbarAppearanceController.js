// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {highlightCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {IconDominantColorCache} from './iconDominantColor.js';
import {TaskbarAppFolderIcon} from './taskbarAppFolderIcon.js';
import {
    FOLDER_ITEM_ATTENTION, iconStateStylesAssigned, iconStylePlace, iconSurfaceCss, isUnstyledLocation,
    pointerStylePlaces,
} from './taskbarIconStyles.js';
import {HIGHLIGHT_FADE_DURATION, setHighlightLayerOpacity} from '../panel/highlightLayerFade.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {
    APP_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_THEME,
    customHighlightLook,
    highlightFadeStyle,
    highlightFades,
    highlightTheme,
    setHighlightLayerStyle,
} from '../shared/highlightSettings.js';
import {
    MAX_RUNNING_INDICATORS,
    RUNNING_INDICATOR_LENGTH_RATIO,
    runningIndicatorBottomReserve,
    runningIndicatorFillsLength,
    runningIndicatorHorizontalOffset,
    runningIndicatorLeftReserve,
    runningIndicatorPositionIsHorizontal,
    runningIndicatorRightReserve,
    runningIndicatorTopReserve,
} from '../shared/runningIndicatorSettings.js';
import {
    NORMAL_APP_BUTTON_PLACE,
    appButtonAlongSides,
    paddingAxisOffset,
} from '../shared/appButtonShape.js';
import {
    appButtonCrossMetrics,
    appFolderMemberMetrics,
    NORMAL_FOLDER_ITEM_PLACE,
    iconEdgePadding,
    taskbarCrossAxisParityOffset,
    taskbarHighlightCrossOffset,
    taskbarHighlightHeight,
    taskbarHighlightLength,
    taskbarIconButtonWidth,
    taskbarPanelHeight,
    taskbarVisualPanelHeight,
    taskbarVerticalItemExtent,
} from '../shared/panelSizing.js';
import {
    hoverRenderScale,
} from '../shared/applicationAnimations.js';
import {windows10IndicatorInset} from '../shared/windows10Theme.js';
import {themedKey} from '../shared/themedKeys.js';
import {APP_BUTTON_RADIUS_KEY, placeRadius, styledRadius} from '../shared/cornerRadius.js';
import {fontDescriptionStyle} from '../shared/fontStyle.js';
import {textAlignCss} from '../shared/textAlign.js';
import {elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {syncStateEffect} from '../shared/highlightEffectPaint.js';
import {stateSurfaceEffect} from '../shared/surfaceEffectPlaces.js';
import {ATTENTION_PLACE, INDICATOR_OPACITY_KEYS, INDICATOR_SOURCE_KEYS, SETTING_OVERRIDE_LOCKS} from '../shared/stylePlaces.js';
import {PADDING_KEYS, readPadding} from '../shared/stylePadding.js';
import {
    cssRgba,
    customPanelColorLight,
    parseColor,
    settingsColor,
    surfaceTextCss,
    themeTextTransparencyCss,
    withAlpha,
} from '../shared/surfaceStyle.js';
import {NEUTRAL_ICON_COLOR} from '../shared/iconColor.js';
import {taskbarLabelText} from './taskbarItemWindows.js';

const APP_LABEL_SPACING = 8;
const WINDOWS_XP_BUTTON_Y = 3;
const WINDOWS_XP_BUTTON_BORDER_WIDTH = 2;
const WINDOWS_XP_TASKBUTTON_WIDTH = 160;
const WINDOWS_XP_TASKBUTTON_HORIZONTAL_PADDING = 8;
const WINDOWS_XP_TASKBUTTON_ICON_SPACING = 4;
const WINDOWS_XP_PINNED_TO_RUNNING_GAP = 6;
const WINDOWS_XP_LAUNCHER_ICON_OFFSET = -1;

function metricsKey({iconSize, crossStart, crossEnd, alongStart, alongEnd}) {
    return `${iconSize}|${crossStart}|${crossEnd}|${alongStart}|${alongEnd}`;
}

function settingsScale(value) {
    return value * St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

export class TaskbarAppearanceController {
    constructor({
        settings,
        taskbarActor,
        getAppItems,
        getAppLabelWidth,
        getInterestingWindows,
        getIconSize,
        getPanelHeight,
        showAppLabels,
        onHighlightGeometry = () => {},
        onItemIconSizeChanged = () => {},
        onItemSizeChanged = () => {},
    }) {
        this._settings = settings;
        this._taskbarActor = taskbarActor;
        this._getAppItems = getAppItems;
        this._getAppLabelWidth = getAppLabelWidth;
        this._getInterestingWindows = getInterestingWindows;
        this._getIconSize = getIconSize;
        this._getPanelHeight = getPanelHeight;
        this._showAppLabels = showAppLabels;
        this._onHighlightGeometry = onHighlightGeometry;
        this._onItemIconSizeChanged = onItemIconSizeChanged;
        this._onItemSizeChanged = onItemSizeChanged;
        this._updatingHighlightGeometry = false;
        this._iconColors = new IconDominantColorCache();
        this._labelMeasure = new Clutter.Text();
    }

    crossAxisParityOffset() {
        if (!panelIsVertical(this._settings))
            return 0;

        return taskbarCrossAxisParityOffset(
            this._settings,
            this.visualPanelHeight(),
            this._getIconSize()
        );
    }

    visualPanelHeight(iconSize = this._getIconSize()) {
        const panelHeight = iconSize === this._getIconSize()
            ? this._getPanelHeight()
            : taskbarPanelHeight(this._settings, iconSize) + (this.fullCrossHighlight
                ? this._getPanelHeight() - taskbarPanelHeight(this._settings, this._getIconSize())
                : 0);
        return taskbarVisualPanelHeight(
            this._settings,
            panelHeight,
            iconSize,
            this._settings.isDock &&
                !this._settings.get_boolean('dock-panel-mode')
        );
    }

    iconEdgeSpace() {
        return iconEdgePadding(this._settings);
    }

    _paddingPlace(item, placeOverride) {
        if (placeOverride !== undefined)
            return placeOverride;
        if (!item)
            return null;
        if (isUnstyledLocation(item, this._settings))
            return NORMAL_APP_BUTTON_PLACE;
        // While its mark shows, the Attention style shapes the button if it
        // has a padding of its own.
        const attention = item._taskbarAppFolderId ? FOLDER_ITEM_ATTENTION : ATTENTION_PLACE;
        if (item._taskbarAttentionShown && readPadding(this._settings, PADDING_KEYS[attention]))
            return attention;
        return iconStylePlace(item, this._settings).place;
    }

    itemMetrics(item = null, baseIconSize = this._getIconSize(), placeOverride = undefined) {
        if (item?._taskbarAppFolderId) {
            const {width, height, iconSize, across, along} = appFolderMemberMetrics(this._settings, baseIconSize,
                this._paddingPlace(item, placeOverride) ?? NORMAL_FOLDER_ITEM_PLACE);
            return {width, height, iconSize, crossStart: across[0], crossEnd: across[1],
                alongStart: along[0], alongEnd: along[1]};
        }
        const place = this._paddingPlace(item, placeOverride) ?? NORMAL_APP_BUTTON_PLACE;
        const panelThickness = this.visualPanelHeight(baseIconSize);
        const {iconSize, crossStart, crossEnd} = appButtonCrossMetrics(
            this._settings, baseIconSize, panelThickness, place);
        const [alongStart, alongEnd] = appButtonAlongSides(this._settings, place);
        return {iconSize, crossStart, crossEnd, alongStart, alongEnd};
    }

    itemIconSize(item = null, baseIconSize = this._getIconSize()) {
        return this.itemMetrics(item, baseIconSize).iconSize;
    }

    updateHighlightGeometry(item) {
        const folderMember = Boolean(item._taskbarAppFolderId);
        const metrics = this.itemMetrics(item);
        item._taskbarMetricsKey = metricsKey(metrics);
        if (item._taskbarAppliedIconSize !== metrics.iconSize) {
            item._taskbarAppliedIconSize = metrics.iconSize;
            this._onItemIconSizeChanged(item);
        }
        const highlightWidth = folderMember
            ? metrics.width
            : this.itemButtonWidth(item);
        const slotWidth = folderMember
            ? metrics.width
            : this.itemSlotWidthFor(item);
        const panelHeight = this._getPanelHeight();
        const visualPanelHeight = this.visualPanelHeight();
        const highlightHeight = folderMember
            ? metrics.height
            : this.highlightHeight(visualPanelHeight);
        const vertical = !folderMember && panelIsVertical(this._settings);
        const slotHeight = folderMember
            ? metrics.height
            : vertical ? slotWidth : visualPanelHeight;
        const itemWidth = vertical ? visualPanelHeight : highlightWidth;
        const itemHeight = folderMember
            ? metrics.height
            : vertical
                ? this.verticalItemExtent(this._getIconSize(), item)
                : visualPanelHeight;
        const indicatorPosition = this.indicatorPosition();

        this.syncLauncherIconPosition(item);
        item.setVertical(vertical);
        const topReserve = vertical
            ? runningIndicatorTopReserve(this._settings, indicatorPosition)
            : 0;
        const bottomReserve = vertical
            ? runningIndicatorBottomReserve(this._settings, indicatorPosition)
            : 0;
        item._taskbarTopSpacer.set_height(
            folderMember
                ? 0
                : vertical
                    ? topReserve
                    : metrics.crossStart
        );
        item._taskbarBottomSpacer.set_height(
            folderMember
                ? 0
                : vertical
                    ? bottomReserve
                    : metrics.crossEnd
        );
        item._taskbarButtonContent.set_height(
            folderMember || vertical
                ? -1
                : Math.max(1, visualPanelHeight - metrics.crossStart - metrics.crossEnd)
        );
        const parityOffset = this.crossAxisParityOffset();
        let labelWidth = 0;
        if (!folderMember && !vertical && item._taskbarLabel.visible) {
            const width = this.labelWidthForButton(item._taskbarWindow, item._taskbarIsCombinedApp, item._taskbarLabel);
            labelWidth = this._settings.get_boolean('windows-xp-theme-enabled')
                ? APP_LABEL_SPACING + width : this._labelExtent(width);
        }
        const leftReserve = vertical
            ? 0
            : runningIndicatorLeftReserve(this._settings, indicatorPosition);
        const rightReserve = vertical
            ? 0
            : runningIndicatorRightReserve(this._settings, indicatorPosition);
        item._taskbarButtonContent.translation_x = folderMember
            ? paddingAxisOffset(itemWidth, metrics.iconSize, metrics.alongStart, metrics.alongEnd)
            : vertical
                ? parityOffset + paddingAxisOffset(
                    visualPanelHeight, metrics.iconSize, metrics.crossStart, metrics.crossEnd)
                : runningIndicatorHorizontalOffset(
                    this._settings,
                    indicatorPosition
                ) + paddingAxisOffset(
                    itemWidth - leftReserve - rightReserve,
                    metrics.iconSize + labelWidth,
                    metrics.alongStart,
                    metrics.alongEnd
                );
        item._taskbarButtonContent.translation_y = folderMember
            ? paddingAxisOffset(itemHeight, metrics.iconSize, metrics.crossStart, metrics.crossEnd)
            : !vertical
                ? 0
                : paddingAxisOffset(
                    itemHeight - topReserve - bottomReserve,
                    metrics.iconSize,
                    metrics.alongStart,
                    metrics.alongEnd
                );
        item._taskbarVisual.y_align = vertical
            ? Clutter.ActorAlign.CENTER
            : Clutter.ActorAlign.FILL;
        item._taskbarVisual.y_expand = !vertical;
        item.set_size(
            folderMember ? metrics.width : vertical ? panelHeight : -1,
            vertical ? -1 : slotHeight
        );
        item._taskbarButton.set_size(itemWidth, itemHeight);
        item._taskbarSlot.set_size(
            vertical ? visualPanelHeight : slotWidth,
            slotHeight
        );
        item._taskbarVisual.set_size(itemWidth, itemHeight);
        item._taskbarHighlightHost.set_size(itemWidth, itemHeight);
        item._taskbarAttentionHost.set_size(itemWidth, itemHeight);
        item._taskbarIndicatorHost.set_size(itemWidth, itemHeight);
        const highlightInset = this.highlightInset();
        const highlightOuterWidth = vertical ? highlightHeight : highlightWidth;
        const highlightOuterHeight = vertical ? itemHeight : highlightHeight;
        const highlightCrossOffset = folderMember
            ? 0
            : this.highlightY(visualPanelHeight);
        const highlightX = vertical ? highlightCrossOffset : 0;
        const highlightY = vertical ? 0 : highlightCrossOffset;
        const highlightContentWidth = highlightOuterWidth - highlightInset * 2;
        const highlightContentHeight = highlightOuterHeight - highlightInset * 2;
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const renderScale = hoverRenderScale(this._settings);
        const inverseRenderScale = 1 / renderScale;
        item._taskbarHighlight.set_position(
            highlightX + highlightInset,
            highlightY + highlightInset
        );
        item._taskbarHighlight.set_size(
            highlightContentWidth * renderScale,
            highlightContentHeight * renderScale
        );
        item._taskbarHighlight.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarHighlightTexture.set_position(
            highlightX + highlightInset,
            highlightY + highlightInset
        );
        item._taskbarHighlightTexture.set_size(
            highlightContentWidth * renderScale,
            highlightContentHeight * renderScale
        );
        item._taskbarHighlightTexture.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarHighlightTexture.set_style(
            `background-size: ${highlightContentWidth * renderScale}px ` +
                `${highlightContentHeight * renderScale}px;`
        );
        item._taskbarHighlightBorder.set_position(
            highlightX,
            highlightY
        );
        item._taskbarHighlightBorder.set_size(
            highlightOuterWidth * renderScale,
            highlightOuterHeight * renderScale
        );
        item._taskbarHighlightBorder.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarHighlightBorder.set_style(
            windowsXpTheme && renderScale !== 1
                ? `border-width: ${
                    WINDOWS_XP_BUTTON_BORDER_WIDTH * renderScale
                }px;`
                : null
        );
        item._taskbarHighlightRenderScale = renderScale;
        this._updatingHighlightGeometry = true;
        try {
            this.syncHighlight(item);
        } finally {
            this._updatingHighlightGeometry = false;
        }
        item._taskbarLabel.set_width(
            this.labelWidthForButton(
                item._taskbarWindow,
                item._taskbarIsCombinedApp,
                item._taskbarLabel
            )
        );
        this.updateIndicatorGeometry(item, false, {
            x: highlightX,
            y: highlightY,
            width: highlightOuterWidth,
            height: highlightOuterHeight,
        });
        this._onHighlightGeometry(item);
    }

    indicatorThickness() {
        return this._settings.get_int('running-indicator-size');
    }

    indicatorPosition() {
        return this._settings.get_string('running-indicator-position');
    }

    indicatorStyle() {
        return this._settings.get_string('running-indicator-style');
    }

    labelMaxWidth() {
        return settingsScale(
            this._settings.get_int('group-apps-label-max-width')
        );
    }

    verticalItemExtent(baseIconSize = this._getIconSize(), item = null, placeOverride = undefined) {
        const {iconSize, alongStart, alongEnd} = this.itemMetrics(item, baseIconSize, placeOverride);
        return Math.max(
            taskbarVerticalItemExtent(
                this._settings,
                iconSize,
                this.indicatorPosition(),
                alongStart + alongEnd
            ),
            taskbarHighlightLength(this._settings, iconSize)
        );
    }

    highlightHeight(panelHeight = this.visualPanelHeight()) {
        if (this.fullCrossHighlight && !this._settings.get_boolean('windows-xp-theme-enabled'))
            return panelHeight;

        return taskbarHighlightHeight(
            this._settings,
            panelHeight,
            this._settings.get_boolean('windows-xp-theme-enabled'),
            this._getIconSize()
        );
    }

    highlightY(panelHeight = this.visualPanelHeight()) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return WINDOWS_XP_BUTTON_Y;

        return taskbarHighlightCrossOffset(
            panelHeight,
            this.highlightHeight(panelHeight),
            this.crossAxisParityOffset()
        );
    }

    highlightInset() {
        return this._settings.get_boolean('windows-xp-theme-enabled')
            ? WINDOWS_XP_BUTTON_BORDER_WIDTH
            : 0;
    }

    highlightRect(item) {
        if (item._taskbarAppFolderId) {
            const {width, height} = this.itemMetrics(item);
            return {x: 0, y: 0, width, height};
        }

        const highlightWidth = this.itemButtonWidth(item);
        const vertical = panelIsVertical(this._settings);
        const visualPanelHeight = this.visualPanelHeight();
        const highlightCrossOffset = this.highlightY(visualPanelHeight);
        return {
            x: vertical ? highlightCrossOffset : 0,
            y: vertical ? 0 : highlightCrossOffset,
            width: vertical
                ? this.highlightHeight(visualPanelHeight)
                : highlightWidth,
            height: vertical
                ? this.verticalItemExtent(this._getIconSize(), item)
                : this.highlightHeight(visualPanelHeight),
        };
    }

    _indicatorSpan(item, glass, horizontal, spansButton) {
        const glassStart = horizontal ? glass.x : glass.y;
        const glassLength = horizontal ? glass.width : glass.height;
        if (!horizontal || spansButton || item._taskbarAppFolderId || !item._taskbarLabel.visible)
            return {start: glassStart, length: glassLength};

        const labelWidth = this.labelWidthForButton(item._taskbarWindow, item._taskbarIsCombinedApp, item._taskbarLabel);
        const labelShift = this._labelExtent(labelWidth) / 2;
        const rtl = item._taskbarButtonContent.get_text_direction() === Clutter.TextDirection.RTL;
        const iconCenter = glassStart + glassLength / 2 + item._taskbarButtonContent.translation_x +
            (rtl ? labelShift : -labelShift);
        const length = this.buttonWidth(item._taskbarWindow, false, 0, item._taskbarIsCombinedApp,
            this._getIconSize(), null, item);
        return {start: Math.round(iconCenter - length / 2), length};
    }

    updateIndicatorGeometry(item, animate = false, rect = null) {
        const box = rect ?? this.highlightRect(item);
        const position = this.indicatorPosition();
        const style = this.indicatorStyle();
        const horizontal = runningIndicatorPositionIsHorizontal(position);
        const windows10Theme = this._settings.get_boolean('windows-10-theme-enabled');
        const fillsLength = runningIndicatorFillsLength(style);
        const fullLength = this._settings.get_boolean('running-indicator-full-length');
        const span = this._indicatorSpan(item, box, horizontal, windows10Theme || (fillsLength && fullLength));
        const thickness = Math.min(
            this.indicatorThickness(),
            horizontal ? box.height : box.width
        );
        let inset = 0;
        if (windows10Theme) {
            inset = item._taskbarFocused
                ? 0
                : windows10IndicatorInset(span.length);
        } else if (fillsLength && !fullLength) {
            inset = Math.round(
                span.length * (1 - RUNNING_INDICATOR_LENGTH_RATIO) / 2
            );
        }
        const length = Math.max(1, span.length - inset * 2);
        const start = span.start + inset;
        let x = horizontal ? start : box.x;
        let y = horizontal ? box.y : start;
        if (position === 'right')
            x = box.x + box.width - thickness;
        else if (position === 'bottom')
            y = box.y + box.height - thickness;
        const offset = this._settings.get_int('running-indicator-offset');
        if (horizontal)
            y += offset;
        else
            x += offset;
        item._taskbarIndicator.update({
            x,
            y,
            length,
            glassStart: horizontal ? box.x - x : box.y - y,
            glassLength: horizontal ? box.width : box.height,
            cross: horizontal ? box.height : box.width,
            thickness,
            position,
            style,
            count: item._taskbarWindowCount,
            focused: item._taskbarFocused,
            color: item._taskbarRunning ? this.indicatorColor(item) : null,
            colors: item._taskbarRunning ? this.indicatorColors(item) : null,
            radius: this.highlightCornerRadius(item),
        }, animate);
    }

    syncIndicatorColor(item) {
        this.updateIndicatorGeometry(item, false);
    }

    // The corners of the highlight of an item: those of the state it is in,
    // of an application in a folder popup or on the taskbar, or the highlight
    // radius.
    highlightCornerRadius(item = null) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return null;

        const radius = this._settings.get_int(APP_HIGHLIGHT_SETTINGS.borderRadius);
        return item
            ? placeRadius(this._settings, iconStylePlace(item, this._settings).place, radius)
            : styledRadius(this._settings, APP_BUTTON_RADIUS_KEY, radius);
    }

    // The theme highlight, for a mark that is drawn like it: the style class
    // and inline style of the highlight layer. It is the hover highlight, or
    // the focus highlight of a focused item, which the stylesheet applies to
    // the mark as well; never the look of a style of another state (the
    // mark of an unstyled Attention state took the Hover background and the
    // Focused app border). A tint color replaces the highlight color. Null
    // while the Windows XP theme draws its own buttons.
    highlightLook(tint = null, focused = false, theme = HIGHLIGHT_THEME.DARK) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return null;

        const renderScale = hoverRenderScale(this._settings);
        const radius = `border-radius: ${this.highlightCornerRadius() * renderScale}px;`;
        const look = customHighlightLook(this._settings,
            {hovered: !focused, focused, theme, renderScale, themeOnly: true}, tint);
        return {
            ...look,
            styleClass: 'simple-taskbar-app-glass',
            style: `${radius}border-width: ${renderScale}px;` + look.style,
        };
    }

    // The theme look of the state of an item whose style leaves its
    // Background to the theme, or that has no style: the look of each state
    // with a style comes from its own surface (iconStateSurface), so no
    // state draws the colours of another one here.
    _syncHighlightState(item, geometryStyle, theme, stateFadeDuration) {
        const settings = item._taskbarHighlightSettings ?? this._settings;
        const keys = APP_HIGHLIGHT_SETTINGS;
        const hovered = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover'));
        const hoverEnabled = settings.get_boolean(keys.hoverEnabled);
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            settings.get_boolean(keys.focusEnabled);
        const pressed = !item._taskbarHoverHighlightHidden && item._taskbarButton.pressed;
        const useDominant = focusShown && settings.get_boolean(keys.focusDominant);
        const tint = useDominant ? this._iconColors.getColor(this._colorSourceApp(item)) : null;
        const highlight = customHighlightLook(settings, {
            hovered: hovered && (hoverEnabled || focusShown),
            focused: focusShown,
            pressed: pressed && (hoverEnabled || focusShown),
            theme,
            tintOpacity: 0.1,
            themeOnly: true,
            stateFadeDuration,
            renderScale: item._taskbarHighlightRenderScale ?? 1,
        }, tint);
        setHighlightLayerStyle(item._taskbarHighlight, geometryStyle + highlightCss(item._taskbarHighlight, highlight), highlight.opaque);
        const opacity = (hovered || pressed) && !hoverEnabled && !focusShown ? 0 : 255;
        setHighlightLayerOpacity(item._taskbarHighlight, opacity, highlightFades(settings, theme, stateFadeDuration));
        return opacity;
    }

    syncHighlight(item) {
        if (!this._updatingHighlightGeometry && item._taskbarMetricsKey !== undefined) {
            if (metricsKey(this.itemMetrics(item)) !== item._taskbarMetricsKey) {
                this.updateHighlightGeometry(item);
                // The tile of a folder popup item keeps its size.
                if (item._taskbarAppFolderId)
                    return;
                this._taskbarActor.queue_relayout();
                this._onItemSizeChanged(item);
                return;
            }
        }
        const state = iconStylePlace(item, this._settings);
        // At rest, an attention mark with a style of its own draws the look
        // of the Attention state in place of the look of the state below it.
        const attention = state.rest && !state.focused && this._attentionStyled(item);
        const stateFadeDuration = iconStateStylesAssigned(item, this._settings) ? HIGHLIGHT_FADE_DURATION : 0;
        const surface = attention || isUnstyledLocation(item, this._settings)
            ? null : this.iconStateSurface(item, state.place);
        // Every state draws its own style, the focused ones too: they drew
        // the highlight settings, scaled by the stock focus levels, which
        // missed the border of the Focused hover state and the icon colour
        // of a border.
        const target = this._syncHighlightLayers(item, surface, stateFadeDuration, state.place, attention);
        for (const layer of item._taskbarHighlightLayers)
            item._taskbarHighlightBlur.setTargetOverride(layer, layer === target ? surface.blur : null);
        this._syncStateEffects(item, state.place, attention);
        this._syncStateLabelStyle(item, (surface ? surfaceTextCss(surface) : '') +
            textShadowCss(item._taskbarStateEffects.textShadow));
        if (!item._taskbarHighlightSuppressed && !attention)
            return;

        setHighlightLayerOpacity(item._taskbarHighlight, 0, false);
    }

    // The shadow and glow of the state go on the layer that draws the
    // state, and show while it does; the icon takes the icon shadow. A styled
    // attention mark draws its own shadow and glow instead.
    _syncStateEffects(item, place, attention = false) {
        const effects = isUnstyledLocation(item, this._settings)
            ? NO_EFFECTS
            : elementEffects(this._settings, place);
        item._taskbarStateEffects = effects;
        const target = item._taskbarHighlight;
        // The host of the layers paints them in the shape of the layer of the
        // state, so they show also while that layer is faded out at rest.
        syncStyleEffects(item._taskbarHighlightHost, attention ? NO_EFFECTS : effects, target);
        // The picture of a minimized window is no icon and takes no icon shadow.
        if (item._taskbarIcon && !item._taskbarApp?._simpleTaskbarMinimizedWindow)
            syncContentShadows(item._taskbarIcon, {iconShadow: effects.iconShadow});
        if (item._taskbarIcon instanceof TaskbarAppFolderIcon)
            item._taskbarIcon.setIconShadow(effects.iconShadow);
    }

    _syncHighlightLayers(item, surface, stateFadeDuration, place, attention = false) {
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const theme = highlightTheme(item);
        const settings = item._taskbarHighlightSettings ?? this._settings;
        const fade = highlightFades(settings, theme, stateFadeDuration);
        item._taskbarHighlightTheme = theme;
        item._taskbarHighlightTexture.visible = !surface?.custom;
        item._taskbarHighlightBorder.visible = !surface?.custom;
        // Highlight Hovered Apps off draws no highlight under the pointer
        // (but that of a focused item), Highlight the Focused App off none
        // on a focused item at rest, whatever style the state has.
        const pointed = item.hover || item.has_style_pseudo_class('hover') || item._taskbarButton.pressed;
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            settings.get_boolean(APP_HIGHLIGHT_SETTINGS.focusEnabled);
        const switchedOff = pointed
            ? !settings.get_boolean(APP_HIGHLIGHT_SETTINGS.hoverEnabled) && !focusShown
            : item._taskbarFocused && !settings.get_boolean(APP_HIGHLIGHT_SETTINGS.focusEnabled);
        // The surface effect of the state shows below its look, unless the
        // hover or the focus highlight is hidden or a styled attention mark
        // draws its own; the Windows XP theme draws none.
        const hidden = attention || switchedOff || (pointed ? item._taskbarHoverHighlightHidden
            : item._taskbarFocused && item._taskbarFocusHighlightHidden);
        syncStateEffect(item._taskbarHighlight,
            windowsXpTheme || hidden ? null : stateSurfaceEffect(this._settings, place), {
                fade,
                blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
                dominant: () => this.dominantColor(item),
            });
        const renderScale = item._taskbarHighlightRenderScale ?? 1;
        const radius = this.highlightCornerRadius(item) * renderScale;
        const radiusStyle = `border-radius: ${radius}px;`;
        const target = item._taskbarHighlight;
        if (surface?.custom) {
            const fadeStyle = highlightFadeStyle(settings, theme, stateFadeDuration);
            setHighlightLayerStyle(target, radiusStyle + fadeStyle + iconSurfaceCss(surface, renderScale,
                syncSurfaceGradient(target, surface)) +
                (surface.border ? '' : 'border-width: 0;'), !surface.translucent);
            setHighlightLayerOpacity(target, switchedOff ? 0 : 255, fade);
            return target;
        }
        if (windowsXpTheme) {
            const fadeStyle = stateFadeDuration ? highlightFadeStyle(settings, theme, stateFadeDuration) : '';
            syncSurfaceGradient(item._taskbarHighlight, null);
            setHighlightLayerStyle(item._taskbarHighlight, fadeStyle || null);
            setHighlightLayerOpacity(item._taskbarHighlight, 255, Boolean(stateFadeDuration));
            this._applyIconStateBorder(target, surface, radiusStyle, renderScale, true, fadeStyle);
            return;
        }
        const shapeStyle = radiusStyle + `border-width: ${renderScale}px;`;
        const opacity = this._syncHighlightState(item, shapeStyle, theme, stateFadeDuration);
        if (!switchedOff) {
            this._applyIconStateBorder(target, surface, radiusStyle, renderScale, opacity > 0,
                highlightFadeStyle(settings, theme, stateFadeDuration));
        }
    }

    // The dominant color of the icon of an item, as [red, green, blue, alpha],
    // or null while the icon has none.
    dominantColor(item) {
        const color = this._iconColors.getColor(this._colorSourceApp(item));
        return color ? parseColor(color) : null;
    }

    // The outline of the application icon an item shows, or null for a folder
    // icon and any other picture.
    iconOutline(item) {
        const icon = item._taskbarIcon;
        return icon instanceof St.Icon && !item._taskbarApp._simpleTaskbarAppFolder
            ? this._iconColors.getOutline(icon.gicon) : null;
    }

    iconStateSurface(item, place) {
        const settings = this._settings;
        if (!elementStyleAssigned(settings, place))
            return null;

        // Looked up only for a colour whose source is the icon, the text's
        // too (fix list F2).
        return elementSurface(settings, place, {dominant: () => this.dominantColor(item)});
    }

    // The font declarations of the states the pointer takes an item through.
    pointerFontStyles(item) {
        return pointerStylePlaces(item, this._settings).map(place => {
            const font = this.iconStateSurface(item, place)?.text?.font;
            return font ? fontDescriptionStyle(font) : '';
        });
    }

    // The border of a state with a style over the theme look of its
    // Background; a styled state whose Border is off draws none, not the
    // theme border.
    _applyIconStateBorder(target, surface, radiusStyle, renderScale, hasFill, fadeStyle) {
        if (surface && !surface.border && !surface.themeBorder && hasFill) {
            setHighlightLayerStyle(target, (target.get_style() ?? '') + 'border-color: transparent;',
                target._highlightOpaqueCustom);
            return;
        }
        if (!surface?.border)
            return;

        const inherited = hasFill
            ? target.get_style() ?? ''
            : 'background-gradient-direction: none; background-color: transparent;';
        setHighlightLayerStyle(target, radiusStyle + fadeStyle + inherited + iconSurfaceCss(surface, renderScale),
            hasFill && target._highlightOpaqueCustom);
        if (!hasFill) {
            syncSurfaceGradient(target, null);
            setHighlightLayerOpacity(target, 255, Boolean(fadeStyle));
        }
    }

    // An item in a light panel or folder popup uses the light values of the
    // custom indicator colors.
    _indicatorLight(item) {
        return highlightTheme(item) !== HIGHLIGHT_THEME.DARK;
    }

    // Where the indicator of an item takes its colour from: 'dominant' (its
    // icon), 'custom' (the colour of its state) or 'theme'. Once a style
    // draws one of the two states, each takes the source of its own; without
    // one, and under the themes that store settings of their own, both take
    // the stored settings.
    _indicatorSource(item) {
        if (!SETTING_OVERRIDE_LOCKS.some(key => this._settings.get_boolean(key))) {
            const {focused, running} = INDICATOR_SOURCE_KEYS;
            const [own, other] = (item._taskbarFocused ? [focused, running] : [running, focused])
                .map(key => this._settings.get_string(key));
            if (own || other)
                return !own || own === 'theme' ? 'theme' : own === 'dominant' ? own : 'custom';
        }
        if (this._settings.get_boolean(themedKey('custom-indicator-colors-enabled', this._indicatorLight(item))))
            return 'custom';
        return this._settings.get_boolean('match-icon-color') ? 'dominant' : 'theme';
    }

    indicatorColor(item) {
        const source = this._indicatorSource(item);
        if (source === 'dominant')
            return this._iconIndicatorColor(this._colorSourceApp(item), item);
        if (source === 'theme')
            return null;

        // A state without a style of its own stores no colour: the theme's.
        return this._settings.get_string(themedKey(
            item._taskbarFocused
                ? 'focused-indicator-color'
                : 'unfocused-indicator-color',
            this._indicatorLight(item)
        )) || null;
    }

    // The color of an icon as an indicator, with the Color transparency and
    // the Transparency of the style of its state. An app without an icon to
    // read takes the theme's (null), or a neutral one to fade.
    _iconIndicatorColor(app, item) {
        const color = this._iconColors.getColor(app) || null;
        const opacity = this._settings.get_int(
            item._taskbarFocused ? INDICATOR_OPACITY_KEYS.focused : INDICATOR_OPACITY_KEYS.running);
        return opacity < 100
            ? cssRgba(withAlpha(color ? parseColor(color) : NEUTRAL_ICON_COLOR, opacity / 100)) : color;
    }

    // The color the running indicator of the item is drawn in, as
    // [red, green, blue]: the configured, the icon or the theme color.
    resolvedIndicatorColor(item) {
        return item._taskbarIndicator.resolveColor(this.indicatorColor(item));
    }

    indicatorColors(item) {
        const app = item._taskbarApp;
        if (!app._simpleTaskbarAppFolder || this._indicatorSource(item) !== 'dominant')
            return null;

        const windows = new Set(this._getInterestingWindows(app));
        const colors = [];
        for (const member of app.getMemberApps()) {
            const color = this._iconIndicatorColor(member, item);
            for (const window of member.get_windows()) {
                if (windows.delete(window))
                    colors.push(color);
            }
        }
        const fallback = this.indicatorColor(item);
        for (let i = 0; i < windows.size; i++)
            colors.push(fallback);

        return colors.slice(0, MAX_RUNNING_INDICATORS);
    }

    _colorSourceApp(item) {
        const app = item._taskbarApp;
        return app._simpleTaskbarAppFolder || app._simpleTaskbarMinimizedWindow
            ? app.iconApp() ?? app
            : app;
    }

    syncIndicatorVisibility(item) {
        item._taskbarIndicator.opacity = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        ) ? 0 : 255;
    }

    itemButtonWidth(item) {
        return this.buttonWidth(
            item._taskbarWindow,
            this._showAppLabels(),
            this._getAppLabelWidth(),
            item._taskbarIsCombinedApp,
            this._getIconSize(),
            item._taskbarLabel,
            item
        );
    }

    buttonWidth(
        window,
        showLabels = this._showAppLabels(),
        labelWidth = this._getAppLabelWidth(),
        isCombined = false,
        baseIconSize = this._getIconSize(),
        label = null,
        item = null,
        placeOverride = undefined
    ) {
        const hasLabel = (Boolean(window) || isCombined) &&
            !panelIsVertical(this._settings);
        if (this._settings.get_boolean('windows-xp-theme-enabled')) {
            return hasLabel && showLabels
                ? WINDOWS_XP_TASKBUTTON_WIDTH
                : taskbarIconButtonWidth(baseIconSize);
        }

        const {iconSize, alongStart, alongEnd} = this.itemMetrics(item, baseIconSize, placeOverride);
        const iconWidth = taskbarIconButtonWidth(iconSize, alongStart + alongEnd);
        const labelShown = hasLabel && showLabels;
        const actualLabelWidth = labelShown && label
            ? this.labelWidthForButton(window, isCombined, label)
            : labelWidth;
        const width = labelShown && actualLabelWidth > 0
            ? iconWidth + this._labelExtent(actualLabelWidth)
            : iconWidth;
        if (panelIsVertical(this._settings))
            return width;

        const position = this.indicatorPosition();
        return Math.max(
            width +
                runningIndicatorLeftReserve(this._settings, position) +
                runningIndicatorRightReserve(this._settings, position),
            taskbarHighlightLength(this._settings, iconSize)
        );
    }

    _cappedLabelWidth(measureNaturalWidth) {
        if (this._settings.get_boolean('group-apps-use-fixed-width'))
            return this._getAppLabelWidth();

        return Math.min(measureNaturalWidth(), this.labelMaxWidth());
    }

    _labelExtent(labelWidth) {
        return settingsScale(APP_LABEL_SPACING) + labelWidth;
    }

    estimatedLabelWidth(window, app, referenceLabel) {
        if (!referenceLabel)
            return this._getAppLabelWidth();

        return this._cappedLabelWidth(() => {
            this._labelMeasure.font_description = referenceLabel.get_theme_node().get_font();
            this._labelMeasure.attributes = referenceLabel.clutter_text.attributes;
            this._labelMeasure.text = taskbarLabelText(window, app);
            return this._labelMeasure.get_preferred_width(-1)[1];
        });
    }

    labelWidthForButton(window, isCombined = false, label = null) {
        if (this._settings.get_boolean('windows-xp-theme-enabled') &&
            (window || isCombined)) {
            return WINDOWS_XP_TASKBUTTON_WIDTH - this._getIconSize() -
                WINDOWS_XP_TASKBUTTON_ICON_SPACING -
                WINDOWS_XP_TASKBUTTON_HORIZONTAL_PADDING * 2;
        }
        if (!label)
            return this._getAppLabelWidth();

        return this._cappedLabelWidth(() => label.get_preferred_width(-1)[1]);
    }

    buttonContentHeight(panelHeight = this.visualPanelHeight()) {
        const {crossStart, crossEnd} = this.itemMetrics(null);
        return Math.max(
            1,
            panelHeight - crossStart - crossEnd
        );
    }

    launcherIconOffset(item) {
        return item._taskbarIsLauncher &&
            this._settings.get_boolean('windows-xp-theme-enabled')
            ? WINDOWS_XP_LAUNCHER_ICON_OFFSET
            : 0;
    }

    syncLauncherIconPosition(item) {
        if (!item._taskbarIsLauncher)
            return;
        const offset = this.launcherIconOffset(item);
        item._taskbarIcon.translation_x = offset;
        item._taskbarProgressBar.translation_x = offset;
    }

    iconSpacing(isLauncher, isLocation = false) {
        if (isLocation && this._settings.get_int('locations-spacing') >= 0)
            return 0;

        const spacing = this._settings.get_int('icon-spacing');
        if (this._settings.get_boolean('windows-xp-theme-enabled') &&
            isLauncher) {
            return spacing;
        }
        return Math.max(spacing, 0);
    }

    transitionGap(pinnedToRunningGap) {
        return this._settings.get_boolean('windows-xp-theme-enabled') &&
            pinnedToRunningGap && this._settings.get_int('panel-group-spacing') < 0
            ? WINDOWS_XP_PINNED_TO_RUNNING_GAP
            : 0;
    }

    itemMainExtent(
        window,
        showLabels = this._showAppLabels(),
        labelWidth = this._getAppLabelWidth(),
        isCombined = false,
        iconSize = this._getIconSize(),
        label = null,
        item = null,
        placeOverride = undefined
    ) {
        return panelIsVertical(this._settings)
            ? this.verticalItemExtent(iconSize, item, placeOverride)
            : this.buttonWidth(
                window,
                showLabels,
                labelWidth,
                isCombined,
                iconSize,
                label,
                item,
                placeOverride
            );
    }

    itemSlotWidthFor(item, iconSize = this._getIconSize()) {
        return this.itemSlotWidth(
            item._taskbarWindow,
            item._taskbarIsLauncher,
            item._taskbarPinnedToRunningGap,
            item._taskbarIsCombinedApp,
            item._taskbarTrailingSpacing,
            iconSize,
            item._taskbarLabel,
            item._taskbarApp?._simpleTaskbarLocation,
            item
        );
    }

    itemSlotWidth(
        window,
        isLauncher = false,
        pinnedToRunningGap = false,
        isCombined = false,
        trailing = false,
        iconSize = this._getIconSize(),
        label = null,
        isLocation = false,
        item = null,
        placeOverride = undefined
    ) {
        const transitionGap = this.transitionGap(pinnedToRunningGap);
        const iconSpacing = this.iconSpacing(isLauncher, isLocation);
        return this.itemMainExtent(
            window,
            this._showAppLabels(),
            this._getAppLabelWidth(),
            isCombined,
            iconSize,
            label,
            item,
            placeOverride
        ) + iconSpacing + transitionGap +
            (trailing && iconSpacing < 0 ? -iconSpacing : 0);
    }

    applyCurrentButtonWidths() {
        for (const item of this._getAppItems())
            this.updateHighlightGeometry(item);
        this._taskbarActor.queue_relayout();
    }

    syncItemLabel(item) {
        const window = item._taskbarWindow;
        const text = taskbarLabelText(window, item._taskbarApp);
        const maxLabelWidth = this.labelMaxWidth();
        const fixedWidth = this._settings.get_boolean(
            'group-apps-use-fixed-width'
        );
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const hasLabel = (Boolean(window) || item._taskbarIsCombinedApp) &&
            this._showAppLabels() &&
            !panelIsVertical(this._settings);
        item._taskbarLabel.text = text;
        this._applyLabelStyle(item, fixedWidth, windowsXpTheme);
        if (windowsXpTheme) {
            item._taskbarLabel.clutter_text.natural_width = 0;
            item._taskbarLabel.clutter_text.natural_width_set = false;
        } else {
            item._taskbarLabel.set_width(fixedWidth ? maxLabelWidth : -1);
            // The label holds the fixed width itself. Its text keeps its
            // natural width, so that a style can align the text in the
            // label (labelTextAlign.js:alignLabel); filling the label, it
            // draws as before.
            item._taskbarLabel.clutter_text.natural_width = 0;
            item._taskbarLabel.clutter_text.natural_width_set = false;
        }
        item._taskbarLabel.visible = hasLabel;
        if (window)
            item._taskbarButton.accessible_name = `${text}, ${_('running')}`;
    }

    // The attention mark shows or hides: the button takes or leaves the
    // padding of the Attention style and, while the style draws a look, its
    // look (syncHighlight). The mark syncs on each change of its style.
    syncAttentionShown(item, shown) {
        const styled = shown && this._attentionStyled(item, true);
        if (Boolean(item._taskbarAttentionShown) === shown &&
            Boolean(item._taskbarAttentionStyled) === styled)
            return;

        item._taskbarAttentionShown = shown;
        item._taskbarAttentionStyled = styled;
        this.syncHighlight(item);
    }

    // Whether the attention mark of an item draws a style of its own, which
    // taskbarWindowAttention.js:_syncHighlight takes from the folder items'
    // Attention state for a folder member with one, else from that of the
    // application buttons; without one it draws the theme highlight over the
    // look of the state. The Windows XP theme keeps its buttons.
    _attentionStyled(item, shown = item._taskbarAttentionShown) {
        if (!shown || this._settings.get_boolean('windows-xp-theme-enabled'))
            return false;

        return (Boolean(item._taskbarAppFolderId) && elementStyleAssigned(this._settings, FOLDER_ITEM_ATTENTION)) ||
            elementStyleAssigned(this._settings, ATTENTION_PLACE);
    }

    syncAttentionLabelStyle(item, surface) {
        const css = surface ? surfaceTextCss(surface) : null;
        if ((item._taskbarAttentionTextCss ?? null) === css)
            return;

        item._taskbarAttentionTextCss = css;
        this._applyLabelStyle(item);
    }

    _syncStateLabelStyle(item, css) {
        if ((item._taskbarStateTextCss ?? '') === css)
            return;

        item._taskbarStateTextCss = css;
        this._applyLabelStyle(item);
    }

    _applyLabelStyle(item,
        fixedWidth = this._settings.get_boolean('group-apps-use-fixed-width'),
        windowsXpTheme = this._settings.get_boolean('windows-xp-theme-enabled')) {
        const state = item._taskbarAttentionTextCss ?? item._taskbarStateTextCss ?? '';
        item._taskbarFolderLabel?.set_style(state || null);
        const legacy = windowsXpTheme ? '' : this._labelTextStyle();
        const width = windowsXpTheme || fixedWidth ? '' : `max-width: ${this._settings.get_int('group-apps-label-max-width')}px;`;
        item._taskbarLabel.set_style(legacy + state + width || null);
    }

    // The font and text color of the style the labels use, or the default
    // size and weight.
    _labelTextStyle() {
        const font = this._settings.get_string('group-apps-label-font');
        let style = font
            ? fontDescriptionStyle(font)
            : `font-size: ${this._settings.get_int('group-apps-label-font-size')}px;` +
                `font-weight: ${this._settings.get_string('group-apps-label-font-weight')};`;
        const light = customPanelColorLight(this._settings);
        const custom = this._settings.get_boolean(themedKey('group-apps-label-text-color-enabled', light));
        style += themeTextTransparencyCss(this._settings.get_int('group-apps-label-theme-text-transparency'), custom);
        style += textAlignCss(this._settings.get_string('group-apps-label-text-align'));
        if (custom) {
            const color = settingsColor(this._settings, themedKey('group-apps-label-text-color', light));
            if (color)
                style += `color: ${cssRgba(color)};`;
        }
        return style;
    }

    destroy() {
        this._iconColors.destroy();
        this._iconColors = null;
        this._onItemIconSizeChanged = null;
        this._onItemSizeChanged = null;
        this._onHighlightGeometry = null;
        this._labelMeasure.destroy();
        this._labelMeasure = null;
        this._getAppItems = null;
        this._showAppLabels = null;
        this._getPanelHeight = null;
        this._getIconSize = null;
        this._getAppLabelWidth = null;
        this._taskbarActor = null;
        this._settings = null;
    }
}
