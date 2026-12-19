// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {highlightCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {IconDominantColorCache} from './iconDominantColor.js';
import {iconStateStylesAssigned, iconStylePlace, iconSurfaceCss} from './taskbarIconStyles.js';
import {HIGHLIGHT_FADE_DURATION, setHighlightLayerOpacity} from '../panel/highlightLayerFade.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_THEME,
    TASKBAR_HIGHLIGHT_STYLE,
    classicFocusStrength,
    customClassicHighlight,
    customGlassHighlight,
    customHighlightShown,
    highlightFadeStyle,
    highlightFades,
    highlightLayerOpacity,
    highlightTheme,
    setHighlightLayerStyle,
} from '../shared/classicHighlightSettings.js';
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
    UNSTYLED_BUTTON_SIDE_PADDING,
    appButtonAlongSides,
    paddingAxisOffset,
} from '../shared/appButtonShape.js';
import {
    appButtonCrossMetrics,
    appFolderMemberExtent,
    iconEdgePadding,
    taskbarCrossAxisParityOffset,
    taskbarGlassCrossOffset,
    taskbarGlassHeight,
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
import {setStylePseudoClass} from '../shared/styleUtils.js';
import {themedKey} from '../shared/themedKeys.js';
import {folderPopupCellStyle, folderPopupCellSurface} from '../shared/folderPopupCellStyle.js';
import {APP_BUTTON_RADIUS_KEY, placeRadius, styledRadius} from '../shared/cornerRadius.js';
import {fontDescriptionStyle} from '../shared/fontStyle.js';
import {textAlignCss} from '../shared/textAlign.js';
import {elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {syncGlassMaterial} from '../shared/glassMaterialPaint.js';
import {elementStyleKey} from '../shared/elementStylePlaces.js';
import {ATTENTION_PLACE} from '../shared/stylePlaces.js';
import {PADDING_KEYS, readPadding} from '../shared/stylePadding.js';
import {cssRgba, customPanelColorLight, parseColor, settingsColor, surfaceTextCss, themeTextTransparencyCss} from '../shared/surfaceStyle.js';

const APP_LABEL_SPACING = 8;
const WINDOWS_XP_BUTTON_Y = 3;
const WINDOWS_XP_BUTTON_BORDER_WIDTH = 2;
const WINDOWS_XP_TASKBUTTON_WIDTH = 160;
const WINDOWS_XP_TASKBUTTON_HORIZONTAL_PADDING = 8;
const WINDOWS_XP_TASKBUTTON_ICON_SPACING = 4;
const WINDOWS_XP_PINNED_TO_RUNNING_GAP = 6;
const WINDOWS_XP_LAUNCHER_ICON_OFFSET = -1;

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
        onGlassGeometry = () => {},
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
        this._onGlassGeometry = onGlassGeometry;
        this._onItemIconSizeChanged = onItemIconSizeChanged;
        this._onItemSizeChanged = onItemSizeChanged;
        this._updatingGlassGeometry = false;
        this._iconColors = new IconDominantColorCache();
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
        if (!item || item._taskbarAppFolderId)
            return null;
        if (item._taskbarApp?._simpleTaskbarLocation)
            return NORMAL_APP_BUTTON_PLACE;
        // While its mark shows, the Attention style shapes the button if it
        // has a padding of its own.
        if (item._taskbarAttentionShown && readPadding(this._settings, PADDING_KEYS[ATTENTION_PLACE]))
            return ATTENTION_PLACE;
        return iconStylePlace(item, this._settings).place;
    }

    itemMetrics(item = null, baseIconSize = this._getIconSize(), placeOverride = undefined) {
        if (item?._taskbarAppFolderId) {
            return {
                iconSize: baseIconSize,
                crossStart: 0,
                crossEnd: 0,
                alongStart: UNSTYLED_BUTTON_SIDE_PADDING,
                alongEnd: UNSTYLED_BUTTON_SIDE_PADDING,
            };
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

    updateGlassGeometry(item) {
        const folderMember = Boolean(item._taskbarAppFolderId);
        const metrics = this.itemMetrics(item);
        item._taskbarMetricsKey =
            `${metrics.iconSize}|${metrics.crossStart}|${metrics.crossEnd}|${metrics.alongStart}|${metrics.alongEnd}`;
        if (!folderMember && item._taskbarAppliedIconSize !== metrics.iconSize) {
            item._taskbarAppliedIconSize = metrics.iconSize;
            this._onItemIconSizeChanged(item);
        }
        const folderExtent = folderMember
            ? appFolderMemberExtent(this._getIconSize())
            : 0;
        const glassWidth = folderMember
            ? folderExtent
            : this.itemButtonWidth(item);
        const slotWidth = folderMember
            ? folderExtent
            : this.itemSlotWidthFor(item);
        const panelHeight = this._getPanelHeight();
        const visualPanelHeight = this.visualPanelHeight();
        const glassHeight = folderMember
            ? folderExtent
            : this.glassHeight(visualPanelHeight);
        const vertical = !folderMember && panelIsVertical(this._settings);
        const slotHeight = folderMember
            ? folderExtent
            : vertical ? slotWidth : visualPanelHeight;
        const itemWidth = vertical ? visualPanelHeight : glassWidth;
        const itemHeight = folderMember
            ? folderExtent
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
        const labelWidth = !folderMember && !vertical && item._taskbarLabel.visible
            ? APP_LABEL_SPACING + this.labelWidthForButton(
                item._taskbarWindow, item._taskbarIsCombinedApp, item._taskbarLabel)
            : 0;
        const leftReserve = vertical
            ? 0
            : runningIndicatorLeftReserve(this._settings, indicatorPosition);
        const rightReserve = vertical
            ? 0
            : runningIndicatorRightReserve(this._settings, indicatorPosition);
        item._taskbarButtonContent.translation_x = folderMember
            ? 0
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
        item._taskbarButtonContent.translation_y = folderMember || !vertical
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
            folderMember ? folderExtent : vertical ? panelHeight : -1,
            vertical ? -1 : slotHeight
        );
        item._taskbarButton.set_size(itemWidth, itemHeight);
        item._taskbarSlot.set_size(
            vertical ? visualPanelHeight : slotWidth,
            slotHeight
        );
        item._taskbarVisual.set_size(itemWidth, itemHeight);
        item._taskbarGlassHost.set_size(itemWidth, itemHeight);
        item._taskbarAttentionHost.set_size(itemWidth, itemHeight);
        item._taskbarIndicatorHost.set_size(itemWidth, itemHeight);
        const glassInset = this.glassInset();
        const glassOuterWidth = vertical ? glassHeight : glassWidth;
        const glassOuterHeight = vertical ? itemHeight : glassHeight;
        const glassCrossOffset = folderMember
            ? 0
            : this.glassY(visualPanelHeight);
        const glassX = vertical ? glassCrossOffset : 0;
        const glassY = vertical ? 0 : glassCrossOffset;
        const glassContentWidth = glassOuterWidth - glassInset * 2;
        const glassContentHeight = glassOuterHeight - glassInset * 2;
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const renderScale = hoverRenderScale(this._settings);
        const inverseRenderScale = 1 / renderScale;
        item._taskbarGlass.set_position(
            glassX + glassInset,
            glassY + glassInset
        );
        item._taskbarGlass.set_size(
            glassContentWidth * renderScale,
            glassContentHeight * renderScale
        );
        item._taskbarGlass.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarGlassTexture.set_position(
            glassX + glassInset,
            glassY + glassInset
        );
        item._taskbarGlassTexture.set_size(
            glassContentWidth * renderScale,
            glassContentHeight * renderScale
        );
        item._taskbarGlassTexture.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarGlassTexture.set_style(
            `background-size: ${glassContentWidth * renderScale}px ` +
                `${glassContentHeight * renderScale}px;`
        );
        item._taskbarGlassBorder.set_position(
            glassX,
            glassY
        );
        item._taskbarGlassBorder.set_size(
            glassOuterWidth * renderScale,
            glassOuterHeight * renderScale
        );
        item._taskbarGlassBorder.set_scale(
            inverseRenderScale,
            inverseRenderScale
        );
        item._taskbarGlassBorder.set_style(
            windowsXpTheme && renderScale !== 1
                ? `border-width: ${
                    WINDOWS_XP_BUTTON_BORDER_WIDTH * renderScale
                }px;`
                : null
        );
        for (const actor of [
            item._taskbarClassicHover,
            item._taskbarClassicFocus,
        ]) {
            actor.set_position(glassX, glassY);
            actor.set_size(
                glassOuterWidth * renderScale,
                glassOuterHeight * renderScale
            );
            actor.set_scale(inverseRenderScale, inverseRenderScale);
        }
        item._taskbarClassicRenderScale = renderScale;
        this._updatingGlassGeometry = true;
        try {
            this.syncClassicHighlight(item);
        } finally {
            this._updatingGlassGeometry = false;
        }
        item._taskbarLabel.set_width(
            this.labelWidthForButton(
                item._taskbarWindow,
                item._taskbarIsCombinedApp,
                item._taskbarLabel
            )
        );
        this.updateIndicatorGeometry(item, false, {
            x: glassX,
            y: glassY,
            width: glassOuterWidth,
            height: glassOuterHeight,
        });
        this._onGlassGeometry(item);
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

    glassHeight(panelHeight = this.visualPanelHeight()) {
        if (this.fullCrossHighlight && !this._settings.get_boolean('windows-xp-theme-enabled'))
            return panelHeight;

        return taskbarGlassHeight(
            this._settings,
            panelHeight,
            this._settings.get_boolean('windows-xp-theme-enabled'),
            this._getIconSize()
        );
    }

    glassY(panelHeight = this.visualPanelHeight()) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return WINDOWS_XP_BUTTON_Y;

        return taskbarGlassCrossOffset(
            panelHeight,
            this.glassHeight(panelHeight),
            this.crossAxisParityOffset()
        );
    }

    glassInset() {
        return this._settings.get_boolean('windows-xp-theme-enabled')
            ? WINDOWS_XP_BUTTON_BORDER_WIDTH
            : 0;
    }

    glassRect(item) {
        if (item._taskbarAppFolderId) {
            const extent = appFolderMemberExtent(this._getIconSize());
            return {
                x: 0,
                y: 0,
                width: extent,
                height: extent,
            };
        }

        const glassWidth = this.itemButtonWidth(item);
        const vertical = panelIsVertical(this._settings);
        const visualPanelHeight = this.visualPanelHeight();
        const glassCrossOffset = this.glassY(visualPanelHeight);
        return {
            x: vertical ? glassCrossOffset : 0,
            y: vertical ? 0 : glassCrossOffset,
            width: vertical
                ? this.glassHeight(visualPanelHeight)
                : glassWidth,
            height: vertical
                ? this.verticalItemExtent(this._getIconSize(), item)
                : this.glassHeight(visualPanelHeight),
        };
    }

    updateIndicatorGeometry(item, animate = false, rect = null) {
        const glass = rect ?? this.glassRect(item);
        const position = this.indicatorPosition();
        const style = this.indicatorStyle();
        const horizontal = runningIndicatorPositionIsHorizontal(position);
        const glassLength = horizontal ? glass.width : glass.height;
        const thickness = Math.min(
            this.indicatorThickness(),
            horizontal ? glass.height : glass.width
        );
        let inset = 0;
        if (this._settings.get_boolean('windows-10-theme-enabled')) {
            inset = item._taskbarFocused
                ? 0
                : windows10IndicatorInset(glassLength);
        } else if (runningIndicatorFillsLength(style) &&
            !this._settings.get_boolean('running-indicator-full-length')) {
            inset = Math.round(
                glassLength * (1 - RUNNING_INDICATOR_LENGTH_RATIO) / 2
            );
        }
        const length = Math.max(1, glassLength - inset * 2);
        // Negative values move the indicator up or left, positive down or right.
        const offset = this._settings.get_int('running-indicator-offset');
        item._taskbarIndicator.update({
            x: (position === 'right'
                ? glass.x + glass.width - thickness
                : glass.x + (horizontal ? inset : 0)) + (horizontal ? 0 : offset),
            y: (position === 'bottom'
                ? glass.y + glass.height - thickness
                : glass.y + (horizontal ? 0 : inset)) + (horizontal ? offset : 0),
            length,
            inset,
            cross: horizontal ? glass.height : glass.width,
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
    // of an application in a folder popup or on the taskbar, or the Classic
    // highlight radius.
    highlightCornerRadius(item = null) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return null;

        const radius = this._settings.get_int(CLASSIC_HIGHLIGHT_SETTINGS.borderRadius);
        return item
            ? placeRadius(this._settings, iconStylePlace(item, this._settings).place, radius)
            : styledRadius(this._settings, APP_BUTTON_RADIUS_KEY, radius);
    }

    // The highlight of the chosen highlight style, for a mark that is drawn
    // like it: the style class and inline style of the highlight layer. It is
    // the hover highlight, or the focus highlight of a focused item, which
    // the stylesheet applies to the mark as well. A tint color replaces the
    // highlight color. Null while the Windows XP theme draws its own buttons.
    highlightLook(tint = null, focused = false, theme = HIGHLIGHT_THEME.DARK) {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return null;

        const renderScale = hoverRenderScale(this._settings);
        const radius = `border-radius: ${this.highlightCornerRadius() * renderScale}px;`;
        if (this._settings.get_string('taskbar-highlight-style') ===
            TASKBAR_HIGHLIGHT_STYLE.CLASSIC) {
            const look = customClassicHighlight(this._settings, 'hover', tint, {renderScale, theme});
            return {...look, styleClass: 'simple-taskbar-classic-hover', style: radius + look.style};
        }

        const look = customGlassHighlight(this._settings, {hovered: !focused, focused, theme, renderScale}, tint);
        return {
            ...look,
            styleClass: 'simple-taskbar-app-glass',
            style: `${radius}border-width: ${renderScale}px;` + look.style,
        };
    }

    _syncGlassHighlightState(item, geometryStyle, theme, stateFadeDuration) {
        const settings = item._taskbarHighlightSettings ?? this._settings;
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const hovered = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover'));
        const hoverEnabled = settings.get_boolean(keys.hoverEnabled);
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            settings.get_boolean(keys.focusEnabled);
        const pressed = !item._taskbarHoverHighlightHidden && item._taskbarButton.pressed;
        const strengthKey = pressed ? keys.pressedOpacity
            : focusShown ? keys.glassFocusOpacity : hovered ? keys.hoverOpacity : null;
        const useDominant = focusShown && settings.get_boolean(keys.focusDominant);
        const tint = useDominant ? this._iconColors.getColor(this._colorSourceApp(item)) : null;
        const dominant = this._highlightDominant(item, settings, pressed, hovered);
        const highlight = customGlassHighlight(settings, {
            hovered: hovered && (hoverEnabled || focusShown),
            focused: focusShown,
            pressed: pressed && (hoverEnabled || focusShown),
            strength: strengthKey ? settings.get_int(strengthKey) : 100,
            theme,
            tintOpacity: 0.1,
            useCustom: !useDominant,
            dominant,
            stateFadeDuration,
            renderScale: item._taskbarClassicRenderScale ?? 1,
        }, tint);
        setHighlightLayerStyle(item._taskbarGlass, geometryStyle + highlightCss(item._taskbarGlass, highlight), highlight.opaque);
        const custom = !useDominant && customHighlightShown(settings, null, theme) ||
            highlight.exact || highlight.dominant;
        const opacity = (hovered || pressed) && !hoverEnabled && !focusShown
            ? 0
            : strengthKey ? highlightLayerOpacity(settings, strengthKey, custom) : 255;
        setHighlightLayerOpacity(item._taskbarGlass, opacity, highlightFades(settings, theme, stateFadeDuration));
        return opacity;
    }

    syncClassicHighlight(item) {
        if (!this._updatingGlassGeometry && !item._taskbarAppFolderId && item._taskbarMetricsKey !== undefined) {
            const metrics = this.itemMetrics(item);
            const metricsKey =
                `${metrics.iconSize}|${metrics.crossStart}|${metrics.crossEnd}|${metrics.alongStart}|${metrics.alongEnd}`;
            if (metricsKey !== item._taskbarMetricsKey) {
                this.updateGlassGeometry(item);
                this._taskbarActor.queue_relayout();
                this._onItemSizeChanged(item);
                return;
            }
        }
        const state = iconStylePlace(item, this._settings);
        const stateFadeDuration = iconStateStylesAssigned(item, this._settings) ? HIGHLIGHT_FADE_DURATION : 0;
        const surface = item._taskbarApp?._simpleTaskbarLocation
            ? null : this.iconStateSurface(item, state.place);
        const target = this._syncHighlightLayers(item, state.focused ? null : surface, stateFadeDuration);
        // The focused look comes from the highlight settings, which have no
        // blur mode, so the blur of its style is that of its layers.
        const focusedBlur = state.focused ? surface?.blur ?? null : null;
        for (const layer of item._taskbarHighlightLayers)
            item._taskbarHighlightBlur.setTargetOverride(layer, layer === target ? surface.blur : focusedBlur);
        this._syncStateEffects(item, state.place);
        this._syncStateLabelStyle(item, (surface ? surfaceTextCss(surface) : '') +
            textShadowCss(item._taskbarStateEffects.textShadow));
        if (!item._taskbarHighlightSuppressed)
            return;

        for (const layer of [item._taskbarGlass, item._taskbarClassicHover, item._taskbarClassicFocus])
            setHighlightLayerOpacity(layer, 0, false);
    }

    // The shadow and glow of the state go on the layer that draws the
    // state, and show while it does; the icon takes the icon shadow.
    _syncStateEffects(item, place) {
        const effects = item._taskbarApp?._simpleTaskbarLocation
            ? NO_EFFECTS
            : elementEffects(this._settings, place);
        item._taskbarStateEffects = effects;
        const target = this._stateLayer(item);
        // The host of the layers paints them in the shape of the layer of the
        // state, so they show also while that layer is faded out at rest.
        syncStyleEffects(item._taskbarGlassHost, effects, target);
        if (item._taskbarIcon)
            syncContentShadows(item._taskbarIcon, {iconShadow: effects.iconShadow});
    }

    // The highlight layer that draws the state of the item.
    _stateLayer(item) {
        const classic = this._settings.get_string('taskbar-highlight-style') === TASKBAR_HIGHLIGHT_STYLE.CLASSIC &&
            !this._settings.get_boolean('windows-xp-theme-enabled');
        if (!classic)
            return item._taskbarGlass;
        return item._taskbarFocused && !item._taskbarHoverHighlightHidden &&
            !(item.hover || item._taskbarButton.pressed) ? item._taskbarClassicFocus : item._taskbarClassicHover;
    }

    _syncHighlightLayers(item, surface, stateFadeDuration) {
        const classic = this._settings.get_string(
            'taskbar-highlight-style'
        ) === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const enabled = classic && !windowsXpTheme;
        const theme = highlightTheme(item);
        const settings = item._taskbarHighlightSettings ?? this._settings;
        const fade = highlightFades(settings, theme, stateFadeDuration);
        item._taskbarHighlightTheme = theme;
        // The look behind each application of a folder popup, below its
        // highlight.
        if (item._taskbarAppFolderId) {
            const host = item._taskbarGlassHost;
            const cell = folderPopupCellSurface(this._settings);
            const painted = syncSurfaceGradient(host, cell);
            host.set_style(folderPopupCellStyle(cell, this.highlightCornerRadius(item), painted));
        }
        item._taskbarGlass.visible = !enabled;
        item._taskbarGlassTexture.visible = !enabled && !surface?.custom;
        item._taskbarGlassBorder.visible = !enabled && !surface?.custom;
        item._taskbarClassicHover.visible = enabled;
        item._taskbarClassicFocus.visible = enabled;
        // The Glass material shows below the hover, pressed and focused
        // looks.
        const glassActive = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover') || item._taskbarButton.pressed) ||
            item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled);
        syncGlassMaterial(item._taskbarGlass, !enabled && !windowsXpTheme &&
            this._settings.get_string('taskbar-highlight-style') === TASKBAR_HIGHLIGHT_STYLE.GLASS, {
            active: glassActive,
            fade,
            blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
            // The settings of the bar route these to the dock's keys.
            refractionWidth: this._settings.get_int('taskbar-glass-refraction-width'),
            chromaticAberration: this._settings.get_int('taskbar-glass-chromatic-aberration'),
        });
        const renderScale = item._taskbarClassicRenderScale ?? 1;
        const radius = this.highlightCornerRadius(item) * renderScale;
        const radiusStyle = `border-radius: ${radius}px;`;
        const target = enabled ? item._taskbarClassicHover : item._taskbarGlass;
        if (surface?.custom) {
            const fadeStyle = highlightFadeStyle(settings, theme, stateFadeDuration);
            setHighlightLayerOpacity(item._taskbarClassicFocus, 0, fade);
            setHighlightLayerStyle(target, radiusStyle + fadeStyle + iconSurfaceCss(surface, renderScale,
                syncSurfaceGradient(target, surface)) +
                (surface.border ? '' : 'border-width: 0;'), !surface.translucent);
            setHighlightLayerOpacity(target, 255, fade);
            return target;
        }
        if (windowsXpTheme) {
            const fadeStyle = stateFadeDuration ? highlightFadeStyle(settings, theme, stateFadeDuration) : '';
            syncSurfaceGradient(item._taskbarGlass, null);
            setHighlightLayerStyle(item._taskbarGlass, fadeStyle || null);
            setHighlightLayerOpacity(item._taskbarGlass, 255, Boolean(stateFadeDuration));
            setHighlightLayerOpacity(item._taskbarClassicHover, 0, false);
            setHighlightLayerOpacity(item._taskbarClassicFocus, 0, false);
            this._applyIconStateBorder(target, surface, radiusStyle, renderScale, true, fadeStyle);
            return;
        }
        const glassStyle = radiusStyle + `border-width: ${renderScale}px;`;
        if (!enabled) {
            const opacity = this._syncGlassHighlightState(item, glassStyle, theme, stateFadeDuration);
            this._applyIconStateBorder(target, surface, radiusStyle, renderScale, opacity > 0,
                highlightFadeStyle(settings, theme, stateFadeDuration));
            return;
        }

        setHighlightLayerStyle(item._taskbarGlass, glassStyle);
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const pressed = !item._taskbarHoverHighlightHidden && item._taskbarButton.pressed;
        const hovered = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover'));
        const hoverShown = settings.get_boolean(keys.hoverEnabled) && (hovered || pressed);
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            settings.get_boolean(keys.focusEnabled);
        const hoverKey = pressed ? keys.pressedOpacity : keys.hoverOpacity;
        setStylePseudoClass(item._taskbarClassicHover, 'active', pressed);
        const hover = hoverShown
            ? customClassicHighlight(settings, pressed ? 'pressed' : 'hover', null, {
                strength: settings.get_int(hoverKey), theme, renderScale,
                dominant: this._highlightDominant(item, settings, pressed, hovered),
                stateFadeDuration,
            })
            : null;
        // A hidden layer keeps its last look while it fades out.
        if (hover || !fade)
            setHighlightLayerStyle(item._taskbarClassicHover, radiusStyle + highlightCss(item._taskbarClassicHover, hover), hover?.opaque);
        setHighlightLayerOpacity(item._taskbarClassicHover, hoverShown
            ? highlightLayerOpacity(settings, hoverKey,
                customHighlightShown(settings, null, theme) || hover.exact)
            : 0, fade);
        const tint = focusShown && settings.get_boolean(keys.focusDominant)
            ? this._iconColors.getColor(this._colorSourceApp(item))
            : null;
        const focus = focusShown
            ? customClassicHighlight(settings, 'focus', tint, {
                strength: classicFocusStrength(settings), theme, renderScale,
                dominant: this._highlightDominant(item, settings),
                stateFadeDuration,
            })
            : null;
        if (focus || !fade)
            setHighlightLayerStyle(item._taskbarClassicFocus, radiusStyle + highlightCss(item._taskbarClassicFocus, focus), focus?.opaque);
        setHighlightLayerOpacity(item._taskbarClassicFocus, focusShown
            ? highlightLayerOpacity(settings, keys.focusOpacity,
                focus.dominant || customHighlightShown(settings, tint, theme))
            : 0, fade);
        this._applyIconStateBorder(target, surface, radiusStyle, renderScale, hoverShown,
            highlightFadeStyle(settings, theme, stateFadeDuration));
    }

    _highlightDominant(item, settings, pressed = false, hovered = false) {
        const prefixes = ['highlight-'];
        if (pressed)
            prefixes.push('highlight-pressed-', 'highlight-hover-');
        else if (hovered)
            prefixes.push('highlight-hover-');

        return prefixes.some(prefix => settings.get_string(`${prefix}color-source`) === 'dominant' ||
            settings.get_string(`${prefix}gradient-color-source`) === 'dominant')
            ? this._dominantColor(item) : null;
    }

    _dominantColor(item) {
        const color = this._iconColors.getColor(this._colorSourceApp(item));
        return color ? parseColor(color) : null;
    }

    iconStateSurface(item, place) {
        const settings = this._settings;
        if (!elementStyleAssigned(settings, place))
            return null;

        const dominant = ['bgSource', 'gradientSource', 'borderSource'].some(field =>
            settings.get_string(elementStyleKey(place, field)) === 'dominant')
            ? this._dominantColor(item) : null;
        return elementSurface(settings, place, {dominant});
    }

    _applyIconStateBorder(target, surface, radiusStyle, renderScale, hasFill, fadeStyle) {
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

    indicatorColor(item) {
        const light = this._indicatorLight(item);
        const custom = this._settings.get_boolean(
            themedKey('custom-indicator-colors-enabled', light)
        );
        if (!custom && this._settings.get_boolean('match-icon-color')) {
            const iconColor = this._iconColors.getColor(
                this._colorSourceApp(item)
            );
            if (iconColor)
                return iconColor;
        }

        if (!custom)
            return null;

        return this._settings.get_string(themedKey(
            item._taskbarFocused
                ? 'focused-indicator-color'
                : 'unfocused-indicator-color',
            light
        ));
    }

    // The color the running indicator of the item is drawn in, as
    // [red, green, blue]: the configured, the icon or the theme color.
    resolvedIndicatorColor(item) {
        return item._taskbarIndicator.resolveColor(this.indicatorColor(item));
    }

    indicatorColors(item) {
        const app = item._taskbarApp;
        if (!app._simpleTaskbarAppFolder ||
            this._settings.get_boolean(themedKey(
                'custom-indicator-colors-enabled',
                this._indicatorLight(item)
            )) ||
            !this._settings.get_boolean('match-icon-color'))
            return null;

        const windows = new Set(this._getInterestingWindows(app));
        const colors = [];
        for (const member of app.getMemberApps()) {
            const color = this._iconColors.getColor(member);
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
        return app._simpleTaskbarAppFolder
            ? app.getMemberApps()[0] ?? app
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
            ? iconWidth + APP_LABEL_SPACING + actualLabelWidth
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

    labelWidthForButton(window, isCombined = false, label = null) {
        if (this._settings.get_boolean('windows-xp-theme-enabled') &&
            (window || isCombined)) {
            return WINDOWS_XP_TASKBUTTON_WIDTH - this._getIconSize() -
                WINDOWS_XP_TASKBUTTON_ICON_SPACING -
                WINDOWS_XP_TASKBUTTON_HORIZONTAL_PADDING * 2;
        }
        if (!label || this._settings.get_boolean('group-apps-use-fixed-width'))
            return this._getAppLabelWidth();

        return Math.min(
            label.get_preferred_width(-1)[1],
            this.labelMaxWidth()
        );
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
            this.updateGlassGeometry(item);
        this._taskbarActor.queue_relayout();
    }

    syncItemLabel(item) {
        const window = item._taskbarWindow;
        const windowTitle = window ? window.get_title() : null;
        const text = windowTitle || item._taskbarApp.get_name();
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
        this._applyLabelStyle(item, maxLabelWidth, fixedWidth, windowsXpTheme);
        if (windowsXpTheme) {
            item._taskbarLabel.clutter_text.natural_width = 0;
            item._taskbarLabel.clutter_text.natural_width_set = false;
        } else {
            item._taskbarLabel.set_width(fixedWidth ? maxLabelWidth : -1);
            item._taskbarLabel.clutter_text.natural_width = fixedWidth
                ? maxLabelWidth
                : 0;
            item._taskbarLabel.clutter_text.natural_width_set = fixedWidth;
        }
        item._taskbarLabel.visible = hasLabel;
        if (window)
            item._taskbarButton.accessible_name = `${text}, ${_('running')}`;
    }

    // The attention mark shows or hides: the button takes or leaves the
    // padding of the Attention style.
    syncAttentionShown(item, shown) {
        if (Boolean(item._taskbarAttentionShown) === shown)
            return;

        item._taskbarAttentionShown = shown;
        this.syncClassicHighlight(item);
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

    _applyLabelStyle(item, maxLabelWidth = this.labelMaxWidth(),
        fixedWidth = this._settings.get_boolean('group-apps-use-fixed-width'),
        windowsXpTheme = this._settings.get_boolean('windows-xp-theme-enabled')) {
        const state = item._taskbarAttentionTextCss ?? item._taskbarStateTextCss ?? '';
        item._taskbarFolderLabel?.set_style(state || null);
        const legacy = windowsXpTheme ? '' : this._labelTextStyle();
        const width = windowsXpTheme || fixedWidth ? '' : `max-width: ${maxLabelWidth}px;`;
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
        this._onGlassGeometry = null;
        this._getAppItems = null;
        this._showAppLabels = null;
        this._getPanelHeight = null;
        this._getIconSize = null;
        this._getAppLabelWidth = null;
        this._taskbarActor = null;
        this._settings = null;
    }
}
