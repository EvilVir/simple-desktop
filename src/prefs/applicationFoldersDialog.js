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
    knownFolderLayout,
    knownFolderStyle,
    pinnedFolderIsValid,
} from '../shared/pinnedItemFormat.js';
import {highlightPlaceId, popupPlaceId} from '../shared/stylePlaces.js';
import {addApplicationFoldersPreview} from './applicationFoldersPreview.js';
import {addCardGroup, addIcon, expanderRows} from './panelShapeRows.js';
import {
    addComboRow,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {SymbolicIconChooserDialog} from './symbolicIconChooser.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';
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
            title: _('Automatic icon'),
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
        addComboRow(null, this._settings, {
            key: APP_FOLDERS_KEY,
            title: _('Popup layout'),
            subtitle: _('Overrides the layout set under Popup Layout'),
            choices: [
                {value: '', label: _('Default')},
                {value: 'grid', label: _('Grid')},
                {value: 'list', label: _('List')},
            ],
            getValue: () => folderLayout(this._settings, folder.id),
            setValue: value => this._setFolderLayout(folder.id, value),
            addRow: layoutRow => row.add_row(layoutRow),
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

    _setFolderLayout(id, layout) {
        updateFolder(this._settings, id, ({layout: _layout, ...folder}) =>
            layout ? {...folder, layout} : folder);
    }

    _removeFolder(id) {
        this._settings.set_strv(APP_FOLDERS_KEY, this._settings.get_strv(APP_FOLDERS_KEY)
            .filter(value => !pinnedFolderIsValid(value) ||
                decodePinnedFolder(value).id !== id));
    }
}

// The Dock tab previews the folders on the Dock, the Panel tab on the panel.
export function addApplicationFoldersPage({
    window, page, settings, connectSettings, dock, previewTheme,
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

    const iconGroup = addSection(page, {
        title: _('Folder Icon'),
        iconName: 'folder-symbolic',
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
    addStyleSelectorRow(iconGroup, settings, connectSettings, 'folderIcon', {
        title: _('Background Style'),
        subtitle: _('Background and border behind the folder icon'),
    });

    iconGroup.add(createSwitchRow(settings, {
        key: 'app-folder-keep-icon-highlight',
        title: _('Keep Folder Highlighted'),
        subtitle: _('Keep the folder icon highlighted while its popup is open'),
    }));

    const layoutGroup = addSection(page, {
        title: _('Popup Layout'),
        iconName: 'view-grid-symbolic',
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
    addSliderRow(layoutGroup, settings, {
        key: 'app-folder-popup-padding',
        title: _('Padding'),
        subtitle: _('Space between the edge of the popup and the applications'),
        lower: -1,
        upper: 40,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
    }, connectSettings);
    addSliderRow(layoutGroup, settings, {
        key: 'app-folder-popup-spacing',
        title: _('Spacing'),
        subtitle: _('Space between the applications'),
        lower: -1,
        upper: 40,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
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

    const appearanceGroup = addSection(page, {
        title: _('Popup Appearance'),
        iconName: 'preferences-color-symbolic',
    });
    addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('folderPopup'));
    addStyleSelectorRow(appearanceGroup, settings, connectSettings, 'folderPopupIcon', {
        title: _('Icon Style'),
        subtitle: _('Drawn behind each application in the popup, below its highlight'),
    });
    appearanceGroup.add(createSwitchRow(settings, {
        key: 'app-folder-popup-highlight-enabled',
        title: _('Highlight Items'),
        subtitle: _('Show the hover and focus highlight on apps in the popup'),
    }));
    addHighlightStyleRows(appearanceGroup, settings, connectSettings, highlightPlaceId('folderPopup'), {
        title: _('Highlight Style'),
        hoverTitle: _('Hover Highlight Style'),
        pressedTitle: _('Pressed Highlight Style'),
    });

    const animationGroup = addSection(page, {
        title: _('Popup Animation'),
        iconName: 'starred-symbolic',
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

}
