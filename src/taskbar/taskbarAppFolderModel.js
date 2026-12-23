// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {
    decodePinnedFolder,
    encodePinnedFolder,
    folderPopupShows,
    knownFolderIconPosition,
    knownFolderStyle,
    pinnedFolderIsValid,
} from '../shared/pinnedItemFormat.js';
import {TaskbarAppFolderApp} from './taskbarAppFolderApp.js';
import {
    APP_FOLDER_ICON_SETTING_KEYS,
    appFolderIconAppearance,
} from './taskbarAppFolderIcon.js';

const APP_FOLDERS_KEY = 'taskbar-app-folders';
const FAVORITES_KEY = 'favorite-apps';
const MINIMUM_MEMBERS = 2;

function sameIds(left, right) {
    return left.length === right.length &&
        left.every((id, index) => id === right[index]);
}

export class TaskbarAppFolderModel extends EventEmitter {
    constructor({settings, favorites, defaultFolderName, getInterestingWindows, isLightTheme}) {
        super();
        this._settings = settings;
        this._favorites = favorites;
        this._defaultFolderName = defaultFolderName;
        this._getInterestingWindows = getInterestingWindows;
        this._isLightTheme = isLightTheme;
        this._light = false;
        this._iconAppearance = null;
        this._folders = null;
        this._folderApps = new Map();
        this._syncId = 0;
    }

    enable() {
        this._settings.connectObject(`changed::${APP_FOLDERS_KEY}`, () => {
            this._folders = null;
            this._dropStaleFolderApps();
            this._syncIconAppearances();
            this._queueSync();
            this.emit('changed');
        }, this);
        this._favorites.connectObject('changed', () => this._queueSync(), this);
        for (const key of APP_FOLDER_ICON_SETTING_KEYS) {
            this._settings.connectObject(`changed::${key}`, () => {
                this._iconAppearance = null;
                this._syncIconAppearances();
            }, this);
        }
        this._queueSync();
    }

    destroy() {
        if (this._syncId) {
            GLib.Source.remove(this._syncId);
            this._syncId = 0;
        }
        this._favorites.disconnectObject(this);
        this._settings.disconnectObject(this);
        for (const app of this._folderApps.values())
            app.destroy();
        this._folderApps.clear();
        this._folderApps = null;
        this._folders = null;
        this._iconAppearance = null;
        this._defaultFolderName = null;
        this._getInterestingWindows = null;
        this._isLightTheme = null;
        this._favorites = null;
        this._settings = null;
    }

    getFolders() {
        if (!this._folders)
            this._folders = this._readFolders();
        return this._folders;
    }

    getFolder(folderId) {
        return this.getFolders().find(folder => folder.id === folderId) ??
            null;
    }

    getFolderForApp(appId) {
        return this.getFolders().find(folder =>
            folder.apps.includes(appId)
        ) ?? null;
    }

    hasFolders() {
        return this.getFolders().length > 0;
    }

    canReorderFavorites() {
        return global.settings.is_writable(FAVORITES_KEY);
    }

    collapse(apps) {
        const appsById = new Map(apps.map(app => [app.get_id(), app]));
        const memberIds = new Set();
        const folderAppsByFirstMember = new Map();
        for (const folder of this.getFolders()) {
            const members = folder.apps
                .filter(id => appsById.has(id) && !memberIds.has(id))
                .map(id => appsById.get(id));
            if (members.length < MINIMUM_MEMBERS) {
                this._folderApps.get(folder.id)?.update(folder.name, []);
                continue;
            }

            for (const app of members)
                memberIds.add(app.get_id());
            const first = apps.find(app => members.includes(app));
            folderAppsByFirstMember.set(
                first.get_id(),
                this._folderApp(folder, members)
            );
        }

        if (memberIds.size === 0)
            return {apps, memberIds};

        const collapsed = [];
        for (const app of apps) {
            const appId = app.get_id();
            const folderApp = folderAppsByFirstMember.get(appId);
            if (folderApp)
                collapsed.push(folderApp);
            else if (!memberIds.has(appId))
                collapsed.push(app);
        }
        return {apps: collapsed, memberIds};
    }

    expandAppIds(appIds) {
        return appIds.flatMap(appId => {
            const folderApp = [...this._folderApps.values()].find(app =>
                app.get_id() === appId
            );
            return folderApp ? folderApp.getMemberIds() : [appId];
        });
    }

    createFolder(targetAppId, sourceAppId, name = this._defaultFolderName) {
        if (targetAppId === sourceAppId || !this.canReorderFavorites() ||
            !this._favorites.isFavorite(targetAppId) ||
            !this._favorites.isFavorite(sourceAppId))
            return null;

        const targetFolder = this.getFolderForApp(targetAppId);
        if (targetFolder) {
            return this.addApp(targetFolder.id, sourceAppId)
                ? targetFolder.id
                : null;
        }

        const folders = this._withoutApp(this.getFolders(), sourceAppId);
        const folder = {
            id: GLib.uuid_string_random(),
            name,
            apps: [targetAppId, sourceAppId],
        };
        folders.push(folder);
        this._moveFavoritesAfter(targetAppId, [sourceAppId]);
        this._writeFolders(folders);
        return folder.id;
    }

