// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {APP_BUTTON_RADIUS_KEY, placeRadius, styledRadius} from '../shared/cornerRadius.js';
import {appButtonAlongSides, paddingAxisOffset} from '../shared/appButtonShape.js';
import {APP_BUTTON_PADDING_KEY, paddingKeysOf} from '../shared/stylePadding.js';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {OPEN_STYLED_KEY} from '../shared/styleGroupData.js';
import {highlightCss} from '../shared/gradientPaint.js';
import {StartMenuKeybindings} from './startMenuKeybindings.js';
import {StartButtonMenuController} from './startButtonMenuController.js';
import {clickCameFromKeyboard, isPrimaryPressOrTouch} from '../inputUtils.js';
import {TaskbarItemContainer} from '../taskbar/taskbarItemContainer.js';
import {
    BLUR_MY_SHELL_UUID,
    blurMyShellHasKey,
    getBlurMyShellChildSettings,
    getBlurMyShellSettings,
} from '../shared/blurMyShellUtils.js';
import {HighlightBlur} from '../panel/highlightBlur.js';
import {
    PANEL_BUTTON_FOLLOW_KEYS,
    PanelButtonPointerTracker,
    panelButtonFadeStyle,
    panelButtonsFollowAppHighlight,
    pointerState,
    syncButtonStateLayer,
} from '../panel/panelButtonStateStyle.js';
import {connectElementStyles, elementBlur, elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {connectChangesOnce} from '../shared/settingsUtils.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {syncStateEffect} from '../shared/highlightEffectPaint.js';
import {stateSurfaceEffect} from '../shared/surfaceEffectPlaces.js';
import {HighlightScopeSettings} from '../shared/highlightScopeSettings.js';
import {HIGHLIGHT_STYLE_SCOPES} from '../shared/highlightStyleScopes.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {
    appButtonCrossMetrics,
    taskbarHighlightHeight,
    taskbarHighlightLength,
    taskbarIconButtonWidth,
    taskbarCrossAxisParityOffset,
    taskbarPanelHeight,
    taskbarVisualPanelHeight,
    taskbarVerticalItemExtent,
} from '../shared/panelSizing.js';
import {
    APP_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_LENGTH_SETTING_KEYS,
    HIGHLIGHT_SIZE_SETTING_KEYS,
    TASKBAR_HIGHLIGHT_SETTING_KEYS,
    customHighlightLook,
    highlightFades,
    highlightTheme,
    setHighlightLayerStyle,
} from '../shared/highlightSettings.js';
import {setHighlightLayerOpacity} from '../panel/highlightLayerFade.js';
import {normalizePanelItemOrder} from '../shared/panelItemOrder.js';
import {
    GLOBAL_POPUP_STYLE_KEYS,
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {
    RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
    runningIndicatorBottomReserve,
    runningIndicatorLeftReserve,
    runningIndicatorReserveOffset,
    runningIndicatorRightReserve,
    runningIndicatorTopReserve,
    runningIndicatorVerticalOffset,
} from '../shared/runningIndicatorSettings.js';
import {
    createTaskbarSeparator,
    resetSeparatorToTarget,
    syncSeparatorGeometry,
    syncSeparatorVisibility,
} from '../taskbar/taskbarSeparator.js';
import {REFLOW_ANIMATION_TIME} from '../taskbar/reflowAnimation.js';
import {startButtonVisible} from '../shared/startButtonLocation.js';
import {startButtonGIcon} from '../shared/startIcons.js';
import {IconDominantColorCache} from '../taskbar/iconDominantColor.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {
    applyIconRenderScale,
    hoverRenderScale,
    iconRenderScale,
} from '../shared/applicationAnimations.js';
import {
    START_BUTTON_LOCATION_KEY,
    panelApplicationAlignment,
    panelStartButtonPosition,
} from '../shared/panelModeSettings.js';

const START_BUTTON_ELEMENT_PLACES = [
    'startButtonRest',
    'startButtonOpenRest',
    'startButtonOpenHover',
    'startButtonOpenPressed',
];

// The place of the Open state, whose Background and Border the highlight of
// the button draws (highlightStyleScopes.js) and the rest its layers.
const OPEN_PLACE = 'iconOpen';

const XP_START_BUTTON_WIDTH = 100;
const XP_START_BUTTON_HEIGHT = 32;

class WindowsXpStartButton {
    constructor() {
        this.actor = new St.Widget({
            style_class: 'simple-taskbar-xp-start-content',
            reactive: false,
            y_expand: true,
        });
        this.actor.set_width(XP_START_BUTTON_WIDTH);
        this.actor.set_height(XP_START_BUTTON_HEIGHT);
    }

    get width() {
        return XP_START_BUTTON_WIDTH;
    }

    destroy() {
        this.actor.destroy();
        this.actor = null;
    }
}

