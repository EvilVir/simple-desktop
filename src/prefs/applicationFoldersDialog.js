// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    decodePinnedFolder,
    encodePinnedFolder,
    pinnedFolderIsValid,
} from '../shared/pinnedItemFormat.js';
import {
    addColorRow,
    addComboRow,
    createPreferencesDialogButton,
    createSwitchRow,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';

const APP_FOLDERS_KEY = 'taskbar-app-folders';
const APPLICATION_FOLDER_SETTINGS = [
    'app-folder-icon-style',
    'app-folder-icon-background-color',
    'app-folder-icon-background-opacity',
    'app-folder-icon-border-color',
    'app-folder-icon-border-opacity',
    'app-folder-popup-layout',
    'app-folder-popup-animation',
    'app-folder-popup-hover-animation',
    'app-folder-popup-custom-color-enabled',
    'app-folder-popup-color',
    'app-folder-popup-transparency',
    'app-folder-popup-blur-enabled',
    'app-folder-popup-blur-mode',
    'app-folder-popup-blur-radius',
];

export function createApplicationFoldersOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Application Folders'),
        ApplicationFoldersOptionsDialog
    );
}

function readFolders(settings) {
    return settings.get_strv(APP_FOLDERS_KEY)
        .filter(pinnedFolderIsValid)
        .map(decodePinnedFolder);
}

function memberNames(folder) {
    return folder.apps
        .map(appId => Gio.DesktopAppInfo.new(appId)?.get_name())
        .filter(name => name);
}

