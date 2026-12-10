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
    deleteSet,
    duplicateSet,
    exportSet,
    importSet,
    isSetInUse,
    libraryStyle,
    librarySet,
    listSets,
    newId,
    newStyle,
    normalizeStyle,
    putSetPlace,
    putStyle,
    restoreSet,
    refId,
    serializeLibrary,
    setOwnStyleRefs,
    setPlaceStyle,
    setStyleRefs,
    structuredCloneLibrary,
} from '../shared/styleLibrary.js';
import {STYLE_PLACES} from '../shared/stylePlaces.js';
import {addFontRows} from './fontRows.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addColorRow, addComboRow, createSwitchExpanderRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {placeDefaultLabel, readAssignments, readLibrary} from './styleSelectorRow.js';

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
    for (const key of editor.settings_schema.list_keys())
        editor.reset(key);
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

function themeNote(themedSettings) {
    return themedSettings.light
        ? _('Each style keeps values for the light and the dark theme. Colors, transparency and borders here are those of the light theme, which the taskbar uses now.')
        : _('Each style keeps values for the light and the dark theme. Colors, transparency and borders here are those of the dark theme, which the taskbar uses now.');
}

function placeTitles(set, styleRef, exceptPlaceId) {
    return STYLE_PLACES
        .filter(place => place.id !== exceptPlaceId && set.places[place.id] === styleRef)
        .map(place => _(place.title));
}

// One page, reused, that edits the style of one place of one set.
class PlaceStyleEditor {
    constructor({window, settings, themedSettings, connectSettings, extensionPath}) {
        this._window = window;
        this._settings = settings;
        this._themedSettings = themedSettings;
        this._connectSettings = connectSettings;
        this._extensionPath = extensionPath;
        this._setRef = null;
        this._placeId = null;
        this._styleRef = null;
        this._choices = [];
        this._loading = false;
        this._editorRows = null;

        this._page = new Adw.PreferencesPage();
        const toolbarView = new Adw.ToolbarView({content: this._page});
        toolbarView.add_top_bar(new Adw.HeaderBar());
        this._navigationPage = new Adw.NavigationPage({title: _('Style'), child: toolbarView});

        this._choiceGroup = new Adw.PreferencesGroup();
        this._page.add(this._choiceGroup);
        this._choiceModel = new Gtk.StringList();
        this._choiceRow = new Adw.ComboRow({
            title: _('Style'),
            subtitle: _('The style this place uses in the set'),
            model: this._choiceModel,
        });
        this._choiceRow.connect('notify::selected', () => this._onChoice());
        this._choiceGroup.add(this._choiceRow);
        this._nameRow = new Adw.EntryRow({title: _('Style Name'), show_apply_button: true});
        this._nameRow.connect('apply', () => this._save());
        this._choiceGroup.add(this._nameRow);

        this._editor = createEditorSettings(extensionPath);
        this._editor.connect('changed', () => this._save());
        this._buildEditorGroup();
        connectSettings(themedSettings, 'theme-changed', () => this._buildEditorGroup());
        connectSettings(settings, `changed::${STYLE_LIBRARY_KEY}`, () => this._sync());
    }

    open(setRef, placeId) {
        this._setRef = setRef;
        this._placeId = placeId;
        this._styleRef = undefined;
        this._sync();
        this._window.push_subpage(this._navigationPage);
    }

    _buildEditorGroup() {
        if (this._editorGroup)
            this._page.remove(this._editorGroup);
        this._editorGroup = new Adw.PreferencesGroup({description: themeNote(this._themedSettings)});
        this._page.add(this._editorGroup);
        addEditorRows(this._editorGroup, new ThemeFieldSettings(this._editor, this._themedSettings.light),
            this._connectSettings);
        this._editorGroup.visible = Boolean(this._styleRef);
    }

