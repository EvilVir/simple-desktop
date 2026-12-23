// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {folderIconMembers, isSingleIconStyle} from '../shared/folderIconStyles.js';
import {appFolderStyleOverlaps} from '../shared/pinnedItemFormat.js';
import {TaskbarAppFolderIcon} from './taskbarAppFolderIcon.js';

export const APP_FOLDER_ID_PREFIX = 'app-folder:';

export const TaskbarAppFolderApp = GObject.registerClass({
    Signals: {
        changed: {},
        'windows-changed': {},
        // The member iconApp() gives changed.
        'icon-app-changed': {},
    },
}, class TaskbarAppFolderApp extends GObject.Object {
    constructor({id, name, iconAppearance, getInterestingWindows}) {
        super();
        this._simpleTaskbarAppFolder = true;
        this.folderId = id;
        this._id = `${APP_FOLDER_ID_PREFIX}${id}`;
        this._name = name;
        this._apps = [];
        this._appSignals = [];
        this._icons = new Set();
        this._iconAppearance = iconAppearance;
        this._getInterestingWindows = getInterestingWindows;
        this._iconApp = null;
    }

    get state() {
        return this.get_state();
    }

    get icon() {
        return this.iconApp()?.icon ?? null;
    }

    // The member that stands for the folder, whose icon and dominant color
    // the folder takes: the one a single-icon arrangement shows (its icon
    // position among the members Hide leaves shown), else the first.
    iconApp() {
        const {style, iconPosition, inactiveStyle} = this._iconAppearance;
        const hidden = isSingleIconStyle(style) && inactiveStyle === 'hide' ? this._inactiveApps() : null;
        return folderIconMembers(style, iconPosition, this._apps, hidden)[0] ?? null;
    }

    _syncIconApp() {
        const app = this.iconApp();
        if (app === this._iconApp)
            return;

        this._iconApp = app;
        this.emit('icon-app-changed');
    }

    get_id() {
        return this._id;
    }

    get_name() {
        return this._name;
    }

    get_state() {
        return this._apps.some(app => app.state === Shell.AppState.RUNNING)
            ? Shell.AppState.RUNNING
            : Shell.AppState.STOPPED;
    }

    get_windows() {
        const windows = new Set();
        for (const app of this._apps) {
            for (const window of app.get_windows())
                windows.add(window);
        }
        return [...windows];
    }

    getMemberApps() {
        return [...this._apps];
    }

    getMemberIds() {
        return this._apps.map(app => app.get_id());
    }

    isMember(app) {
        return this._apps.includes(app);
    }

    is_window_backed() {
        return false;
    }

    can_open_new_window() {
        return false;
    }

    open_new_window() {
    }

    activate() {
    }

    request_quit() {
        return false;
    }

    get_actions() {
        return [];
    }

    create_icon_texture(iconSize) {
        const icon = new TaskbarAppFolderIcon(iconSize, this._iconAppearance);
        icon.setApps(this._iconApps());
        icon.setInactiveApps(this._inactiveApps());
        this._icons.add(icon);
        icon.connect('destroy', () => this._icons?.delete(icon));
        return icon;
    }

    setIconAppearance(appearance) {
        this._iconAppearance = appearance;
        const inactive = this._inactiveApps();
        const apps = this._iconApps();
        for (const icon of this._icons) {
            icon.setAppearance(appearance);
            icon.setApps(apps);
            icon.setInactiveApps(inactive);
        }
        this._syncIconApp();
    }

    refreshActivity() {
        const inactive = this._inactiveApps();
        const apps = this._iconApps();
        for (const icon of this._icons) {
            icon.setApps(apps);
            icon.setInactiveApps(inactive);
        }
        this._syncIconApp();
    }

    update(name, apps) {
        const nameChanged = name !== this._name;
        const appsChanged = apps.length !== this._apps.length ||
            apps.some((app, index) => app !== this._apps[index]);
        this._name = name;
        if (appsChanged)
            this._setApps(apps);
        if (nameChanged || appsChanged)
            this.emit('changed');
    }

    destroy() {
        this._disconnectApps();
        for (const icon of this._icons)
            icon.setApps([]);
        this._icons.clear();
        this._icons = null;
        this._getInterestingWindows = null;
        this._apps = [];
        this._iconApp = null;
    }

    _setApps(apps) {
        const previousWindows = this.get_windows();
        this._disconnectApps();
        this._apps = [...apps];
        for (const app of this._apps) {
            this._appSignals.push([app, app.connect('windows-changed', () => {
                this.refreshActivity();
                this.emit('windows-changed');
            })]);
        }
        this.refreshActivity();

        const windows = this.get_windows();
        if (windows.length !== previousWindows.length ||
            windows.some(window => !previousWindows.includes(window)))
            this.emit('windows-changed');
    }

    // Members are only marked while at least one of them is running, so a
    // folder without running applications keeps its normal look.
    _inactiveApps() {
        if (this._iconAppearance.inactiveStyle === 'none')
            return new Set();

        const idle = this._apps.filter(
            app => this._getInterestingWindows(app).length === 0
        );
        return idle.length === this._apps.length ? new Set() : new Set(idle);
    }

    // With reordering, running members come first by recent use (the order of
    // the Alt+Tab list) and the others keep their folder order behind them.
    _iconApps() {
        if (!this._iconAppearance.reorder ||
            !appFolderStyleOverlaps(this._iconAppearance.style))
            return this._apps;

        const recent = global.display.get_tab_list(Meta.TabList.NORMAL, null);
        const positions = new Map(recent.map((window, index) => [window, index]));
        const rank = app => {
            const windows = this._getInterestingWindows(app);
            if (windows.length === 0)
                return -1;

            let first = recent.length;
            for (const window of windows)
                first = Math.min(first, positions.get(window) ?? recent.length);
            return first;
        };
        const ranked = this._apps.map(app => ({app, rank: rank(app)}));
        const running = ranked.filter(entry => entry.rank >= 0).sort((a, b) => a.rank - b.rank);
        const idle = ranked.filter(entry => entry.rank < 0);
        return [...running, ...idle].map(entry => entry.app);
    }

    _disconnectApps() {
        for (const [app, id] of this._appSignals)
            app.disconnect(id);
        this._appSignals = [];
    }
});
