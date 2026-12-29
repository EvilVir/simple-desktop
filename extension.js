// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {cachedPanelApplicationSettings} from './src/shared/defaultPanelWindowSettings.js';
import {panelApplicationsEnabled} from './src/shared/panelApplicationVisibility.js';
import {taskbarPanelHeight} from './src/shared/panelSizing.js';
import {createRoutedSettings, migrateRoutedSettings} from './src/shared/routedSettings.js';
import {clearSettingsCache} from './src/shared/settingsUtils.js';
import {SettingsRegistry, adoptSettings, releaseSettings} from './src/shared/settingsRegistry.js';
import {ThemeTextOpacity} from './src/shared/themeTextOpacity.js';
import {LabelTextAlign} from './src/shared/labelTextAlign.js';

import {ExtensionConflictController} from './src/integration/extensionConflictController.js';
import {FolderMenuController} from './src/panel/folderMenuController.js';
import {TrayOverflowController} from './src/overflow/trayOverflowController.js';
import {FavoritesIntegration} from './src/integration/favoritesIntegration.js';
import {GridAltTabController} from './src/windowSwitching/gridAltTabController.js';
import {HotEdgeController} from './src/integration/hotEdgeController.js';
import {
    restoreInputSourceShortcut,
    restoreOverlayKey,
} from './src/startMenu/startMenuKeybindings.js';
import {PrimaryPanelController} from './src/panel/primaryPanelController.js';
import {SecondaryPanelManager} from './src/secondaryPanel/secondaryPanelManager.js';
import {DockPanelManager} from './src/dock/dockPanelManager.js';
import {NotificationBannerController} from './src/integration/notificationBannerController.js';
import {WindowEdgeController} from './src/integration/windowEdgeController.js';
import {NotificationFocusController} from './src/integration/notificationFocusController.js';
import {WindowAttentionController} from './src/integration/windowAttentionController.js';
import {QuickSettingsIntegrations} from './src/integration/quickSettingsIntegrations.js';
import {MenuPopupStyler} from './src/panel/menuPopupStyler.js';
import {PanelTextStylesheet} from './src/panel/panelTextStylesheet.js';
import {ShellMenuItemStylesheet} from './src/panel/shellMenuItemStylesheet.js';
import {POPUP_STYLE_SCOPES} from './src/shared/popupStyleSettings.js';
import {shellMenusUseLightTheme} from './src/themeUtils.js';
import {
    ShowDesktopButtonController,
} from './src/panel/showDesktopButtonController.js';
import {ShowDesktopState} from './src/taskbar/showDesktopState.js';
import {
    SwitcherKeybindingRouter,
} from './src/windowSwitching/switcherKeybindingRouter.js';
import {
    ApplicationKeybindingRouter,
} from './src/windowSwitching/applicationKeybindingRouter.js';
import {panelIconSizeIsAdaptive, panelTaskbarIconSize} from './src/panel/panelIconSizer.js';
import {PanelTaskbarCore} from './src/panel/panelTaskbarCore.js';
import {dynamicTaskbarEnabled, startButtonInPanel} from './src/shared/panelModeSettings.js';
import {ShowDesktopPeekController} from './src/taskbar/showDesktopPeekController.js';
import {
    TaskbarOverlayModel,
} from './src/taskbar/taskbarOverlayModel.js';
import {
    WindowMinimizeEffectController,
} from './src/taskbar/windowMinimizeEffectController.js';
import {OverviewIntegration} from './src/integration/overviewIntegration.js';
import {AppGridLayout} from './src/integration/appGridLayout.js';
import {AppGridPinnedApps} from './src/integration/appGridPinnedApps.js';
import {AppGridEmptyClick} from './src/integration/appGridEmptyClick.js';
import {AppGridHorizontalScroll} from './src/integration/appGridHorizontalScroll.js';
import {hidePanelBlur, resetPanelBlur} from './src/integration/blurMyShellRuntime.js';
import {
    clearInterruptedProfileTransition,
    migrateSubtleScreenIndicators,
    synchronizePanelPosition,
} from './src/shared/panelModeProfiles.js';
import {PanelModeController} from './src/panel/panelModeController.js';
import {connectPanelSizingSignals} from './src/panel/panelSettingsSignals.js';
import {WindowsXpThemeController} from './src/panel/windowsXpThemeController.js';
import {Windows10ThemeController} from './src/panel/windows10ThemeController.js';
import {CLICK_ACTION} from './src/shared/interactionActions.js';
import {clearStyleEffects, watchContentShadowOutlines} from './src/shared/styleEffectPaint.js';
import {clearHighlightEffects} from './src/shared/highlightEffectPaint.js';
import {clearFragmentSnippets} from './src/shared/fragmentSnippets.js';
import {clearGradientPaint} from './src/shared/gradientPaint.js';
import {releaseIconMeasures} from './src/taskbar/iconNormalizer.js';
import {STYLE_APP_BUTTON_SAMPLE_KEY} from './src/shared/styles.js';
import {StyleSetCapture, endPreview} from './src/shared/styleSetState.js';
import {
    HIGHLIGHT_FADE_DURATION_KEY,
    setHighlightFadeDuration,
} from './src/shared/highlightFadeDuration.js';

