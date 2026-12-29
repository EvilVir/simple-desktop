// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {clickCameFromKeyboard} from '../inputUtils.js';
import {centersStartMenuOnMonitor, placeStartMenuDummySource, syncMenuArrowSide} from '../panel/panelMenuPositioner.js';
import {closePopupMenu, openPopupMenu} from '../popupMenuUtils.js';
import {COMMON_FOLDERS, commonFolderPath} from '../shared/commonFolders.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {setStyleClass} from '../shared/styleUtils.js';
import {SETTINGS_APP_ID, openSettingsPanel} from '../shared/systemApps.js';
import {SourcePressGuard} from './sourcePressGuard.js';
import {findVisibleApps, getFrequentApps, markAppSeen} from './startMenuAppModel.js';
import {StartMenuContextMenuController} from './startMenuContextMenuController.js';
import {StartMenuPinnedDragController} from './startMenuPinnedDragController.js';
import {StartMenuPinnedModel} from './startMenuPinnedModel.js';
import {typedCharacter} from './startMenuSearchView.js';
import {StartMenuUserDetails} from './startMenuUserDetails.js';
import {WindowsXpExitDialog} from './windowsXpExitDialog.js';
import {WindowsXpFlyout} from './windowsXpFlyout.js';
import {WindowsXpPinDropTarget} from './windowsXpPinDropTarget.js';
import {WindowsXpRecentDocuments} from './windowsXpRecentDocuments.js';
import {
    connectWindowsXpKey,
    createWindowsXpButton,
    createWindowsXpFadingLine,
    createWindowsXpMenuRow,
    createWindowsXpScrollView,
    revealWindowsXpRowOnFocus,
} from './windowsXpWidgets.js';

const DETACHED_CLASS = 'simple-taskbar-xp-start-menu-detached';
const AVATAR_SIZE = 48;
const PROGRAM_ICON_SIZE = 32;
const PLACE_ICON_SIZE = 24;
const ARROW_ICON_SIZE = 16;
const MINIMUM_PROGRAMS = 6;
const RECENT_DOCUMENTS_KEY = 'start-menu-xp-recent-documents';

async function captureScreen() {
    try {
        const [content] = await new Shell.Screenshot().screenshot_stage_to_content();
        return content;
    } catch (error) {
        console.error(error);
        return null;
    }
}

