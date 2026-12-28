// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {showScreenshotUI} from 'resource:///org/gnome/shell/ui/screenshot.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {hasOuterShadow, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {popupLength, START_MENU_GRID_SPACING} from '../shared/popupSpacing.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {
    panelArrowSide,
    setMenuArrowSide,
    syncMenuArrowSide,
} from '../panel/panelMenuPositioner.js';
import {panelGeometry} from '../panel/panelGeometry.js';
import {panelStartButtonPosition} from '../shared/panelModeSettings.js';
import {
    closePopupMenu,
    openPopupMenu,
} from '../popupMenuUtils.js';
import {StartMenuContextMenuController} from './startMenuContextMenuController.js';
import {StartMenuCategorySidebar} from './startMenuCategorySidebar.js';
import {StartMenuFooterController} from './startMenuFooterController.js';
import {StartMenuNavigationController} from './startMenuNavigationController.js';
import {StartMenuPinnedDragController} from './startMenuPinnedDragController.js';
import {StartMenuPinnedModel} from './startMenuPinnedModel.js';
import {StartMenuPinnedViewBuilder} from './startMenuPinnedView.js';
import {StartMenuPinnedViewController} from './startMenuPinnedViewController.js';
import {StartMenuListViewBuilder} from './startMenuListView.js';
import {
    StartMenuRunningIndicatorController,
} from './startMenuRunningIndicatorController.js';
import {
    animateStartMenuItemIn,
    animateStartMenuItemsIn,
    animateStartMenuItemOut,
    animateStartMenuContentView,
    animateStartMenuLaunch,
    resetStartMenuContentTransition,
} from './startMenuItemAnimations.js';
import {StartMenuPowerController} from './startMenuPowerController.js';
import {StartMenuSearchController} from './startMenuSearchController.js';
import {PASSIVE_SEARCH_CLASS, StartMenuSearchView} from './startMenuSearchView.js';
import {StartMenuTooltipController} from './startMenuTooltipController.js';
import {
    panelUsesLightTheme,
    shellMenusUseLightTheme,
} from '../themeUtils.js';
import {panelTransparencyOpacity} from '../panel/dynamicTransparency.js';
import {MenuPopupBlur, popupSurfaceStyle} from '../panel/menuPopupStyler.js';
import {popupEffects, popupPadding, syncPopupSurfaceEffect} from '../panel/popupSurfaceStyle.js';
import {SURFACE_EFFECT_KEYS} from '../shared/surfaceEffectPlaces.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {connectElementStyles, elementEffects, elementSurface} from '../shared/elementStyle.js';
import {surfaceTextCss} from '../shared/surfaceStyle.js';
import {plainStyleCss} from '../shared/plainStyle.js';
import {SPOTLIGHT_RADIUS_KEY, styledRadius} from '../shared/cornerRadius.js';
import {paddingCss, SPOTLIGHT_PADDING_KEY, stylePaddingCss} from '../shared/stylePadding.js';
import {StartMenuItemStyles} from './startMenuItemStyles.js';
import {setStyleClass} from '../shared/styleUtils.js';
import {
    blurMyShellHasKey,
    getBlurMyShellChildSettings,
    getBlurMyShellSettings,
} from '../shared/blurMyShellUtils.js';
import {
    blurMyShellStylesPopups,
    blurMyShellFollowsPopupRadius,
    getPanelBlur,
    getPopupBlur,
} from '../integration/blurMyShellRuntime.js';
import {
    getAllApps,
    groupAppsByCategory,
} from './startMenuAppModel.js';

const GRID_COLUMNS = 6;
const APP_TILE_WIDTH = 88;
// Keep room for the scroll view, content padding and menu border.
const START_GRID_CHROME = 64;
const MENU_MIN_HEIGHT = 420;
const MENU_BASE_HEIGHT = 610;
const MENU_MAX_HEIGHT = 810;
const MENU_MONITOR_MARGIN = 96;
const SPOTLIGHT_WIDTH = 680;
const SPOTLIGHT_HEIGHT = 480;
const SPOTLIGHT_TOP_RATIO = 0.22;
const SPOTLIGHT_CLASS = 'simple-taskbar-spotlight';
const SPOTLIGHT_IDLE_CLASS = 'simple-taskbar-spotlight-idle';
const BLUR_MY_SHELL_SURFACE_CLASSES = ['bms-popup-blur-target', 'bms-redraw-blur-instant'];
const BLURRED_CLASS =
    'simple-taskbar-windows-start-blurred';

class SourcePressGuard {
    constructor() {
        this._pressedWhileOpen = false;
        this._resetId = 0;
    }

    mark() {
        this._pressedWhileOpen = true;
        if (this._resetId)
            GLib.Source.remove(this._resetId);
        this._resetId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._resetId = 0;
                this._pressedWhileOpen = false;
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    consume() {
        const pressedWhileOpen = this._pressedWhileOpen;
        this._pressedWhileOpen = false;
        return pressedWhileOpen;
    }

    clear() {
        this._pressedWhileOpen = false;
    }

    destroy() {
        if (this._resetId) {
            GLib.Source.remove(this._resetId);
            this._resetId = 0;
        }
        this._pressedWhileOpen = false;
    }
}

export class StartMenuController {
    constructor(sourceActor, settings, params = {}) {
        this._sourceActor = sourceActor;
        this._getPanelEdgeGap = params.getPanelEdgeGap;
        this._getMonitor = params.getMonitor;
        this._getPanelHeight = params.getPanelHeight;
        this._settings = settings;
        this._spotlight = Boolean(params.spotlight);
        this._spotlightAnchor = null;
        this._onOpenStateChanged = params.onOpenStateChanged;
        this._onSourceContextMenu = params.onSourceContextMenu;
        this._powerGIcon = params.powerGIcon;
        this._settingsGIcon = params.settingsGIcon;
        this._appSystem = Shell.AppSystem.get_default();
        this._favorites = AppFavorites.getAppFavorites();
        this._createServices(settings, params);
        this._view = 'pinned';
        this._firstVisibleApp = null;
        this._sourcePress = new SourcePressGuard();
        this._blurMyShellPopupSettings = getBlurMyShellChildSettings(
            getBlurMyShellSettings(),
            'popup'
        );
        this._prepareIdleId = 0;
        this._transparencySyncId = 0;
        this._menuOpenStateId = 0;
        this._appliedTheme = null;
        this._activeFolderId = null;
        this._menuWidth = 0;
        this._menuHeight = 0;
        this._createMenu(sourceActor, settings, params);
        this._createViewBuilders(settings);
        this._searchView = new StartMenuSearchView({
            root: this._root,
            getContent: () => this._content,
            navigationController: this._navigationController,
            listViewBuilder: this._listViewBuilder,
            clearContent: () => this._clearContent(),
            showEmptyMessage: () => this._showEmptyMessage(),
            onQueryChanged: query => this._onSearchQueryChanged(query),
            onActivate: () => this._activateSearchSelection(),
            itemStyles: this._itemStyles,
        });
        this._itemStyles.addSearch(this._searchView.entry);
        this._root.connect('key-press-event', (_actor, event) =>
            this._searchView.typeIntoSearch(event));
        this._createHeader();

        this._createContentArea();
        this._createFooter(settings);
        if (this._spotlight)
            this._applySpotlightLayout();
        this._showDefaultView();
        this._updateSize();
        this.syncTheme(true);
        this._prepareHiddenMenu();

        this._connectMenuSignals();
        if (!this._spotlight) {
            for (const key of Object.values(START_MENU_GRID_SPACING))
                settings.connectObject(`changed::${key}`, () => this._queuePrepare(), this);
        }
        if (this._spotlight) {
            connectElementStyles(settings, ['spotlightPopup'], () => this.queueTransparencySync(), this);
            settings.connectObject(`changed::${SPOTLIGHT_RADIUS_KEY}`, () => this.queueTransparencySync(),
                `changed::${SPOTLIGHT_PADDING_KEY}`, () => this.queueTransparencySync(),
                `changed::${SURFACE_EFFECT_KEYS.spotlightPopup}`, () => this.queueTransparencySync(), this);
        }
    }