export default class SimpleTaskbarExtension extends Extension {
    enable() {
        this._resource = Gio.Resource.load(`${this.path}/simple-taskbar.gresource`);
        Gio.resources_register(this._resource);
        this._rebuildId = 0;
        // First, so every settings object the extension makes is in it.
        this._settingsRegistry = new SettingsRegistry();
        this._settings = createRoutedSettings(adoptSettings(this.getSettings()),
            adoptSettings(this.getSettings(`${this.metadata['settings-schema']}.legacy`)));
        const syncFadeDuration = () =>
            setHighlightFadeDuration(this._settings.get_int(HIGHLIGHT_FADE_DURATION_KEY));
        syncFadeDuration();
        this._fadeDurationId = this._settings.connect(`changed::${HIGHLIGHT_FADE_DURATION_KEY}`,
            syncFadeDuration);
        this._build();
    }

    disable() {
        if (this._rebuildId) {
            GLib.Source.remove(this._rebuildId);
            this._rebuildId = 0;
        }
        this._teardown();
        this._settings.disconnect(this._fadeDurationId);
        this._fadeDurationId = 0;
        this._settings.reset(STYLE_APP_BUTTON_SAMPLE_KEY);
        // A rebuild keeps the snippets, so the shaders are not compiled again
        // while the extension stays enabled, and the measured icons, so the
        // rebuilt icons do not draw small first.
        clearFragmentSnippets();
        releaseIconMeasures();
        this._settings.destroy();
        this._settings = null;
        // Last, once nothing uses the settings any more.
        clearSettingsCache();
        this._settingsRegistry = null;
        Gio.resources_unregister(this._resource);
        this._resource = null;
    }

    _build() {
        this._appSystem = Shell.AppSystem.get_default();
        this._tracker = Shell.WindowTracker.get_default();
        this._favorites = AppFavorites.getAppFavorites();
        watchContentShadowOutlines(this._settings);
        // A preview the preferences left behind when they were killed.
        if (this._findPrefsWindow()?.title !== this.metadata.name) {
            const styleSettings = adoptSettings(this.getSettings());
            endPreview(styleSettings);
            styleSettings.reset(STYLE_APP_BUTTON_SAMPLE_KEY);
            releaseSettings(styleSettings);
        }
        // The routed settings: a set carries the Dock and default panel
        // settings of the child schemas too, and applySet resets each one
        // the set left out.
        this._styleSetCapture = new StyleSetCapture(this._settings);
        this._runStartupMigrations();
        this._enableWindowIntegrations();
        this._createPrimaryTaskbarCore();

        this._enablePrimaryPanel();
        this._enableAdditionalPanelsAndSwitching();
        this._finishEnabling();
    }

    _runStartupMigrations() {
        restoreOverlayKey(this._settings);
        restoreInputSourceShortcut(this._settings);
        clearInterruptedProfileTransition(this._settings);
        migrateSubtleScreenIndicators(this._settings);
    }

