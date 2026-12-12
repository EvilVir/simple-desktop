// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _, ngettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    COLOR_SOURCE,
    FONT_WEIGHTS,
    MAX_BORDER_WIDTH,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    addSet,
    applySet,
    captureSettings,
    deleteSet,
    duplicateSet,
    exportSet,
    importSet,
    isSetInUse,
    librarySet,
    libraryStyle,
    listSets,
    newId,
    newSet,
    newStyle,
    normalizeStyle,
    originalStyle,
    putSet,
    readAssignments,
    restoreSet,
    serializeLibrary,
    setElementStyle,
    splitStyleRef,
    styleRef,
} from '../shared/styles.js';
import {createSliderRow} from './sliderRow.js';
import {ELEMENT_TREE, VISIBILITY_KEYS, inheritedStateLabel, treePlaces} from './styleElementTree.js';
import {defaultStyleLabel, readLibrary, setName, styleName} from './styleSelectorRow.js';
import {createStyleSetPreview} from './styleSetPreview.js';

const N_ = text => text;

const COLOR_SOURCES = [
    [COLOR_SOURCE.THEME, N_('Theme')],
    [COLOR_SOURCE.CUSTOM, N_('Custom')],
    [COLOR_SOURCE.DOMINANT, N_('Icon Dominant')],
    [COLOR_SOURCE.ACCENT, N_('Accent')],
];

const WEIGHT_NAMES = {
    100: N_('Thin'),
    200: N_('Extra Light'),
    300: N_('Light'),
    400: N_('Regular'),
    500: N_('Medium'),
    600: N_('Semi Bold'),
    700: N_('Bold'),
    800: N_('Extra Bold'),
    900: N_('Black'),
};

function writeLibrary(settings, library) {
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
}

function iconButton(iconName, tooltip, onClicked) {
    const button = new Gtk.Button({
        icon_name: iconName,
        tooltip_text: tooltip,
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    button.connect('clicked', onClicked);
    return button;
}

function textButton(label, onClicked, cssClasses = []) {
    const button = new Gtk.Button({label, valign: Gtk.Align.CENTER, css_classes: cssClasses});
    button.connect('clicked', onClicked);
    return button;
}

function toast(window, title) {
    window._preferencesLayout.addToast(new Adw.Toast({title, timeout: 3}));
}

// The set pages open inside the Styles page of the sidebar.
function pushPage(window, page) {
    window._stylesNavigation.push(page);
}

function popPage(window) {
    window._stylesNavigation.pop();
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

function confirm(window, {heading, body, response, destructive = true}, onConfirmed) {
    const dialog = new Adw.AlertDialog({heading, body});
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('confirm', response);
    dialog.set_response_appearance('confirm', destructive
        ? Adw.ResponseAppearance.DESTRUCTIVE
        : Adw.ResponseAppearance.SUGGESTED);
    dialog.set_default_response('cancel');
    dialog.set_close_response('cancel');
    dialog.connect('response', (_dialog, id) => {
        if (id === 'confirm')
            onConfirmed();
    });
    dialog.present(window);
}

function navigationPage(title, page) {
    const toolbar = new Adw.ToolbarView({content: page});
    // The window header above already has the close button.
    toolbar.add_top_bar(new Adw.HeaderBar({show_end_title_buttons: false}));
    return new Adw.NavigationPage({title, child: toolbar});
}

function comboRow(title, choices, selected, onSelected, subtitle = '') {
    const row = new Adw.ComboRow({
        title,
        subtitle,
        model: Gtk.StringList.new(choices.map(([, label]) => _(label))),
    });
    row.selected = Math.max(choices.findIndex(([value]) => value === selected), 0);
    row.connect('notify::selected', () => onSelected(choices[row.selected][0]));
    return row;
}

function selectChoice(row, choices, value) {
    row.selected = Math.max(choices.findIndex(([choice]) => choice === value), 0);
}

function colorButton(title, value, onChanged) {
    const color = new Gdk.RGBA();
    color.parse(value);
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({title, with_alpha: true}),
        valign: Gtk.Align.CENTER,
        rgba: color,
    });
    button.connect('notify::rgba', () => onChanged(button.rgba.to_string()));
    return button;
}

function sliderRow(title, value, onChanged, connectSettings, {lower = 0, upper = 100, unit = '%'} = {}) {
    const row = createSliderRow({title, subtitle: '', lower, upper, step: 1, unit}, connectSettings);
    row.set_value(value);
    row.get_adjustment().connect('value-changed', () => onChanged(Math.round(row.get_value())));
    return row;
}

function revertSlider(revert, row, current, original) {
    revert(row, style => current() !== original(style), style => row.set_value(original(style)));
    return row;
}

// A colour source with the custom colour beside it, shown while custom.
function colorSourceRows(group, title, sources, field, colorTitle, update) {
    const button = colorButton(colorTitle, field.color, color => update(target => {
        target.color = color;
    }));
    const row = comboRow(title, sources, field.source, source => {
        update(target => {
            target.source = source;
        });
        button.visible = source === COLOR_SOURCE.CUSTOM;
    });
    button.visible = field.source === COLOR_SOURCE.CUSTOM;
    row.add_suffix(button);
    group.add(row);
    const restore = original => {
        const color = new Gdk.RGBA();
        color.parse(original.color);
        button.rgba = color;
        row.selected = Math.max(sources.findIndex(([value]) => value === original.source), 0);
    };
    return {row, restore};
}

function sameColor(a, b) {
    const first = new Gdk.RGBA();
    const second = new Gdk.RGBA();
    return first.parse(a) && second.parse(b) ? first.equal(second) : a === b;
}

// A hidden custom colour is not a change.
function colorSourceChanged(field, original) {
    return field.source !== original.source ||
        (field.source === COLOR_SOURCE.CUSTOM && !sameColor(field.color, original.color));
}

// Gives each row a button that puts back the original value, shown while
// the value differs from it.
function revertButtons(original) {
    const syncs = [];
    const sync = () => syncs.forEach(update => update());
    const add = (row, changed, restore) => {
        if (!original)
            return;

        const button = iconButton('edit-undo-symbolic', _('Restore Default'), () => {
            restore(original);
            sync();
        });
        row.add_suffix(button);
        const update = () => {
            button.visible = changed(original);
        };
        syncs.push(update);
        update();
    };
    return {add, sync};
}

// A list in a group whose rows are each a card of their own.
function separateList(group) {
    const list = new Gtk.ListBox({
        selection_mode: Gtk.SelectionMode.NONE,
        css_classes: ['boxed-list-separate'],
    });
    group.add(list);
    return list;
}

// Lets colorSourceRows add its rows to an unfolding row.
function rowsOf(expander) {
    return {add: row => expander.add_row(row)};
}

// Writing the library updates every style selector. Keep bursts of edits
// local until the user pauses or an action needs the current values.
function delayedSave(save, delay) {
    let saveId = 0;
    const queue = () => {
        if (saveId)
            GLib.source_remove(saveId);
        saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            saveId = 0;
            save();
            return GLib.SOURCE_REMOVE;
        });
    };
    const flush = () => {
        if (!saveId)
            return;

        GLib.source_remove(saveId);
        saveId = 0;
        save();
    };
    return {queue, flush};
}

