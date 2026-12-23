// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import GioUnix from 'gi://GioUnix';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {FOLDER_ICON_STYLE_CHOICES, isSingleIconStyle} from '../shared/folderIconStyles.js';
import {
    decodePinnedFolder,
    encodePinnedFolder,
    knownFolderFallback,
    knownFolderIconPosition,
    knownFolderLayout,
    knownFolderStyle,
    pinnedFolderIsValid,
} from '../shared/pinnedItemFormat.js';
import {addApplicationFoldersPreview} from './applicationFoldersPreview.js';
import {addFolderIconChooser} from './folderIconChooser.js';
import {folderIconPositionRow} from './folderIconPositionRow.js';
import {addCardGroup, addIcon, expanderRows} from './panelShapeRows.js';
import {
    APP_ICON_HOVER_ANIMATION,
    FOLDER_HOVER_ANIMATION_SETTINGS,
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
} from '../shared/applicationAnimations.js';
import {addHoverAnimationRows} from './hoverAnimationRows.js';
import {
    addComboExpanderRow,
    addComboRow,
} from './preferencesWidgets.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {SymbolicIconChooserDialog} from './symbolicIconChooser.js';
import {addSliderRow} from './sliderRow.js';

const APP_FOLDERS_KEY = 'taskbar-app-folders';

function readFolders(settings) {
    return settings.get_strv(APP_FOLDERS_KEY)
        .filter(pinnedFolderIsValid)
        .map(decodePinnedFolder);
}

function folderStyle(settings, id) {
    return knownFolderStyle(
        readFolders(settings).find(folder => folder.id === id)?.style
    );
}

function folderIcon(settings, id) {
    const icon = readFolders(settings).find(folder => folder.id === id)?.icon;
    return typeof icon === 'string' ? icon : '';
}

// The folder's own icon position, or null while it follows the style.
function folderIconPosition(settings, id) {
    return knownFolderIconPosition(
        readFolders(settings).find(folder => folder.id === id)?.iconPosition
    );
}

function folderFallback(settings, id) {
    return knownFolderFallback(
        readFolders(settings).find(folder => folder.id === id)?.fallback
    );
}

function folderLayout(settings, id) {
    return knownFolderLayout(
        readFolders(settings).find(folder => folder.id === id)?.layout
    );
}

// The folder's own choice for the names its popup shows: '' follows the
// setting of the style.
function folderNames(settings, id, field) {
    const shown = readFolders(settings).find(folder => folder.id === id)?.[field];
    return typeof shown === 'boolean' ? shown ? 'on' : 'off' : '';
}

function updateFolder(settings, id, change) {
    const values = settings.get_strv(APP_FOLDERS_KEY);
    const updated = values.map(value => {
        if (!pinnedFolderIsValid(value))
            return value;

        const folder = decodePinnedFolder(value);
        if (folder.id !== id)
            return value;

        const {id: folderId, name, apps, ...fields} = change(folder);
        return encodePinnedFolder(folderId, name, apps, fields);
    });
    if (updated.some((value, index) => value !== values[index]))
        settings.set_strv(APP_FOLDERS_KEY, updated);
}

function folderActionChoices() {
    return [
        {value: 'open-popup', label: _('Open Folder')},
        {value: 'window-action', label: _('Window Action')},
        {value: 'menu', label: _('Folder Menu')},
        {value: 'kill-processes', label: _('Kill all processes')},
        {value: 'none', label: _('Nothing')},
    ];
}

function memberNames(folder) {
    return folder.apps
        .map(appId => GioUnix.DesktopAppInfo.new(appId)?.get_name())
        .filter(name => name);
}

// One section of the page: a card with a collapsible row holding its rows.
function addSection(page, {title, tooltip = null, iconName}) {
    const card = addCardGroup(page);
    const expander = new Adw.ExpanderRow({title, tooltip_text: tooltip});
    card.add(addIcon(expander, iconName));
    return {expander, ...expanderRows(expander)};
}

class FolderListGroup {
    constructor({window, section, settings, connectSettings}) {
        this._window = window;
        this._section = section;
        this._settings = settings;
        this._folderRows = new Map();
        this._folderSignature = null;
        this._rowTracker = new SettingsSignalTracker();
        connectSettings(
            settings,
            `changed::${APP_FOLDERS_KEY}`,
            () => this._syncFolders()
        );
        window.connect('close-request', () => {
            this.destroy();
        });
        this._syncFolders();
    }

    destroy() {
        this._rowTracker?.destroy();
        this._rowTracker = null;
    }

