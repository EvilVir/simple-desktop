// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {RemappedSettings} from '../shared/remappedSettings.js';
import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    exportSet,
    importSet,
    libraryStyle,
    librarySet,
    listSets,
    listStyles,
    newId,
    newStyle,
    normalizeStyle,
    refId,
    serializeLibrary,
    setPlaceStyle,
    structuredCloneLibrary,
} from '../shared/styleLibrary.js';
import {STYLE_PLACES, stylePlace} from '../shared/stylePlaces.js';
import {addFontRows} from './fontRows.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addColorRow, addComboRow, createSwitchExpanderRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {createStyleSelectorRow, readAssignments, readLibrary} from './styleSelectorRow.js';

const EDITOR_SCHEMA = 'org.gnome.shell.extensions.simple-taskbar.style-editor';
const EDITOR_PATH = '/org/gnome/shell/extensions/simple-taskbar/style-editor/';
const FONT_FALLBACK = 'Cantarell 11';
const THEMES = [['dark', ''], ['light', '-light']];
const THEMED_FIELDS = new Set([
    'background-enabled',
    'background',
    'gradient-enabled',
    'gradient',
    'direction',
    'transparency',
    'border-enabled',
    'border',
    'border-transparency',
    'text-enabled',
    'text',
]);

function writeLibrary(settings, library) {
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
}

function iconButton(iconName, tooltip, onClicked) {
    const button = new Gtk.Button({
        icon_name: iconName,
        tooltip_text: tooltip,
        valign: Gtk.Align.CENTER,
    });
    button.add_css_class('flat');
    button.connect('clicked', onClicked);
    return button;
}

function toast(window, title) {
    window.add_toast(new Adw.Toast({title, timeout: 3}));
}

// The editor keys of the theme being edited.
class ThemeFieldSettings extends RemappedSettings {
    constructor(settings, light) {
        super(settings);
        this._light = light;
    }

    _settingKey(key) {
        return this._light && THEMED_FIELDS.has(key) ? `${key}-light` : key;
    }
}

// The values of a style in settings of the editor schema, kept in memory.
function createEditorSettings(extensionPath) {
    const source = Gio.SettingsSchemaSource.new_from_directory(
        `${extensionPath}/schemas`, Gio.SettingsSchemaSource.get_default(), false);
    return new Gio.Settings({
        settings_schema: source.lookup(EDITOR_SCHEMA, false),
        backend: Gio.memory_settings_backend_new(),
        path: EDITOR_PATH,
    });
}

function loadEditor(editor, style) {
    for (const [theme, suffix] of THEMES) {
        const values = style[theme];
        const put = (key, setter, value) => {
            if (value !== null && value !== undefined)
                editor[setter](`${key}${suffix}`, value);
        };
        put('background-enabled', 'set_boolean', values.background !== null);
        put('background', 'set_string', values.background);
        put('gradient-enabled', 'set_boolean', values.gradient !== null);
        put('gradient', 'set_string', values.gradient);
        put('direction', 'set_string', values.direction);
        put('transparency', 'set_int', values.transparency);
        put('border-enabled', 'set_boolean', values.border !== null);
        put('border', 'set_string', values.border);
        put('border-transparency', 'set_int', values.borderTransparency);
        put('text-enabled', 'set_boolean', values.text !== null);
        put('text', 'set_string', values.text);
    }
    editor.set_boolean('blur-enabled', style.blur.enabled);
    editor.set_string('blur-mode', style.blur.mode);
    editor.set_int('blur-radius', style.blur.radius);
    editor.set_boolean('font-enabled', style.font !== null);
    if (style.font)
        editor.set_string('font', style.font);
}