// The controls of one style, unfolded in its row of the set page.
// `quietly` keeps the set page from rebuilding
// under the controls while they save, and `expander` makes the unfolding
// sections, which stay open across rebuilds.
function addStyleEditor(styleRow, {settings, connectSettings, setRef, styleId, expander, quietly, onRenamed}) {
    const library = readLibrary(settings);
    const set = librarySet(library, setRef);
    const builtin = setRef.startsWith('builtin:');
    const style = normalizeStyle(set.styles[styleId]);
    const builtinOriginal = originalStyle(setRef, styleId);
    // A style the user added goes back to how a new style starts.
    const reverts = revertButtons(builtinOriginal ?? newStyle(style.name));
    let savedName = style.name;
    const save = () => {
        quietly(() => {
            const current = readLibrary(settings);
            const target = librarySet(current, setRef);
            if (!target?.styles[styleId])
                return;

            const next = JSON.parse(JSON.stringify(target));
            next.styles[styleId] = style;
            writeLibrary(settings, putSet(current, setRef, next));
        });
        if (style.name !== savedName) {
            savedName = style.name;
            onRenamed();
        }
    };
    const {queue, flush} = delayedSave(save, 150);
    const queueSave = () => {
        queue();
        reverts.sync();
    };
    const revert = reverts.add;
    const edit = part => change => {
        change(part(style));
        queueSave();
    };

    const nameRow = new Adw.EntryRow({title: _('Style Name'), text: styleName(style, builtin)});
    nameRow.connect('changed', () => {
        style.name = nameRow.text.trim();
        styleRow.title = styleName(style, builtin);
        queueSave();
    });
    if (builtinOriginal) {
        revert(nameRow, original => style.name !== original.name && style.name !== _(original.name),
            original => {
                nameRow.text = styleName(original, builtin);
                style.name = original.name;
                queueSave();
            });
    }
    styleRow.add_row(nameRow);

    const background = expander('background', {title: _('Background')});
    const backgroundColor = colorSourceRows(rowsOf(background), _('Background Color'), COLOR_SOURCES,
        style.background, _('Background Color'), edit(target => target.background));
    revert(backgroundColor.row, original => colorSourceChanged(style.background, original.background),
        original => backgroundColor.restore(original.background));
    const gradient = expander('gradient', {
        title: _('Gradient'),
        show_enable_switch: true,
        enable_expansion: style.background.gradient.enabled,
    });
    gradient.connect('notify::enable-expansion', () => {
        style.background.gradient.enabled = gradient.enable_expansion;
        queueSave();
    });
    revert(gradient, original => style.background.gradient.enabled !== original.background.gradient.enabled,
        original => {
            gradient.enable_expansion = original.background.gradient.enabled;
        });
    const gradientColor = colorSourceRows(rowsOf(gradient), _('Second Color'), COLOR_SOURCES.slice(1),
        style.background.gradient, _('Second Color'), edit(target => target.background.gradient));
    revert(gradientColor.row,
        original => colorSourceChanged(style.background.gradient, original.background.gradient),
        original => gradientColor.restore(original.background.gradient));
    // A CSS angle: 180° runs from the top down, 90° from the left.
    gradient.add_row(revertSlider(revert, sliderRow(_('Angle'), style.background.gradient.angle, value => {
        style.background.gradient.angle = value;
        queueSave();
    }, connectSettings, {lower: 0, upper: 359, unit: '°'}),
    () => style.background.gradient.angle, original => original.background.gradient.angle));
    const midpoint = sliderRow(_('Mid point'), style.background.gradient.midpoint, value => {
        style.background.gradient.midpoint = value;
        queueSave();
    }, connectSettings, {lower: 1, upper: 99});
    midpoint.subtitle = _('Where the two colors meet');
    gradient.add_row(revertSlider(revert, midpoint,
        () => style.background.gradient.midpoint, original => original.background.gradient.midpoint));
    background.add_row(gradient);
    background.add_row(revertSlider(revert, sliderRow(_('Transparency'), style.background.transparency, value => {
        style.background.transparency = value;
        queueSave();
    }, connectSettings), () => style.background.transparency, original => original.background.transparency));
    const blur = expander('blur', {
        title: _('Blur'),
        subtitle: _('Blurs what is behind a transparent background'),
        show_enable_switch: true,
        enable_expansion: style.blur.enabled,
    });
    blur.connect('notify::enable-expansion', () => {
        style.blur.enabled = blur.enable_expansion;
        queueSave();
    });
    revert(blur, original => style.blur.enabled !== original.blur.enabled, original => {
        blur.enable_expansion = original.blur.enabled;
    });
    blur.add_row(revertSlider(revert, sliderRow(_('Blur Radius'), style.blur.radius, value => {
        style.blur.radius = value;
        queueSave();
    }, connectSettings, {lower: 1, upper: 100, unit: 'px'}), () => style.blur.radius, original => original.blur.radius));
    const blurModes = [['static', N_('Static')], ['dynamic', N_('Dynamic')]];
    const blurMode = comboRow(_('Blur Mode'), blurModes, style.blur.mode, mode => {
        style.blur.mode = mode;
        queueSave();
    }, _('Static blurs the wallpaper; dynamic blurs everything behind, for every transparent surface of this style'));
    revert(blurMode, original => style.blur.mode !== original.blur.mode,
        original => selectChoice(blurMode, blurModes, original.blur.mode));
    blur.add_row(blurMode);
    background.add_row(blur);
    styleRow.add_row(background);

    const border = expander('border', {title: _('Border')});
    const borderColor = colorSourceRows(rowsOf(border), _('Border Color'), COLOR_SOURCES, style.border,
        _('Border Color'), edit(target => target.border));
    revert(borderColor.row, original => colorSourceChanged(style.border, original.border),
        original => borderColor.restore(original.border));
    border.add_row(revertSlider(revert, sliderRow(_('Border Width'), style.border.width, value => {
        style.border.width = value;
        queueSave();
    }, connectSettings, {lower: 0, upper: MAX_BORDER_WIDTH, unit: 'px'}),
    () => style.border.width, original => original.border.width));
    border.add_row(revertSlider(revert, sliderRow(_('Border Transparency'), style.border.transparency, value => {
        style.border.transparency = value;
        queueSave();
    }, connectSettings), () => style.border.transparency, original => original.border.transparency));
    styleRow.add_row(border);

    const text = expander('text', {title: _('Text')});
    const textColor = colorSourceRows(rowsOf(text), _('Text Color'), COLOR_SOURCES, style.text, _('Text Color'),
        edit(target => target.text));
    revert(textColor.row, original => colorSourceChanged(style.text, original.text),
        original => textColor.restore(original.text));
    text.add_row(revertSlider(revert, sliderRow(_('Text Transparency'), style.text.transparency, value => {
        style.text.transparency = value;
        queueSave();
    }, connectSettings), () => style.text.transparency, original => original.text.transparency));
    styleRow.add_row(text);

    const font = expander('font', {
        title: _('Font'),
        subtitle: _('Parts left at Theme keep the font of the theme'),
    });
    addFontRows(font, style, queueSave, revert);
    styleRow.add_row(font);
    return {flush};
}