    _sync() {
        if (!this._setRef)
            return;

        const library = readLibrary(this._settings);
        const set = librarySet(library, this._setRef);
        if (!set)
            return;

        const place = STYLE_PLACES.find(entry => entry.id === this._placeId);
        this._navigationPage.title = `${set.name} › ${_(place.title)}`;
        const styleRef = set.places[this._placeId] ?? null;
        const refs = setStyleRefs(set);
        this._choices = [null, ...refs, 'new'];
        this._loading = true;
        this._choiceModel.splice(0, this._choiceModel.get_n_items(), [
            placeDefaultLabel(this._placeId),
            ...refs.map(ref => libraryStyle(library, ref).name || _('Unnamed Style')),
            _('New Style'),
        ]);
        this._choiceRow.selected = this._choices.indexOf(styleRef);
        const style = libraryStyle(library, styleRef);
        this._nameRow.visible = Boolean(style);
        this._editorGroup.visible = Boolean(style);
        if (style) {
            if (this._nameRow.text !== style.name)
                this._nameRow.text = style.name;
            const shared = placeTitles(set, styleRef, this._placeId);
            this._choiceGroup.description = shared.length
                ? _('Changes also apply to %s in this set.').replace('%s', shared.join(', '))
                : '';
            if (styleRef !== this._styleRef)
                loadEditor(this._editor, style);
        } else {
            this._choiceGroup.description = '';
        }
        this._styleRef = styleRef;
        this._loading = false;
    }

    _setPlace(styleRef, library = readLibrary(this._settings)) {
        const inUse = isSetInUse(library, this._setRef, readAssignments(this._settings, library));
        writeLibrary(this._settings, putSetPlace(library, this._setRef, this._placeId, styleRef));
        if (inUse)
            setPlaceStyle(this._settings, this._placeId, styleRef);
    }

    _onChoice() {
        if (this._loading)
            return;

        const choice = this._choices[this._choiceRow.selected];
        if (choice !== 'new') {
            this._setPlace(choice ?? null);
            return;
        }
        const library = structuredCloneLibrary(readLibrary(this._settings));
        const id = newId();
        const place = STYLE_PLACES.find(entry => entry.id === this._placeId);
        library.styles[id] = newStyle(_(place.title));
        // The style is saved with the place, so it is not left unused.
        this._setPlace(`user:${id}`, library);
    }

    _save() {
        if (this._loading || !this._styleRef)
            return;

        const library = readLibrary(this._settings);
        const current = libraryStyle(library, this._styleRef);
        if (!current)
            return;

        const style = readEditor(this._editor, this._nameRow.text.trim() || current.name);
        if (JSON.stringify(style) !== JSON.stringify(normalizeStyle(current)))
            writeLibrary(this._settings, putStyle(library, this._styleRef, style));
    }
}