    _enableWindowIntegrations() {
        this._switcherKeybindings = new SwitcherKeybindingRouter();
        this._extensionConflictController =
            new ExtensionConflictController(this._settings);
        this._extensionConflictController.enable();
        this._overlayModel = new TaskbarOverlayModel();
        this._windowAttentionController = new WindowAttentionController(
            this._settings,
            this.metadata.name
        );
        this._windowAttentionController.enable();
        this._favoritesIntegration = new FavoritesIntegration(this._settings);
        this._favoritesIntegration.enable();
        this._notificationBannerController =
            new NotificationBannerController(this._settings);
        this._notificationBannerController.enable();
        this._windowEdgeController = new WindowEdgeController(this._settings);
        this._windowEdgeController.enable();
        this._notificationFocusController = new NotificationFocusController(this._settings);
        this._notificationFocusController.enable();
        this._windowsXpThemeController = new WindowsXpThemeController(this._settings, this.dir);
        this._panelModeController = new PanelModeController(this._settings, this._windowsXpThemeController, {
            onDefaultPanelChanged: () => this._queueRebuild(),
            onWindowsXpModeChanged: () => {
                this._core.iconSizer.reset();
                this._core.overflowController.clearOverflow();
                this._primaryPanelController.syncVerticalItems();
                this._primaryPanelController.refreshPanelItemSizes();
                this._primaryPanelController.updateTaskbarWidth();
            },
        });
        this._panelModeController.applyInitialSettings();
    }

    _createPrimaryTaskbarCore() {
        this._applicationSettings = cachedPanelApplicationSettings(this._settings);
        const maximumIconSize = this._applicationSettings.get_int('icon-size');
        const iconSize = panelTaskbarIconSize(this._applicationSettings, maximumIconSize);
        this._panelHeight = taskbarPanelHeight(this._settings, iconSize);
        this._overviewIntegration = new OverviewIntegration(
            this._panelHeight,
            this._settings,
            {
                panelHiddenForOverview: monitorIndex =>
                    monitorIndex === Main.layoutManager.primaryIndex
                        ? this._primaryPanelController?.autoHideHiddenForOverview ?? false
                        : this._secondaryPanelManager?.autoHideHiddenForOverviewAt(monitorIndex) ?? false,
                dockHiddenForOverview: monitorIndex =>
                    this._dockPanelManager?.autoHideHiddenForOverviewAt(monitorIndex) ?? false,
            }
        );
        this._appGridLayout = new AppGridLayout(this._settings);
        this._appGridPinnedApps = new AppGridPinnedApps(this._settings);
        this._appGridEmptyClick = new AppGridEmptyClick(this._settings);
        this._appGridHorizontalScroll = new AppGridHorizontalScroll(this._settings);
        this._showDesktopState = new ShowDesktopState();
        this._core = new PanelTaskbarCore({
            settings: this._applicationSettings,
            appSystem: this._appSystem,
            tracker: this._tracker,
            favorites: this._favorites,
            overlayModel: this._overlayModel,
            attentionModel: this._windowAttentionController,
            spreadAppWindows: app => this._overviewIntegration.showAppWindows(app),
            showDesktopState: this._showDesktopState,
            openPreferences: () => this.openPreferences(),
            getMonitor: () => Main.layoutManager.primaryMonitor,
            getPositionActor: () => Main.layoutManager.panelBox,
            boxes: [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox],
            getPanelEdgeGap: () => this._primaryPanelController.getPanelEdgeGap(),
            panelHeight: this._panelHeight,
            iconSize,
            maximumIconSize,
            getConfiguredIconSize: () => this._applicationSettings.get_int('icon-size'),
            isAdaptive: () => panelIconSizeIsAdaptive(this._settings, this._core.taskbarController),
            syncVerticalItems: () => this._primaryPanelController.syncVerticalItems(),
            syncPanelHeight: () => this._syncPanelHeight(),
            isPanelMenuOpen: () => this._folderMenuController.menuIsOpen ||
                this._trayOverflowController.menuIsOpen ||
                Main.panel.menuManager.activeMenu?.isOpen,
            isAutoHideHidden: () => this._primaryPanelController.autoHideHidden ||
                this._primaryPanelController.overviewSlidOut,
            onHoverAnimationReserveChanged: () => this._primaryPanelController.onHoverAnimationReserveChanged(),
            onHoverAnimationExtentsChanged: (before, after) =>
                this._primaryPanelController.onHoverAnimationExtentsChanged(before, after),
            onRedisplay: () => this._primaryPanelController.updateTaskbarWidth(),
            onStartMenuOpenChanged: open => {
                this._primaryPanelController.setStartMenuOpen(open);
                if (open)
                    this._trayOverflowController.close();
            },
            taskbarOptions: {
                getHoverAnimationEdgeActor: () =>
                    dynamicTaskbarEnabled(this._settings) ? this._showDesktopButton : null,
                onShowDesktopClicked: () => this._core.windowController.toggleDesktop(),
                onShowDesktopModeChanged: () => this._primaryPanelController.applyLayout(),
                isSecondary: false,
            },
            startButtonOptions: {
                keybindingSettings: this._settings,
                toggleFromShortcut: () => this._toggleStartMenuAtPointer(),
                toggleSpotlightFromShortcut: () => this._toggleSpotlight(),
                toggleOverviewFromShortcut: () => this._toggleOverview(),
                switcherKeybindings: this._switcherKeybindings,
            },
        });
        this._applicationKeybindings = new ApplicationKeybindingRouter(
            this._settings,
            app => this._core.windowController.activateApp(app)
        );
        this._applicationKeybindings.enable();
        this._windowMinimizeEffectController =
            new WindowMinimizeEffectController(this._settings);
    }