// The Start button on the bar. The hover animation treats it like a taskbar
// item, so it declares the field that animation reads.
const StartButtonActor = GObject.registerClass(
class StartButtonActor extends St.Button {
    constructor(params) {
        super(params);
        this._declareTaskbarState();
    }

    _declareTaskbarState() {
        // The layers the hover animation redraws when it magnifies the
        // button.
        this._taskbarHighlightLayers = [];
    }
});

export class StartButtonController {
    constructor({
        extensionDir,
        settings,
        keybindingSettings = settings,
        iconSize,
        previewController,
        openPreferences,
        closeApp,
        getInterestingWindows,
        manageKeybindings = true,
        toggleFromShortcut = null,
        toggleSpotlightFromShortcut = null,
        toggleOverviewFromShortcut = null,
        switcherKeybindings = null,
        toggleDesktop,
        onMenuOpenStateChanged,
        getPanelEdgeGap = () => 0,
        getMonitor,
    }) {
        this._extensionDir = extensionDir;
        this._settings = settings;
        this._previews = previewController;
        this._highlightBlur = null;
        this._pointerTracker = null;
        // Icon Dominant takes the colour of the Start button's own icon
        // (fix list F11): a theme icon, the bundled one or the user's file.
        this._iconColors = new IconDominantColorCache();
        this._hasElementStyles = START_BUTTON_ELEMENT_PLACES.some(place => elementStyleAssigned(settings, place));
        this._blurMyShellComponentSettings = [];
        this._positionAnimationStart = null;
        this._parityOffset = 0;
        this._edgePaddingSide = null;
        this._edgePadding = 0;
        this._applyingAppearance = false;
        this._appliedMetricsKey = null;

        this._createButtonActors(extensionDir, iconSize);
        this._connectButtonSignals();
        this._syncWindowsXpStartButton();
        this._syncVisibility();

        this._menuController = new StartButtonMenuController({
            settings,
            actor: this.actor,
            previewController,
            openPreferences,
            openFileManager: () => this._openFileManager(),
            closeApp,
            getInterestingWindows,
            getPanelEdgeGap,
            getMonitor,
            getPanelHeight: () => taskbarPanelHeight(this._settings, this._iconSize),
            toggleFromShortcut,
            toggleDesktop,
            onMenuOpenStateChanged: open => {
                this._syncHighlight();
                onMenuOpenStateChanged(open);
            },
            powerGIcon: this._powerGIcon,
            settingsGIcon: this._settingsGIcon,
            windowsXpArtworkDir: extensionDir.resolve_relative_path('icons/start/xp/menu'),
        });
        this._keybindings = manageKeybindings
            ? new StartMenuKeybindings(
                keybindingSettings,
                () => this._menuController.toggleApplicationsFromShortcut(),
                toggleOverviewFromShortcut ?? (() => this.toggleOverview()),
                () => this._openFileManager(),
                toggleSpotlightFromShortcut ?? (() => this.toggleSpotlight()),
                switcherKeybindings
            )
            : null;
        this.applyAppearance(iconSize, settings.get_int('start-button-padding'));
    }

    _createButtonActors(extensionDir, iconSize) {
        this._powerGIcon = new Gio.FileIcon({
            file: extensionDir
                .get_child('icons')
                .get_child('start')
                .get_child('power-symbolic.svg'),
        });
        this._settingsGIcon = new Gio.FileIcon({
            file: extensionDir
                .get_child('icons')
                .get_child('start')
                .get_child('settings-symbolic.svg'),
        });
        this._windowsXpStartButton = new WindowsXpStartButton();
        this._iconSize = iconSize;
        this._icon = new St.Icon({
            gicon: this._currentGIcon(),
            icon_size: iconSize,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._content = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
        });
        this._contentContainer = new TaskbarItemContainer();
        this._contentContainer.setSnapChildAllocation(true);
        this._contentContainer.x_align = Clutter.ActorAlign.FILL;
        this._contentContainer.y_align = Clutter.ActorAlign.FILL;
        this._contentContainer.x_expand = true;
        this._contentContainer.y_expand = true;
        this._contentContainer.scale_x = 1;
        this._contentContainer.scale_y = 1;
        this._contentContainer.opacity = 255;
        this._contentContainer.setChild(this._content);
        this._hover = new St.Widget({
            style_class: 'simple-taskbar-start-hover',
            reactive: false,
        });
        this._elementLayer = new St.Widget({reactive: false, opacity: 0});
        this._highlightRenderScale = 1;
        this._highlightTheme = null;
        this._highlightHost = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            reactive: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._highlightHost.add_child(this._hover);
        this._highlightHost.add_child(this._elementLayer);
        this._content.add_child(this._highlightHost);
        this._content.add_child(this._icon);
        this.actor = new StartButtonActor({
            style_class: 'panel-button simple-taskbar-start',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: this._accessibleName(),
            child: this._settings.get_boolean('windows-xp-theme-enabled')
                ? this._windowsXpStartButton.actor
                : this._contentContainer,
        });
        // The hover animation redraws these when it magnifies the button.
        this.actor._taskbarHighlightLayers = [this._hover, this._elementLayer];
        const {separator, line} = createTaskbarSeparator();
        this._separator = separator;
        this._separator.visible = false;
        this._separatorLine = line;
        this._separatorVertical = null;
        this.panelActor = new St.BoxLayout({
            reactive: false,
        });
        this.panelActor.add_child(this.actor);
        this.panelActor.add_child(this._separator);
    }