function addFontRows(group, style, queueSave, revert) {
    const familyRow = new Adw.ActionRow({title: _('Font Family')});
    const familyLabel = () => style.font.family ?? _('Theme');
    const familyButton = new Gtk.Button({label: familyLabel(), valign: Gtk.Align.CENTER});
    familyButton.connect('clicked', () => {
        const dialog = new Gtk.FontDialog({title: _('Font Family')});
        dialog.choose_family(familyRow.get_root(), null, null, (_dialog, result) => {
            try {
                const family = dialog.choose_family_finish(result);
                style.font.family = family.get_name();
                familyButton.label = familyLabel();
                queueSave();
            } catch (error) {
                if (!error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                    logError(error);
            }
        });
    });
    familyRow.add_suffix(familyButton);
    revert(familyRow, original => style.font.family !== original.font.family, original => {
        style.font.family = original.font.family;
        familyButton.label = familyLabel();
        queueSave();
    });
    group.add_row(familyRow);

    const size = new Adw.SpinRow({
        title: _('Font Size'),
        subtitle: _('0 keeps the size of the theme'),
        digits: 1,
        adjustment: new Gtk.Adjustment({lower: 0, upper: 72, step_increment: 0.5,
            page_increment: 2, value: style.font.size ?? 0}),
    });
    size.connect('notify::value', () => {
        style.font.size = size.value >= 4 ? size.value : null;
        queueSave();
    });
    revert(size, original => style.font.size !== original.font.size, original => {
        size.value = original.font.size ?? 0;
    });
    group.add_row(size);

    const weights = [[null, N_('Theme')], ...FONT_WEIGHTS.map(weight => [weight, WEIGHT_NAMES[weight]])];
    const weight = comboRow(_('Font Weight'), weights, style.font.weight, value => {
        style.font.weight = value;
        queueSave();
    });
    revert(weight, original => style.font.weight !== original.font.weight,
        original => selectChoice(weight, weights, original.font.weight));
    group.add_row(weight);

    const italic = new Adw.SwitchRow({title: _('Italic'), active: style.font.italic});
    italic.connect('notify::active', () => {
        style.font.italic = italic.active;
        queueSave();
    });
    revert(italic, original => style.font.italic !== original.font.italic, original => {
        italic.active = original.font.italic;
    });
    group.add_row(italic);
}

// The page of one set: its actions, its styles and the style each element
// gets when the set is applied.
class SetPage {
    constructor({window, settings, connectSettings, setRef}) {
        this._window = window;
        this._settings = settings;
        this._connectSettings = connectSettings;
        this._setRef = setRef;
        this._page = new Adw.PreferencesPage();
        this._page.add(createStyleSetPreview(settings, setRef));
        this._groups = [];
        this._editors = [];
        // The unfolding rows that are open, kept across rebuilds.
        this._expanded = new Set();
        this.navigation = navigationPage('', this._page);
        this._rebuild();
        this._changedId = settings.connect(`changed::${STYLE_LIBRARY_KEY}`, () => {
            if (!this._editing)
                this._rebuild();
        });
        this._assignmentsId = settings.connect(`changed::${STYLE_ASSIGNMENTS_KEY}`,
            () => this._syncInUse());
        this.navigation.connect('hidden', () => this._flushEdits());
        this.navigation.connect('destroy', () => {
            this._flushEdits();
            this._destroyed = true;
            settings.disconnect(this._changedId);
            settings.disconnect(this._assignmentsId);
        });
    }

    get _builtin() {
        return this._setRef.startsWith('builtin:');
    }

    _set() {
        return librarySet(readLibrary(this._settings), this._setRef);
    }

    // Whether any element uses a style of this set.
    _inUse() {
        const assignments = readAssignments(this._settings, readLibrary(this._settings));
        return Object.values(assignments).some(ref => splitStyleRef(ref)?.setRef === this._setRef);
    }

    // Writes without rebuilding the page under the controls.
    _quietly(write) {
        this._editing = true;
        try {
            write();
        } finally {
            this._editing = false;
        }
    }

    _writeSet(change) {
        const library = readLibrary(this._settings);
        const current = librarySet(library, this._setRef);
        if (!current)
            return;

        const set = JSON.parse(JSON.stringify(current));
        change(set);
        writeLibrary(this._settings, putSet(library, this._setRef, set));
    }

    // Include pending names and slider values in the next action.
    _flushEdits() {
        for (const editor of this._editors)
            editor.flush();
    }

    // An unfolding row that stays open across rebuilds.
    _expander(key, props) {
        const row = new Adw.ExpanderRow({...props, expanded: this._expanded.has(key)});
        row.connect('notify::expanded', () => {
            if (row.expanded)
                this._expanded.add(key);
            else
                this._expanded.delete(key);
        });
        return row;
    }

    _rebuild() {
        this._flushEdits();
        this._editors = [];
        const set = this._set();
        if (!set) {
            popPage(this._window);
            return;
        }
        for (const group of this._groups)
            this._page.remove(group);
        this._groups = [];
        this._elementsGroupWidget = null;
        this.navigation.title = setName(set, this._builtin);
        if (!this._builtin)
            this._addGroup(this._nameGroup(set));
        this._addGroup(this._applyGroup());
        this._addGroup(this._saveGroup());
        this._addGroup(this._manageGroup());
        if (set.order.length || !this._builtin)
            this._addGroup(this._stylesGroup(set));
        if (set.order.length) {
            this._elementsGroupWidget = this._elementsGroup(set);
            this._addGroup(this._elementsGroupWidget);
        }
    }

    _addGroup(group) {
        this._page.add(group);
        this._groups.push(group);
    }

    // The style names in the Elements dropdowns follow a renamed style.
    _refreshElements() {
        if (this._destroyed || !this._elementsGroupWidget)
            return;

        const set = this._set();
        if (!set)
            return;

        this._page.remove(this._elementsGroupWidget);
        this._groups = this._groups.filter(group => group !== this._elementsGroupWidget);
        this._elementsGroupWidget = this._elementsGroup(set);
        this._addGroup(this._elementsGroupWidget);
    }

    _syncInUse() {
        if (!this._applyRow)
            return;

        const set = this._set();
        const library = readLibrary(this._settings);
        const inUse = !!set && isSetInUse(this._setRef, set, readAssignments(this._settings, library));
        // The mark is only added while shown, so the title otherwise lines
        // up with the rows below.
        const shown = !!this._inUseIcon.get_parent();
        if (inUse && !shown)
            this._applyRow.add_prefix(this._inUseIcon);
        else if (!inUse && shown)
            this._applyRow.remove(this._inUseIcon);
        this._applyRow.subtitle = inUse
            ? _('The elements use the styles of this set')
            : _('Gives every element its style of this set and every setting the value of this set');
    }

    _nameGroup(set) {
        const group = new Adw.PreferencesGroup();
        const name = new Adw.EntryRow({title: _('Set Name'), text: set.name});
        const editor = delayedSave(() => {
            this._quietly(() => this._writeSet(target => {
                target.name = name.text.trim();
            }));
        }, 400);
        this._editors.push(editor);
        name.connect('changed', () => {
            this.navigation.title = setName({name: name.text.trim()}, false);
            editor.queue();
        });
        name.connect('entry-activated', editor.flush);
        name.connect('unmap', editor.flush);
        group.add(name);
        return group;
    }

    _applyGroup() {
        const group = new Adw.PreferencesGroup();
        this._applyRow = new Adw.ActionRow({title: _('Apply Set')});
        this._inUseIcon = inUseIcon();
        this._applyRow.add_suffix(textButton(_('Apply'), () => this._apply(), ['suggested-action']));
        group.add(this._applyRow);
        this._syncInUse();
        return group;
    }

    _saveGroup() {
        const group = new Adw.PreferencesGroup();
        const save = new Adw.ActionRow({
            title: _('Save Current Look'),
            subtitle: _('Stores every setting and the style of every element in this set'),
        });
        save.add_suffix(textButton(_('Save'), () => this._saveCurrentLook()));
        group.add(save);
        return group;
    }

    _manageGroup() {
        const group = new Adw.PreferencesGroup();
        const manage = new Adw.ActionRow({title: _('Manage Set')});
        manage.add_suffix(iconButton('edit-copy-symbolic', _('Duplicate'), () => this._duplicate()));
        manage.add_suffix(iconButton('document-save-symbolic', _('Export'), () => {
            this._flushEdits();
            const current = this._set();
            saveFile(this._window, _('Export Style Set'), `${setName(current, this._builtin)}.json`,
                JSON.stringify(exportSet({...current, name: setName(current, this._builtin)}), null, 2));
        }));
        if (!this._builtin) {
            manage.subtitle = _('Duplicate this set, export it to a file or delete it');
            manage.add_suffix(iconButton('user-trash-symbolic', _('Delete'), () => this._delete()));
        } else if (this._setRef !== 'builtin:default') {
            manage.subtitle = _('Duplicate this set, export it to a file or restore its original styles and settings');
            manage.add_suffix(iconButton('edit-undo-symbolic', _('Restore Original'), () => {
                this._flushEdits();
                confirm(this._window, {
                    heading: _('Restore the Original Set?'),
                    body: _('Your changes to the styles and settings of this set are lost.'),
                    response: _('Restore'),
                }, () => writeLibrary(this._settings, restoreSet(readLibrary(this._settings), this._setRef)));
            }));
        } else {
            manage.subtitle = _('Duplicate this set or export it to a file');
        }
        group.add(manage);
        return group;
    }

    _apply() {
        this._flushEdits();
        const set = this._set();
        confirm(this._window, {
            heading: _('Apply This Set?'),
            body: _('Every setting is changed to the value of this set, and every element gets its style of this set. Pinned applications, folders and custom menu items are kept.'),
            response: _('Apply'),
            destructive: false,
        }, () => {
            applySet(this._settings, this._setRef, set);
            toast(this._window, _('Style set applied'));
        });
    }

    // Copies the styles the elements use into this set, as they are now,
    // with every setting.
    _saveCurrentLook() {
        this._flushEdits();
        confirm(this._window, {
            heading: _('Save the Current Look?'),
            body: _('The settings and element styles stored in this set are replaced by the current ones.'),
            response: _('Save'),
            destructive: false,
        }, () => {
            const library = readLibrary(this._settings);
            const assignments = readAssignments(this._settings, library);
            this._quietly(() => this._writeSet(set => {
                const copies = new Map();
                set.elements = {};
                for (const [elementId, ref] of Object.entries(assignments)) {
                    const parts = splitStyleRef(ref);
                    let id = parts.setRef === this._setRef ? parts.styleId : copies.get(ref);
                    if (!id) {
                        id = newId() + copies.size;
                        copies.set(ref, id);
                        set.styles[id] = normalizeStyle(libraryStyle(library, ref));
                        set.order.push(id);
                    }
                    set.elements[elementId] = id;
                }
                set.settings = captureSettings(this._settings);
            }));
            this._rebuild();
            // The elements now use the styles of this set.
            const set = this._set();
            const next = {};
            for (const [elementId, id] of Object.entries(set.elements))
                next[elementId] = styleRef(this._setRef, id);
            for (const [elementId, ref] of Object.entries(next))
                setElementStyle(this._settings, elementId, ref);
            toast(this._window, _('Current look saved'));
        });
    }

    _duplicate() {
        this._flushEdits();
        const library = readLibrary(this._settings);
        const set = librarySet(library, this._setRef);
        const result = duplicateSet(library, this._setRef,
            _('%s Copy').replace('%s', setName(set, this._builtin)));
        writeLibrary(this._settings, result.library);
        popPage(this._window);
        openSetPage(this._window, this._settings, this._connectSettings, result.ref);
    }

    _delete() {
        this._flushEdits();
        confirm(this._window, {
            heading: _('Delete “%s”?').replace('%s', setName(this._set(), false)),
            body: _('Elements that use its styles get their default look.'),
            response: _('Delete'),
        }, () => {
            const library = readLibrary(this._settings);
            const assignments = readAssignments(this._settings, library);
            for (const [elementId, ref] of Object.entries(assignments)) {
                if (splitStyleRef(ref).setRef === this._setRef)
                    setElementStyle(this._settings, elementId, null);
            }
            writeLibrary(this._settings, deleteSet(library, this._setRef));
        });
    }

    _stylesGroup(set) {
        const group = new Adw.PreferencesGroup({
            title: _('Styles'),
            description: _('Choose the style of each element on its own settings page, or below for this set'),
        });
        group.set_header_suffix(iconButton('list-add-symbolic', _('Add Style'), () => {
            this._flushEdits();
            const id = newId();
            // The new style opens with its controls shown.
            this._expanded.add(`style:${id}`);
            this._writeSet(target => {
                target.styles[id] = newStyle(_('New Style'));
                target.order.push(id);
            });
        }));
        const list = separateList(group);
        for (const id of set.order)
            list.append(this._styleRow(set, id));
        return group;
    }

    _styleRow(set, id) {
        const style = set.styles[id];
        const row = this._expander(`style:${id}`, {title: styleName(style, this._builtin)});
        // An unfolding row shows its suffixes in the reverse order of adding.
        row.add_suffix(iconButton('user-trash-symbolic', _('Delete Style'), () => {
            confirm(this._window, {
                heading: _('Delete “%s”?').replace('%s', row.title),
                body: _('Elements that use it get their default look.'),
                response: _('Delete'),
            }, () => {
                const ref = styleRef(this._setRef, id);
                const library = readLibrary(this._settings);
                for (const [elementId, assigned] of Object.entries(readAssignments(this._settings, library))) {
                    if (assigned === ref)
                        setElementStyle(this._settings, elementId, null);
                }
                this._writeSet(target => {
                    delete target.styles[id];
                    target.order = target.order.filter(other => other !== id);
                    for (const [elementId, styleId] of Object.entries(target.elements)) {
                        if (styleId === id)
                            delete target.elements[elementId];
                    }
                });
            });
        }));
        row.add_suffix(iconButton('edit-copy-symbolic', _('Duplicate Style'), () => {
            this._flushEdits();
            this._writeSet(target => {
                const copy = newId();
                target.styles[copy] = {...normalizeStyle(target.styles[id]),
                    name: _('%s Copy').replace('%s', styleName(target.styles[id], this._builtin))};
                target.order.splice(target.order.indexOf(id) + 1, 0, copy);
            });
        }));
        this._editors.push(addStyleEditor(row, {
            settings: this._settings,
            connectSettings: this._connectSettings,
            setRef: this._setRef,
            styleId: id,
            expander: (key, props) => this._expander(`style:${id}:${key}`, props),
            quietly: write => this._quietly(write),
            onRenamed: () => this._refreshElements(),
        }));
        return row;
    }

    _elementsGroup(set) {
        const group = new Adw.PreferencesGroup({
            title: _('Elements'),
            description: _('The style each element gets when this set is applied. Parts of the extension that are off are not listed.'),
        });
        const context = {
            choices: [null, ...set.order],
            names: set.order.map(id => styleName(set.styles[id], this._builtin)),
            set,
            visibility: [],
        };
        const list = separateList(group);
        for (const section of ELEMENT_TREE)
            list.append(this._elementNode(section, context, 'elements'));
        const sync = () => {
            for (const [widget, visible] of context.visibility)
                widget.visible = visible(this._settings);
        };
        sync();
        const ids = VISIBILITY_KEYS.map(key => this._settings.connect(`changed::${key}`, sync));
        group.connect('destroy', () => ids.forEach(id => this._settings.disconnect(id)));
        return group;
    }

    // A section or group folds open; a leaf or a row picks styles.
    _elementNode(node, context, path) {
        let widget;
        if (node.children) {
            const key = `${path}/${node.title}`;
            widget = this._expander(key, {title: _(node.title)});
            const used = treePlaces([node]).filter(id => context.set.elements[id]).length;
            widget.subtitle = used ? ngettext('%d styled', '%d styled', used).replace('%d', used) : '';
            for (const child of node.children)
                widget.add_row(this._elementNode(child, context, key));
        } else if (node.places) {
            widget = new Adw.ActionRow({title: _(node.title)});
            // One line per column, so long style names stay readable.
            const lines = new Gtk.Box({
                orientation: Gtk.Orientation.VERTICAL,
                spacing: 6,
                valign: Gtk.Align.CENTER,
                margin_top: 6,
                margin_bottom: 6,
            });
            // Shared by every row, so the columns line up down the tree.
            context.labels ??= new Gtk.SizeGroup({mode: Gtk.SizeGroupMode.HORIZONTAL});
            context.dropDowns ??= new Gtk.SizeGroup({mode: Gtk.SizeGroupMode.HORIZONTAL});
            const {labels, dropDowns} = context;
            node.places.forEach((placeId, index) => {
                const label = new Gtk.Label({
                    label: _(node.columns[index]),
                    css_classes: ['dim-label'],
                    xalign: 1,
                });
                labels.add_widget(label);
                const line = new Gtk.Box({spacing: 12, halign: Gtk.Align.END});
                line.append(label);
                const dropDown = this._styleDropDown(placeId, _(node.columns[index]), context);
                dropDowns.add_widget(dropDown);
                line.append(dropDown);
                lines.append(line);
            });
            widget.add_suffix(lines);
        } else {
            widget = new Adw.ActionRow({title: _(node.title)});
            widget.add_suffix(this._styleDropDown(node.place, null, context));
        }
        if (node.visible)
            context.visibility.push([widget, node.visible]);
        return widget;
    }

    // The style of this set an element gets.
    _styleDropDown(elementId, label, context) {
        const {choices, set} = context;
        const dropDown = new Gtk.DropDown({
            model: Gtk.StringList.new([
                inheritedStateLabel(elementId) ? _(inheritedStateLabel(elementId)) : defaultStyleLabel(elementId),
                ...context.names,
            ]),
            valign: Gtk.Align.CENTER,
            tooltip_text: label ?? '',
        });
        dropDown.selected = Math.max(choices.indexOf(set.elements[elementId] ?? null), 0);
        dropDown.connect('notify::selected', () => {
            const id = choices[dropDown.selected];
            this._quietly(() => {
                this._writeSet(target => {
                    if (id)
                        target.elements[elementId] = id;
                    else
                        delete target.elements[elementId];
                });
                // The set the elements use now shows the change at once.
                if (this._inUse())
                    setElementStyle(this._settings, elementId, id ? styleRef(this._setRef, id) : null);
            });
        });
        return dropDown;
    }
}

function openSetPage(window, settings, connectSettings, setRef) {
    const page = new SetPage({window, settings, connectSettings, setRef});
    pushPage(window, page.navigation);
}

// The mark of the set the elements use.
function inUseIcon() {
    return new Gtk.Image({
        icon_name: 'object-select-symbolic',
        tooltip_text: _('In use'),
        valign: Gtk.Align.CENTER,
        css_classes: ['accent'],
    });
}

function addSetsGroup(page, window, settings, connectSettings) {
    const group = new Adw.PreferencesGroup({
        title: _('Style Sets'),
        description: _('A set is a complete look: its styles, the style of each element and every setting. Choose single styles for each element on its own settings page.'),
    });
    const header = new Gtk.Box({spacing: 6});
    header.append(textButton(_('Import'), () => {
        openFile(window, _('Import Style Set'), contents => {
            let data = null;
            try {
                data = JSON.parse(contents);
            } catch {
                data = null;
            }
            const result = importSet(readLibrary(settings), data);
            if (!result) {
                toast(window, _('This file is not a style set'));
                return;
            }
            writeLibrary(settings, result.library);
            toast(window, _('Style set imported'));
        });
    }, ['flat']));
    header.append(textButton(_('New Set'), () => {
        const result = addSet(readLibrary(settings), newSet(_('New Style Set')));
        writeLibrary(settings, result.library);
        openSetPage(window, settings, connectSettings, result.ref);
    }, ['flat']));
    group.set_header_suffix(header);
    page.add(group);

    const list = separateList(group);
    let rows = [];
    const sync = () => {
        for (const row of rows)
            list.remove(row);
        const library = readLibrary(settings);
        const assignments = readAssignments(settings, library);
        rows = listSets(library).map(entry => {
            const notes = [];
            if (entry.builtin)
                notes.push(entry.changed ? _('Built-in, changed') : _('Built-in'));
            const inUse = entry.set.order.length > 0 && isSetInUse(entry.ref, entry.set, assignments);
            const row = new Adw.ActionRow({
                use_markup: false,
                subtitle: notes.join(' · '),
                activatable: true,
            });
            // The constructor can set the title before disabling markup.
            row.title = setName(entry.set, entry.builtin);
            row.title_lines = 1;
            // The mark keeps its room on every row so the names line up.
            const mark = inUseIcon();
            mark.opacity = inUse ? 1 : 0;
            row.add_prefix(mark);
            if (inUse) {
                row.add_suffix(new Gtk.Label({
                    label: _('In use'),
                    valign: Gtk.Align.CENTER,
                    css_classes: ['accent', 'heading'],
                }));
            }
            row.add_suffix(new Gtk.Label({
                label: entry.set.order.length
                    ? ngettext('%d style', '%d styles', entry.set.order.length)
                        .replace('%d', entry.set.order.length)
                    : '',
                css_classes: ['dim-label'],
                ellipsize: Pango.EllipsizeMode.END,
            }));
            row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            row.connect('activated', () => openSetPage(window, settings, connectSettings, entry.ref));
            list.append(row);
            return row;
        });
    };
    connectSettings(settings, `changed::${STYLE_LIBRARY_KEY}`, sync);
    connectSettings(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    sync();
}

export function addStylesPage({window, settings, connectSettings}) {
    const page = new Adw.PreferencesPage({title: _('Styles')});
    const rootPage = new Adw.NavigationPage({title: page.title, child: page});
    const navigation = new Adw.NavigationView();
    navigation.add(rootPage);
    window._stylesNavigation = navigation;
    window.connect('close-request', () => {
        window._stylesNavigation = null;
    });
    const layout = window._preferencesLayout;
    const {header} = layout.addSection({
        title: page.title,
        iconName: 'applications-graphics-symbolic',
        page: navigation,
    });
    header.tooltip_text = _('Style sets and the styles of each element');
    window._settingsSearch.addSubpage({
        page: navigation,
        row: header,
        root: page,
        select: () => navigation.pop_to_page(rootPage),
    });
    addSetsGroup(page, window, settings, connectSettings);
    return page;
}