    _enablePrimaryPanel() {
        this._createShowDesktopButton();
        this._folderMenuController = new FolderMenuController(this._settings);
        this._folderMenuController.enable();
        this._themeTextOpacity = new ThemeTextOpacity(this._settings);
        this._labelTextAlign = new LabelTextAlign(this._settings);
        this._panelTextStylesheet = new PanelTextStylesheet(this._settings);
        this._shellMenuItemStylesheet = new ShellMenuItemStylesheet(this._settings);
        this._trayOverflowController = new TrayOverflowController(
            this._settings
        );
        this._primaryPanelController = new PrimaryPanelController({
            settings: this._applicationSettings,
            panelHeight: this._panelHeight,
            core: this._core,
            showDesktopButton: this._showDesktopButton,
            setShowDesktopPanelCorner: corner =>
                this._showDesktopButtonController.setPanelCorner(corner),
            folderMenuButton: this._folderMenuController.actor,
            getTrayDrawer: () => this._trayOverflowController.drawerActor,
            onAppAlignmentChanged: () => this._applyTaskbarAppearance(),
            isTaskbarAdaptive: () =>
                panelApplicationsEnabled(this._settings) &&
                this._core.iconSizer.isShrunk,
            onPanelHeightChanged: height => this._overviewIntegration.setPanelHeight(height),
            queueOverviewRelayout: () =>
                this._overviewIntegration.queueRelayout(),
            isAutoHideBlocked: () => this._core.isInteractionBlocked(true),
        });
        this._core.createInteractionController({
            getQuickSettings: () => Main.panel.statusArea.quickSettings,
        });
        this._core.overflowController.enable();
        this._trayOverflowController.enable();
        this._core.interactionController.enable();
        this._core.startButtonController.enable();
        this._primaryPanelController.enable();
        this._primaryPanelController.applyLayout();
        this._core.taskbarController.setShowDesktopButton(
            this._showDesktopButton,
            button => this._showDesktopButtonController.replace(button)
        );
        this._quickSettingsIntegrations = new QuickSettingsIntegrations(
            this._settings,
            Main.panel.statusArea.quickSettings
        );
        this._quickSettingsIntegrations.enable();
        this._clockMenuStyler = this._createShellMenuStyler(
            Main.panel.statusArea.dateMenu.menu,
            POPUP_STYLE_SCOPES.clock
        );
        this._systemMenuStyler = this._createShellMenuStyler(
            Main.panel.statusArea.quickSettings.menu,
            POPUP_STYLE_SCOPES.system
        );
    }

