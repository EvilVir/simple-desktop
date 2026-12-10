// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {IconDominantColorCache} from './iconDominantColor.js';
import {indicatorPaint} from './runningIndicator.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    FOLDER_POPUP_ICON_ELEMENT,
    HIGHLIGHT_THEME,
    ICON_HIGHLIGHT_ELEMENT_IDS,
    TASKBAR_HIGHLIGHT_STYLE,
    customClassicHighlight,
    customClassicHighlightStyle,
    customGlassHighlight,
    customGlassHighlightStyle,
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
    appFolderMemberExtent,
    iconEdgePadding,
    taskbarCrossAxisParityOffset,
    taskbarGlassCrossOffset,
    taskbarGlassHeight,
    taskbarHighlightLength,
    taskbarIconButtonWidth,
    taskbarVisualPanelHeight,
    taskbarVerticalItemExtent,
} from '../shared/panelSizing.js';
import {
    hoverRenderScale,
} from '../shared/applicationAnimations.js';
import {windows10IndicatorInset} from '../shared/windows10Theme.js';
import {setStylePseudoClass} from '../shared/styleUtils.js';
import {COLOR_SOURCE} from '../shared/styles.js';
import {surfaceTextCss} from '../shared/styleSurface.js';
import {surfaceCss} from '../shared/surfaceStyle.js';

const APP_LABEL_SPACING = 8;
const WINDOWS_XP_BUTTON_Y = 3;
const WINDOWS_XP_BUTTON_BORDER_WIDTH = 2;
const WINDOWS_XP_TASKBUTTON_WIDTH = 160;
const WINDOWS_XP_TASKBUTTON_HORIZONTAL_PADDING = 8;
const WINDOWS_XP_TASKBUTTON_ICON_SPACING = 4;
const WINDOWS_XP_PINNED_TO_RUNNING_GAP = 6;
const WINDOWS_XP_LAUNCHER_ICON_OFFSET = -1;
// The look of the labels without a style of their own.
const APP_LABEL_FONT_SIZE = 14;

function usesDominant(style) {
    return Boolean(style) && [
        style.background.source,
        style.background.gradient.enabled ? style.background.gradient.source : null,
        style.border.source,
        style.text.source,
    ].includes(COLOR_SOURCE.DOMINANT);
}

