// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {sharedSettings} from '../shared/settingsRegistry.js';

const MAXIMUM_DOCUMENTS = 15;
const MAXIMUM_CANDIDATES = 40;
const DOCUMENT_ATTRIBUTES = 'standard::type,standard::display-name,standard::icon';

function parseRecentUris(contents) {
    const bookmarks = new GLib.BookmarkFile();
    bookmarks.load_from_data(contents);
    return bookmarks.get_uris()
        .filter(uri => uri.startsWith('file:') && !bookmarks.get_is_private(uri))
        .map(uri => ({uri, modified: bookmarks.get_modified_date_time(uri).to_unix()}))
        .sort((a, b) => b.modified - a.modified)
        .slice(0, MAXIMUM_CANDIDATES)
        .map(({uri}) => uri);
}

export class WindowsXpRecentDocuments {
    constructor() {
        this._privacySettings = sharedSettings('org.gnome.desktop.privacy');
        this._cancellable = null;
        this._documents = [];
    }

    destroy() {
        this._cancel();
        this._documents = null;
        this._privacySettings = null;
    }

    get enabled() {
        return this._privacySettings.get_boolean('remember-recent-files');
    }

    get documents() {
        return this._documents;
    }

    refresh() {
        this._cancel();
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        const path = GLib.build_filenamev([GLib.get_user_data_dir(), 'recently-used.xbel']);
        Gio.File.new_for_path(path).load_contents_async(cancellable, (file, result) => {
            let uris;
            try {
                const [, contents] = file.load_contents_finish(result);
                uris = parseRecentUris(contents);
            } catch (error) {
                if (error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
                if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                    console.error(error);
                uris = [];
            }
            this._loadDocuments(uris, cancellable);
        });
    }

    async _loadDocuments(uris, cancellable) {
        const results = await Promise.allSettled(uris.map(async uri => {
            const info = await Gio.File.new_for_uri(uri).query_info_async(
                DOCUMENT_ATTRIBUTES,
                Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_DEFAULT,
                cancellable
            );
            return {
                uri,
                title: info.get_display_name(),
                gicon: info.get_icon(),
                isFolder: info.get_file_type() === Gio.FileType.DIRECTORY,
            };
        }));
        if (cancellable.is_cancelled())
            return;

        this._documents = results
            .filter(({status, value}) => status === 'fulfilled' && !value.isFolder)
            .map(({value}) => value)
            .slice(0, MAXIMUM_DOCUMENTS);
    }

    _cancel() {
        this._cancellable?.cancel();
        this._cancellable = null;
    }
}