    _enableAdditionalPanelsAndSwitching() {
        const panelManagerOptions = {
            settings: this._settings,
            appSystem: this._appSystem,
            tracker: this._tracker,
            favorites: this._favorites,
            overlayModel: this._overlayModel,
            attentionModel: this._windowAttentionController,
            spreadAppWindows: app =>
                this._overviewIntegration.showAppWindows(app),
            toggleDesktop: () => this._core.windowController.toggleDesktop(),
            showDesktopState: this._showDesktopState,
            trayOverflowController: this._trayOverflowController,
            openPreferences: () => this.openPreferences(),
        };
        this._secondaryPanelManager = new SecondaryPanelManager(panelManagerOptions);
        this._secondaryPanelManager.enable();
        this._dockPanelManager = new DockPanelManager(panelManagerOptions);
        this._dockPanelManager.enable();
        this._hotEdgeController = new HotEdgeController(this._settings, {
            isBlocked: () => this._hotEdgeIsBlocked(),
        });
        this._hotEdgeController.enable();
        this._gridAltTabController =
            new GridAltTabController(
                this._settings.mainSettings,
                this._switcherKeybindings,
                this._settings
            );
        this._gridAltTabController.enable();
    }

    _finishEnabling() {
        this._applyTaskbarAppearance();
        this._overviewIntegration.enable();
        this._panelModeController.enable();
        connectPanelSizingSignals({
            settings: this._settings,
            owner: this,
            core: this._core,
            correctSetting: key => this._panelModeController.correctSizingSetting(key),
            applyAppearance: () => {
                this._core.applyAppearance();
                this._primaryPanelController.syncVerticalItems();
            },
            applyPanelHeight: () => this._applyPanelHeight(),
            syncPanelHeight: () => this._syncPanelHeight(),
            updateWidth: () => this._primaryPanelController.updateTaskbarWidth(),
        });
        this._windowsXpThemeController.enable();
        this._windows10ThemeController = new Windows10ThemeController(
            this._settings
        );
        this._windows10ThemeController.enable();
        this._connectSignals();
        this._core.startButtonController.syncKeybindings();
        this._primaryPanelController.position();
        this._core.taskbarController.enable();
        this._windowMinimizeEffectController.enable();
        this._appGridLayout.enable();
        this._appGridPinnedApps.enable();
        this._appGridEmptyClick.enable();
        this._appGridHorizontalScroll.enable();
    }