    _connectButtonSignals() {
        this.panelActor.connectObject(
            'notify::allocation', () => this._animatePosition(),
            this
        );
        this.actor.connectObject(
            'captured-event', (_actor, event) => this._onButtonEvent(event),
            'clicked', () => {
                if (clickCameFromKeyboard())
                    this._activate();
            },
            'notify::hover', () => this._syncHighlight(),
            'notify::pressed', () => this._syncHighlight(),
            'notify::checked', () => this._syncHighlight(),
            'notify::pseudo-class', () => this._syncHighlight(),
            'style-changed', () => {
                if (this._highlightTheme !== highlightTheme(this.actor))
                    this._syncHighlight();
            },
            this
        );
    }

    enable() {
        this._highlightSettings ??= new HighlightScopeSettings(this._settings, HIGHLIGHT_STYLE_SCOPES.startButton);
        this._highlightBlur = new HighlightBlur({
            settings: this._highlightSettings,
            targets: [this._hover, this._elementLayer],
        });
        this._highlightBlur.enable();
        this._pointerTracker = new PanelButtonPointerTracker(
            actor => actor && this.actor.contains(actor) ? this.actor : null,
            () => {
                if (this._hasElementStyles)
                    this._syncHighlight();
            }
        );
        this._menuController.enable();
        // The button is kept off stage while hidden from the panel, so the
        // shell cannot destroy it at exit; GC would then finalize it with its
        // destroy handlers still connected.
        Main.uiGroup.connectObject('destroy', () => {
            if (!this.panelActor.get_parent())
                this.panelActor.destroy();
        }, this);
        this._connectStateSignals();
        this._connectBlurMyShellSignals();
        this._menuController.syncState();
        this._syncHighlight();
    }

    destroy() {
        this._iconColors.destroy();
        this._iconColors = null;
        this._pointerTracker?.destroy();
        this._pointerTracker = null;
        this._highlightBlur?.destroy();
        this._highlightBlur = null;
        this._settings.disconnectObject(this);
        this.actor.disconnectObject(this);
        this.panelActor.disconnectObject(this);
        Main.uiGroup.disconnectObject(this);
        Main.extensionManager.disconnectObject(this);
        Main.panel.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        for (const componentSettings of this._blurMyShellComponentSettings)
            componentSettings.disconnectObject(this);
        this._blurMyShellComponentSettings = null;

        this._keybindings?.destroy();
        this._keybindings = null;
        this._menuController.destroy();
        this._menuController = null;
        this._windowsXpStartButton.destroy();
        this._windowsXpStartButton = null;
        this.panelActor.destroy();
        this.panelActor = null;
        this.actor = null;

        this._separator = null;
        this._separatorLine = null;
        this._separatorVertical = null;
        this._hover = null;
        this._elementLayer = null;
        this._highlightTheme = null;
        this._highlightHost = null;
        this._contentContainer = null;
        this._content = null;
        this._icon = null;
        this._powerGIcon = null;
        this._settingsGIcon = null;
        this._extensionDir = null;
        this._previews = null;
        this._settings = null;
        this._highlightSettings = null;
        this._positionAnimationStart = null;
    }

    get menuIsOpen() {
        return this._menuController.menuIsOpen;
    }

    toggleStartMenu() {
        this._menuController.toggleStartMenu();
    }

    closeMenus() {
        this._menuController.closeMenus();
    }

    syncKeybindings() {
        this._keybindings?.sync();
    }

    setEdgePadding(side, padding) {
        const edgePadding = side ? padding : 0;
        if (side === this._edgePaddingSide && edgePadding === this._edgePadding)
            return;

        this._edgePaddingSide = side;
        this._edgePadding = edgePadding;
        this.applyAppearance(this._iconSize, this._settings.get_int('start-button-padding'));
    }

    _paddingPlace() {
        const hovered = this.actor.hover ||
            this.actor.has_style_pseudo_class('hover') ||
            this.actor.has_style_pseudo_class('focus');
        const open = this.actor.checked || this._menuController?.contextMenu?.isOpen;
        const pressed = this.actor.pressed || this._pointerTracker?.isPressed(this.actor);
        if (this._drawsOpenState())
            return pressed ? 'highlightPressed' : OPEN_PLACE;
        if (open)
            return 'highlight';
        return pressed ? 'highlightPressed' : hovered ? 'highlightHover' : 'startButtonRest';
    }

    // Whether the menu is open and the Open state has a style of its own
    // that draws in full. Until then the open button draws what it did
    // before: the highlight of its Open or Hover style, with the effect of
    // Hover and the corners of the highlight setting.
    _drawsOpenState() {
        return this.actor.checked && this._settings.get_boolean(OPEN_STYLED_KEY);
    }