    _createServices(settings, params) {
        this._itemStyles = new StartMenuItemStyles(settings, this._spotlight, reach => this._syncShadowRoom(reach));
        this._pinnedModel = new StartMenuPinnedModel(settings);
        this._runningIndicatorController =
            new StartMenuRunningIndicatorController(
                settings,
                params.getInterestingWindows,
                () => this._usesLightTheme()
            );
        const defaultFolderName = _('Folder');
        this._searchController = new StartMenuSearchController();
        this._tooltipController = new StartMenuTooltipController({
            settings,
            usesLightTheme: () => this._usesLightTheme(),
        });
        this._contextMenuController = new StartMenuContextMenuController(
            settings,
            {
                applyTheme: actor => this._applyThemeClass(actor),
                closeApp: params.closeApp,
                closeMenu: () => this.close(),
                getInterestingWindows: params.getInterestingWindows,
                hideTooltip: instant =>
                    this._tooltipController.hide(instant),
                pinnedModel: this._pinnedModel,
                defaultFolderName,
                removeFolderLabel: _('Remove folder'),
                openFolderAppsLabel: _('Open All'),
                openFolderApps: folderId => this._openFolderApps(folderId, null),
                refreshAfterPinChange: change =>
                    this._animatePinnedMutation(change),
            }
        );
        this._powerController = new StartMenuPowerController(settings, {
            closeMenu: () => this.close(),
            applyTheme: actor => this._applyThemeClass(actor),
        });
        this._pinnedDragController = new StartMenuPinnedDragController(
            this._pinnedModel,
            {
                tileWidth: APP_TILE_WIDTH,
                closeContextMenu: () => this._contextMenuController.close(),
                defaultFolderName,
                onChanged: change => {
                    if (change)
                        this._animatePinnedMutation(change);
                    else
                        this._queueRefresh();
                },
                onMoveOut: change => {
                    if (!change.folderCollapsed) {
                        this._view = 'pinned';
                        this._activeFolderId = null;
                    }
                    this._animatePinnedMutation(change);
                },
            }
        );
    }

    _createMenu(sourceActor, settings, params) {
        this._menu = new PopupMenu.PopupMenu(
            sourceActor,
            0.5,
            panelArrowSide(settings)
        );
        this._menu.actor.add_style_class_name('simple-taskbar-windows-start-menu');
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._syncLookClasses();
        // PopupMenu.destroy() detaches from its current sourceActor, which
        // _setPositionSource() may have pointed at the dummy cursor or the
        // spotlight anchor. Point it back at the actor its key controller and
        // signals were attached to, also when the shell destroys uiGroup at exit.
        // Idles still queued then would run on the disposed menu in the
        // shutdown main loop.
        Main.uiGroup.connectObject('destroy', () => {
            this._removeIdleSources();
            this._menu.sourceActor = this._sourceActor;
        }, this);

        this._menuManager = params.menuManager ??
            new PopupMenu.PopupMenuManager(sourceActor);
        this._menuManager.addMenu(this._menu);
        this._popupBlur = new MenuPopupBlur({
            menu: this._menu,
            getMonitorIndex: () =>
                this._getMonitor()?.index ?? Main.layoutManager.primaryIndex,
        });
        this._popupBlur.enable();
        this._popupBlurParams = null;
        // PopupMenuManager closes this menu before a source-button press is
        // dispatched to the button. Run the context-menu handoff after the
        // manager's captured-event handler so the same right click can open
        // the Start settings menu.
        this._menu.actor.connect('captured-event', (_actor, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS ||
                event.get_button() !== Clutter.BUTTON_SECONDARY)
                return Clutter.EVENT_PROPAGATE;

            const target = global.stage.get_event_actor(event);
            if (!target || (target !== this._sourceActor &&
                !this._sourceActor.contains(target)))
                return Clutter.EVENT_PROPAGATE;

            this.close();
            this._onSourceContextMenu();
            return Clutter.EVENT_STOP;
        });

        const section = new PopupMenu.PopupMenuSection();
        this._menu.addMenuItem(section);