    // A rebuild (a changed setting) tears down and builds again while the
    // extension stays enabled: the settings, their registry and the resource
    // stay, so everything made in _build disconnects its own handlers.
    _teardown({rebuilding = false} = {}) {
        this._styleSetCapture.destroy();
        this._styleSetCapture = null;
        if (this._closingPrefsWindow) {
            this._closingPrefsWindow.disconnectObject(this);
            this._closingPrefsWindow = null;
        }
        this._settings.disconnectObject(this);
        this._applicationSettings.disconnectObject(this);
        this._core.windowController.setShowDesktopPeek(null);
        this._showDesktopState.setPeek(null);
        this._showDesktopPeekController.destroy();
        this._showDesktopPeekController = null;
        this._appGridEmptyClick.destroy();
        this._appGridEmptyClick = null;
        this._appGridHorizontalScroll.destroy();
        this._appGridHorizontalScroll = null;
        this._appGridPinnedApps.destroy({rebuilding});
        this._appGridPinnedApps = null;
        this._appGridLayout.destroy({rebuilding});
        this._appGridLayout = null;
        this._core.taskbarController.disableHoverAnimations();
        this._windows10ThemeController.destroy();
        this._windows10ThemeController = null;
        this._panelModeController.destroy();
        this._panelModeController = null;
        this._windowsXpThemeController.destroy();
        this._windowsXpThemeController = null;

        this._gridAltTabController.destroy();
        this._gridAltTabController = null;
        this._hotEdgeController.destroy();
        this._hotEdgeController = null;
        this._extensionConflictController.destroy();
        this._extensionConflictController = null;
        this._notificationBannerController.destroy();
        this._notificationBannerController = null;
        this._windowEdgeController.destroy();
        this._windowEdgeController = null;
        this._notificationFocusController.destroy();
        this._notificationFocusController = null;
        this._secondaryPanelManager.destroy();
        this._secondaryPanelManager = null;
        this._dockPanelManager.destroy();
        this._dockPanelManager = null;
        this._clockMenuStyler.destroy();
        this._clockMenuStyler = null;
        this._systemMenuStyler.destroy();
        this._systemMenuStyler = null;
        this._quickSettingsIntegrations.destroy();
        this._quickSettingsIntegrations = null;
        this._core.destroyInteractionController();
        this._primaryPanelController.destroy();
        this._primaryPanelController = null;
        this._trayOverflowController.destroy();
        this._trayOverflowController = null;
        this._folderMenuController.destroy();
        this._themeTextOpacity.destroy();
        this._themeTextOpacity = null;
        this._labelTextAlign.destroy();
        this._labelTextAlign = null;
        this._panelTextStylesheet.destroy();
        this._panelTextStylesheet = null;
        this._shellMenuItemStylesheet.destroy();
        this._shellMenuItemStylesheet = null;
        this._folderMenuController = null;
        this._favoritesIntegration.destroy();
        this._favoritesIntegration = null;
        this._applicationKeybindings.destroy();
        this._applicationKeybindings = null;
        this._windowMinimizeEffectController.destroy();
        this._windowMinimizeEffectController = null;
        this._core.destroy();
        this._core = null;
        this._switcherKeybindings.destroy();
        this._switcherKeybindings = null;
        this._overlayModel.destroy();
        this._overlayModel = null;
        this._windowAttentionController.destroy();
        this._windowAttentionController = null;
        this._showDesktopButtonController.destroy();
        this._showDesktopButtonController = null;
        this._showDesktopState.destroy();
        this._showDesktopState = null;
        this._overviewIntegration.destroy();
        this._overviewIntegration = null;

        this._showDesktopButton = null;
        this._favorites = null;
        this._tracker = null;
        this._appSystem = null;
        this._applicationSettings.destroy();
        this._applicationSettings = null;
        clearStyleEffects();
        clearHighlightEffects();
        clearGradientPaint();
        this._panelHeight = null;
    }