    _syncFolders() {
        if (!this._rowTracker)
            return;

        const folders = readFolders(this._settings);
        const signature = JSON.stringify(
            folders.map(folder => [folder.id, folder.apps])
        );
        if (signature === this._folderSignature) {
            for (const folder of folders) {
                const row = this._folderRows.get(folder.id);
                if (!row || row.title === folder.name)
                    continue;

                if (row._nameRow.text === row.title)
                    row._nameRow.text = folder.name;
                row.title = folder.name;
            }
            return;
        }

        this._folderSignature = signature;
        this._rowTracker.destroy();
        this._rowTracker = new SettingsSignalTracker();
        for (const row of this._folderRows.values())
            this._section.remove(row);
        this._folderRows.clear();

        this._section.expander.subtitle = folders.length > 0
            ? ''
            : _('Drag a pinned app onto another one to create a folder.');
        const connectRowSettings = (object, signal, callback) =>
            this._rowTracker.connect(object, signal, callback);
        for (const folder of folders) {
            const row = this._createFolderRow(folder, connectRowSettings);
            this._folderRows.set(folder.id, row);
            this._section.add(row);
        }
    }

    _createFolderRow(folder, connectRowSettings) {
        const row = new Adw.ExpanderRow({
            title: folder.name,
            subtitle: memberNames(folder).join(', '),
        });

        const removeButton = new Gtk.Button({
            icon_name: 'user-trash-symbolic',
            tooltip_text: _('Remove the folder. Its applications stay pinned.'),
            valign: Gtk.Align.CENTER,
        });
        removeButton.add_css_class('flat');
        removeButton.update_property([Gtk.AccessibleProperty.LABEL], [_('Remove Folder')]);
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
        row._nameRow = nameRow;

        addComboRow(null, this._settings, {
            key: APP_FOLDERS_KEY,
            title: _('Automatic icon'),
            subtitle: _('Overrides the arrangement of the Folder icons style'),
            choices: [
                {value: '', label: _('Default')},
                ...FOLDER_ICON_STYLE_CHOICES.map(([value, label]) => ({value, label: _(label)})),
            ],
            getValue: () => folderStyle(this._settings, folder.id),
            setValue: value => this._setFolderStyle(folder.id, value),
            addRow: styleRow => row.add_row(styleRow),
        }, connectRowSettings);
        row.add_row(this._createCustomIconRow(folder, connectRowSettings));
        row.add_row(this._createIconPositionRow(folder, connectRowSettings));
        addComboRow(null, this._settings, {
            key: APP_FOLDERS_KEY,
            title: _('When no apps are running'),
            subtitle: _('Overrides the setting under Actions'),
            choices: [
                {value: '', label: _('Default')},
                {value: 'open-popup', label: _('Open Folder')},
                {value: 'none', label: _('Nothing')},
                {value: 'launch-first', label: _('Open First App')},
            ],
            getValue: () => folderFallback(this._settings, folder.id),
            setValue: value => this._setFolderFallback(folder.id, value),
            addRow: fallbackRow => row.add_row(fallbackRow),
        }, connectRowSettings);
        addComboRow(null, this._settings, {
            key: APP_FOLDERS_KEY,
            title: _('Popup layout'),
            subtitle: _('Overrides the layout set on the Appearance page'),
            choices: [
                {value: '', label: _('Default')},
                {value: 'grid', label: _('Grid')},
                {value: 'list', label: _('List')},
            ],
            getValue: () => folderLayout(this._settings, folder.id),
            setValue: value => this._setFolderLayout(folder.id, value),
            addRow: layoutRow => row.add_row(layoutRow),
        }, connectRowSettings);
        for (const [field, title] of [
            ['showAppNames', _('Show app names')],
            ['showFolderName', _('Show folder name')],
        ]) {
            addComboRow(null, this._settings, {
                key: APP_FOLDERS_KEY,
                title,
                subtitle: _('Overrides the setting on the Appearance page'),
                choices: [
                    {value: '', label: _('Default')},
                    {value: 'on', label: _('On')},
                    {value: 'off', label: _('Off')},
                ],
                getValue: () => folderNames(this._settings, folder.id, field),
                setValue: value => this._setFolderNames(folder.id, field, value),
                addRow: namesRow => row.add_row(namesRow),
            }, connectRowSettings);
        }
        return row;
    }

    _renameFolder(id, name) {
        if (!name) {
            this._folderSignature = null;
            this._syncFolders();
            return;
        }

        updateFolder(this._settings, id, folder => ({...folder, name}));
    }