    setPanelContentHeight(height, styled) {
        if (this._panelContentHeight === height && this._fullCrossHighlight === styled)
            return;
        this._panelContentHeight = height;
        this._fullCrossHighlight = styled;
        this.applyAppearance(this._iconSize, this._settings.get_int('start-button-padding'));
    }

    _buttonMetrics(iconSize = this._iconSize) {
        const windowsXpTheme = this._settings.get_boolean('windows-xp-theme-enabled');
        const floatingDock = this._settings.isDock &&
            !this._settings.get_boolean('dock-panel-mode');
        const visualPanelHeight = taskbarVisualPanelHeight(
            this._settings,
            this._fullCrossHighlight ? this._panelContentHeight : taskbarPanelHeight(this._settings, iconSize),
            iconSize,
            floatingDock
        );
        const place = this._paddingPlace();
        const {iconSize: buttonIconSize, crossStart, crossEnd} = windowsXpTheme
            ? {iconSize, crossStart: 0, crossEnd: 0}
            : appButtonCrossMetrics(this._settings, iconSize, visualPanelHeight, place);
        const [alongStart, alongEnd] = appButtonAlongSides(this._settings, place);
        return {
            windowsXpTheme,
            visualPanelHeight,
            buttonIconSize,
            crossStart,
            crossEnd,
            alongStart,
            alongEnd,
            key: `${buttonIconSize}|${crossStart}|${crossEnd}|${alongStart}|${alongEnd}`,
        };
    }

    applyAppearance(iconSize, padding) {
        this._iconSize = iconSize;
        const {
            windowsXpTheme,
            visualPanelHeight,
            buttonIconSize,
            crossStart,
            crossEnd,
            alongStart,
            alongEnd,
            key,
        } = this._buttonMetrics(iconSize);
        this._appliedMetricsKey = key;
        const alongPadding = alongStart + alongEnd;
        applyIconRenderScale(this._icon, buttonIconSize, iconRenderScale(this._settings));
        const vertical = panelIsVertical(this._settings);
        const boxWidth = windowsXpTheme
            ? this._windowsXpStartButton.width
            : taskbarIconButtonWidth(buttonIconSize, alongPadding);
        const boxHeight = this._fullCrossHighlight && !windowsXpTheme
            ? visualPanelHeight
            : taskbarHighlightHeight(this._settings, visualPanelHeight, windowsXpTheme, iconSize);
        const iconSpacing = windowsXpTheme
            ? 0
            : Math.max(this._settings.get_int('icon-spacing'), 0);
        const indicatorPosition = this._settings.get_string(
            'running-indicator-position'
        );
        const leftReserve = runningIndicatorLeftReserve(
            this._settings,
            indicatorPosition
        );
        const rightReserve = runningIndicatorRightReserve(
            this._settings,
            indicatorPosition
        );
        const topReserve = runningIndicatorTopReserve(
            this._settings,
            indicatorPosition
        );
        const bottomReserve = runningIndicatorBottomReserve(
            this._settings,
            indicatorPosition
        );
        const highlightMainExtent = vertical
            ? Math.max(
                taskbarVerticalItemExtent(
                    this._settings,
                    buttonIconSize,
                    indicatorPosition,
                    alongPadding
                ),
                taskbarHighlightLength(this._settings, buttonIconSize)
            )
            : Math.max(
                boxWidth + leftReserve + rightReserve,
                taskbarHighlightLength(this._settings, buttonIconSize)
            );
        const highlightCrossExtent = boxHeight;
        const width = windowsXpTheme
            ? this._windowsXpStartButton.width
            : highlightMainExtent + iconSpacing;
        const highlightWidth = vertical ? highlightCrossExtent : highlightMainExtent;
        const highlightHeight = vertical ? highlightMainExtent : highlightCrossExtent;
        this._highlightRenderScale = hoverRenderScale(this._settings);
        this._highlightHost.set_size(highlightWidth, highlightHeight);
        for (const layer of [this._hover, this._elementLayer]) {
            layer.set_position(0, 0);
            layer.set_size(
                highlightWidth * this._highlightRenderScale,
                highlightHeight * this._highlightRenderScale
            );
            layer.set_scale(1 / this._highlightRenderScale, 1 / this._highlightRenderScale);
        }
        this._applyingAppearance = true;
        try {
            this._syncHighlight();
        } finally {
            this._applyingAppearance = false;
        }
        this._parityOffset = vertical
            ? taskbarCrossAxisParityOffset(
                this._settings,
                visualPanelHeight,
                iconSize
            )
            : 0;
        this._content.translation_x = this._parityOffset;
        this._icon.translation_x = vertical
            ? windowsXpTheme
                ? 0
                : paddingAxisOffset(visualPanelHeight, buttonIconSize, crossStart, crossEnd)
            : runningIndicatorReserveOffset(leftReserve, rightReserve) +
                (windowsXpTheme
                    ? 0
                    : paddingAxisOffset(
                        highlightMainExtent - leftReserve - rightReserve,
                        buttonIconSize,
                        alongStart,
                        alongEnd
                    ));
        this._icon.translation_y = vertical
            ? runningIndicatorVerticalOffset(this._settings, indicatorPosition) +
                (windowsXpTheme
                    ? 0
                    : paddingAxisOffset(
                        highlightMainExtent - topReserve - bottomReserve,
                        buttonIconSize,
                        alongStart,
                        alongEnd
                    ))
            : windowsXpTheme
                ? 0
                : paddingAxisOffset(visualPanelHeight, buttonIconSize, crossStart, crossEnd);
        const startButtonPosition = panelStartButtonPosition(this._settings);
        const leadingPadding = (!windowsXpTheme &&
            startButtonPosition === 'left'
            ? padding
            : 0) + (this._edgePaddingSide === (vertical ? 'top' : 'left') ? this._edgePadding : 0);
        const trailingPadding = (!windowsXpTheme &&
            startButtonPosition === 'right'
            ? padding
            : 0) + (this._edgePaddingSide === (vertical ? 'bottom' : 'right') ? this._edgePadding : 0);
        if (vertical) {
            this._content.set_width(-1);
            this._content.set_height(width);
            this.actor.set_width(-1);
            this.actor.set_height(width + leadingPadding + trailingPadding);
            this.actor.set_style(
                `min-width: 0; margin: 0; padding: ${leadingPadding}px 0 ${trailingPadding}px 0;` +
                `margin-right: ${windowsXpTheme ? 6 : 0}px;`
            );
            this._syncSeparator(false);
            return;
        }

        this._content.set_height(
            visualPanelHeight
        );
        this.actor.set_height(visualPanelHeight);
        this._content.set_width(width);
        this.actor.set_width(width + leadingPadding + trailingPadding);
        const borderStyle = windowsXpTheme ? '' : ' border-width: 0;';
        this.actor.set_style(
            `min-width: 0; margin: 0;${borderStyle}` +
                ` padding: 0 ${trailingPadding}px 0 ${leadingPadding}px;`
        );
        this._syncSeparator(false);
    }

