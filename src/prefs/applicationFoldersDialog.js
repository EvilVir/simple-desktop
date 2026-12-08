// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    appFolderStyleOverlaps,
    decodePinnedFolder,
    encodePinnedFolder,
    knownFolderFallback,
    knownFolderStyle,
    pinnedFolderIsValid,
} from '../shared/pinnedItemFormat.js';
import {HIGHLIGHT_STYLE_SCOPES, highlightScopeKeys} from '../shared/highlightStyleScopes.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {
    addColorRow,
    addComboRow,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addHighlightStyleOverrideRows} from './highlightOverrideRows.js';
import {addPopupStyleOverrideRows} from './popupAppearanceGroup.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {SymbolicIconChooserDialog} from './symbolicIconChooser.js';
import {addSliderRow} from './sliderRow.js';

const APP_FOLDERS_KEY = 'taskbar-app-folders';
const APPLICATION_FOLDER_SETTINGS = [
    'app-folder-left-click-action',
    'app-folder-long-press-action',
    'app-folder-long-press-duration',
    'app-folder-middle-click-action',
    'app-folder-right-click-action',
    'app-folder-hover-action',
    'app-folder-hover-duration',
    'app-folder-window-action-fallback',
    'app-folder-icon-style',
    'app-folder-icon-padding',
    'app-folder-icon-cutout',
    'app-folder-icon-cutout-width',
    'app-folder-icon-inactive-style',
    'app-folder-icon-inactive-opacity',
    'app-folder-icon-reorder',
    'app-folder-icon-background-color',
    'app-folder-icon-background-transparency',
    'app-folder-icon-gradient-enabled',
    'app-folder-icon-gradient-color',
    'app-folder-icon-gradient-direction',
    'app-folder-icon-border-color',
    'app-folder-icon-border-transparency',
    'app-folder-popup-layout',
    'app-folder-popup-animation',
    'app-folder-popup-animation-duration',
    'app-folder-popup-gap',
    'app-folder-popup-columns',
    'app-folder-popup-icon-size',
    'app-folder-popup-highlight-enabled',
    'app-folder-popup-hover-zoom-enabled',
    'app-folder-popup-hover-lift-enabled',
    'app-folder-popup-hover-animation-duration',
    'app-folder-popup-hover-zoom',
    'app-folder-popup-hover-lift',
    'app-folder-popup-show-app-names',
    'app-folder-popup-show-folder-name',
    'app-folder-popup-style-override',
    'app-folder-popup-custom-color-enabled',
    'app-folder-popup-color',
    'app-folder-popup-gradient-enabled',
    'app-folder-popup-gradient-color',
    'app-folder-popup-gradient-direction',
    'app-folder-popup-transparency',
    'app-folder-popup-border-custom-color-enabled',
    'app-folder-popup-border-color',
    'app-folder-popup-border-transparency',
    'app-folder-keep-icon-highlight',
    'app-folder-popup-blur-enabled',
    'app-folder-popup-blur-mode',
    'app-folder-popup-blur-radius',
    ...highlightScopeKeys(HIGHLIGHT_STYLE_SCOPES.folderPopup),
];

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