function readEditor(editor, name) {
    const style = newStyle(name);
    for (const [theme, suffix] of THEMES) {
        const get = (key, getter) => editor[getter](`${key}${suffix}`);
        const background = get('background-enabled', 'get_boolean');
        style[theme] = {
            background: background ? get('background', 'get_string') : null,
            gradient: background && get('gradient-enabled', 'get_boolean')
                ? get('gradient', 'get_string')
                : null,
            direction: get('direction', 'get_string'),
            transparency: get('transparency', 'get_int'),
            border: get('border-enabled', 'get_boolean') ? get('border', 'get_string') : null,
            borderTransparency: get('border-transparency', 'get_int'),
            text: get('text-enabled', 'get_boolean') ? get('text', 'get_string') : null,
        };
    }
    style.blur = {
        enabled: editor.get_boolean('blur-enabled'),
        mode: editor.get_string('blur-mode'),
        radius: editor.get_int('blur-radius'),
    };
    style.font = editor.get_boolean('font-enabled') ? editor.get_string('font') : null;
    return normalizeStyle(style);
}

function addExpander(rows, settings, connectSettings, {title, subtitle = '', key}) {
    const expander = createSwitchExpanderRow(settings, {title, subtitle, getKey: () => key},
        connectSettings);
    rows.add(expander);
    return {add: row => expander.add_row(row)};
}