export const ApplicationFoldersOptionsDialog = GObject.registerClass(
class ApplicationFoldersOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Application Folders'),
            width: 600,
            height: 640,
        });

        const {addGroup, connectSettings} = this._dialogContent;

        this._foldersGroup = addGroup({
            title: _('Folders'),
        });
        this._folderRows = new Map();
        this._folderSignature = null;
        connectSettings(
            settings,
            `changed::${APP_FOLDERS_KEY}`,
            () => this._syncFolders()
        );
        this._syncFolders();

        const iconGroup = addGroup({
            title: _('Folder Icon'),
        });
        addComboRow(iconGroup, settings, {
            key: 'app-folder-icon-style',
            title: _('Style'),
            subtitle: _('How the folder shows its applications on the panel'),
            choices: [
                {value: 'grid', label: _('Grid')},
                {value: 'stack', label: _('Stack')},
                {value: 'fan', label: _('Fan')},
                {value: 'fan-pair', label: _('Fan (Two Icons)')},
                {value: 'row', label: _('Row')},
                {value: 'duo', label: _('Duo')},
                {value: 'lead', label: _('Lead')},
                {value: 'coverflow', label: _('Cover Flow')},
                {value: 'coverflow-ltr', label: _('Cover Flow (Left to Right)')},
                {value: 'coverflow-rtl', label: _('Cover Flow (Right to Left)')},
                {value: 'coverflow-ttb', label: _('Cover Flow (Top to Bottom)')},
                {value: 'coverflow-btt', label: _('Cover Flow (Bottom to Top)')},
            ],
        }, connectSettings);
        addColorRow(iconGroup, settings, {
            key: 'app-folder-icon-background-color',
            title: _('Background Color'),
        }, connectSettings);
        addSliderRow(iconGroup, settings, {
            key: 'app-folder-icon-background-opacity',
            title: _('Background Opacity'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);
        addColorRow(iconGroup, settings, {
            key: 'app-folder-icon-border-color',
            title: _('Border Color'),
        }, connectSettings);
        addSliderRow(iconGroup, settings, {
            key: 'app-folder-icon-border-opacity',
            title: _('Border Opacity'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);

        const popupGroup = addGroup({
            title: _('Popup'),
        });
        addComboRow(popupGroup, settings, {
            key: 'app-folder-popup-layout',
            title: _('Layout'),
            subtitle: _('How applications are arranged in the folder popup'),
            choices: [
                {value: 'grid', label: _('Grid')},
                {value: 'list', label: _('List')},
            ],
        }, connectSettings);
        addComboRow(popupGroup, settings, {
            key: 'app-folder-popup-animation',
            title: _('Open and Close Animation'),
            subtitle: _('Animation used when the folder popup opens and closes'),
            choices: [
                {value: 'none', label: _('None')},
                {value: 'fade', label: _('Fade')},
                {value: 'zoom', label: _('Zoom')},
                {value: 'slide', label: _('Slide')},
                {value: 'pop', label: _('Pop')},
            ],
        }, connectSettings);
        addComboRow(popupGroup, settings, {
            key: 'app-folder-popup-hover-animation',
            title: _('Hover Animation'),
            subtitle: _('Animation of the application under the pointer'),
            choices: [
                {value: 'none', label: _('None')},
                {value: 'zoom', label: _('Zoom')},
                {value: 'lift', label: _('Lift')},
                {value: 'highlight', label: _('Highlight')},
            ],
        }, connectSettings);

        const backgroundGroup = addGroup({
            title: _('Background'),
        });
        const colorSwitch = createSwitchRow(settings, {
            key: 'app-folder-popup-custom-color-enabled',
            title: _('Custom Color'),
            subtitle: _('Use a chosen color instead of the light or dark theme color'),
        });
        backgroundGroup.add(colorSwitch);
        const colorRow = addColorRow(backgroundGroup, settings, {
            key: 'app-folder-popup-color',
            title: _('Background Color'),
        }, connectSettings);
        addSliderRow(backgroundGroup, settings, {
            key: 'app-folder-popup-transparency',
            title: _('Transparency'),
            subtitle: _('How see-through the folder popup is'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);
        const blurSwitch = createSwitchRow(settings, {
            key: 'app-folder-popup-blur-enabled',
            title: _('Blur'),
            subtitle: _('Blur the content behind the folder popup'),
        });
        backgroundGroup.add(blurSwitch);
        const blurModeRow = addComboRow(backgroundGroup, settings, {
            key: 'app-folder-popup-blur-mode',
            title: _('Blur Mode'),
            subtitle: _('Choose what is blurred behind the folder popup'),
            choices: [
                {value: 'static', label: _('Static (wallpaper only)')},
                {value: 'dynamic', label: _('Dynamic (windows behind too)')},
            ],
        }, connectSettings);
        const blurRadiusRow = addSliderRow(backgroundGroup, settings, {
            key: 'app-folder-popup-blur-radius',
            title: _('Blur Amount'),
            subtitle: _('Blur strength in pixels'),
            lower: 1,
            upper: 100,
        }, connectSettings);

        const syncSensitivity = () => {
            colorRow.sensitive =
                settings.get_boolean('app-folder-popup-custom-color-enabled');
            const blurEnabled =
                settings.get_boolean('app-folder-popup-blur-enabled');
            blurModeRow.sensitive = blurEnabled;
            blurRadiusRow.sensitive = blurEnabled;
        };
        connectSettings(
            settings,
            'changed::app-folder-popup-custom-color-enabled',
            syncSensitivity
        );
        connectSettings(
            settings,
            'changed::app-folder-popup-blur-enabled',
            syncSensitivity
        );
        syncSensitivity();
    }

    _syncFolders() {
        const settings = this._settings;
        if (!settings)
            return;

        const folders = readFolders(settings);
        const signature = JSON.stringify(
            folders.map(folder => [folder.id, folder.apps])
        );
        if (signature === this._folderSignature) {
            for (const folder of folders) {
                const row = this._folderRows.get(folder.id);
                if (row && row.title !== folder.name)
                    row.title = folder.name;
            }
            return;
        }

        this._folderSignature = signature;
        for (const row of this._folderRows.values())
            this._foldersGroup.remove(row);
        this._folderRows.clear();

        this._foldersGroup.description = folders.length > 0
            ? ''
            : _('Drag a pinned app onto another one to create a folder.');
        for (const folder of folders) {
            const row = this._createFolderRow(folder);
            this._folderRows.set(folder.id, row);
            this._foldersGroup.add(row);
        }
    }

    _createFolderRow(folder) {
        const row = new Adw.ExpanderRow({
            title: folder.name,
            subtitle: memberNames(folder).join(', '),
        });

        const removeButton = new Gtk.Button({
            label: _('Remove Folder'),
            tooltip_text: _('Ungroup the applications. They stay pinned.'),
            valign: Gtk.Align.CENTER,
        });
        removeButton.add_css_class('destructive-action');
        removeButton.connect('clicked', () => this._removeFolder(folder.id));
        row.add_suffix(removeButton);

        const nameRow = new Adw.EntryRow({
            title: _('Name'),
            text: folder.name,
            show_apply_button: true,
        });
        nameRow.connect('apply', () => {
            this._renameFolder(folder.id, nameRow.text.trim());
        });
        row.add_row(nameRow);
        return row;
    }

    _renameFolder(id, name) {
        const settings = this._settings;
        if (!settings)
            return;

        if (!name) {
            this._folderSignature = null;
            this._syncFolders();
            return;
        }

        settings.set_strv(APP_FOLDERS_KEY, settings.get_strv(APP_FOLDERS_KEY)
            .map(value => {
                if (!pinnedFolderIsValid(value))
                    return value;

                const folder = decodePinnedFolder(value);
                return folder.id === id
                    ? encodePinnedFolder(folder.id, name, folder.apps)
                    : value;
            }));
    }

    _removeFolder(id) {
        const settings = this._settings;
        if (!settings)
            return;

        settings.set_strv(APP_FOLDERS_KEY, settings.get_strv(APP_FOLDERS_KEY)
            .filter(value => !pinnedFolderIsValid(value) ||
                decodePinnedFolder(value).id !== id));
    }

    _resetKeys() {
        return APPLICATION_FOLDER_SETTINGS;
    }
}
);