    preparePositionAnimation() {
        if (!St.Settings.get().enable_animations ||
            !this.panelActor.has_allocation()) {
            return;
        }

        const [x, y] = this.panelActor.get_transformed_position();
        this._positionAnimationStart = {x, y};
    }

    _animatePosition() {
        if (!this._positionAnimationStart)
            return;

        const start = this._positionAnimationStart;
        this._positionAnimationStart = null;
        this.panelActor.remove_transition('translation-x');
        this.panelActor.remove_transition('translation-y');
        this.panelActor.translation_x = 0;
        this.panelActor.translation_y = 0;
        const [targetX, targetY] =
            this.panelActor.get_transformed_position();
        const translationX = start.x - targetX;
        const translationY = start.y - targetY;
        if (translationX === 0 && translationY === 0)
            return;

        this.panelActor.translation_x = translationX;
        this.panelActor.translation_y = translationY;
        this.panelActor.ease({
            translation_x: 0,
            translation_y: 0,
            duration: REFLOW_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
        });
    }

    toggleSpotlight() {
        this._menuController.toggleSpotlight();
    }

    toggleOverview() {
        this._menuController.toggleOverviewFromShortcut();
    }

    _forEachMenu(callback) {
        for (const menu of this._menuController.menus)
            callback(menu);
    }

    _connectBlurMyShellSignals() {
        Main.uiGroup.connectObject('notify::style-class', () => {
            this._forEachMenu(menu => menu.queueTransparencySync());
        }, this);
        Main.extensionManager.connectObject(
            'extension-state-changed',
            (_manager, extension) => {
                if (extension.uuid === BLUR_MY_SHELL_UUID)
                    this._forEachMenu(menu => menu.queueTransparencySync());
            },
            this
        );

        const settings = getBlurMyShellSettings();
        if (!settings)
            return;

        const popupSettings = getBlurMyShellChildSettings(settings, 'popup');
        const panelSettings = getBlurMyShellChildSettings(settings, 'panel');
        this._blurMyShellComponentSettings = [popupSettings, panelSettings]
            .filter(componentSettings => componentSettings);
        for (const [componentSettings, key] of [
            [popupSettings, 'blur'],
            [popupSettings, 'override-background'],
            [popupSettings, 'style-popup'],
            [popupSettings, 'menu-corner-radius'],
            [panelSettings, 'blur'],
        ]) {
            if (!componentSettings ||
                !blurMyShellHasKey(componentSettings, key)) {
                continue;
            }
            componentSettings.connectObject(
                `changed::${key}`,
                () => this._forEachMenu(menu => menu.queueTransparencySync()),
                this
            );
        }
    }