    _queueRebuild() {
        if (this._rebuildId)
            return;

        this._rebuildId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._rebuildId = 0;
            this._teardown({rebuilding: true});
            migrateRoutedSettings(this._settings);
            this._build();
            resetPanelBlur();
            return GLib.SOURCE_REMOVE;
        });
    }

    _findPrefsWindow() {
        return global.get_window_actors()
            .map(windowActor => windowActor.meta_window)
            .find(window => window.wm_class === 'org.gnome.Shell.Extensions');
    }

    openPreferences() {
        const prefsWindow = this._findPrefsWindow();
        if (!prefsWindow) {
            super.openPreferences();
            return;
        }

        if (prefsWindow.title === this.metadata.name) {
            Main.activateWindow(prefsWindow);
            return;
        }

        this._closingPrefsWindow = prefsWindow;
        prefsWindow.connectObject('unmanaged', () => {
            prefsWindow.disconnectObject(this);
            this._closingPrefsWindow = null;
            super.openPreferences();
        }, this);
        prefsWindow.delete(global.get_current_time());
    }

    // The Shell owns the text colours of its menus, so their style follows the
    // light or dark Shell theme.
    _createShellMenuStyler(menu, scope) {
        const styler = new MenuPopupStyler({
            settings: this._settings,
            menu,
            scope,
            isLight: shellMenusUseLightTheme,
            getMonitorIndex: () => Main.layoutManager.findIndexForActor(menu.sourceActor),
        });
        styler.enable();
        return styler;
    }

    _createShowDesktopButton() {
        this._showDesktopPeekController = new ShowDesktopPeekController(this._settings, {
            getWindows: () => this._core.windowController.getShowDesktopWindows(),
            isDesktopShown: () => this._core.windowController.isDesktopShown(),
            isBlocked: () => this._core.isInteractionBlocked(false),
            hidePreviews: () => this._core.windowPreviews.hide(),
        });
        this._showDesktopPeekController.enable();
        this._core.windowController.setShowDesktopPeek(this._showDesktopPeekController);
        this._showDesktopState.setPeek(this._showDesktopPeekController);
        this._showDesktopButtonController =
            new ShowDesktopButtonController(
                this._settings,
                () => this._core.windowController.toggleDesktop(),
                button => {
                    this._showDesktopButton = button;
                    this._core.windowController.setShowDesktopButton(button);
                    this._primaryPanelController.setShowDesktopButton(button);
                },
                hovered => this._showDesktopState.setHovered(this, hovered)
            );
        this._showDesktopButtonController.enable();
        this._showDesktopButton = this._showDesktopButtonController.actor;
        this._core.windowController.setShowDesktopButton(this._showDesktopButton);
    }

    _connectSignals() {
        if (this._applicationSettings.isDefaultPanelWindows) {
            this._applicationSettings.connectObject(
                'changed::icon-size', () => this._core.iconSizer.reset(),
                'changed::icon-spacing', () => this._applyTaskbarAppearance(),
                'changed::icon-edge-padding', () => this._applyTaskbarAppearance(),
                this
            );
        }
        this._applicationSettings.connectObject(
            'changed::application-click-action',
            () => {
                if (this._applicationSettings.get_string('application-click-action') !==
                    CLICK_ACTION.TOGGLE_SPREAD) {
                    this._overviewIntegration.cancelAppSpread();
                }
            },
            this
        );
        this._settings.connectObject(
            'changed::taskbar-dynamic',
            () => this._queueRebuild(),
            'changed::default-panel-show-running-windows',
            () => this._queueRebuild(),
            this
        );
        this._settings.connectObject('changed::panel-position', () => {
            synchronizePanelPosition(this._settings);
            hidePanelBlur();
            this._primaryPanelController.position();
            this._queueRebuild();
        }, this);
    }

    _applyTaskbarAppearance() {
        if (this._settings.get_boolean('default-gnome-panel'))
            this._core.iconSizer.syncMaximum();
        this._core.applyAppearance();
        this._primaryPanelController.syncVerticalItems();
        this._syncPanelHeight();
        this._primaryPanelController.updateTaskbarWidth();
    }

    _applyPanelHeight() {
        this._panelHeight = taskbarPanelHeight(this._settings, this._core.iconSizer.iconSize);
        this._primaryPanelController.setPanelHeight(this._panelHeight);
    }

    _syncPanelHeight() {
        if (taskbarPanelHeight(this._settings, this._core.iconSizer.iconSize) !== this._panelHeight)
            this._applyPanelHeight();
    }

    _hotEdgeIsBlocked() {
        return this._core.isInteractionBlocked(false);
    }

    _closePanelMenus() {
        Main.panel.menuManager.activeMenu?.close();
        this._secondaryPanelManager.closePanelMenus();
        this._dockPanelManager.closePanelMenus();
    }

    _closeOtherStartMenus() {
        this._secondaryPanelManager.closeStartMenus();
        this._dockPanelManager.closeStartMenus();
    }

    _toggleSpotlight() {
        this._closePanelMenus();
        this._closeOtherStartMenus();
        this._core.startButtonController.toggleSpotlight();
    }

    _toggleOverview() {
        this._closePanelMenus();
        this._closeOtherStartMenus();
        this._core.startButtonController.toggleOverview();
    }

    _toggleStartMenuAtPointer() {
        this._closePanelMenus();

        const [x, y] = global.get_pointer();
        if (this._dockPanelManager.hasPanelAt(x, y) &&
            !startButtonInPanel(this._settings)) {
            this._core.startButtonController.closeMenus();
            this._secondaryPanelManager.closeStartMenus();
            this._dockPanelManager.toggleStartMenuAt(x, y);
            return;
        }
        // A secondary panel without a visible Start button uses the primary
        // Start menu, so it must take the primary path unchanged.
        if (this._secondaryPanelManager.startButtonVisibleAt(x, y)) {
            this._core.startButtonController.closeMenus();
            this._dockPanelManager.closeStartMenus();
            this._secondaryPanelManager.toggleStartMenuAt(x, y);
            return;
        }

        this._closeOtherStartMenus();
        this._core.startButtonController.toggleStartMenu();
    }

}