    // The folder's own icon, shown by the Custom Icon style.
    _createCustomIconRow(folder, connectRowSettings) {
        const iconRow = new Adw.ActionRow({
            title: _('Custom Icon'),
            subtitle: _('Theme icon or image file shown by the Custom Icon style'),
        });
        const themeButton = new Gtk.Button({label: _('Theme Icon…'), valign: Gtk.Align.CENTER});
        themeButton.connect('clicked', () => {
            new SymbolicIconChooserDialog({
                parent: this._window,
                symbolic: false,
                onChosen: name => this._setFolderIcon(folder.id, name),
            }).present();
        });
        iconRow.add_suffix(themeButton);
        const showIcon = addFolderIconChooser(iconRow, {
            browseLabel: _('Image…'),
            write: icon => this._setFolderIcon(folder.id, icon),
        });
        const sync = () => {
            showIcon(folderIcon(this._settings, folder.id));
            const style = folderStyle(this._settings, folder.id) ||
                this._settings.get_string('app-folder-icon-style');
            iconRow.visible = style === 'custom';
        };
        connectRowSettings(this._settings, `changed::${APP_FOLDERS_KEY}`, sync);
        connectRowSettings(this._settings, 'changed::app-folder-icon-style', sync);
        sync();
        return iconRow;
    }

    // The folder's own icon position, shown while its arrangement shows a
    // single icon. Until it has one the row shows the position of the style;
    // the restore button drops the folder's own.
    _createIconPositionRow(folder, connectRowSettings) {
        const {row, show} = folderIconPositionRow({
            title: _('Icon position'),
            value: folderIconPosition(this._settings, folder.id) ??
                this._settings.get_int('app-folder-icon-position'),
            write: position => this._setFolderIconPosition(folder.id, position),
        });
        const restore = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: _('Use the position of the Folder icons style'),
            valign: Gtk.Align.CENTER,
        });
        restore.add_css_class('flat');
        restore.update_property([Gtk.AccessibleProperty.LABEL], [restore.tooltip_text]);
        restore.connect('clicked', () => this._setFolderIconPosition(folder.id, null));
        row.add_suffix(restore);
        const sync = () => {
            const own = folderIconPosition(this._settings, folder.id);
            show(own ?? this._settings.get_int('app-folder-icon-position'));
            restore.visible = own !== null;
            row.subtitle = own === null
                ? _('Follows the Folder icons style. 1 is the first app, -1 the last')
                : _('Overrides the Folder icons style. 1 is the first app, -1 the last');
            const style = folderStyle(this._settings, folder.id) ||
                this._settings.get_string('app-folder-icon-style');
            row.visible = isSingleIconStyle(style);
        };
        for (const key of [APP_FOLDERS_KEY, 'app-folder-icon-style', 'app-folder-icon-position'])
            connectRowSettings(this._settings, `changed::${key}`, sync);
        sync();
        return row;
    }

    _setFolderIconPosition(id, position) {
        updateFolder(this._settings, id, ({iconPosition: _position, ...folder}) =>
            position === null ? folder : {...folder, iconPosition: position});
    }

    _setFolderIcon(id, icon) {
        updateFolder(this._settings, id, ({icon: _icon, ...folder}) =>
            icon ? {...folder, icon} : folder);
    }

    _setFolderStyle(id, style) {
        updateFolder(this._settings, id, ({style: _style, ...folder}) =>
            style ? {...folder, style} : folder);
    }

    _setFolderFallback(id, fallback) {
        updateFolder(this._settings, id, ({fallback: _fallback, ...folder}) =>
            fallback ? {...folder, fallback} : folder);
    }

    _setFolderLayout(id, layout) {
        updateFolder(this._settings, id, ({layout: _layout, ...folder}) =>
            layout ? {...folder, layout} : folder);
    }

    _setFolderNames(id, field, value) {
        updateFolder(this._settings, id, ({[field]: _shown, ...folder}) =>
            value ? {...folder, [field]: value === 'on'} : folder);
    }

    _removeFolder(id) {
        this._settings.set_strv(APP_FOLDERS_KEY, this._settings.get_strv(APP_FOLDERS_KEY)
            .filter(value => !pinnedFolderIsValid(value) ||
                decodePinnedFolder(value).id !== id));
    }
}