    _connectStateSignals() {
        this._connectMenuModeSignals();
        const syncAppearance = () => this.applyAppearance(
            this._iconSize,
            this._settings.get_int('start-button-padding')
        );
        this._connectButtonStyleSignals(syncAppearance);
        this._connectMenuContentSignals();
        this._settings.connectObject(
            'changed::animate-appicon-hover-animation-type', syncAppearance,
            'changed::application-click-animation', syncAppearance,
            this
        );
        this._connectVisibilityAndKeybindingSignals();
        this._connectMenuThemeSignals();
    }

    _connectMenuModeSignals() {
        this._settings.connectObject('changed::windows-start-menu-enabled', () => {
            this._menuController.resetStartMenu();
            this._menuController.resetOverviewOrigin();
            this._icon.gicon = this._currentGIcon();
            this.actor.accessible_name = this._accessibleName();
            this._syncVisibility();
            this._menuController.syncState();
            this._menuController.notifyMenuOpenStateChanged();
            this._keybindings?.sync();
        }, this);
        this._settings.connectObject('changed::start-menu-style', () => {
            this._menuController.resetStartMenu();
        }, this);
        this._settings.connectObject('changed::windows-xp-theme-enabled', () => {
            this._menuController.closeMenus();
            this._forEachMenu(menu => menu.syncWindowsXpLook());
            this._syncWindowsXpStartButton();
            this.applyAppearance(
                this._iconSize,
                this._settings.get_int('start-button-padding')
            );
            this._syncVisibility();
            this._menuController.syncState();
            this._menuController.notifyMenuOpenStateChanged();
        }, this);
    }

    _connectButtonStyleSignals(syncAppearance) {
        this._settings.connectObject(
            'changed::app-alignment', syncAppearance,
            'changed::start-button-position', syncAppearance,
            'changed::start-button-follow-app-alignment', syncAppearance,
            'changed::default-panel-start-button-position', syncAppearance,
            'changed::default-panel-start-button-follow-app-alignment', syncAppearance,
            'changed::panel-item-order', syncAppearance,
            'changed::panel-position', syncAppearance,
            'changed::panel-height', syncAppearance,
            'changed::panel-height-follow-icon-size', syncAppearance,
            'changed::dock-panel-mode', syncAppearance,
            'changed::running-indicator-position', syncAppearance,
            this
        );
        for (const key of [
            'icon-edge-padding',
            ...RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
            ...HIGHLIGHT_SIZE_SETTING_KEYS,
            ...HIGHLIGHT_LENGTH_SETTING_KEYS,
            ...paddingKeysOf(APP_BUTTON_PADDING_KEY),
        ]) {
            this._settings.connectObject(
                `changed::${key}`,
                syncAppearance,
                this
            );
        }
        connectChangesOnce(this._settings, TASKBAR_HIGHLIGHT_SETTING_KEYS, () => this._syncHighlight(), this);
        for (const key of PANEL_BUTTON_FOLLOW_KEYS) {
            if (key !== 'windows-xp-theme-enabled')
                this._settings.connectObject(`changed::${key}`, () => this._syncHighlight(), this);
        }
        // The closed highlights take their shadows from the application icons.
        connectElementStyles(this._settings, [...START_BUTTON_ELEMENT_PLACES, 'highlightHover', 'highlightPressed', OPEN_PLACE], () => {
            this._hasElementStyles = START_BUTTON_ELEMENT_PLACES.some(place => elementStyleAssigned(this._settings, place));
            this._syncHighlight();
        }, this);
        this._settings.connectObject(
            'changed::show-start-button-separator',
            () => this._syncSeparator(true),
            this
        );
    }