function addSetsGroup(page, window, settings, connectSettings, placeEditor) {
    const group = new Adw.PreferencesGroup({
        title: _('Style Sets'),
        description: _('A set gives a style to each part of the taskbar. Open a set to change its styles, apply it to use them, or share it as a file.'),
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
    headerBox.append(iconButton('list-add-symbolic', _('New Style Set'), () => {
        const next = structuredCloneLibrary(readLibrary(settings));
        next.sets[newId()] = {name: _('New Style Set'), places: {}};
        writeLibrary(settings, next);
    }));
    group.set_header_suffix(headerBox);

    const applySet = ref => {
        const library = readLibrary(settings);
        const set = librarySet(library, ref);
        const places = Object.fromEntries(Object.entries(set?.places ?? {})
            .filter(([, styleRef]) => libraryStyle(library, styleRef)));
        settings.set_value(STYLE_ASSIGNMENTS_KEY, new GLib.Variant('a{ss}', places));
        toast(window, _('Style set applied'));
    };

    // Set rows by reference, kept while the list of sets stays the same so
    // an open set does not close on every change.
    let rows = new Map();
    let shownRefs = null;
    const createRow = entry => {
        const row = new Adw.ExpanderRow({title: entry.name});
        const apply = new Gtk.Button({label: _('Apply'), valign: Gtk.Align.CENTER});
        apply.connect('clicked', () => applySet(entry.ref));
        row.add_suffix(apply);
        row.add_suffix(iconButton('edit-copy-symbolic', _('Duplicate'), () => {
            const library = readLibrary(settings);
            const set = librarySet(library, entry.ref);
            const copy = duplicateSet(library, entry.ref, _('%s Copy').replace('%s', set?.name ?? ''));
            if (copy)
                writeLibrary(settings, copy.library);
        }));
        row.add_suffix(iconButton('document-save-symbolic', _('Export…'), () => {
            const library = readLibrary(settings);
            const data = exportSet(library, entry.ref);
            if (data) {
                saveFile(window, _('Export Style Set'), `${data.name || 'style-set'}.json`,
                    JSON.stringify(data, null, 2));
            }
        }));

        let restoreRow = null;
        if (entry.builtin) {
            restoreRow = new Adw.ActionRow({
                title: _('Restore Original'),
                subtitle: _('Undo your changes to this built-in set'),
            });
            const restore = new Gtk.Button({label: _('Restore'), valign: Gtk.Align.CENTER});
            restore.connect('clicked', () => {
                confirm(window, {
                    heading: _('Restore Style Set?'),
                    body: _('Your changes to this set and its styles are lost.'),
                    response: _('Restore'),
                }, () => {
                    const library = readLibrary(settings);
                    const inUse = isSetInUse(library, entry.ref, readAssignments(settings, library));
                    writeLibrary(settings, restoreSet(library, entry.ref));
                    if (inUse)
                        applySet(entry.ref);
                });
            });
            restoreRow.add_suffix(restore);
            row.add_row(restoreRow);
        } else {
            row.add_suffix(iconButton('user-trash-symbolic', _('Delete'), () => {
                confirm(window, {
                    heading: _('Delete Style Set?'),
                    body: _('Its styles are deleted too. Places that use them return to their default look.'),
                    response: _('Delete'),
                }, () => {
                    const library = readLibrary(settings);
                    const own = new Set(setOwnStyleRefs(library, entry.ref));
                    for (const [placeId, styleRef] of Object.entries(readAssignments(settings, library))) {
                        if (own.has(styleRef))
                            setPlaceStyle(settings, placeId, null);
                    }
                    writeLibrary(settings, deleteSet(library, entry.ref));
                });
            }));
            const nameRow = new Adw.EntryRow({title: _('Set Name'), text: entry.name, show_apply_button: true});
            nameRow.connect('apply', () => {
                const next = structuredCloneLibrary(readLibrary(settings));
                const set = next.sets[refId(entry.ref)];
                if (set && nameRow.text.trim()) {
                    set.name = nameRow.text.trim();
                    writeLibrary(settings, next);
                }
            });
            row.add_row(nameRow);
        }

        const placeRows = STYLE_PLACES.map(place => {
            const placeRow = new Adw.ActionRow({title: _(place.title), activatable: true});
            placeRow.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            placeRow.connect('activated', () => placeEditor.open(entry.ref, place.id));
            row.add_row(placeRow);
            return [place.id, placeRow];
        });
        return {row, restoreRow, placeRows};
    };
    const sync = () => {
        const library = readLibrary(settings);
        const assignments = readAssignments(settings, library);
        const entries = listSets(library);
        const refs = entries.map(entry => entry.ref).join('\n');
        if (refs !== shownRefs) {
            shownRefs = refs;
            for (const {row} of rows.values())
                group.remove(row);
            rows = new Map(entries.map(entry => {
                const created = createRow(entry);
                group.add(created.row);
                return [entry.ref, created];
            }));
        }
        for (const entry of entries) {
            const {row, restoreRow, placeRows} = rows.get(entry.ref);
            row.title = entry.name || _('Unnamed Style Set');
            const notes = [];
            if (entry.builtin)
                notes.push(entry.changed ? _('Built-in, changed') : _('Built-in'));
            if (isSetInUse(library, entry.ref, assignments))
                notes.push(_('In use'));
            row.subtitle = notes.join(' · ');
            if (restoreRow)
                restoreRow.visible = entry.changed;
            for (const [placeId, placeRow] of placeRows) {
                const style = libraryStyle(library, entry.set.places[placeId]);
                placeRow.subtitle = style
                    ? style.name || _('Unnamed Style')
                    : placeDefaultLabel(placeId);
            }
        }
    };
    connectSettings(settings, `changed::${STYLE_LIBRARY_KEY}`, sync);
    connectSettings(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    sync();
}

export function addStylesPage({window, settings, themedSettings, connectSettings, extensionPath}) {
    const page = new Adw.PreferencesPage({
        title: _('Styles'),
        icon_name: 'applications-graphics-symbolic',
    });
    window.add(page);
    const placeEditor = new PlaceStyleEditor({window, settings, themedSettings, connectSettings, extensionPath});
    addSetsGroup(page, window, settings, connectSettings, placeEditor);
    return page;
}