function indicatorElement(item) {
    return item._taskbarFocused ? 'indicatorFocused' : 'indicatorUnfocused';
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
        onGlassGeometry = () => {},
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

    visualPanelHeight() {
        return taskbarVisualPanelHeight(
            this._settings,
            this._getPanelHeight(),
            this._getIconSize(),
            this._settings.isDock &&
                !this._settings.get_boolean('dock-panel-mode')
        );
    }

    iconEdgeSpace() {
        return iconEdgePadding(this._settings);
    }

    updateGlassGeometry(item) {
        const folderMember = Boolean(item._taskbarAppFolderId);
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
                ? this.verticalItemExtent()
                : visualPanelHeight;
        const indicatorPosition = this.indicatorPosition();

        this.syncLauncherIconPosition(item);
        item.setVertical(vertical);
        const iconEdgeSpace = this.iconEdgeSpace();
        item._taskbarTopSpacer.set_height(
            folderMember
                ? 0
                : vertical
                    ? runningIndicatorTopReserve(
                        this._settings,
                        indicatorPosition
                    )
                    : iconEdgeSpace
        );
        item._taskbarBottomSpacer.set_height(
            folderMember
                ? 0
                : vertical
                    ? runningIndicatorBottomReserve(
                        this._settings,
                        indicatorPosition
                    )
                    : iconEdgeSpace
        );
        item._taskbarButtonContent.set_height(
            folderMember || vertical
                ? -1
                : this.buttonContentHeight(visualPanelHeight)
        );
        const parityOffset = this.crossAxisParityOffset();
        item._taskbarButtonContent.translation_x = folderMember
            ? 0
            : vertical
                ? parityOffset
                : runningIndicatorHorizontalOffset(
                    this._settings,
                    indicatorPosition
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
            item._taskbarPopupIconCell,
        ].filter(Boolean)) {
            actor.set_position(glassX, glassY);
            actor.set_size(
                glassOuterWidth * renderScale,
                glassOuterHeight * renderScale
            );
            actor.set_scale(inverseRenderScale, inverseRenderScale);
        }
        item._taskbarClassicRenderScale = renderScale;
        this.syncClassicHighlight(item);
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

    verticalItemExtent(iconSize = this._getIconSize()) {
        return Math.max(
            taskbarVerticalItemExtent(
                this._settings,
                iconSize,
                this.indicatorPosition()
            ),
            taskbarHighlightLength(this._settings, iconSize)
        );
    }

    glassHeight(panelHeight = this.visualPanelHeight()) {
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
                ? this.verticalItemExtent()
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
            paint: item._taskbarRunning ? this.indicatorPaint(item) : null,
            paints: item._taskbarRunning ? this.indicatorPaints(item) : null,
            radius: this.highlightCornerRadius(),
        }, animate);
    }

    syncIndicatorColor(item) {
        this.updateIndicatorGeometry(item, false);
    }

    highlightCornerRadius() {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            return null;

        return this._settings.get_int(
            CLASSIC_HIGHLIGHT_SETTINGS.borderRadius
        );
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
        const radius = `border-radius: ${
            this._settings.get_int(CLASSIC_HIGHLIGHT_SETTINGS.borderRadius) *
            renderScale
        }px;`;
        if (this._settings.get_string('taskbar-highlight-style') ===
            TASKBAR_HIGHLIGHT_STYLE.CLASSIC) {
            return {
                styleClass: 'simple-taskbar-classic-hover',
                style: radius +
                    customClassicHighlightStyle(this._settings, 'hover', tint, {renderScale, theme}),
            };
        }

        return {
            styleClass: 'simple-taskbar-app-glass',
            style: `${radius}border-width: ${renderScale}px;` +
                customGlassHighlightStyle(
                    this._settings,
                    {hovered: !focused, focused, theme, renderScale},
                    tint
                ),
        };
    }

    // The color of the icon of an item, for the styles among the elements
    // that take it, or null.
    _dominant(item, elementIds) {
        const styles = this._settings.styles;
        return elementIds.some(id => usesDominant(styles.style(id)))
            ? this._iconColors.getRgba(this._colorSourceApp(item))
            : null;
    }

    _highlightDominant(item) {
        const own = item._taskbarHighlightElement;
        return this._dominant(item, own ? [own, ...ICON_HIGHLIGHT_ELEMENT_IDS] : ICON_HIGHLIGHT_ELEMENT_IDS);
    }

    _syncGlassHighlightState(item, geometryStyle, theme, renderScale) {
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const hovered = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover'));
        const hoverEnabled = this._settings.get_boolean(keys.hoverEnabled);
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            this._settings.get_boolean(keys.focusEnabled);
        const pressed = !item._taskbarHoverHighlightHidden && item._taskbarButton.pressed;
        const highlight = customGlassHighlight(this._settings, {
            hovered: hovered && (hoverEnabled || focusShown),
            focused: focusShown,
            pressed: pressed && (hoverEnabled || focusShown),
            theme,
            own: item._taskbarHighlightElement,
            dominant: this._highlightDominant(item),
            renderScale,
        });
        setHighlightLayerStyle(item._taskbarGlass, geometryStyle + highlight.style, highlight);
        item._taskbarGlass.opacity = (hovered || pressed) && !hoverEnabled && !focusShown
            ? 0
            : highlightLayerOpacity(highlight);
    }

    syncClassicHighlight(item) {
        this._syncHighlightLayers(item);
        if (!item._taskbarHighlightSuppressed)
            return;

        item._taskbarGlass.opacity = 0;
        item._taskbarClassicHover.opacity = 0;
        item._taskbarClassicFocus.opacity = 0;
    }

    _syncHighlightLayers(item) {
        const classic = this._settings.get_string(
            'taskbar-highlight-style'
        ) === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        const enabled = classic && !windowsXpTheme;
        const theme = highlightTheme(item);
        item._taskbarHighlightTheme = theme;
        for (const actor of [
            item._taskbarGlass,
            item._taskbarGlassTexture,
            item._taskbarGlassBorder,
        ]) {
            actor.visible = !enabled;
        }
        item._taskbarClassicHover.visible = enabled;
        item._taskbarClassicFocus.visible = enabled;
        this._syncPopupIconCell(item, theme, windowsXpTheme);
        if (windowsXpTheme) {
            setHighlightLayerStyle(item._taskbarGlass, null);
            item._taskbarGlass.opacity = 255;
            item._taskbarClassicHover.opacity = 0;
            item._taskbarClassicFocus.opacity = 0;
            return;
        }
        const renderScale = item._taskbarClassicRenderScale;
        const radius = this._settings.get_int(
            CLASSIC_HIGHLIGHT_SETTINGS.borderRadius
        ) * renderScale;
        const radiusStyle = `border-radius: ${radius}px;`;
        const glassStyle = radiusStyle + `border-width: ${renderScale}px;`;
        if (!enabled) {
            this._syncGlassHighlightState(item, glassStyle, theme, renderScale);
            return;
        }

        setHighlightLayerStyle(item._taskbarGlass, glassStyle);
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const pressed = !item._taskbarHoverHighlightHidden && item._taskbarButton.pressed;
        const hovered = !item._taskbarHoverHighlightHidden &&
            (item.hover || item.has_style_pseudo_class('hover'));
        const hoverShown = this._settings.get_boolean(keys.hoverEnabled) && (hovered || pressed);
        const focusShown = item._taskbarFocused && !item._taskbarFocusHighlightHidden &&
            this._settings.get_boolean(keys.focusEnabled);
        const options = {
            theme,
            renderScale,
            own: item._taskbarHighlightElement,
            dominant: hoverShown || focusShown ? this._highlightDominant(item) : null,
        };
        setStylePseudoClass(item._taskbarClassicHover, 'active', pressed);
        const hover = hoverShown
            ? customClassicHighlight(this._settings, pressed ? 'pressed' : 'hover', null, options)
            : null;
        setHighlightLayerStyle(item._taskbarClassicHover, radiusStyle + (hover?.style ?? ''), hover);
        item._taskbarClassicHover.opacity = hoverShown ? highlightLayerOpacity(hover) : 0;
        const focus = focusShown
            ? customClassicHighlight(this._settings, 'focus', null, options)
            : null;
        setHighlightLayerStyle(item._taskbarClassicFocus, radiusStyle + (focus?.style ?? ''), focus);
        item._taskbarClassicFocus.opacity = focusShown ? highlightLayerOpacity(focus, true) : 0;
    }

    // The style of the icons of a folder popup, drawn on each member at rest
    // below its highlight. Without a style nothing is drawn.
    _syncPopupIconCell(item, theme, windowsXpTheme) {
        const cell = item._taskbarPopupIconCell;
        if (!cell)
            return;

        const surface = windowsXpTheme
            ? null
            : this._settings.styles.surface(FOLDER_POPUP_ICON_ELEMENT, {
                light: theme !== HIGHLIGHT_THEME.DARK,
                dominant: this._dominant(item, [FOLDER_POPUP_ICON_ELEMENT]),
            });
        cell.visible = Boolean(surface);
        if (!surface) {
            setHighlightLayerStyle(cell, null);
            return;
        }

        const renderScale = item._taskbarClassicRenderScale;
        let style = `border-radius: ${
            this._settings.get_int(CLASSIC_HIGHLIGHT_SETTINGS.borderRadius) * renderScale
        }px;` + surfaceCss(surface, {borderWidth: false});
        if (surface.border)
            style += `border-width: ${surface.borderWidth * renderScale}px; border-style: solid;`;
        setHighlightLayerStyle(cell, style, {blur: surface.blur});
    }

    // An item in a light panel or folder popup takes the light fallbacks of
    // the indicator styles.
    _indicatorLight(item) {
        return highlightTheme(item) !== HIGHLIGHT_THEME.DARK;
    }

    _indicatorPaint(item, style, app) {
        return indicatorPaint(this._settings.styles, style, {
            light: this._indicatorLight(item),
            dominant: usesDominant(style) ? this._iconColors.getRgba(app) : null,
        });
    }

    // What the running indicator of the item is drawn with: the style of
    // the focused or the unfocused indicator, or the theme color.
    indicatorPaint(item) {
        const style = this._settings.styles.style(indicatorElement(item));
        return style ? this._indicatorPaint(item, style, this._colorSourceApp(item)) : null;
    }

    // The color the running indicator of the item is drawn in, as
    // [red, green, blue]: the one of its style or the theme color.
    resolvedIndicatorColor(item) {
        return item._taskbarIndicator.resolvePaint(this.indicatorPaint(item)).start.slice(0, 3);
    }

    // A folder whose indicator style takes the icon color draws each window
    // in the color of the icon of its member.
    indicatorPaints(item) {
        const app = item._taskbarApp;
        const style = this._settings.styles.style(indicatorElement(item));
        if (!app._simpleTaskbarAppFolder || !usesDominant(style))
            return null;

        const windows = new Set(this._getInterestingWindows(app));
        const paints = [];
        for (const member of app.getMemberApps()) {
            const paint = this._indicatorPaint(item, style, member);
            for (const window of member.get_windows()) {
                if (windows.delete(window))
                    paints.push(paint);
            }
        }
        const fallback = this.indicatorPaint(item);
        for (let i = 0; i < windows.size; i++)
            paints.push(fallback);

        return paints.slice(0, MAX_RUNNING_INDICATORS);
    }

    // The inline style of the progress fill of the item: its style, or the
    // style of the running indicator it followed before. Empty while the
    // stylesheet draws it.
    progressBarFillStyle(item) {
        const styles = this._settings.styles;
        const style = styles.firstStyle('progressBar', indicatorElement(item));
        if (!style)
            return '';

        const surface = styles.surfaceOf(style, {
            light: this._indicatorLight(item),
            dominant: usesDominant(style) ? this._iconColors.getRgba(this._colorSourceApp(item)) : null,
        });
        return surfaceCss({...surface, border: null, text: null}, {borderWidth: false});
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
            item._taskbarLabel
        );
    }

    buttonWidth(
        window,
        showLabels = this._showAppLabels(),
        labelWidth = this._getAppLabelWidth(),
        isCombined = false,
        iconSize = this._getIconSize(),
        label = null
    ) {
        const hasLabel = (Boolean(window) || isCombined) &&
            !panelIsVertical(this._settings);
        if (this._settings.get_boolean('windows-xp-theme-enabled')) {
            return hasLabel && showLabels
                ? WINDOWS_XP_TASKBUTTON_WIDTH
                : taskbarIconButtonWidth(iconSize);
        }

        const iconWidth = taskbarIconButtonWidth(iconSize);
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
        return Math.max(
            1,
            panelHeight - this.iconEdgeSpace() * 2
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

    iconSpacing(isLauncher) {
        const spacing = this._settings.get_int('icon-spacing');
        if (this._settings.get_boolean('windows-xp-theme-enabled') &&
            isLauncher) {
            return spacing;
        }
        return Math.max(spacing, 0);
    }

    transitionGap(pinnedToRunningGap) {
        return this._settings.get_boolean('windows-xp-theme-enabled') &&
            pinnedToRunningGap
            ? WINDOWS_XP_PINNED_TO_RUNNING_GAP
            : 0;
    }

    itemMainExtent(
        window,
        showLabels = this._showAppLabels(),
        labelWidth = this._getAppLabelWidth(),
        isCombined = false,
        iconSize = this._getIconSize(),
        label = null
    ) {
        return panelIsVertical(this._settings)
            ? this.verticalItemExtent(iconSize)
            : this.buttonWidth(
                window,
                showLabels,
                labelWidth,
                isCombined,
                iconSize,
                label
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
            item._taskbarLabel
        );
    }

    itemSlotWidth(
        window,
        isLauncher = false,
        pinnedToRunningGap = false,
        isCombined = false,
        trailing = false,
        iconSize = this._getIconSize(),
        label = null
    ) {
        const transitionGap = this.transitionGap(pinnedToRunningGap);
        const iconSpacing = this.iconSpacing(isLauncher);
        return this.itemMainExtent(
            window,
            this._showAppLabels(),
            this._getAppLabelWidth(),
            isCombined,
            iconSize,
            label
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
        if (windowsXpTheme) {
            item._taskbarLabel.set_style(null);
            item._taskbarLabel.clutter_text.natural_width = 0;
            item._taskbarLabel.clutter_text.natural_width_set = false;
        } else {
            item._taskbarLabel.set_style(
                this._labelTextStyle() +
                (fixedWidth ? '' : `max-width: ${maxLabelWidth}px;`)
            );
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

    // The font and text color of the style the labels use, with the default
    // size and weight where it sets none.
    _labelTextStyle() {
        const surface = this._settings.styles.surface('appLabels');
        const font = surface?.text.font;
        let style = font?.size ? '' : `font-size: ${APP_LABEL_FONT_SIZE}px;`;
        if (!font?.weight)
            style += 'font-weight: inherit;';
        return style + surfaceTextCss(surface);
    }

    destroy() {
        this._iconColors.destroy();
        this._iconColors = null;
        this._getAppItems = null;
        this._showAppLabels = null;
        this._getPanelHeight = null;
        this._getIconSize = null;
        this._getAppLabelWidth = null;
        this._taskbarActor = null;
        this._settings = null;
    }
}