    _connectMenuContentSignals() {
        for (const key of [
            'start-menu-recommended-apps',
            'start-menu-hide-pinned-app-titles',
            'start-menu-app-categories',
        ]) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._menuController.startMenu?.refresh(),
                this
            );
        }
        this._settings.connectObject(
            'changed::start-menu-power-options-enabled',
            () => this._menuController.startMenu?.syncPowerOptions(),
            this
        );
        this._settings.connectObject(
            'changed::start-menu-show-profile-picture',
            () => this._menuController.startMenu?.syncUserAvatar(),
            this
        );
        this._settings.connectObject(
            'changed::start-menu-open-all-apps',
            () => this._menuController.startMenu?.refreshDefaultView(),
            this
        );
    }

    _connectVisibilityAndKeybindingSignals() {
        this._settings.connectObject('changed::start-button-custom-icon', () => {
            this._icon.gicon = this._currentGIcon();
            this._syncHighlight();
        }, this);
        this._settings.connectObject('changed::gnome-start-button-visible', () => {
            this._syncVisibility();
        }, this);
        for (const key of ['default-gnome-panel', START_BUTTON_LOCATION_KEY]) {
            this._settings.connectObject(`changed::${key}`, () => {
                this._menuController.closeMenus();
                this._syncVisibility();
                this._keybindings?.sync();
            }, this);
        }
        for (const key of [
            'dock-mode',
            'start-menu-super-key',
            'start-menu-super-tab',
            'super-e-file-manager-enabled',
            'spotlight-enabled',
            'grid-alt-tab-enabled',
        ]) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._keybindings?.sync(),
                this
            );
        }
        for (const key of ['start-menu-custom-hotkey', 'overview-custom-hotkey', 'spotlight-hotkey']) {
            this._settings.connectObject(`changed::${key}`, () => {
                this._keybindings?.customAcceleratorChanged(key);
            }, this);
        }
    }

    _connectMenuThemeSignals() {
        const syncStartMenuTheme = () => {
            this._forEachMenu(menu => menu.syncTheme());
        };
        this._settings.connectObject(
            'changed::start-menu-theme', syncStartMenuTheme,
            'changed::start-menu-follow-panel-theme',
            syncStartMenuTheme,
            'changed::panel-theme-follow-system', syncStartMenuTheme,
            'changed::panel-theme', syncStartMenuTheme,
            'changed::windows-10-theme-enabled',
            () => this._forEachMenu(menu => menu.syncTheme(true)),
            this
        );
        connectChangesOnce(this._settings, withThemedSiblings([
            'start-menu-follow-panel-transparency',
            'transparency-enabled',
            'transparency-level',
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.startMenu),
            ...GLOBAL_POPUP_STYLE_KEYS,
        ]), () => this._forEachMenu(menu => menu.syncTransparency()), this);
        Main.panel.connectObject('notify::style-class', () => {
            if (this._settings.get_boolean(
                'start-menu-follow-panel-theme'
            )) {
                syncStartMenuTheme();
            }
        }, this);
        St.ThemeContext.get_for_stage(global.stage).connectObject(
            'changed', syncStartMenuTheme,
            this
        );
        St.Settings.get().connectObject(
            'notify::color-scheme', syncStartMenuTheme,
            this
        );
    }

    _onButtonEvent(event) {
        if (isPrimaryPressOrTouch(event))
            this._activate();
        return Clutter.EVENT_PROPAGATE;
    }

    _activate() {
        this.actor.checked = !this.actor.checked;
        this._menuController.toggleApplications();
    }

    _openFileManager() {
        const app = Gio.app_info_get_default_for_type(
            'inode/directory',
            false
        );
        if (!app)
            return;

        this.closeMenus();
        this._previews.hideTooltip(false);
        this._previews.hide();
        const home = Gio.File.new_for_path(GLib.get_home_dir());
        app.launch([home], global.create_app_launch_context(0, -1));
    }

    _syncWindowsXpStartButton() {
        const enabled = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        this.actor.child = enabled
            ? this._windowsXpStartButton.actor
            : this._contentContainer;
        this._icon.visible = !enabled;
        this._syncHighlight();
    }

    _syncHighlight() {
        if (!this._applyingAppearance && this._appliedMetricsKey !== null &&
            this._buttonMetrics().key !== this._appliedMetricsKey) {
            this.applyAppearance(this._iconSize, this._settings.get_int('start-button-padding'));
            this.panelActor.queue_relayout();
            return;
        }
        this._highlightSettings ??= new HighlightScopeSettings(this._settings, HIGHLIGHT_STYLE_SCOPES.startButton);
        const highlightSettings = this._highlightSettings;
        const windowsXpTheme = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        this._hover.visible = !windowsXpTheme;
        const pressed = this.actor.pressed || this.actor.checked;
        const open = this.actor.checked && !this.actor.pressed;
        const theme = highlightTheme(this.actor);
        this._highlightTheme = theme;
        const hovered = this.actor.hover ||
            this.actor.has_style_pseudo_class('hover') ||
            this.actor.has_style_pseudo_class('focus');
        const elementFade = this._hasElementStyles && panelButtonsFollowAppHighlight(this._settings);
        const place = this._elementPlace(hovered, elementFade);
        // The Start button is one of the application buttons.
        const highlightRadius = this._settings.get_int(APP_HIGHLIGHT_SETTINGS.borderRadius);
        const radius = (place
            ? placeRadius(this._settings, place, highlightRadius)
            : styledRadius(this._settings, APP_BUTTON_RADIUS_KEY, highlightRadius)) * this._highlightRenderScale;
        const dominant = () => this._iconColors.getIconColor(this._icon?.gicon ?? null);
        const surface = elementFade && place && place !== OPEN_PLACE && !place.startsWith('highlight')
            ? elementSurface(this._settings, place, {dominant}) : null;
        const fade = elementFade || highlightFades(highlightSettings, theme);
        const fadeStyle = panelButtonFadeStyle(elementFade);
        syncButtonStateLayer(this._elementLayer, this._highlightBlur, surface,
            `border-radius: ${radius}px;`, {fade, scale: this._highlightRenderScale});
        this._highlightBlur?.setTargetOverride(this._hover,
            place === OPEN_PLACE ? elementBlur(this._settings, OPEN_PLACE) : null);
        // The shadow and glow take the shape of the layer that draws the
        // state, and show also while it is faded out.
        const effects = place && !windowsXpTheme ? elementEffects(this._settings, place) : NO_EFFECTS;
        const effectLayer = surface?.custom ? this._elementLayer : this._hover;
        syncStyleEffects(this._highlightHost, effects, effectLayer);
        syncContentShadows(this._icon, effects);

        const showLegacy = !surface?.custom;
        const borderOverride = surface?.border ? 'border-color: transparent;' : '';
        const hoverEnabled = this._settings.get_boolean(
            APP_HIGHLIGHT_SETTINGS.hoverEnabled
        );
        const highlightLook = customHighlightLook(highlightSettings, {
            hovered,
            focused: false,
            pressed,
            theme,
            panelButton: true,
            open,
            renderScale: this._highlightRenderScale,
            // Read only where a source is Icon Dominant.
            dominant,
        });
        setHighlightLayerStyle(
            this._hover,
            `border-radius: ${radius}px; border-width: ${this._highlightRenderScale}px;` +
            highlightCss(this._hover, highlightLook) + borderOverride + fadeStyle,
            highlightLook.opaque
        );
        const active = showLegacy && hoverEnabled && (hovered || pressed);
        const idleHighlightOpacity = !elementFade && !hovered && !pressed ? 255 : 0;
        setHighlightLayerOpacity(this._hover, active ? 255 : idleHighlightOpacity, fade);
        // The surface effect of the state shows below its look, on the
        // layer that draws it; the hover look of the theme only while the
        // hover highlight is on. The open button without a full Open style
        // draws that of Hover. The Windows XP theme draws none.
        const effectPlace = place?.startsWith('startButtonOpen') ? 'highlightHover' : place;
        const effect = windowsXpTheme || !effectPlace ? null : stateSurfaceEffect(this._settings, effectPlace);
        const legacyShown = hoverEnabled || !(hovered || pressed);
        syncStateEffect(this._hover, showLegacy && legacyShown ? effect : null, {fade, overFill: true});
        syncStateEffect(this._elementLayer, showLegacy ? null : effect, {
            fade,
            blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
            overFill: true,
        });
    }

    // The place of the state the Start button shows. The two closed
    // highlights already use the Start button scope, so their shadows come
    // from the application icon highlights, which have the same style.
    _elementPlace(hovered, enabled) {
        const open = this.actor.checked || this._menuController?.contextMenu?.isOpen;
        const openHovered = this._pointerTracker?.watchOpenHover(this.actor, enabled && open);
        const pressed = this.actor.pressed || this._pointerTracker?.isPressed(this.actor);
        if (this._drawsOpenState())
            return pressed ? 'highlightPressed' : OPEN_PLACE;
        if (open)
            return `startButtonOpen${pointerState(pressed, enabled ? openHovered : hovered)}`;
        return pressed ? 'highlightPressed' : hovered ? 'highlightHover' : 'startButtonRest';
    }

    _currentGIcon() {
        return startButtonGIcon(this._settings, this._extensionDir);
    }

    _syncVisibility() {
        this.actor.visible = startButtonVisible(this._settings);
        this.panelActor.visible = this.actor.visible;
        this._syncSeparator(false);
    }

    _syncSeparator(animate) {
        const vertical = panelIsVertical(this._settings);
        const orientationChanged = this._separatorVertical !== vertical;
        this._separatorVertical = vertical;
        this.panelActor.orientation = vertical
            ? Clutter.Orientation.VERTICAL
            : Clutter.Orientation.HORIZONTAL;
        this.panelActor.x_align = vertical
            ? Clutter.ActorAlign.FILL
            : Clutter.ActorAlign.CENTER;
        this.panelActor.x_expand = vertical;
        this.panelActor.y_align = vertical
            ? Clutter.ActorAlign.CENTER
            : Clutter.ActorAlign.FILL;
        this.panelActor.y_expand = !vertical;
        syncSeparatorGeometry(
            this._separator,
            this._separatorLine,
            vertical,
            this._iconSize,
            this._parityOffset
        );
        if (orientationChanged)
            resetSeparatorToTarget(this._separator, vertical);
        this.panelActor.set_child_at_index(
            this._separator,
            this._separatorFollowsButton() ? 1 : 0
        );

        const visible = this.actor.visible &&
            !this._settings.get_boolean('windows-xp-theme-enabled') &&
            this._settings.get_boolean('show-start-button-separator');
        syncSeparatorVisibility(this._separator, vertical, visible, animate);
    }

    _separatorFollowsButton() {
        const startPosition = panelStartButtonPosition(this._settings);
        const appPosition = panelApplicationAlignment(this._settings);
        if (startPosition !== appPosition) {
            const positions = ['left', 'center', 'right'];
            return positions.indexOf(startPosition) <
                positions.indexOf(appPosition);
        }

        const order = normalizePanelItemOrder(
            this._settings.get_strv('panel-item-order')
        );
        return order.indexOf('start-button') <
            order.indexOf('applications');
    }

    _accessibleName() {
        return this._settings.get_boolean('windows-start-menu-enabled') ? _('Start') : _('Applications');
    }
}