        this._root = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start',
            reactive: true,
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
        });
        section.actor.add_child(this._root);
    }

    _createViewBuilders(settings) {
        this._navigationController = new StartMenuNavigationController({
            getActors: () => ({
                allAppsButton: this._allAppsButton,
                backButton: this._backButton,
                categorySidebar: this._categorySidebarController.actor,
                content: this._content,
                root: this._root,
                scrollView: this._scrollView,
                searchEntry: this._searchView.entry,
                selectedSearchButton: this._searchView.selectedButton,
            }),
            getView: () => this._view,
            setSearchFocusVisible: visible =>
                this._searchView.setFocusVisible(visible),
        });
        this._pinnedViewBuilder = new StartMenuPinnedViewBuilder(settings, {
            itemStyles: this._itemStyles,
            columns: GRID_COLUMNS,
            tileWidth: APP_TILE_WIDTH,
            getGridWidth: () => this._startMenuWidth(this._getMonitor()) - START_GRID_CHROME,
            navigationController: this._navigationController,
            tooltipController: this._tooltipController,
            contextMenuController: this._contextMenuController,
            pinnedDragController: this._pinnedDragController,
            createRunningIndicator: (app, icon) =>
                this._runningIndicatorController.createIconStack(app, icon),
            launchApp: (app, actor) => this._launchApp(app, actor),
            showFolder: folderId => this._showPinnedFolder(folderId, true),
            openFolderApps: (folderId, actor) => this._openFolderApps(folderId, actor),
            syncButtonClasses: actor => this._syncShellButtonClasses(actor),
        });
        this._listViewBuilder = new StartMenuListViewBuilder({
            itemStyles: this._itemStyles,
            spotlight: this._spotlight,
            navigationController: this._navigationController,
            tooltipController: this._tooltipController,
            contextMenuController: this._contextMenuController,
            pinnedDragController: this._pinnedDragController,
            runningIndicatorController: this._runningIndicatorController,
            launchApp: (app, actor) => this._launchApp(app, actor),
            activateSearchResult: (result, actor) =>
                this._activateSearchResult(result, actor),
            syncButtonClasses: actor => this._syncShellButtonClasses(actor),
            closeMenu: () => this.close(),
        });

        this._pinnedViewController = new StartMenuPinnedViewController({
            settings,
            appSystem: this._appSystem,
            favorites: this._favorites,
            pinnedModel: this._pinnedModel,
            pinnedViewBuilder: this._pinnedViewBuilder,
            listViewBuilder: this._listViewBuilder,
            itemStyles: this._itemStyles,
            onChanged: () => this._queuePrepare(),
        });
    }

    _createContentArea() {
        this._scrollView = new St.ScrollView({
            style_class: 'simple-taskbar-windows-start-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            overlay_scrollbars: true,
            x_expand: true,
            y_expand: true,
        });
        for (const child of this._scrollView.get_children()) {
            if (!(child instanceof St.ScrollBar))
                continue;
            child.add_style_class_name(
                'simple-taskbar-windows-start-scrollbar'
            );
        }
        this._content = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start-content',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        // The scrollable box clips to its content area. A separate child
        // can reserve room for effects while staying inside that clip.
        this._scrollContent = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this._scrollContent.add_child(this._content);
        this._scrollView.add_child(this._scrollContent);
        this._body = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start-body',
            x_expand: true,
            y_expand: true,
        });
        this._categorySidebarController = new StartMenuCategorySidebar({
            itemStyles: this._itemStyles,
            body: this._body,
            scrollView: this._scrollView,
            navigationController: this._navigationController,
            syncButtonClasses: actor => this._syncShellButtonClasses(actor),
            displayAppList: (apps, categorized) =>
                this._displayAppList(apps, categorized),
        });
        this._body.add_child(this._scrollView);
        this._root.add_child(this._body);
    }

    _createFooter(settings) {
        this._footerController = new StartMenuFooterController({
            itemStyles: this._itemStyles,
            appSystem: this._appSystem,
            powerController: this._powerController,
            powerGIcon: this._powerGIcon,
            settings,
            settingsGIcon: this._settingsGIcon,
            closeMenu: () => this.close(),
            enableNavigation: actor =>
                this._navigationController.enable(actor),
            syncButtonClasses: actor =>
                this._syncShellButtonClasses(actor),
            onLocationsChanged: () => this._updateSize(),
        });
        this._root.add_child(this._footerController.actor);
    }

    _connectMenuSignals() {
        this._refreshIdleId = 0;
        this._installedChangedId = this._appSystem.connect(
            'installed-changed',
            () => this._queueRefresh()
        );

        this._menuOpenStateId = this._menu.connect(
            'open-state-changed',
            (_menu, open) => {
                if (open) {
                    this._updateSize();
                    this._popupBlur.sync(this._popupBlurParams);
                } else {
                    this._searchController.cancel();
                    this._tooltipController.hide(true);
                    this._contextMenuController.close();
                    this._powerController.close();
                }
                this._onOpenStateChanged(open);
            }
        );

        this._stageCapturedEventId = global.stage.connect(
            'captured-event',
            (_actor, event) => {
                if (!this._menu.isOpen)
                    return Clutter.EVENT_PROPAGATE;

                const eventType = event.type();
                const isButtonPress =
                    eventType === Clutter.EventType.BUTTON_PRESS;
                const isTouchBegin =
                    eventType === Clutter.EventType.TOUCH_BEGIN;
                if (!isButtonPress && !isTouchBegin)
                    return Clutter.EVENT_PROPAGATE;

                const target = global.stage.get_event_actor(event);
                const insideSource = target &&
                    (target === this._sourceActor ||
                        this._sourceActor.contains(target));
                if (insideSource)
                    this._sourcePress.mark();
                return Clutter.EVENT_PROPAGATE;
            }
        );
    }

    get isOpen() {
        return this._menu.isOpen;
    }

    toggle() {
        if (this._sourcePress.consume()) {
            this.close();
            return;
        }

        if (this.isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        this._sourcePress.clear();
        this._searchView.setText('');
        this._searchView.entry.add_style_class_name(PASSIVE_SEARCH_CLASS);
        this._showDefaultView();
        this._scrollView.vadjustment.value = 0;
        this._updateSize();
        this._syncArrowSide();
        this._syncPositionSource();
        openPopupMenu(this._menu);
        const keyboardBox = Main.layoutManager.keyboardBox;
        const keyboardBoxParent = keyboardBox.get_parent();
        const stackingSibling = keyboardBoxParent === Main.uiGroup
            ? keyboardBox
            : keyboardBoxParent;
        Main.uiGroup.set_child_below_sibling(this._menu.actor, stackingSibling);
        this._syncPositionSource();
        if (this.isOpen) {
            this._searchView.entry.grab_key_focus();
            this._searchView.setFocusVisible(this._spotlight);
        }
    }

    close(animate = true) {
        this._sourcePress.clear();
        this._contextMenuController.close();
        this._powerController.close();
        closePopupMenu(this._menu, animate);
    }

    refresh() {
        if (!this.isOpen)
            return;

        const query = this._searchView.entry.get_text().trim();
        if (query)
            this._showSearchResults(query);
        else if (this._view === 'spotlight')
            this._showSpotlightIdle();
        else if (this._view === 'all')
            this._showAllApps(true);
        else if (this._view === 'folder' && this._activeFolderId)
            this._showPinnedFolder(this._activeFolderId);
        else
            this._showPinnedApps();
    }

    _queueRefresh() {
        if (this._refreshIdleId)
            return;

        this._refreshIdleId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._refreshIdleId = 0;
                this.refresh();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    refreshDefaultView() {
        this._searchView.setText('');
        this._searchView.setFocusVisible(false);
        this._showDefaultView();
        this._scrollView.vadjustment.value = 0;
        this._updateSize();
        if (this.isOpen) {
            this._searchView.entry.grab_key_focus();
            this._searchView.entry.clutter_text.set_cursor_visible(false);
        } else {
            this._queuePrepare();
        }
    }

    _applySpotlightLayout() {
        this._spotlightAnchor = new St.Widget({width: 0, height: 0, opacity: 0});
        Main.uiGroup.add_child(this._spotlightAnchor);
        this._menu.actor.add_style_class_name(SPOTLIGHT_CLASS);
        this._header.hide();
        this._footerController.actor.hide();
        this._body.hide();
        this._searchView.entry.hint_text = _('Search');
    }

    _syncArrowSide() {
        if (this._spotlight)
            setMenuArrowSide(this._menu, St.Side.TOP);
        else
            syncMenuArrowSide(this._menu, this._settings);
    }

    // The Windows XP look and the modern one have their own stylesheet rules.
    _syncLookClasses() {
        this._windowsXp = this._settings.get_boolean('windows-xp-theme-enabled');
        setStyleClass(this._menu.actor, 'simple-taskbar-start-xp', this._windowsXp);
        setStyleClass(this._menu.actor, 'simple-taskbar-start-modern', !this._windowsXp);
        if (this._spotlight) {
            for (const styleClass of BLUR_MY_SHELL_SURFACE_CLASSES)
                setStyleClass(this._menu.box, styleClass, !this._windowsXp);
        }
    }

    syncWindowsXpLook() {
        this._syncLookClasses();
        // It holds the scroll padding of the look before.
        this._shadowRoom = null;
        this.syncTheme(true);
    }

    syncTheme(force = false) {
        const theme = this._effectiveTheme();
        const changed = force || theme !== this._appliedTheme;
        if (changed) {
            this._applyThemeClass(this._menu.actor, theme);
            this._applyThemeClass(this._tooltipController.actor, theme);
            const searchTextStyle = theme === 'light'
                ? 'color: #18191b;'
                : theme === 'dark'
                    ? 'color: #f6f6f6;'
                    : null;
            this._itemStyles.setSearchBase(searchTextStyle);
            this._syncShellButtonClasses(this._root);
            this._appliedTheme = theme;
            this._queuePrepare();
        }
        this._contextMenuController.syncTheme();
        this._powerController.syncTheme();
        this._runningIndicatorController.syncTheme();
        this.syncTransparency();
    }

    queueTransparencySync() {
        if (this._transparencySyncId)
            return;

        this._transparencySyncId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._transparencySyncId = 0;
                this.syncTransparency();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    syncTransparency() {
        if (this._blurMyShellBlursPopup())
            this._menu.actor.add_style_class_name(BLURRED_CLASS);
        else
            this._menu.actor.remove_style_class_name(BLURRED_CLASS);
        const spotlight = this._spotlight
            ? elementSurface(this._settings, 'spotlightPopup')
            : null;
        const box = this._menu.box;
        const light = this._usesLightTheme();
        const thirdPartyBlur = this._blurMyShellOwnsTransparency();
        // The blur is dropped only while Blur My Shell blurs the popups, and
        // then Blur My Shell owns the background below anyway.
        const popupStyle = popupSurfaceStyle(this._settings, POPUP_STYLE_SCOPES.startMenu, light,
            spotlight || thirdPartyBlur ? null : box, {important: false});
        const text = spotlight?.text ?? popupStyle.text;
        this._itemStyles.setPopupText(text);
        this._popupTextCss = text ? surfaceTextCss({text}) : '';
        this._syncRootStyle();
        let style = popupStyle.style ?? '';
        if (spotlight) {
            const painted = syncSurfaceGradient(box, spotlight);
            // The popup keeps its shadow under a painted fill (fix list F16).
            style = plainStyleCss(spotlight, {painted, shadowed: painted && hasOuterShadow(box)});
        } else if (thirdPartyBlur) {
            // Blur My Shell owns the popup background. The style still supplies its border and text.
            syncSurfaceGradient(box, null);
            style = popupStyle.surface ? plainStyleCss({...popupStyle.surface, custom: false}) : this._popupTextCss;
        }
        const follows = this._spotlight && !this._windowsXp && thirdPartyBlur && blurMyShellFollowsPopupRadius();
        const corners = thirdPartyBlur && !follows ? this._blurMyShellCornerStyle() : null;
        // Blur My Shell blurs the corners it gives the box, so a style part
        // keeps them.
        const spotlightRadius = this._spotlight && (!thirdPartyBlur || follows)
            ? styledRadius(this._settings, SPOTLIGHT_RADIUS_KEY, -1)
            : -1;
        // The shadow and glow of the Spotlight part, or of the popup style.
        const effects = this._spotlight
            ? elementEffects(this._settings, 'spotlightPopup')
            : popupEffects(this._settings, POPUP_STYLE_SCOPES.startMenu);
        const spotlightShape = this._spotlight
            ? (spotlightRadius >= 0 ? `border-radius: ${spotlightRadius}px; ` : '') +
                stylePaddingCss(this._settings, SPOTLIGHT_PADDING_KEY) + textShadowCss(effects.textShadow)
            : '';
        syncStyleEffects(box, effects);
        // The surface effect of the popup or of Spotlight, under the whole
        // background; none while Blur My Shell owns the background.
        syncPopupSurfaceEffect(box, this._settings,
            thirdPartyBlur ? null : this._spotlight ? 'spotlightPopup' : 'startMenuPopup',
            (spotlight ?? popupStyle.surface)?.blur);
        if (spotlight?.custom) {
            this._menu.box.set_style((corners ?? '') + style +
                (spotlight.translucent ? 'box-shadow: none;' : '') + spotlightShape);
            this._syncPopupBlur(!thirdPartyBlur && spotlight.blur.enabled ? spotlight.blur : null);
            return;
        }
        if (thirdPartyBlur) {
            // The padding of a style part does not change the blurred shape.
            const padding = this._spotlight
                ? spotlightShape
                : paddingCss(popupPadding(this._settings, POPUP_STYLE_SCOPES.startMenu)) +
                    textShadowCss(effects.textShadow);
            this._menu.box.set_style(((corners ?? '') + style + padding) || null);
            this._syncPopupBlur(null);
            return;
        }

        this._syncPopupBlur(spotlight ? null : popupStyle.blur);
        const shape = this._spotlight ? spotlightShape : popupStyle.shape;
        // Spotlight with only text of its own keeps the background below.
        if (style && !spotlight) {
            box.set_style(style + shape);
            return;
        }

        if (!this._settings.get_boolean(
            'start-menu-follow-panel-transparency'
        )) {
            this._menu.box.set_style((style + shape) || null);
            return;
        }

        const opacity = panelTransparencyOpacity(this._settings);
        if (this._windowsXp) {
            const gradientStart = light ? '249, 250, 253' : '42, 42, 47';
            const gradientEnd = light ? '230, 234, 242' : '30, 30, 34';
            this._menu.box.set_style(
                'background: transparent; ' +
                'background-gradient-direction: vertical; ' +
                `background-gradient-start: rgba(${gradientStart}, ` +
                    `${opacity.toFixed(2)}); ` +
                `background-gradient-end: rgba(${gradientEnd}, ` +
                    `${opacity.toFixed(2)});` + style + shape
            );
            return;
        }
        const surface = light ? '243, 243, 243' : '32, 32, 32';
        this._menu.box.set_style(
            'background-gradient-direction: none; ' +
            `background-color: rgba(${surface}, ${opacity.toFixed(2)});` + style + shape
        );
    }

    _syncPopupBlur(blur) {
        this._popupBlurParams = blur;
        this._popupBlur.sync(blur);
    }

    _blurMyShellCornerStyle() {
        if (!getPopupBlur())
            return null;

        if (!blurMyShellHasKey(
            this._blurMyShellPopupSettings,
            'menu-corner-radius'
        ))
            return null;

        const radius = this._blurMyShellPopupSettings.get_int(
            'menu-corner-radius'
        );
        return `border-radius: ${radius}px;`;
    }

    _blurMyShellBlursPopup() {
        return blurMyShellStylesPopups();
    }

    _blurMyShellOwnsTransparency() {
        return this._blurMyShellBlursPopup() || getPanelBlur();
    }

    _applyThemeClass(actor, theme = this._effectiveTheme()) {
        if (!actor)
            return;
        actor.remove_style_class_name('simple-taskbar-windows-start-dark');
        actor.remove_style_class_name('simple-taskbar-windows-start-light');
        actor.remove_style_class_name('simple-taskbar-windows-start-shell');
        if (theme === 'dark')
            actor.add_style_class_name('simple-taskbar-windows-start-dark');
        else if (theme === 'light')
            actor.add_style_class_name('simple-taskbar-windows-start-light');
        else
            actor.add_style_class_name('simple-taskbar-windows-start-shell');
        if (this._settings.get_boolean('windows-10-theme-enabled'))
            actor.add_style_class_name('simple-taskbar-windows-start-windows-10');
        else
            actor.remove_style_class_name('simple-taskbar-windows-start-windows-10');
    }

    _syncPositionSource() {
        if (this._spotlight) {
            this._syncSpotlightPosition();
            return;
        }

        const centerOnMonitor =
            this._settings.get_boolean('start-menu-monitor-centered') &&
            this._startButtonIsCentered();
        const monitor = this._getMonitor();
        const fixedPanelPosition = monitor &&
            (this._settings.get_boolean('panel-autohide-enabled') ||
                this._settings.get_boolean('panel-dodge-windows-enabled'));
        const useDummySource = Boolean(
            monitor && (centerOnMonitor ||
                (fixedPanelPosition && this._sourceActor.has_allocation()))
        );
        const sourceActor = useDummySource
            ? Main.layoutManager.dummyCursor
            : this._sourceActor;

        if (useDummySource) {
            const panelHeight = this._getPanelHeight();
            const vertical = panelIsVertical(this._settings);
            const geometry = panelGeometry(
                this._settings,
                monitor,
                panelHeight,
                0,
                null,
                null,
                this._getPanelEdgeGap()
            );
            let sourceX = monitor.x + monitor.width / 2;
            let sourceY = monitor.y + monitor.height / 2;
            let sourceWidth = 1;
            let sourceHeight = 1;
            if (!centerOnMonitor) {
                const [actorX, actorY] =
                    this._sourceActor.get_transformed_position();
                const [actorWidth, actorHeight] =
                    this._sourceActor.get_transformed_size();
                sourceX = actorX;
                sourceY = actorY;
                sourceWidth = Math.max(1, Math.round(actorWidth));
                sourceHeight = Math.max(1, Math.round(actorHeight));
            }
            if (vertical)
                sourceX = geometry.x;
            else
                sourceY = geometry.y;
            Main.layoutManager.setDummyCursorGeometry(
                Math.round(sourceX),
                Math.round(sourceY),
                vertical ? panelHeight : sourceWidth,
                vertical ? sourceHeight : panelHeight
            );
        }

        this._setPositionSource(sourceActor);
    }

    _syncSpotlightPosition() {
        const monitor = this._getMonitor();
        if (!monitor)
            return;

        this._spotlightAnchor.set_position(
            Math.round(monitor.x + monitor.width / 2),
            Math.round(monitor.y + monitor.height * SPOTLIGHT_TOP_RATIO)
        );
        this._spotlightAnchor.set_size(1, 1);
        // The stage lays out the last changed child of uiGroup first, so the
        // popup came before a new anchor and took a place of NaN from it.
        // Reading the allocation gives the anchor its own now.
        this._spotlightAnchor.get_allocation_box();
        this._setPositionSource(this._spotlightAnchor);
    }

    _setPositionSource(sourceActor) {
        this._menu.sourceActor = sourceActor;
        this._menu.focusActor = sourceActor;
        this._menu._arrowAlignment = 0.5;
        this._menu._boxPointer.setSourceAlignment(0.5);
        this._menu._boxPointer.setPosition(sourceActor, 0.5);
    }

    _startButtonIsCentered() {
        return panelStartButtonPosition(this._settings) === 'center';
    }

    _syncShellButtonClasses(actor) {
        if (!actor)
            return;
        if (actor instanceof St.Button) {
            if (this._effectiveTheme() === 'shell')
                actor.add_style_class_name('popup-menu-item');
            else
                actor.remove_style_class_name('popup-menu-item');
        }
        for (const child of actor.get_children())
            this._syncShellButtonClasses(child);
    }

    _usesLightTheme() {
        const theme = this._effectiveTheme();
        return theme === 'light' || (theme === 'shell' && shellMenusUseLightTheme());
    }

    _effectiveTheme() {
        if (!this._settings.get_boolean('start-menu-follow-panel-theme'))
            return this._settings.get_string('start-menu-theme');

        return panelUsesLightTheme(this._settings)
            ? 'light'
            : 'dark';
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._content.remove_all_transitions();
        this._sourcePress.destroy();
        this._sourcePress = null;
        this._blurMyShellPopupSettings = null;
        this._removeIdleSources();
        this._appSystem.disconnect(this._installedChangedId);
        this._installedChangedId = 0;
        if (this._stageCapturedEventId) {
            global.stage.disconnect(this._stageCapturedEventId);
            this._stageCapturedEventId = 0;
        }
        this._menu.disconnect(this._menuOpenStateId);
        this._menuOpenStateId = 0;
        this._popupBlur.destroy();
        this._popupBlur = null;
        this._popupBlurParams = null;
        this._searchView.destroy();
        this._searchView = null;
        this._pinnedViewController.destroy();
        this._pinnedViewController = null;
        this._listViewBuilder.destroy();
        this._listViewBuilder = null;
        this._pinnedViewBuilder.destroy();
        this._pinnedViewBuilder = null;
        this._categorySidebarController.destroy();
        this._categorySidebarController = null;
        this._pinnedDragController.destroy();
        this._pinnedDragController = null;
        this._activeFolderId = null;
        this._pinnedModel = null;
        this._searchController.destroy();
        this._searchController = null;
        this._contextMenuController.close();
        this._powerController.close();
        this._footerController.destroy();
        this._footerController = null;
        Main.uiGroup.disconnectObject(this);
        this._menu.sourceActor = this._sourceActor;
        // uiGroup is a no-layout actor, so the menu can sit in the stage's
        // shallow relayout queue more than once, and removal dequeues only one
        // entry. Reading the allocation flushes that queue, so the stage never
        // allocates the disposed menu on the next frame.
        this._menu.actor.get_allocation_box();
        this._menu.destroy();
        this._menu = null;
        this._itemStyles.destroy();
        this._itemStyles = null;
        if (this._spotlight) {
            this._spotlightAnchor.destroy();
            this._spotlightAnchor = null;
        }
        this._runningIndicatorController.destroy();
        this._runningIndicatorController = null;
        this._navigationController.destroy();
        this._navigationController = null;
        this._contextMenuController.destroy();
        this._contextMenuController = null;
        this._powerController.destroy();
        this._powerController = null;
        this._tooltipController.destroy();
        this._tooltipController = null;
        this._body = null;
        this._sourceActor = null;
        this._getPanelEdgeGap = null;
        this._getMonitor = null;
        this._getPanelHeight = null;
        this._powerGIcon = null;
        this._settingsGIcon = null;
        this._settings = null;
        this._onSourceContextMenu = null;
        this._appSystem = null;
        this._favorites = null;
        this._appliedTheme = null;
        this._root = null;
        this._scrollView = null;
        this._scrollContent = null;
        this._content = null;
        this._header = null;
        this._headerTitle = null;
    }

    _onSearchQueryChanged(query) {
        if (query) {
            this._navigationController.blockHover();
            this._showSearchResults(query);
        } else if (this._view === 'spotlight') {
            this._showSpotlightIdle();
        } else if (this._view === 'all') {
            this._showAllApps();
        } else if (this._view === 'folder' && this._activeFolderId) {
            this._showPinnedFolder(this._activeFolderId);
        } else {
            this._showPinnedApps();
        }
    }

    _activateSearchSelection() {
        if (this._searchView.selectedResult) {
            const result = this._searchView.selectedResult;
            const actor = result.app
                ? this._findAppIcon(result.app)
                : null;
            this._activateSearchResult(result, actor);
            return true;
        }
        if (this._firstVisibleApp) {
            this._launchApp(
                this._firstVisibleApp,
                this._findAppIcon(this._firstVisibleApp)
            );
            return true;
        }
        return false;
    }

    _createHeader() {
        this._header = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start-header',
            x_expand: true,
        });
        this._headerTitle = new St.Label({
            style_class: 'simple-taskbar-windows-start-heading',
            text: _('Pinned'),
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._itemStyles.addHeading(this._headerTitle);
        this._allAppsButton = this._createTextButton(
            _('All apps'),
            'go-next-symbolic',
            pointerActivated => {
                this._searchView.setText('');
                this._showAllApps(
                    false,
                    true,
                    () => this._navigationController.focusAfterViewChange(
                        pointerActivated
                    )
                );
            }
        );
        this._backButton = this._createTextButton(
            _('Back'),
            'go-previous-symbolic',
            pointerActivated => {
                this._searchView.setText('');
                this._searchView.setFocusVisible(false);
                if (this._view === 'folder' ||
                    (this._view === 'all' &&
                    !this._settings.get_boolean('start-menu-open-all-apps'))) {
                    this._showPinnedApps(
                        true,
                        () => this._navigationController.focusAfterViewChange(
                            pointerActivated
                        )
                    );
                } else {
                    this._showDefaultView();
                    this._navigationController.focusAfterViewChange(
                        pointerActivated
                    );
                }
            }
        );
        this._backButton.hide();
        this._pinnedDragController.attachMoveOutTarget(this._backButton);
        this._header.add_child(this._headerTitle);
        this._header.add_child(this._backButton);
        this._header.add_child(this._allAppsButton);
        this._root.add_child(this._header);
    }

    _createTextButton(labelText, iconName, callback) {
        const box = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start-nav-content',
        });
        box.add_child(new St.Label({
            text: labelText,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        box.add_child(new St.Icon({
            icon_name: iconName,
            icon_size: 12,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const button = new St.Button({
            style_class: 'simple-taskbar-windows-start-nav',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: labelText,
            child: box,
        });
        this._itemStyles.add(button, 'startMenuNav');
        let pointerActivated = false;
        button.connect('button-press-event', () => {
            pointerActivated = true;
            return Clutter.EVENT_PROPAGATE;
        });
        button.connect('touch-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.TOUCH_BEGIN)
                pointerActivated = true;
            return Clutter.EVENT_PROPAGATE;
        });
        button.connect('key-press-event', () => {
            pointerActivated = false;
            return Clutter.EVENT_PROPAGATE;
        });
        this._navigationController.enable(button);
        button.connect('clicked', () => {
            const activatedWithPointer = pointerActivated;
            pointerActivated = false;
            callback(activatedWithPointer);
        });
        this._syncShellButtonClasses(button);
        return button;
    }

    syncPowerOptions() {
        this._powerController.syncVisibility();
    }

    syncUserAvatar() {
        this._footerController.syncUserAvatar();
    }

    _showPinnedApps(animate = false, onShown = null) {
        const show = () => {
            this._searchController.cancel();
            this._categorySidebarController.setVisible(false);
            this._setScrollbarPolicy(true, false);
            this._view = 'pinned';
            this._activeFolderId = null;
            this._headerTitle.text = _('Pinned');
            this._allAppsButton.show();
            this._backButton.hide();
            this._pinnedViewController.ensure();
            this._firstVisibleApp = this._pinnedViewController.apps[0] ?? null;
            this._searchView.selectedResult = null;

            const children = this._content.get_children();
            if (children.length !== 1 || children[0] !== this._pinnedViewController.view) {
                this._clearContent(false);
                this._content.add_child(this._pinnedViewController.view);
            }
            this._updateSize();
            if (onShown)
                onShown();
        };
        this._transitionContent(
            animate && this.isOpen &&
                (this._view === 'folder' || this._view === 'all'),
            false,
            show
        );
    }

    _transitionContent(animated, forward, show) {
        if (animated) {
            animateStartMenuContentView(this._content, forward, show);
            return;
        }

        resetStartMenuContentTransition(this._content);
        show();
    }

    _showDefaultView() {
        if (this._spotlight)
            this._showSpotlightIdle();
        else if (this._settings.get_boolean('start-menu-open-all-apps'))
            this._showAllApps();
        else
            this._showPinnedApps();
    }

    _showPinnedFolder(folderId, animate = false) {
        const folderItem = this._pinnedModel.getFolder(folderId);
        if (!folderItem) {
            this._showPinnedApps();
            return;
        }

        const folder = this._pinnedViewController.resolveFolder(folderItem);
        const show = () => {
            this._searchController.cancel();
            this._categorySidebarController.setVisible(false);
            this._setScrollbarPolicy(true, false);
            this._view = 'folder';
            this._activeFolderId = folderId;
            this._headerTitle.text = folder.name;
            this._allAppsButton.hide();
            this._backButton.show();
            this._firstVisibleApp = folder.apps[0] ?? null;
            this._searchView.selectedResult = null;

            const view = new St.BoxLayout({
                style_class: 'simple-taskbar-windows-start-pinned-view',
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
            });
            if (folder.apps.length > 0) {
                view.add_child(this._pinnedViewBuilder.createFolderGrid(folder));
            } else {
                view.add_child(new St.Label({
                    style_class: 'simple-taskbar-windows-start-empty-pinned',
                    text: _('This folder is empty'),
                    x_align: Clutter.ActorAlign.CENTER,
                }));
            }

            this._clearContent(false);
            this._content.add_child(view);
            this._updateSize();
        };
        this._transitionContent(
            animate && this.isOpen && this._view === 'pinned',
            true,
            show
        );
    }

    _showAllApps(keepCategory = false, animate = false, onShown = null) {
        const show = () => {
            this._searchController.cancel();
            this._setScrollbarPolicy(true);
            this._view = 'all';
            this._activeFolderId = null;
            this._headerTitle.text = _('All apps');
            this._allAppsButton.hide();
            this._backButton.visible =
                !this._settings.get_boolean('start-menu-open-all-apps');
            const apps = getAllApps(this._appSystem);
            if (this._settings.get_boolean('start-menu-app-categories')) {
                if (!keepCategory)
                    this._categorySidebarController.resetSelection();
                const groupedApps = groupAppsByCategory(apps);
                const selected = this._categorySidebarController
                    .buildCategorySidebar(apps, groupedApps);
                this._categorySidebarController.setVisible(true);
                this._displayAppList(selected.apps, true);
            } else {
                this._categorySidebarController.setVisible(false);
                this._displayAppList(apps);
            }
            if (onShown)
                onShown();
        };
        this._transitionContent(
            animate && this.isOpen && this._view === 'pinned',
            true,
            show
        );
    }

    _showSpotlightIdle() {
        this._searchController.cancel();
        this._view = 'spotlight';
        this._activeFolderId = null;
        this._firstVisibleApp = null;
        this._searchView.selectedResult = null;
        this._clearContent();
        this._body.hide();
        this._searchView.setFocusVisible(true);
        this._updateSize();
    }

    _showSearchResults(query) {
        this._body.show();
        this._categorySidebarController.setVisible(false);
        this._setScrollbarPolicy(false);
        this._headerTitle.text = _('Search results');
        this._allAppsButton.hide();
        this._backButton.show();
        this._firstVisibleApp = null;
        this._searchView.selectedResult = null;
        this._clearContent();

        this._searchController.search(query, (groups, complete) => {
            this._searchView.displayResults(groups, complete);
        });
        this._updateSize();
    }

    _setScrollbarPolicy(visible, resetScroll = visible) {
        this._scrollView.set_overlay_scrollbars(!visible);
        this._scrollView.set_policy(
            St.PolicyType.NEVER,
            visible ? St.PolicyType.AUTOMATIC : St.PolicyType.EXTERNAL
        );
        if (resetScroll)
            this._scrollView.vadjustment.value = 0;
    }

    _showEmptyMessage() {
        this._content.add_child(new St.Label({
            style_class: 'simple-taskbar-windows-start-empty',
            text: _('No results found'),
            x_align: Clutter.ActorAlign.CENTER,
        }));
    }

    _displayAppList(apps, categorized = false) {
        this._clearContent();
        this._firstVisibleApp = apps[0] ?? null;
        this._searchView.selectedResult = null;
        if (apps.length === 0) {
            this._showEmptyMessage();
            return;
        }

        const list = new St.BoxLayout({
            style_class: 'simple-taskbar-windows-start-app-list',
            orientation: Clutter.Orientation.VERTICAL,
        });
        for (const app of apps)
            list.add_child(
                this._listViewBuilder.createAppListButton(
                    app,
                    false,
                    categorized
                )
            );
        this._content.add_child(list);
    }

    _clearContent(resetTransition = true) {
        this._searchView.clearSelection();
        if (resetTransition)
            resetStartMenuContentTransition(this._content);
        this._tooltipController.hide(true);
        for (const child of this._content.get_children()) {
            if (child === this._pinnedViewController.view)
                this._content.remove_child(child);
            else
                child.destroy();
        }
    }

    _launchApp(app, actor) {
        if (actor)
            animateStartMenuLaunch(actor);
        this.close();
        app.open_new_window(-1);
    }

    _openFolderApps(folderId, actor) {
        const apps = this._pinnedViewController.resolveFolder(this._pinnedModel.getFolder(folderId)).apps
            .filter(app => app.get_state() === Shell.AppState.STOPPED);
        if (actor)
            animateStartMenuLaunch(actor);
        this.close();
        for (const app of apps)
            app.open_new_window(-1);
    }

    _activateSearchResult(result, actor) {
        const isScreenshot = result.id === 'open-screenshot-ui';
        const isSystemAction = result.provider.id === 'applications' &&
            !result.id.endsWith('.desktop');
        if (result.app && !isScreenshot && !isSystemAction && actor)
            animateStartMenuLaunch(actor);
        this.close(!isScreenshot);
        if (isScreenshot) {
            showScreenshotUI();
            return;
        }
        if (isSystemAction) {
            SystemActions.getDefault().activateAction(result.id);
        } else if (result.provider.appInfo) {
            result.provider.activateResult(result.id, result.terms);
        } else if (result.app) {
            result.app.open_new_window(-1);
        }
        if (result.meta.clipboardText) {
            St.Clipboard.get_default().set_text(
                St.ClipboardType.CLIPBOARD,
                result.meta.clipboardText
            );
        }
    }

    _animatePinnedMutation(change) {
        if (!this.isOpen || this._searchView.entry.get_text().trim() ||
            (this._view !== 'pinned' && this._view !== 'folder')) {
            return;
        }

        if (!change) {
            this.refresh();
            return;
        }

        if (change.type === 'folder-create' || change.type === 'folder-add') {
            this.refresh();
            return;
        }

        const sourceButton = change.sourceButton;
        const finish = () => this._finishPinnedMutation(change);
        if (sourceButton && sourceButton.get_stage())
            animateStartMenuItemOut(sourceButton, finish);
        else
            finish();
    }

    _finishPinnedMutation(change) {
        if (change.type === 'folder-remove') {
            this.refresh();
            const actors = change.appIds
                .map(appId => this._findContentActor(candidate =>
                    candidate._startMenuAppId === appId
                ))
                .filter(Boolean);
            animateStartMenuItemsIn(actors);
            return;
        }

        if (change.folderCollapsed && this._view === 'folder' &&
            this._activeFolderId === change.folderId) {
            this._showPinnedApps(true);
            return;
        }

        this.refresh();
        this._animateVisibleAppResult(change.appId);
    }

    _animateVisibleAppResult(appId) {
        if (!appId)
            return;

        const actor = this._findContentActor(candidate =>
            candidate._startMenuAppId === appId
        );
        if (actor)
            animateStartMenuItemIn(actor);
    }

    _findAppIcon(app) {
        const appId = app.get_id();
        const button = this._findContentActor(candidate =>
            candidate._startMenuAppId === appId
        );
        if (!button)
            return null;
        return button._startMenuAppIcon;
    }

    _findContentActor(predicate) {
        const actors = [this._content];
        while (actors.length > 0) {
            const actor = actors.pop();
            if (predicate(actor))
                return actor;
            actors.push(...actor.get_children());
        }
        return null;
    }

    _removeIdleSources() {
        if (this._prepareIdleId) {
            GLib.Source.remove(this._prepareIdleId);
            this._prepareIdleId = 0;
        }
        if (this._transparencySyncId) {
            GLib.Source.remove(this._transparencySyncId);
            this._transparencySyncId = 0;
        }
        if (this._refreshIdleId) {
            GLib.Source.remove(this._refreshIdleId);
            this._refreshIdleId = 0;
        }
    }

    _queuePrepare() {
        if (this._prepareIdleId)
            GLib.Source.remove(this._prepareIdleId);
        this._prepareIdleId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._prepareIdleId = 0;
                if (this.isOpen)
                    this._updateSize();
                else
                    this._prepareHiddenMenu();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _prepareHiddenMenu() {
        if (this.isOpen)
            return;

        this._updateSize();
        this._syncArrowSide();
        this._resolveThemeNodes(this._menu.actor);
        this._menu.actor.get_preferred_size();
        this._root.get_preferred_size();
        this._syncPositionSource();
    }

    _resolveThemeNodes(actor) {
        if (actor instanceof St.Widget)
            actor.get_theme_node();
        for (const child of actor.get_children())
            this._resolveThemeNodes(child);
    }

    _updateSize() {
        const monitor = this._getMonitor();
        if (!monitor)
            return;
        if (this._spotlight) {
            this._updateSpotlightSize(monitor);
            return;
        }

        const width = this._startMenuWidth(monitor);
        const available = Math.max(
            MENU_MIN_HEIGHT,
            monitor.height - MENU_MONITOR_MARGIN
        );
        const height = Math.min(
            Math.max(MENU_BASE_HEIGHT, this._preferredHeight(width)),
            MENU_MAX_HEIGHT,
            available
        );
        this._setRootSize(width, height);
    }

    _startMenuWidth(monitor) {
        const spacing = popupLength(this._settings, START_MENU_GRID_SPACING.spacing);
        const gridWidth = spacing === null
            ? 640
            : GRID_COLUMNS * APP_TILE_WIDTH + (GRID_COLUMNS - 1) * spacing + START_GRID_CHROME;
        return Math.min(Math.max(640, gridWidth), Math.max(420, (monitor?.width ?? 672) - 32));
    }

    _updateSpotlightSize(monitor) {
        const width = Math.min(SPOTLIGHT_WIDTH, monitor.width - 32);
        const available = monitor.height * (1 - SPOTLIGHT_TOP_RATIO) -
            MENU_MONITOR_MARGIN;
        const height = this._body.visible
            ? Math.round(Math.min(SPOTLIGHT_HEIGHT, available))
            : 0;
        setStyleClass(this._menu.actor, SPOTLIGHT_IDLE_CLASS, !this._body.visible);
        this._setRootSize(width, height);
    }

    _setRootSize(width, height) {
        if (width === this._menuWidth && height === this._menuHeight)
            return;

        this._menuWidth = width;
        this._menuHeight = height;
        this._syncRootStyle();
    }

    _syncRootStyle() {
        const height = this._menuHeight ? ` height: ${this._menuHeight}px;` : '';
        this._root.set_style(`width: ${this._menuWidth}px;${height} ${this._popupTextCss ?? ''}`);
    }

    _syncShadowRoom(reach) {
        const scroll = this._scrollView;
        if (!scroll || reach === this._shadowRoom)
            return;

        this._shadowRoom = reach;
        scroll.set_style(null);
        let padding = null;
        if (reach) {
            const node = scroll.get_theme_node();
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const sides = [St.Side.TOP, St.Side.RIGHT, St.Side.BOTTOM, St.Side.LEFT];
            padding = sides.map(side => Math.max(reach, node.get_padding(side) / scale));
            // ScrollView clips at its content box. Put the gutter inside it.
            scroll.set_style('padding: 0;');
        }
        this._content.set_style(padding ? `padding: ${padding.map(value => `${value}px`).join(' ')};` : null);
        this._updateSize();
    }

    _preferredHeight(width) {
        this._resolveThemeNodes(this._searchView.entry);
        this._resolveThemeNodes(this._header);
        this._resolveThemeNodes(this._footerController.actor);

        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const forWidth = width * scale;
        const scrollNode = this._scrollView.get_theme_node();
        const contentNode = this._content.get_theme_node();
        const padding = side => scrollNode.get_padding(side) + contentNode.get_padding(side);
        const chrome =
            this._searchView.entry.get_preferred_height(forWidth)[1] +
            this._header.get_preferred_height(forWidth)[1] +
            this._footerController.actor.get_preferred_height(forWidth)[1] +
            padding(St.Side.TOP) +
            padding(St.Side.BOTTOM);

        const contentWidth = forWidth -
            padding(St.Side.LEFT) -
            padding(St.Side.RIGHT);
        return Math.ceil(
            (chrome + this._pinnedContentHeight(contentWidth)) / scale
        );
    }

    _pinnedContentHeight(forWidth) {
        const pinnedView = this._pinnedViewController.view;
        const customSpacing = Object.values(START_MENU_GRID_SPACING).some(key =>
            popupLength(this._settings, key) !== null);
        const view = this._view === 'folder' && customSpacing
            ? this._content.get_first_child()
            : pinnedView;
        if (view?.get_parent() !== this._content)
            return 0;

        this._resolveThemeNodes(view);
        return view.get_preferred_height(forWidth)[1];
    }
}