// The rows that edit a style in the theme being edited. Each change is
// saved at once.
function addEditorRows(rows, editor, connectSettings) {
    const background = addExpander(rows, editor, connectSettings, {
        title: _('Background Color'),
        subtitle: _('Without it the place keeps its theme color'),
        key: 'background-enabled',
    });
    addColorRow(background, editor, {key: 'background', title: _('Background Color')}, connectSettings);
    addGradientExpanderRow(background, editor, connectSettings, {
        enabledKey: 'gradient-enabled',
        startKey: 'background',
        colorKey: 'gradient',
        directionKey: 'direction',
        title: _('Use Gradient'),
        subtitle: _('Blend the background color with a second color'),
        colorTitle: _('Gradient Color'),
        directionTitle: _('Gradient Direction'),
    });
    addSliderRow(rows, editor, {
        key: 'transparency',
        title: _('Background Transparency'),
        subtitle: _('0% is opaque and 100% is fully transparent'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
    const border = addExpander(rows, editor, connectSettings, {
        title: _('Border'),
        subtitle: _('Without it the place keeps its theme border'),
        key: 'border-enabled',
    });
    addColorRow(border, editor, {key: 'border', title: _('Border Color')}, connectSettings);
    addSliderRow(border, editor, {
        key: 'border-transparency',
        title: _('Border Transparency'),
        subtitle: _('0% is opaque and 100% is fully transparent'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
    const text = addExpander(rows, editor, connectSettings, {
        title: _('Text Color'),
        subtitle: _('Used by menus, popups, window previews and application labels'),
        key: 'text-enabled',
    });
    addColorRow(text, editor, {key: 'text', title: _('Text Color')}, connectSettings);
    const font = addExpander(rows, editor, connectSettings, {
        title: _('Font'),
        subtitle: _('Used by menus, popups, window previews and application labels'),
        key: 'font-enabled',
    });
    addFontRows(font, editor, {key: 'font', fallback: FONT_FALLBACK}, connectSettings);
    const blur = addExpander(rows, editor, connectSettings, {
        title: _('Blur'),
        subtitle: _('Blur the content behind a translucent background'),
        key: 'blur-enabled',
    });
    addComboRow(blur, editor, {
        key: 'blur-mode',
        title: _('Blur Mode'),
        subtitle: _('Static blur is computed once and uses the least resources.'),
        choices: [
            {value: 'static', label: _('Static (wallpaper only)')},
            {value: 'dynamic', label: _('Dynamic (windows behind too)')},
        ],
    }, connectSettings);
    addSliderRow(blur, editor, {
        key: 'blur-radius',
        unit: 'px',
        title: _('Blur Amount'),
        subtitle: _('Higher values blur more'),
        lower: 1,
        upper: 100,
    }, connectSettings);
}

function placesUsing(settings, library, ref) {
    const assignments = readAssignments(settings, library);
    return STYLE_PLACES.filter(place => assignments[place.id] === ref)
        .map(place => _(place.title));
}

function styleSubtitle(settings, library, entry) {
    const places = placesUsing(settings, library, entry.ref);
    const used = places.length
        ? _('Used by %s').replace('%s', places.join(', '))
        : _('Not used');
    return entry.builtin ? `${_('Built-in. Duplicate it to change it.')} ${used}` : used;
}

function saveFile(window, title, initialName, contents) {
    const dialog = new Gtk.FileDialog({title, initial_name: initialName});
    dialog.save(window, null, (source, result) => {
        let file;
        try {
            file = dialog.save_finish(result);
        } catch (error) {
            if (!error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                logError(error);
            return;
        }
        const bytes = new GLib.Bytes(new TextEncoder().encode(contents));
        file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION,
            null, (_file, saveResult) => {
                try {
                    file.replace_contents_finish(saveResult);
                    toast(window, _('Style set exported'));
                } catch (error) {
                    logError(error);
                    toast(window, _('The style set could not be saved'));
                }
            });
    });
}

function openFile(window, title, onContents) {
    const filter = new Gtk.FileFilter({name: _('Style Sets')});
    filter.add_suffix('json');
    const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
    filters.append(filter);
    const dialog = new Gtk.FileDialog({title, filters, default_filter: filter});
    dialog.open(window, null, (source, result) => {
        let file;
        try {
            file = dialog.open_finish(result);
        } catch (error) {
            if (!error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                logError(error);
            return;
        }
        file.load_contents_async(null, (_file, loadResult) => {
            try {
                const [, contents] = file.load_contents_finish(loadResult);
                onContents(new TextDecoder('utf-8').decode(contents));
            } catch (error) {
                logError(error);
                toast(window, _('The style set could not be read'));
            }
        });
    });
}

function confirm(window, {heading, body, response}, onConfirmed) {
    const dialog = new Adw.AlertDialog({heading, body});
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('confirm', response);
    dialog.set_response_appearance('confirm', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.set_default_response('cancel');
    dialog.set_close_response('cancel');
    dialog.connect('response', (_dialog, id) => {
        if (id === 'confirm')
            onConfirmed();
    });
    dialog.present(window);
}

function addSetsGroup(page, window, settings, connectSettings) {
    const group = new Adw.PreferencesGroup({
        title: _('Style Sets'),
        description: _('A set gives a style to each place. Apply one to use all its styles at once, or share it as a file.'),
    });
    page.add(group);
    const headerBox = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER});
    headerBox.append(iconButton('document-open-symbolic', _('Import a Style Set…'), () => {
        openFile(window, _('Import a Style Set'), text => {
            let data;
            try {
                data = JSON.parse(text);
            } catch {
                data = null;
            }
            const imported = importSet(readLibrary(settings), data);
            if (!imported) {
                toast(window, _('The selected file is not a style set'));
                return;
            }
            writeLibrary(settings, imported.library);
            toast(window, _('Style set imported'));
        });
    }));
    headerBox.append(iconButton('list-add-symbolic', _('Save the Styles in Use as a New Set'), () => {
        const library = readLibrary(settings);
        const next = structuredCloneLibrary(library);
        next.sets[newId()] = {
            name: _('My Style Set'),
            places: readAssignments(settings, library),
        };
        writeLibrary(settings, next);
    }));
    group.set_header_suffix(headerBox);

    let rows = [];
    let shownSets = null;
    const applySet = ref => {
        const library = readLibrary(settings);
        const set = librarySet(library, ref);
        const places = Object.fromEntries(Object.entries(set?.places ?? {})
            .filter(([, styleRef]) => libraryStyle(library, styleRef)));
        settings.set_value(STYLE_ASSIGNMENTS_KEY, new GLib.Variant('a{ss}', places));
        toast(window, _('Style set applied'));
    };
    const sync = () => {
        const library = readLibrary(settings);
        const sets = JSON.stringify(library.sets);
        if (sets === shownSets)
            return;

        shownSets = sets;
        for (const row of rows)
            group.remove(row);
        rows = listSets(library).map(entry => {
            let row;
            if (entry.builtin) {
                row = new Adw.ActionRow({title: entry.name, subtitle: _('Built-in')});
            } else {
                row = new Adw.EntryRow({title: _('Set Name'), text: entry.name, show_apply_button: true});
                row.connect('apply', () => {
                    const next = structuredCloneLibrary(readLibrary(settings));
                    if (next.sets[refId(entry.ref)]) {
                        next.sets[refId(entry.ref)].name = row.text.trim() || entry.name;
                        writeLibrary(settings, next);
                    }
                });
            }
            const apply = new Gtk.Button({label: _('Apply'), valign: Gtk.Align.CENTER});
            apply.connect('clicked', () => applySet(entry.ref));
            row.add_suffix(apply);
            row.add_suffix(iconButton('document-save-symbolic', _('Export…'), () => {
                const data = exportSet(readLibrary(settings), entry.ref);
                if (data) {
                    saveFile(window, _('Export Style Set'), `${entry.name || 'style-set'}.json`,
                        JSON.stringify(data, null, 2));
                }
            }));
            if (!entry.builtin) {
                row.add_suffix(iconButton('user-trash-symbolic', _('Delete'), () => {
                    confirm(window, {
                        heading: _('Delete Style Set?'),
                        body: _('The styles of the set are kept.'),
                        response: _('Delete'),
                    }, () => {
                        const next = structuredCloneLibrary(readLibrary(settings));
                        delete next.sets[refId(entry.ref)];
                        writeLibrary(settings, next);
                    });
                }));
            }
            group.add(row);
            return row;
        });
    };
    connectSettings(settings, `changed::${STYLE_LIBRARY_KEY}`, sync);
    sync();
}

function addStylesGroup(page, window, settings, themedSettings, connectSettings, extensionPath) {
    const group = new Adw.PreferencesGroup({title: _('Styles')});
    page.add(group);
    const syncDescription = () => {
        group.description = themedSettings.light
            ? _('Each style keeps values for the light and the dark theme. Colors, transparency and borders below are those of the light theme, which the taskbar uses now.')
            : _('Each style keeps values for the light and the dark theme. Colors, transparency and borders below are those of the dark theme, which the taskbar uses now.');
    };
    connectSettings(themedSettings, 'theme-changed', syncDescription);
    syncDescription();

    const addStyle = style => {
        const next = structuredCloneLibrary(readLibrary(settings));
        next.styles[newId()] = style;
        writeLibrary(settings, next);
    };
    group.set_header_suffix(iconButton('list-add-symbolic', _('Add a Style'),
        () => addStyle(newStyle(_('New Style')))));

    // Rows by reference. A style editor keeps its rows while the style list
    // stays the same, so saving an edit does not rebuild it.
    let rows = new Map();
    const editors = new Set();
    const createRow = entry => {
        const duplicate = iconButton('edit-copy-symbolic', _('Duplicate'), () => {
            const style = normalizeStyle(entry.style);
            style.name = _('%s Copy').replace('%s', entry.name);
            addStyle(style);
        });
        if (entry.builtin) {
            const row = new Adw.ActionRow({title: entry.name});
            row.add_suffix(duplicate);
            return row;
        }

        const row = new Adw.ExpanderRow({title: entry.name || _('Unnamed Style')});
        row.add_suffix(duplicate);
        row.add_suffix(iconButton('user-trash-symbolic', _('Delete'), () => {
            confirm(window, {
                heading: _('Delete Style?'),
                body: _('Places that use it return to their default look.'),
                response: _('Delete'),
            }, () => {
                const library = readLibrary(settings);
                const next = structuredCloneLibrary(library);
                delete next.styles[refId(entry.ref)];
                for (const set of Object.values(next.sets)) {
                    for (const [placeId, styleRef] of Object.entries(set.places)) {
                        if (styleRef === entry.ref)
                            delete set.places[placeId];
                    }
                }
                for (const [placeId, styleRef] of Object.entries(readAssignments(settings, library))) {
                    if (styleRef === entry.ref)
                        setPlaceStyle(settings, placeId, null);
                }
                writeLibrary(settings, next);
            });
        }));

        let editor = null;
        let editorRows = [];
        let nameRow = null;
        let loading = false;
        const save = () => {
            if (loading)
                return;

            const library = readLibrary(settings);
            const id = refId(entry.ref);
            if (!library.styles[id])
                return;

            const next = structuredCloneLibrary(library);
            next.styles[id] = readEditor(editor, nameRow.text.trim() || library.styles[id].name);
            writeLibrary(settings, next);
        };
        const build = () => {
            for (const child of editorRows)
                row.remove(child);
            editorRows = [];
            const style = libraryStyle(readLibrary(settings), entry.ref);
            if (!style)
                return;

            editor ??= createEditorSettings(extensionPath);
            loading = true;
            loadEditor(editor, style);
            loading = false;
            const rowsTarget = {
                add: child => {
                    row.add_row(child);
                    editorRows.push(child);
                },
            };
            nameRow = new Adw.EntryRow({title: _('Style Name'), text: style.name, show_apply_button: true});
            nameRow.connect('apply', save);
            rowsTarget.add(nameRow);
            addEditorRows(rowsTarget, new ThemeFieldSettings(editor, themedSettings.light), connectSettings);
        };
        row.connect('notify::expanded', () => {
            if (row.expanded && !editorRows.length) {
                build();
                editor.connect('changed', save);
            }
        });
        editors.add(() => {
            if (editorRows.length)
                build();
        });
        return row;
    };
    // The editors show the values of the new theme.
    connectSettings(themedSettings, 'theme-changed', () => {
        for (const rebuild of editors)
            rebuild();
    });

    let shownRefs = null;
    const sync = () => {
        const library = readLibrary(settings);
        const entries = listStyles(library);
        const refs = entries.map(entry => entry.ref).join('\n');
        if (refs !== shownRefs) {
            shownRefs = refs;
            for (const row of rows.values())
                group.remove(row);
            editors.clear();
            rows = new Map(entries.map(entry => {
                const row = createRow(entry);
                group.add(row);
                return [entry.ref, row];
            }));
        }
        for (const entry of entries) {
            const row = rows.get(entry.ref);
            row.title = entry.name || _('Unnamed Style');
            row.subtitle = styleSubtitle(settings, library, entry);
        }
    };
    connectSettings(settings, `changed::${STYLE_LIBRARY_KEY}`, sync);
    connectSettings(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    sync();
}

function addPlacesGroup(page, settings, connectSettings) {
    const group = new Adw.PreferencesGroup({
        title: _('Where Styles Are Used'),
        description: _('The style of each place. The same choice is in the options of each place.'),
    });
    page.add(group);
    for (const place of STYLE_PLACES) {
        group.add(createStyleSelectorRow(settings, connectSettings, place.id, {
            title: _(stylePlace(place.id).title),
            subtitle: '',
        }));
    }
}

export function addStylesPage({window, settings, themedSettings, connectSettings, extensionPath}) {
    const page = new Adw.PreferencesPage({
        title: _('Styles'),
        icon_name: 'applications-graphics-symbolic',
    });
    window.add(page);
    addSetsGroup(page, window, settings, connectSettings);
    addStylesGroup(page, window, settings, themedSettings, connectSettings, extensionPath);
    addPlacesGroup(page, settings, connectSettings);
    return page;
}