    addApp(folderId, appId) {
        const folder = this.getFolder(folderId);
        if (!folder || folder.apps.includes(appId) ||
            !this.canReorderFavorites() ||
            !this._favorites.isFavorite(appId))
            return false;

        const folders = this._withoutApp(this.getFolders(), appId);
        const target = folders.find(candidate => candidate.id === folderId);
        target.apps = [...target.apps, appId];
        this._moveFavoritesAfter(folder.apps.at(-1), [appId]);
        this._writeFolders(folders);
        return true;
    }

    removeApp(appId, favoriteIndex = -1) {
        const folder = this.getFolderForApp(appId);
        if (!folder)
            return false;

        const ids = this._favoriteIds().filter(id => id !== appId);
        if (favoriteIndex < 0) {
            const lastMember = folder.apps
                .filter(id => id !== appId && ids.includes(id))
                .map(id => ids.indexOf(id));
            favoriteIndex = lastMember.length > 0
                ? Math.max(...lastMember) + 1
                : ids.length;
        }
        ids.splice(Math.min(favoriteIndex, ids.length), 0, appId);
        this._writeFavoriteIds(ids);
        this._writeFolders(this._withoutApp(this.getFolders(), appId));
        return true;
    }

    renameFolder(folderId, name) {
        const folders = this.getFolders().map(folder => ({...folder}));
        const folder = folders.find(candidate => candidate.id === folderId);
        name = name.trim() || this._defaultFolderName;
        if (!folder || folder.name === name)
            return false;

        folder.name = name;
        this._writeFolders(folders);
        return true;
    }

    setFolderStyle(folderId, style) {
        const folders = this.getFolders().map(folder => ({...folder}));
        const folder = folders.find(candidate => candidate.id === folderId);
        if (!folder || (folder.style ?? '') === style)
            return false;

        if (style)
            folder.style = style;
        else
            delete folder.style;
        this._writeFolders(folders);
        return true;
    }

    setFolderFallback(folderId, fallback) {
        const folders = this.getFolders().map(folder => ({...folder}));
        const folder = folders.find(candidate => candidate.id === folderId);
        if (!folder || (folder.fallback ?? '') === fallback)
            return false;

        if (fallback)
            folder.fallback = fallback;
        else
            delete folder.fallback;
        this._writeFolders(folders);
        return true;
    }

    setFolderLayout(folderId, layout) {
        const folders = this.getFolders().map(folder => ({...folder}));
        const folder = folders.find(candidate => candidate.id === folderId);
        if (!folder || (folder.layout ?? '') === layout)
            return false;

        if (layout)
            folder.layout = layout;
        else
            delete folder.layout;
        this._writeFolders(folders);
        return true;
    }

    folderPopupShows(folderId, field) {
        return folderPopupShows(this.getFolder(folderId), field, this._settings);
    }

    // shown true or false overrides the setting for this folder, null
    // follows it again.
    setFolderPopupShows(folderId, field, shown) {
        const folders = this.getFolders().map(folder => ({...folder}));
        const folder = folders.find(candidate => candidate.id === folderId);
        if (!folder || (folder[field] ?? null) === shown)
            return false;

        if (shown === null)
            delete folder[field];
        else
            folder[field] = shown;
        this._writeFolders(folders);
        return true;
    }

    reorderMembers(folderId, appIds) {
        const folder = this.getFolder(folderId);
        const shown = new Set(appIds);
        if (!folder || !this.canReorderFavorites() ||
            !this._settings.is_writable(APP_FOLDERS_KEY) ||
            shown.size !== appIds.length ||
            !appIds.every(id => folder.apps.includes(id)))
            return false;

        // Members that are not shown keep their slots between the others.
        let next = 0;
        const apps = folder.apps.map(id => shown.has(id) ? appIds[next++] : id);
        if (sameIds(apps, folder.apps))
            return false;

        const favorites = this._favoriteIds();
        const first = favorites.findIndex(id => apps.includes(id));
        const others = favorites.filter(id => !apps.includes(id));
        others.splice(first, 0, ...apps.filter(id => favorites.includes(id)));
        this._writeFolders(this.getFolders().map(candidate =>
            candidate.id === folderId ? {...candidate, apps} : candidate
        ));
        this._writeFavoriteIds(others);
        return true;
    }

    removeFolder(folderId) {
        const folders = this.getFolders().filter(folder =>
            folder.id !== folderId
        );
        if (folders.length === this.getFolders().length)
            return false;

        this._writeFolders(folders);
        return true;
    }

    reorderFavorites(appIds) {
        const expanded = this.expandAppIds(appIds);
        const visible = new Set(expanded);
        const ids = this._favoriteIds();
        let next = 0;
        const reordered = ids.map(id => visible.has(id) ? null : id);
        for (let index = 0; index < ids.length; index++) {
            if (reordered[index] === null)
                reordered[index] = expanded[next++];
        }
        this._writeFavoriteIds([
            ...reordered.filter(id => id !== null && id !== undefined),
            ...expanded.slice(next),
        ]);
    }