export class WindowsXpStartMenu {
    constructor(sourceActor, settings, params) {
        this._sourceActor = sourceActor;
        this._settings = settings;
        this._artworkDir = params.artworkDir;
        this._getMonitor = params.getMonitor;
        this._getPanelHeight = params.getPanelHeight;
        this._getPanelEdgeGap = params.getPanelEdgeGap;
        this._openFileManager = params.openFileManager;
        this._openSearch = params.openSearch;
        this._appSystem = Shell.AppSystem.get_default();
        this._systemActions = SystemActions.getDefault();
        this._pinnedModel = new StartMenuPinnedModel(settings);
        this._exitDialog = null;
        this._recentDocuments = new WindowsXpRecentDocuments();
        this._optionalPlaces = new Map();
        this._afterDragId = 0;
        this._availableHeight = 0;
        this._contextMenuController = new StartMenuContextMenuController(settings, {
            applyTheme: actor => actor.add_style_class_name('simple-taskbar-windows-start-light'),
            closeApp: params.closeApp,
            closeMenu: () => this.close(),
            getInterestingWindows: params.getInterestingWindows,
            hideTooltip: () => this._flyout.cancelHover(),
            pinnedModel: this._pinnedModel,
            refreshAfterPinChange: () => this._refreshPrograms(),
            releaseFocus: () => this._releaseFocus(),
        });
        this._pinnedDragController = new StartMenuPinnedDragController(this._pinnedModel, {
            columns: 1,
            foldersEnabled: false,
            closeContextMenu: () => {
                this._contextMenuController.close();
                this._flyout.cancelHover();
            },
            onChanged: () => {},
            onDragEnd: () => this._queueAfterDrag(() => this._releaseFocus()),
        });

        this._menu = new PopupMenu.PopupMenu(sourceActor, 0, St.Side.BOTTOM);
        this._menu.actor.add_style_class_name('simple-taskbar-xp-start-menu');
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        params.menuManager.addMenu(this._menu);
        this._sourcePress = new SourcePressGuard(this._menu, sourceActor, () => {
            this.close();
            params.onSourceContextMenu();
        });
        this._createContent();
        this._menu.connectObject('open-state-changed', (_menu, open) => {
            if (!open) {
                this._flyout.close();
                this._contextMenuController.close();
            }
            params.onOpenStateChanged(open);
        }, this);
        this._menu.actor.connect('captured-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.BUTTON_PRESS || event.type() === Clutter.EventType.TOUCH_BEGIN)
                this._flyout.closeForPress(global.stage.get_event_actor(event));
            return Clutter.EVENT_PROPAGATE;
        });
        this._menu.actor.connect('motion-event', (_actor, event) => {
            this._releaseFocus();
            this._flyout.trackPointer(global.stage.get_event_actor(event));
            return Clutter.EVENT_PROPAGATE;
        });
        this._menu.actor.connect('key-press-event', (_actor, event) => {
            const character = typedCharacter(event);
            if (!character)
                return Clutter.EVENT_PROPAGATE;
            this._search(character);
            return Clutter.EVENT_STOP;
        });
    }

    destroy() {
        if (this._afterDragId) {
            GLib.Source.remove(this._afterDragId);
            this._afterDragId = 0;
        }
        this._menu.disconnectObject(this);
        this._sourcePress.destroy();
        this._sourcePress = null;
        this._exitDialog?.destroy();
        this._pinDropTarget.destroy();
        this._pinDropTarget = null;
        this._recentDocuments.destroy();
        this._recentDocuments = null;
        this._flyout.destroy();
        this._flyout = null;
        this._pinnedDragController.destroy();
        this._pinnedDragController = null;
        this._contextMenuController.destroy();
        this._contextMenuController = null;
        this._userDetails.destroy();
        this._userDetails = null;
        this._menu.destroy();
        this._menu = null;
        this._defaultPrograms = null;
        this._programsView = null;
        this._programList = null;
        this._allProgramsRow = null;
        this._optionalPlaces = null;
        this._logOffPane = null;
        this._pinnedModel = null;
        this._systemActions = null;
        this._appSystem = null;
        this._openSearch = null;
        this._openFileManager = null;
        this._getPanelEdgeGap = null;
        this._getPanelHeight = null;
        this._getMonitor = null;
        this._artworkDir = null;
        this._settings = null;
        this._sourceActor = null;
    }

    get isOpen() {
        return this._menu.isOpen;
    }

    toggle() {
        if (this._sourcePress.consume() || this.isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        const monitor = this._getMonitor();
        if (!monitor)
            return;

        this._sourcePress.clear();
        this._buildPrograms();
        this._programsView.vadjustment.value = 0;
        this._logOffPane.visible = this._settings.get_boolean('start-menu-power-options-enabled');
        this._syncPlaces();
        if (this._optionalPlaces.get(RECENT_DOCUMENTS_KEY).visible)
            this._recentDocuments.refresh();
        this._systemActions.forceUpdate();
        syncMenuArrowSide(this._menu, this._settings);
        openPopupMenu(this._menu);
        this._placeBesidePanel(monitor);
        this._availableHeight = this._measureAvailableHeight(monitor);
        this._fitPrograms();
        this._menu.actor.grab_key_focus();
    }

    close(animate = true) {
        this._sourcePress.clear();
        closePopupMenu(this._menu, animate);
    }

    _releaseFocus() {
        if (this.isOpen && !global.stage.get_key_focus()?.hover)
            this._menu.actor.grab_key_focus();
    }

    _queueAfterDrag(action) {
        if (this._afterDragId)
            GLib.Source.remove(this._afterDragId);
        this._afterDragId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._afterDragId = 0;
            action();
            return GLib.SOURCE_REMOVE;
        });
    }

    _refreshPrograms() {
        this._buildPrograms();
        this._fitPrograms();
    }

    _placeBesidePanel(monitor) {
        const centered = centersStartMenuOnMonitor(this._settings);
        const edgeGap = this._getPanelEdgeGap();
        placeStartMenuDummySource({
            settings: this._settings,
            sourceActor: this._sourceActor,
            monitor,
            panelHeight: this._getPanelHeight(),
            edgeGap,
            centered,
        });
        setStyleClass(this._menu.actor, DETACHED_CLASS, edgeGap > 0);
        const alignment = centered ? 0.5 : 0;
        this._menu._boxPointer.setSourceAlignment(alignment);
        this._menu._boxPointer.setPosition(Main.layoutManager.dummyCursor, alignment);
    }

    _measureAvailableHeight(monitor) {
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        if (panelIsVertical(this._settings))
            return area.height;

        const {y, height} = Main.layoutManager.dummyCursor;
        const gap = this._menu.actor.get_theme_node().get_length('-boxpointer-gap');
        return Math.max(y - area.y, area.y + area.height - y - height) - gap;
    }

    _createContent() {
        const root = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
        });
        const frame = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-frame',
            orientation: Clutter.Orientation.VERTICAL,
        });
        const flyoutHost = new St.Widget({
            width: 0,
            height: 0,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
        });
        root.add_child(frame);
        root.add_child(flyoutHost);
        this._menu.box.add_child(root);

        this._flyout = new WindowsXpFlyout({
            host: flyoutHost,
            settings: this._settings,
            createIcon: (name, size) => this._createIcon(name, size),
            getArea: () => Main.layoutManager.getWorkAreaForMonitor(this._getMonitor().index),
            launchApp: app => this._launchApp(app),
            openDocument: uri => {
                this.close();
                this._openUri(uri);
            },
            addAppContextMenu: (row, app) => this._contextMenuController.addHandler(row, app),
            makeAppDraggable: (row, icon, app) =>
                this._pinnedDragController.makeTaskbarDraggable(row, icon, app, () => this.close()),
        });
        this._logOffPane = this._createLogOffPane();
        frame.add_child(this._createUserPane());
        frame.add_child(this._createColumns());
        frame.add_child(this._logOffPane);
    }

    _createUserPane() {
        this._userDetails = new StartMenuUserDetails({
            avatarStyleClass: 'simple-taskbar-xp-start-avatar',
            avatarSize: AVATAR_SIZE,
        });
        const {avatar, nameLabel} = this._userDetails;
        nameLabel.add_style_class_name('simple-taskbar-xp-start-user-name');
        const userTile = this._createButton({
            child: avatar,
            styleClass: 'simple-taskbar-xp-start-user-tile',
            onActivate: () => openSettingsPanel('system', ['users']),
        });
        userTile.y_align = Clutter.ActorAlign.CENTER;
        nameLabel.bind_property('text', userTile, 'accessible-name', GObject.BindingFlags.SYNC_CREATE);

        const content = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-user-content',
            x_expand: true,
            y_expand: true,
        });
        content.add_child(userTile);
        content.add_child(nameLabel);
        return new St.Bin({
            style_class: 'simple-taskbar-xp-start-user-pane',
            child: content,
        });
    }

    _createProgramsColumn() {
        this._defaultPrograms = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        const {scrollView, list} = createWindowsXpScrollView({
            style_class: 'simple-taskbar-xp-start-programs-view',
        });
        this._programsView = scrollView;
        this._programList = list;
        this._allProgramsRow = this._createAllProgramsRow();

        const column = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-programs-content',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
        });
        column.add_child(this._defaultPrograms);
        column.add_child(scrollView);
        column.add_child(new St.Widget({y_expand: true}));
        column.add_child(createWindowsXpFadingLine('simple-taskbar-xp-start-programs-separator'));
        column.add_child(this._allProgramsRow);
        this._pinDropTarget = new WindowsXpPinDropTarget({
            column,
            getPinnedSlots: () => this._programList.get_first_child().get_children(),
            pinnedModel: this._pinnedModel,
            onPinned: () => this._queueAfterDrag(() => this._refreshPrograms()),
        });
        return column;
    }

    _createColumns() {
        const places = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-places-content',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
        });
        for (const group of this._placeGroups()) {
            if (places.get_n_children() > 0)
                places.add_child(createWindowsXpFadingLine('simple-taskbar-xp-start-places-separator'));
            for (const place of group)
                places.add_child(this._createPlaceRow(place));
        }
        places.insert_child_at_index(this._createRecentDocumentsRow(), 1);

        const columns = new St.BoxLayout({y_expand: true});
        columns.add_child(new St.Bin({
            style_class: 'simple-taskbar-xp-start-programs',
            x_expand: false,
            child: this._createProgramsColumn(),
        }));
        columns.add_child(new St.Bin({
            style_class: 'simple-taskbar-xp-start-places',
            x_expand: true,
            child: places,
        }));
        const main = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-main',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        main.add_child(new St.Widget({style_class: 'simple-taskbar-xp-start-header-edge'}));
        main.add_child(createWindowsXpFadingLine('simple-taskbar-xp-start-header-line'));
        main.add_child(columns);

        const body = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-columns',
            y_expand: true,
        });
        body.add_child(main);
        body.add_child(new St.Widget({style_class: 'simple-taskbar-xp-start-places-shade'}));
        body.add_child(new St.Widget({style_class: 'simple-taskbar-xp-start-places-edge'}));
        return body;
    }

    _createLogOffPane() {
        const buttons = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-log-off-content',
            x_expand: true,
            y_expand: true,
        });
        buttons.add_child(this._createSessionButton(
            _('Log Off'),
            'simple-taskbar-xp-start-log-off-icon',
            () => this._openLogOffDialog()
        ));
        buttons.add_child(this._createSessionButton(
            _('Turn Off Computer'),
            'simple-taskbar-xp-start-shut-down-icon',
            () => this._openTurnOffDialog()
        ));
        buttons.get_first_child().x_expand = true;
        buttons.get_first_child().x_align = Clutter.ActorAlign.END;
        const pane = new St.BoxLayout({style_class: 'simple-taskbar-xp-start-log-off-pane'});
        pane.add_child(new St.Widget({style_class: 'simple-taskbar-xp-start-log-off-edge'}));
        pane.add_child(buttons);
        return pane;
    }

    _createSessionButton(title, iconStyleClass, activate) {
        const content = new St.BoxLayout({style_class: 'simple-taskbar-xp-start-session-content'});
        content.add_child(new St.Widget({
            style_class: iconStyleClass,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        content.add_child(new St.Label({
            text: title,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const button = this._createButton({
            child: content,
            styleClass: 'simple-taskbar-xp-start-session-button',
            animateClose: false,
            onActivate: activate,
        });
        button.accessible_name = title;
        button.y_align = Clutter.ActorAlign.CENTER;
        return button;
    }

    _openLogOffDialog() {
        this._openExitDialog(_('Log Off Windows'), [
            {
                name: 'switch-user',
                label: _('Switch User'),
                available: this._systemActions.canSwitchUser,
                activate: () => this._systemActions.activateSwitchUser(),
            },
            {
                name: 'log-off',
                label: _('Log Off'),
                available: this._systemActions.canLogout,
                needsConfirmation: true,
                activate: () => this._systemActions.activateLogout(),
            },
        ]);
    }

    _openTurnOffDialog() {
        this._openExitDialog(_('Turn Off Computer'), [
            {
                name: 'standby',
                label: _('Stand By'),
                available: this._systemActions.canSuspend,
                activate: () => this._systemActions.activateSuspend(),
            },
            {
                name: 'shutdown',
                label: _('Turn Off'),
                available: this._systemActions.canPowerOff,
                needsConfirmation: true,
                activate: () => this._systemActions.activatePowerOff(),
            },
            {
                name: 'restart',
                label: _('Restart'),
                available: this._systemActions.canRestart,
                needsConfirmation: true,
                activate: () => this._systemActions.activateRestart(),
            },
        ]);
    }

    async _openExitDialog(title, options) {
        this._exitDialog?.destroy();
        const screenContent = await captureScreen();
        if (!this._menu)
            return;

        this._exitDialog = new WindowsXpExitDialog({
            title,
            options,
            screenContent,
            onClosed: () => {
                this._exitDialog = null;
            },
        });
    }

    _placeGroups() {
        const folders = [
            {folderId: 'documents', icon: 'folder_documents', title: _('My Documents')},
            {folderId: 'pictures', icon: 'folder_pictures', title: _('My Pictures')},
            {folderId: 'music', icon: 'folder_music', title: _('My Music')},
        ].map(place => ({...place, bold: true, activate: () => this._openFolder(place.folderId)}));
        const system = [
            {
                icon: 'control_panel',
                title: _('Control Panel'),
                activate: () => this._appSystem.lookup_app(SETTINGS_APP_ID)?.activate(),
            },
            {
                settingKey: 'start-menu-xp-program-defaults',
                icon: 'mimetypes',
                title: _('Set Program Access and Defaults'),
                activate: () => openSettingsPanel('applications'),
            },
            {
                settingKey: 'start-menu-xp-connect-to',
                icon: 'net_connections',
                title: _('Connect To'),
                activate: () => openSettingsPanel('network'),
            },
            {
                icon: 'printer',
                title: _('Printers and Faxes'),
                activate: () => openSettingsPanel('printers'),
            },
        ];
        const tools = [
            {icon: 'search', title: _('Search'), activate: () => this._openSearch('')},
            {icon: 'run', title: _('Run…'), activate: () => Main.openRunDialog()},
        ];
        if (Gio.AppInfo.get_default_for_uri_scheme('help')) {
            tools.unshift({
                icon: 'help',
                title: _('Help and Support'),
                activate: () => this._openUri('help:gnome-help'),
            });
        }
        return [
            [
                ...folders,
                {
                    icon: 'computer',
                    title: _('My Computer'),
                    bold: true,
                    activate: () => this._openFileManager(),
                },
                {
                    settingKey: 'start-menu-xp-network-places',
                    icon: 'net_places',
                    title: _('My Network Places'),
                    bold: true,
                    activate: () => this._openNetworkPlaces(),
                },
            ],
            system,
            tools,
        ];
    }

    _createPlaceRow({icon, title, settingKey = null, bold = false, activate}) {
        const row = this._createRow({
            icon: this._createIcon(`${icon}.png`, PLACE_ICON_SIZE),
            title,
            styleClass: 'simple-taskbar-xp-start-place',
            wrapTitle: true,
            onActivate: activate,
        });
        if (bold)
            row.add_style_class_name('simple-taskbar-xp-start-place-bold');
        if (settingKey)
            this._optionalPlaces.set(settingKey, row);
        return row;
    }

    _createRecentDocumentsRow() {
        const row = this._createFlyoutRow(actions => createWindowsXpMenuRow({
            ...actions,
            icon: this._createIcon('recent_docs.png', PLACE_ICON_SIZE),
            title: _('My Recent Documents'),
            styleClass: 'simple-taskbar-xp-start-place',
            arrow: this._createIcon('submenu-arrow-symbolic.svg', ARROW_ICON_SIZE),
            wrapTitle: true,
        }));
        row.add_style_class_name('simple-taskbar-xp-start-place-bold');
        this._flyout.addDocuments(row, () => this._recentDocuments.documents);
        this._optionalPlaces.set(RECENT_DOCUMENTS_KEY, row);
        return row;
    }

    _syncPlaces() {
        for (const [key, row] of this._optionalPlaces)
            row.visible = this._settings.get_boolean(key);
        if (!this._recentDocuments.enabled)
            this._optionalPlaces.get(RECENT_DOCUMENTS_KEY).hide();
    }

    _buildPrograms() {
        this._flyout.close();
        this._defaultPrograms.destroy_all_children();
        this._programList.destroy_all_children();
        const defaults = this._settings.get_boolean('start-menu-xp-default-apps') ? this._defaultApps() : [];
        for (const [caption, app] of defaults)
            this._defaultPrograms.add_child(this._createProgramRow(app, caption));
        if (defaults.length > 0)
            this._defaultPrograms.add_child(createWindowsXpFadingLine('simple-taskbar-xp-start-programs-separator'));

        const defaultIds = new Set(defaults.map(([, app]) => app.get_id()));
        const {pinned, others} = this._programApps(defaultIds);
        this._programList.add_child(this._createPinnedList(pinned));
        for (const app of others) {
            const row = this._createProgramRow(app);
            revealWindowsXpRowOnFocus(this._programsView, row);
            this._programList.add_child(row);
        }
    }

    _fitPrograms() {
        this._programsView.height = -1;
        const [, menuHeight] = this._menu.actor.get_preferred_height(-1);
        const excess = menuHeight - this._availableHeight;
        if (excess > 0) {
            const [, viewHeight] = this._programsView.get_preferred_height(-1);
            this._programsView.height = Math.max(0, viewHeight - excess);
        }
    }

    _programApps(excludedIds) {
        const items = this._pinnedModel.getItems();
        const withoutExcluded = apps => apps.filter(app => !excludedIds.has(app.get_id()));
        const installed = appIds => withoutExcluded(findVisibleApps(this._appSystem, appIds));
        const pinned = installed(items.filter(({type}) => type === 'app').map(({appId}) => appId));
        const inFolders = installed(items.filter(({type}) => type === 'folder').flatMap(({appIds}) => appIds));
        const programs = new Set([...pinned, ...inFolders]);
        for (const app of withoutExcluded(getFrequentApps(this._settings))) {
            if (programs.size >= MINIMUM_PROGRAMS)
                break;
            programs.add(app);
        }
        return {pinned, others: [...programs].filter(app => !pinned.includes(app))};
    }

    _createPinnedList(apps) {
        const list = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        this._pinnedDragController.attachGrid(list);
        for (const app of apps) {
            const icon = app.create_icon_texture(PROGRAM_ICON_SIZE);
            const row = this._createProgramRow(app, null, icon);
            revealWindowsXpRowOnFocus(this._programsView, row);
            const slot = new St.BoxLayout();
            slot.add_child(row);
            list.add_child(slot);
            this._pinnedDragController.makeDraggable(row, icon, app, list);
        }
        return list;
    }

    _createProgramRow(app, caption = null, icon = app.create_icon_texture(PROGRAM_ICON_SIZE)) {
        const row = this._createRow({
            icon,
            title: caption ?? app.get_name(),
            subtitle: caption ? app.get_name() : null,
            styleClass: 'simple-taskbar-xp-start-program',
            onActivate: () => this._launchApp(app),
        });
        this._contextMenuController.addHandler(row, app);
        return row;
    }

    _createAllProgramsRow() {
        const content = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-start-all-programs-content',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        content.add_child(new St.Label({
            text: _('All Programs'),
            y_align: Clutter.ActorAlign.CENTER,
        }));
        content.add_child(new St.Widget({style_class: 'simple-taskbar-xp-start-all-programs-arrow'}));
        const row = this._createFlyoutRow(actions => createWindowsXpButton({
            ...actions,
            child: content,
            styleClass: 'simple-taskbar-xp-start-all-programs',
        }));
        row.accessible_name = _('All Programs');
        this._flyout.addPrograms(row);
        return row;
    }

    _createFlyoutRow(createRow) {
        const row = createRow({
            onHover: () => this._flyout.queueOpen(row),
            onActivate: () => {
                if (clickCameFromKeyboard())
                    this._flyout.openWithFocus(row);
                else
                    this._flyout.open(row);
            },
        });
        connectWindowsXpKey(row, Clutter.KEY_Right, () => this._flyout.openWithFocus(row));
        return row;
    }

    _createRow(params) {
        return createWindowsXpMenuRow(this._closingActions(params));
    }

    _createButton(params) {
        return createWindowsXpButton(this._closingActions(params));
    }

    _closingActions(params) {
        return {
            ...params,
            onHover: () => this._flyout.queueClose(),
            onActivate: () => {
                this.close(params.animateClose);
                params.onActivate();
            },
        };
    }

    _createIcon(name, size) {
        return new St.Icon({
            gicon: new Gio.FileIcon({file: this._artworkDir.get_child(name)}),
            icon_size: size,
        });
    }

    _defaultApps() {
        return [
            [_('Internet'), this._defaultApp('http')],
            [_('E-mail'), this._defaultApp('mailto')],
        ].filter(([, app]) => app);
    }

    _defaultApp(scheme) {
        const appInfo = Gio.AppInfo.get_default_for_uri_scheme(scheme);
        return appInfo ? this._appSystem.lookup_app(appInfo.get_id()) : null;
    }

    _launchApp(app) {
        this.close();
        markAppSeen(this._settings, app.get_id());
        app.open_new_window(-1);
    }

    _openFolder(folderId) {
        const path = commonFolderPath(COMMON_FOLDERS.find(({id}) => id === folderId));
        if (path)
            this._openUri(Gio.File.new_for_path(path).get_uri());
        else
            this._openFileManager();
    }

    _openNetworkPlaces() {
        Gio.AppInfo.get_default_for_type('inode/directory', true)
            ?.launch_uris(['network:///'], global.create_app_launch_context(0, -1));
    }

    _openUri(uri) {
        Gio.AppInfo.launch_default_for_uri_async(uri, global.create_app_launch_context(0, -1), null, null);
    }

    _search(text) {
        this.close(false);
        this._openSearch(text);
    }
}