function folderFallback(settings, id) {
    return knownFolderFallback(
        readFolders(settings).find(folder => folder.id === id)?.fallback
    );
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

function iconStyleChoices() {
    return [
        {value: 'grid', label: _('Grid')},
        {value: 'stack', label: _('Stack')},
        {value: 'fan', label: _('Fan')},
        {value: 'fan-pair', label: _('Fan (Two Icons)')},
        {value: 'duo', label: _('Duo')},
        {value: 'center', label: _('Center Stack')},
        {value: 'lead', label: _('First Icon with Counter')},
        {value: 'first', label: _('First Icon')},
        {value: 'custom', label: _('Custom Icon')},
    ];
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

class FolderListGroup {
    constructor({window, group, settings, connectSettings}) {
        this._window = window;
        this._group = group;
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
            this._group.remove(row);
        this._folderRows.clear();

        this._group.description = folders.length > 0
            ? ''
            : _('Drag a pinned app onto another one to create a folder.');
        const connectRowSettings = (object, signal, callback) =>
            this._rowTracker.connect(object, signal, callback);
        for (const folder of folders) {
            const row = this._createFolderRow(folder, connectRowSettings);
            this._folderRows.set(folder.id, row);
            this._group.add(row);
        }
    }

    _createFolderRow(folder, connectRowSettings) {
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
        row._nameRow = nameRow;

        addComboRow(null, this._settings, {
            key: APP_FOLDERS_KEY,
            title: _('Icon Style'),
            subtitle: _('Overrides the style set under Folder Icon'),
            choices: [
                {value: '', label: _('Default')},
                ...iconStyleChoices(),
            ],
            getValue: () => folderStyle(this._settings, folder.id),
            setValue: value => this._setFolderStyle(folder.id, value),
            addRow: styleRow => row.add_row(styleRow),
        }, connectRowSettings);
        row.add_row(this._createCustomIconRow(folder, connectRowSettings));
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
        const preview = new Gtk.Image({pixel_size: 32, valign: Gtk.Align.CENTER});
        iconRow.add_prefix(preview);
        const themeButton = new Gtk.Button({label: _('Theme Icon…'), valign: Gtk.Align.CENTER});
        themeButton.connect('clicked', () => {
            new SymbolicIconChooserDialog({
                parent: this._window,
                symbolic: false,
                onChosen: name => this._setFolderIcon(folder.id, name),
            }).present();
        });
        const fileButton = new Gtk.Button({label: _('Image…'), valign: Gtk.Align.CENTER});
        fileButton.connect('clicked', () => {
            const filter = new Gtk.FileFilter({name: _('Images')});
            filter.add_pixbuf_formats();
            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            filters.append(filter);
            const dialog = new Gtk.FileDialog({title: _('Choose an Image'), filters, default_filter: filter});
            dialog.open(this._window, null, (source, result) => {
                try {
                    const path = source.open_finish(result)?.get_path();
                    if (path)
                        this._setFolderIcon(folder.id, path);
                } catch {
                    // Cancelled.
                }
            });
        });
        const clearButton = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            tooltip_text: _('Remove the custom icon'),
            valign: Gtk.Align.CENTER,
        });
        clearButton.add_css_class('flat');
        clearButton.connect('clicked', () => this._setFolderIcon(folder.id, ''));
        iconRow.add_suffix(themeButton);
        iconRow.add_suffix(fileButton);
        iconRow.add_suffix(clearButton);

        const sync = () => {
            const icon = folderIcon(this._settings, folder.id);
            if (!icon)
                preview.gicon = null;
            else if (icon.startsWith('/'))
                preview.gicon = new Gio.FileIcon({file: Gio.File.new_for_path(icon)});
            else
                preview.icon_name = icon;
            preview.visible = Boolean(icon);
            clearButton.visible = Boolean(icon);
            const style = folderStyle(this._settings, folder.id) ||
                this._settings.get_string('app-folder-icon-style');
            iconRow.visible = style === 'custom';
        };
        connectRowSettings(this._settings, `changed::${APP_FOLDERS_KEY}`, sync);
        connectRowSettings(this._settings, 'changed::app-folder-icon-style', sync);
        sync();
        return iconRow;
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

    _removeFolder(id) {
        this._settings.set_strv(APP_FOLDERS_KEY, this._settings.get_strv(APP_FOLDERS_KEY)
            .filter(value => !pinnedFolderIsValid(value) ||
                decodePinnedFolder(value).id !== id));
    }
}

// The appearance rows edit the values of the active theme.
export function addApplicationFoldersPage({window, page, settings, themedSettings, connectSettings}) {
    const addGroup = params => page.addGroup(params);

    new FolderListGroup({
        window,
        group: addGroup({
            title: _('Folders'),
        }),
        settings,
        connectSettings,
    });

    const actionsGroup = addGroup({
        title: _('Actions'),
        description: _('Window Action runs the application click action on the windows of all applications in the folder.'),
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

    const iconGroup = addGroup({
        title: _('Folder Icon'),
    });
    addComboRow(iconGroup, settings, {
        key: 'app-folder-icon-style',
        title: _('Style'),
        subtitle: _('How the folder shows its applications on the panel'),
        choices: iconStyleChoices(),
    }, connectSettings);
    addSliderRow(iconGroup, settings, {
        key: 'app-folder-icon-padding',
        title: _('Padding'),
        subtitle: _('Space between the folder icon edge and the applications'),
        lower: 0,
        upper: 30,
        unit: '%',
    }, connectSettings);
    const outlineExpander = createSwitchExpanderRow(settings, {
        title: _('Outline Overlapping Icons'),
        subtitle: _('Cut a transparent outline around front icons so the panel shows through'),
        getKey: () => 'app-folder-icon-cutout',
    }, connectSettings);
    iconGroup.add(outlineExpander);
    addSliderRow({add: row => outlineExpander.add_row(row)}, settings, {
        key: 'app-folder-icon-cutout-width',
        title: _('Outline Width'),
        subtitle: _('Thickness of the transparent outline in pixels'),
        lower: 0.25,
        upper: 12,
        step: 0.25,
        digits: 2,
        unit: 'px',
    }, connectSettings);
    addComboRow(iconGroup, settings, {
        key: 'app-folder-icon-inactive-style',
        title: _('Mark Inactive Apps'),
        subtitle: _('How applications that are not running look while another one in the folder is running'),
        choices: [
            {value: 'none', label: _('None')},
            {value: 'grayscale', label: _('Grayscale')},
            {value: 'hide', label: _('Hide')},
            {value: 'transparency', label: _('Transparency')},
        ],
    }, connectSettings);
    const inactiveOpacityRow = addSliderRow(iconGroup, settings, {
        key: 'app-folder-icon-inactive-opacity',
        title: _('Inactive App Transparency'),
        subtitle: _('How see-through applications that are not running are'),
        lower: 10,
        upper: 90,
        invertFrom: 100,
        unit: '%',
    }, connectSettings);
    const syncInactiveOpacity = () => {
        inactiveOpacityRow.visible =
            settings.get_string('app-folder-icon-inactive-style') === 'transparency';
    };
    connectSettings(settings, 'changed::app-folder-icon-inactive-style', syncInactiveOpacity);
    syncInactiveOpacity();
    const reorderRow = createSwitchRow(settings, {
        key: 'app-folder-icon-reorder',
        title: _('Reorder by Activity'),
        subtitle: _('Put the most recently used running app in front'),
    });
    iconGroup.add(reorderRow);
    const syncReorder = () => {
        reorderRow.visible = appFolderStyleOverlaps(settings.get_string('app-folder-icon-style'));
    };
    connectSettings(settings, 'changed::app-folder-icon-style', syncReorder);
    syncReorder();
    addColorRow(iconGroup, themedSettings, {
        key: 'app-folder-icon-background-color',
        title: _('Background Color'),
    }, connectSettings);
    addGradientExpanderRow(iconGroup, themedSettings, connectSettings, {
        enabledKey: 'app-folder-icon-gradient-enabled',
        startKey: 'app-folder-icon-background-color',
        colorKey: 'app-folder-icon-gradient-color',
        directionKey: 'app-folder-icon-gradient-direction',
        title: _('Use Gradient'),
        subtitle: _('Blend the background color with a second color'),
        colorTitle: _('Gradient Color'),
        directionTitle: _('Gradient Direction'),
    });
    addSliderRow(iconGroup, themedSettings, {
        key: 'app-folder-icon-background-transparency',
        title: _('Background Transparency'),
        subtitle: _('How see-through the folder icon background is'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
    addColorRow(iconGroup, themedSettings, {
        key: 'app-folder-icon-border-color',
        title: _('Border Color'),
    }, connectSettings);
    addSliderRow(iconGroup, themedSettings, {
        key: 'app-folder-icon-border-transparency',
        title: _('Border Transparency'),
        subtitle: _('How see-through the folder icon border is'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);

    iconGroup.add(createSwitchRow(settings, {
        key: 'app-folder-keep-icon-highlight',
        title: _('Keep Folder Highlighted'),
        subtitle: _('Keep the folder icon highlighted while its popup is open'),
    }));

    const layoutGroup = addGroup({
        title: _('Popup Layout'),
    });
    addComboRow(layoutGroup, settings, {
        key: 'app-folder-popup-layout',
        title: _('Layout'),
        subtitle: _('How applications are arranged in the folder popup'),
        choices: [
            {value: 'grid', label: _('Grid')},
            {value: 'list', label: _('List')},
        ],
    }, connectSettings);
    const columnsRow = addSliderRow(layoutGroup, settings, {
        key: 'app-folder-popup-columns',
        title: _('Grid Columns'),
        subtitle: _('Number of columns in the grid layout, 0 for automatic'),
        lower: 0,
        upper: 12,
        format: value => value === 0 ? _('Automatic') : `${value}`,
    }, connectSettings);
    const syncColumnsSensitivity = () => {
        columnsRow.sensitive =
            settings.get_string('app-folder-popup-layout') === 'grid';
    };
    connectSettings(settings, 'changed::app-folder-popup-layout', syncColumnsSensitivity);
    syncColumnsSensitivity();
    addSliderRow(layoutGroup, settings, {
        key: 'app-folder-popup-icon-size',
        title: _('Icon Size'),
        subtitle: _('Size of the applications compared to the panel icons'),
        lower: 50,
        upper: 200,
        unit: '%',
    }, connectSettings);
    addSliderRow(layoutGroup, settings, {
        key: 'app-folder-popup-gap',
        title: _('Distance From Icon'),
        subtitle: _('Space between the folder icon and its popup'),
        lower: -48,
        upper: 48,
        unit: 'px',
    }, connectSettings);
    layoutGroup.add(createSwitchRow(settings, {
        key: 'app-folder-popup-show-app-names',
        title: _('Show App Names'),
        subtitle: _('Show the application names next to their icons'),
    }));
    layoutGroup.add(createSwitchRow(settings, {
        key: 'app-folder-popup-show-folder-name',
        title: _('Show Folder Name'),
        subtitle: _('Show the folder name at the top of the popup'),
    }));

    const appearanceGroup = addGroup({
        title: _('Popup Appearance'),
    });
    addPopupStyleOverrideRows(appearanceGroup, themedSettings, connectSettings,
        POPUP_STYLE_SCOPES.folderPopup, {
            override: _('Give the folder popup its own background, border and blur'),
            transparency: _('How see-through the folder popup is'),
            borderTransparency: _('How see-through the folder popup border is'),
            blur: _('Blur the content behind the folder popup'),
            blurMode: _('Choose what is blurred behind the folder popup'),
        });
    appearanceGroup.add(createSwitchRow(settings, {
        key: 'app-folder-popup-highlight-enabled',
        title: _('Highlight Items'),
        subtitle: _('Show the hover and focus highlight on apps in the popup'),
    }));
    addHighlightStyleOverrideRows(appearanceGroup, themedSettings, connectSettings,
        HIGHLIGHT_STYLE_SCOPES.folderPopup, {
            override: _('Give apps in the folder popup their own hover and focus highlight'),
        });

    const animationGroup = addGroup({
        title: _('Popup Animation'),
    });
    addComboRow(animationGroup, settings, {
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
    const animationDurationRow = addSliderRow(animationGroup, settings, {
        key: 'app-folder-popup-animation-duration',
        title: _('Animation Duration'),
        subtitle: _('How long the folder popup takes to open and close'),
        lower: 0,
        upper: 1000,
        step: 10,
        unit: 'ms',
    }, connectSettings);
    const hoverZoomExpander = createSwitchExpanderRow(settings, {
        title: _('Hover Zoom'),
        subtitle: _('Enlarge the application under the pointer'),
        getKey: () => 'app-folder-popup-hover-zoom-enabled',
    }, connectSettings);
    animationGroup.add(hoverZoomExpander);
    addSliderRow({add: row => hoverZoomExpander.add_row(row)}, settings, {
        key: 'app-folder-popup-hover-zoom',
        title: _('Hover Zoom Size'),
        subtitle: _('How much the application under the pointer is enlarged'),
        lower: 100,
        upper: 200,
        unit: '%',
    }, connectSettings);
    const hoverLiftExpander = createSwitchExpanderRow(settings, {
        title: _('Hover Lift'),
        subtitle: _('Raise the application under the pointer'),
        getKey: () => 'app-folder-popup-hover-lift-enabled',
    }, connectSettings);
    animationGroup.add(hoverLiftExpander);
    addSliderRow({add: row => hoverLiftExpander.add_row(row)}, settings, {
        key: 'app-folder-popup-hover-lift',
        title: _('Hover Lift Height'),
        subtitle: _('How far the application under the pointer is raised'),
        lower: 0,
        upper: 24,
        unit: 'px',
    }, connectSettings);
    const hoverDurationRow = addSliderRow(animationGroup, settings, {
        key: 'app-folder-popup-hover-animation-duration',
        title: _('Hover Animation Duration'),
        subtitle: _('How long the hover animations take'),
        lower: 0,
        upper: 1000,
        step: 10,
        unit: 'ms',
    }, connectSettings);

    const syncSensitivity = () => {
        animationDurationRow.sensitive =
            settings.get_string('app-folder-popup-animation') !== 'none';
        hoverDurationRow.sensitive =
            settings.get_boolean('app-folder-popup-hover-zoom-enabled') ||
            settings.get_boolean('app-folder-popup-hover-lift-enabled');
    };
    for (const key of [
        'app-folder-popup-animation',
        'app-folder-popup-hover-zoom-enabled',
        'app-folder-popup-hover-lift-enabled',
    ])
        connectSettings(settings, `changed::${key}`, syncSensitivity);
    syncSensitivity();

    const resetGroup = addGroup({
        title: _('Reset'),
    });
    const resetRow = new Adw.ActionRow({
        title: _('Reset Folder Settings'),
        subtitle: _('Restore folder appearance and action defaults without removing folders'),
    });
    const resetButton = new Gtk.Button({
        label: _('Reset to Defaults'),
        valign: Gtk.Align.CENTER,
    });
    resetButton.add_css_class('destructive-action');
    resetButton.connect('clicked', () => {
        for (const key of APPLICATION_FOLDER_SETTINGS)
            themedSettings.reset(key);
    });
    resetRow.add_suffix(resetButton);
    resetRow.activatable_widget = resetButton;
    resetGroup.add(resetRow);
}