    _readFolders() {
        const folders = [];
        const seenFolders = new Set();
        const seenApps = new Set();
        for (const value of this._settings.get_strv(APP_FOLDERS_KEY)) {
            if (!pinnedFolderIsValid(value))
                continue;

            const folder = decodePinnedFolder(value);
            if (seenFolders.has(folder.id))
                continue;

            seenFolders.add(folder.id);
            const apps = folder.apps.filter(appId => {
                if (seenApps.has(appId))
                    return false;
                seenApps.add(appId);
                return true;
            });
            folders.push({...folder, apps});
        }
        return folders;
    }

    _writeFolders(folders) {
        const values = folders
            .filter(folder => folder.apps.length >= MINIMUM_MEMBERS)
            .map(({id, name, apps, ...fields}) =>
                encodePinnedFolder(id, name, apps, fields)
            );
        if (sameIds(values, this._settings.get_strv(APP_FOLDERS_KEY)))
            return;

        this._settings.set_strv(APP_FOLDERS_KEY, values);
    }

    _withoutApp(folders, appId) {
        return folders.map(folder => ({
            ...folder,
            apps: folder.apps.filter(id => id !== appId),
        }));
    }

    _favoriteIds() {
        return global.settings.get_strv(FAVORITES_KEY);
    }

    _writeFavoriteIds(ids) {
        if (!global.settings.is_writable(FAVORITES_KEY) ||
            sameIds(ids, this._favoriteIds()))
            return;

        global.settings.set_strv(FAVORITES_KEY, ids);
    }

    _moveFavoritesAfter(anchorId, appIds) {
        const ids = this._favoriteIds().filter(id => !appIds.includes(id));
        const anchorIndex = ids.indexOf(anchorId);
        if (anchorIndex < 0)
            return;

        ids.splice(anchorIndex + 1, 0, ...appIds);
        this._writeFavoriteIds(ids);
    }

    _folderApp(folder, members) {
        let folderApp = this._folderApps.get(folder.id);
        if (!folderApp) {
            folderApp = new TaskbarAppFolderApp({
                id: folder.id,
                name: folder.name,
                iconAppearance: this._folderIconAppearance(folder),
                getInterestingWindows: app => this._getInterestingWindows(app),
            });
            this._folderApps.set(folder.id, folderApp);
        }
        folderApp.update(folder.name, members);
        return folderApp;
    }

    _getIconAppearance() {
        this._iconAppearance ??= appFolderIconAppearance(this._settings, this._light);
        return this._iconAppearance;
    }

    _folderIconAppearance(folder) {
        const appearance = this._getIconAppearance();
        const style = knownFolderStyle(folder.style);
        const customIcon = folder.icon || appearance.customIcon;
        const iconPosition = knownFolderIconPosition(folder.iconPosition) ?? appearance.iconPosition;
        return {...appearance, ...style ? {style} : {}, customIcon, iconPosition};
    }

    refreshActivity() {
        for (const folderApp of this._folderApps.values())
            folderApp.refreshActivity();
    }

    // The folder icons take the colors of a new theme of their panel.
    syncTheme() {
        const light = this._isLightTheme();
        if (light === this._light)
            return;

        this._light = light;
        this._iconAppearance = null;
        this._syncIconAppearances();
    }

    _syncIconAppearances() {
        for (const [id, folderApp] of this._folderApps) {
            const folder = this.getFolder(id);
            if (folder)
                folderApp.setIconAppearance(this._folderIconAppearance(folder));
        }
    }

    _dropStaleFolderApps() {
        const ids = new Set(this.getFolders().map(folder => folder.id));
        for (const [id, folderApp] of this._folderApps) {
            if (ids.has(id))
                continue;

            folderApp.update(folderApp.get_name(), []);
            this._folderApps.delete(id);
        }
    }

    _queueSync() {
        if (this._syncId)
            return;

        this._syncId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._syncId = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Only unpinned members are pruned. Members whose application cannot be
    // resolved stay stored, so a package update that briefly removes the
    // desktop file does not take the application out of its folder.
    _sync() {
        const favoriteIds = this._favoriteIds();
        const favoriteSet = new Set(favoriteIds);
        const folders = this.getFolders().map(folder => ({
            ...folder,
            apps: folder.apps.filter(appId => favoriteSet.has(appId)),
        }));
        this._writeFolders(folders);

        const memberFolders = new Map();
        for (const folder of folders) {
            if (folder.apps.length < MINIMUM_MEMBERS)
                continue;
            for (const appId of folder.apps)
                memberFolders.set(appId, folder);
        }
        const emitted = new Set();
        const ids = [];
        for (const appId of favoriteIds) {
            const folder = memberFolders.get(appId);
            if (!folder) {
                ids.push(appId);
                continue;
            }
            if (emitted.has(folder))
                continue;

            emitted.add(folder);
            ids.push(...folder.apps);
        }
        this._writeFavoriteIds(ids);
    }
}