function addFolderPopupAnimationGroup(page, settings, connectSettings) {
    const animationGroup = addCardGroup(page, {title: _('Folder popup')});
    const animationRow = addComboExpanderRow(animationGroup, settings, {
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
    addSliderRow({add: row => animationRow.add_row(row)}, settings, {
        key: 'app-folder-popup-animation-duration',
        title: _('Animation Duration'),
        subtitle: _('How long the folder popup takes to open and close'),
        lower: 0,
        upper: 1000,
        step: 10,
        unit: 'ms',
    }, connectSettings);
    const hoverRow = addComboExpanderRow(animationGroup, settings, {
        key: FOLDER_HOVER_ANIMATION_TYPE_KEY,
        title: _('Hover Animation'),
        subtitle: _('Animation of the applications under the pointer'),
        choices: [
            {value: APP_ICON_HOVER_ANIMATION.NONE, label: _('None')},
            {value: APP_ICON_HOVER_ANIMATION.SIMPLE, label: _('Simple')},
            {value: APP_ICON_HOVER_ANIMATION.RIPPLE, label: _('Ripple')},
            {value: APP_ICON_HOVER_ANIMATION.MAGNIFY, label: _('Magnify')},
        ],
    }, connectSettings);
    addHoverAnimationRows(hoverRow, settings, connectSettings, {
        typeKey: FOLDER_HOVER_ANIMATION_TYPE_KEY,
        keys: FOLDER_HOVER_ANIMATION_SETTINGS,
        travelTooltip: _('Movement away from the panel or Dock as a percentage of icon size'),
    })(true);
}

// The Dock tab previews the folders on the Dock, the Panel tab on the panel.
export function addApplicationFoldersPage({
    window, page, animationsPage, settings, connectSettings, dock, previewTheme,
}) {
    addApplicationFoldersPreview(page, settings, connectSettings, {dock, previewTheme});

    new FolderListGroup({
        window,
        section: addSection(page, {
            title: _('Folders'),
            iconName: 'folder-open-symbolic',
        }),
        settings,
        connectSettings,
    });

    const actionsGroup = addSection(page, {
        title: _('Actions'),
        tooltip: _('Window Action runs the application click action on the windows of all applications in the folder.'),
        iconName: 'input-mouse-symbolic',
    });
    const actionRow = (key, title, subtitle) => addComboRow(actionsGroup, settings, {
        key,
        title,
        subtitle,
        choices: folderActionChoices(),
    }, connectSettings);
    actionRow(
        'app-folder-left-click-action',
        _('Left Click'),
        _('Runs when the folder is clicked with the left button')
    );
    actionRow(
        'app-folder-long-press-action',
        _('Long Left Click'),
        _('Hold the left button on the folder')
    );
    const longPressDurationRow = addSliderRow(actionsGroup, settings, {
        key: 'app-folder-long-press-duration',
        title: _('Long Press Duration'),
        subtitle: _('How long to hold before the long left click runs'),
        lower: 200,
        upper: 2000,
        unit: 'ms',
    }, connectSettings);
    actionRow(
        'app-folder-middle-click-action',
        _('Middle Click'),
        _('Runs when the folder is clicked with the middle button')
    );
    actionRow(
        'app-folder-right-click-action',
        _('Right Click'),
        _('Runs when the folder is clicked with the right button')
    );
    actionRow(
        'app-folder-hover-action',
        _('Hover'),
        _('Runs when the pointer rests on the folder')
    );
    const hoverDelayRow = addSliderRow(actionsGroup, settings, {
        key: 'app-folder-hover-duration',
        title: _('Hover Delay'),
        subtitle: _('How long the pointer rests on the folder before the action runs'),
        lower: 0,
        upper: 2000,
        unit: 'ms',
    }, connectSettings);
    const fallbackRow = addComboRow(actionsGroup, settings, {
        key: 'app-folder-window-action-fallback',
        title: _('When no apps are running'),
        subtitle: _('Used by Window Action when no app in the folder has a window.'),
        choices: [
            {value: 'open-popup', label: _('Open Folder')},
            {value: 'none', label: _('Nothing')},
            {value: 'launch-first', label: _('Open First App')},
        ],
    }, connectSettings);
    const triggerKeys = [
        'app-folder-left-click-action',
        'app-folder-long-press-action',
        'app-folder-middle-click-action',
        'app-folder-right-click-action',
        'app-folder-hover-action',
    ];
    const syncActionSensitivity = () => {
        fallbackRow.sensitive = triggerKeys.some(key =>
            settings.get_string(key) === 'window-action');
        longPressDurationRow.sensitive =
            settings.get_string('app-folder-long-press-action') !== 'none';
        hoverDelayRow.sensitive =
            settings.get_string('app-folder-hover-action') !== 'none';
    };
    for (const key of triggerKeys)
        connectSettings(settings, `changed::${key}`, syncActionSensitivity);
    syncActionSensitivity();

    addFolderPopupAnimationGroup(animationsPage, settings, connectSettings);
}
