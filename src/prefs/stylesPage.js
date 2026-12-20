// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _, ngettext, pgettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    COLOR_SOURCE,
    FONT_WEIGHTS,
    MAX_BLUR_RADIUS,
    MAX_BORDER_WIDTH,
    MAX_CORNER_RADIUS,
    MAX_FONT_SIZE,
    MIN_FONT_SIZE,
    STYLE_APP_BUTTON_SAMPLE_KEY,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    addSet,
    applySet,
    deleteSet,
    duplicateSet,
    exportSet,
    importSet,
    inheritableValue,
    isBuiltinRef,
    isBuiltinSetChanged,
    isEmptyStyle,
    isSetInUse,
    librarySet,
    listSets,
    newSet,
    newStateStyle,
    newStyle,
    normalizeStyle,
    originalStyle,
    putSet,
    sameValue,
    restoreSet,
    serializeLibrary,
    setAssignments,
    setElementStyle,
    setInheritableValue,
    splitStyleRef,
    writeAssignments,
} from '../shared/styles.js';
import {decodePinnedFolder, knownFolderLayout, pinnedFolderIsValid} from '../shared/pinnedItemFormat.js';
import {
    STYLE_PREVIEW_KEY,
    dropPreview,
    endPreview,
    inUseAssignments,
    readPreview,
    startPreview,
} from '../shared/styleSetState.js';
import {CLASSIC_HIGHLIGHT_SETTINGS} from '../shared/classicHighlightSettings.js';
import {partRadiusKey} from '../shared/cornerRadius.js';
import {MAX_PADDING} from '../shared/stylePadding.js';
import {MAX_MARGIN} from '../shared/styleMargin.js';
import {barShows, optionStyleId, partOptionPages} from '../shared/styleOptions.js';
import {barUnstyledMargin, barUnstyledPadding} from '../shared/barShape.js';
import {dockFloatingEnabled, floatingTaskbarEnabled, taskbarGeometryEnabled} from '../shared/panelModeSettings.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {appButtonUnstyledPadding} from '../shared/appButtonShape.js';
import {MAX_SHADOW_OFFSET, MAX_SHADOW_SIZE, MAX_SHADOW_SPREAD, normalizeEffect} from '../shared/styleEffects.js';
import {
    GROUP_STYLES,
    STYLE_GROUPS,
    STYLE_STATES,
    groupStyleFields,
    groupStyleId,
    groupShown,
    stateTitle,
} from '../shared/styleGroups.js';
import {effectiveStyle, parentState, parentStyleId} from '../shared/styleInheritance.js';
import {readLibrary, setName} from './styleNames.js';
import {GroupPreview} from './styleGroupPreview.js';
import {
    colorButton,
    comboRow,
    revertSlider,
    rowGroups,
    selectChoice,
    sliderRow,
    switchFoldRow,
    toggleGroup,
} from './styleEditorRows.js';
import {addOptionPage} from './styleOptionRows.js';
import {surfaceEffectRow} from './surfaceEffectRow.js';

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

// The set pages open inside the Appearance page.
function pushPage(window, page) {
    window._stylesNavigation.push(page);
}

function popPage(window) {
    window._stylesNavigation.pop();
}

// Runs cleanup once, when a page leaves the stack of the style pages or is
// destroyed.
function whenGone(window, page, cleanup) {
    const navigation = window._stylesNavigation;
    let poppedId = 0;
    const done = () => {
        if (!poppedId)
            return;
        navigation.disconnect(poppedId);
        poppedId = 0;
        cleanup();
    };
    poppedId = navigation.connect('popped', (_navigation, popped) => {
        if (popped === page)
            done();
    });
    page.connect('destroy', done);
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

// A colour the theme draws until the switch of its unfolding row is on:
// off is the Theme source, on one of the others, picked in colorRow. pick
// gives the colour of a style. The caller adds colorRow and the rows that
// tune the colour to the group of row; off() and on() run after the switch
// turns.
function colorSwitchRow(title, colorTitle, style, pick, update,
    {sources, revert, queueSave, off = () => {}, on = () => {}}) {
    const THEME = COLOR_SOURCE.THEME;
    const field = () => pick(style);
    const own = sources.filter(([source]) => source !== THEME);
    let lastSource = field().source !== THEME ? field().source : COLOR_SOURCE.CUSTOM;
    const row = switchFoldRow({title, enable_expansion: field().source !== THEME});
    const color = colorSourceRows({add: () => {}}, colorTitle, own, {...field(), source: lastSource}, colorTitle,
        change => update(target => {
            change(target);
            lastSource = target.source;
        }));
    row.connect('notify::enable-expansion', () => {
        update(target => {
            target.source = row.enable_expansion ? lastSource : THEME;
        });
        (row.enable_expansion ? on : off)();
        queueSave();
    });
    revert(row, original => (field().source === THEME) !== (pick(original).source === THEME), original => {
        const before = pick(original);
        if (before.source !== THEME) {
            lastSource = before.source;
            color.restore(before);
        }
        row.enable_expansion = before.source !== THEME;
    });
    revert(color.row, original => field().source !== THEME && pick(original).source !== THEME &&
        colorSourceChanged(field(), pick(original)), original => color.restore(pick(original)));
    return {row, colorRow: color.row};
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
// the value differs from it. restored() runs after each restore.
function revertButtons(original, restored = () => {}) {
    const syncs = [];
    const sync = () => syncs.forEach(update => update());
    const add = (row, changed, restore) => {
        if (!original)
            return;

        const button = iconButton('edit-undo-symbolic', _('Restore Default'), () => {
            restore(original);
            restored();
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

// Whether a state draws any of these fields.
const draws = (fields, ...names) => names.some(name => fields.has(name));

// Module-level clipboard for the style copy/paste feature.
let _styleClipboard = null;

// Copies fields to both the internal clipboard and the system clipboard.
function copyStyleData(widget, fields) {
    _styleClipboard = {fields};
    try {
        const text = JSON.stringify({type: 'simple-taskbar-style', fields});
        widget.get_clipboard().set_content(Gdk.ContentProvider.new_for_value(text));
    } catch (error) {
        logError(error);
    }
}

// Returns the internal clipboard if it has at least one field matching fieldNames.
function getCompatibleClipboard(fieldNames) {
    if (!_styleClipboard?.fields) return null;
    if (!fieldNames.some(name => name in _styleClipboard.fields)) return null;
    return _styleClipboard;
}

// Merges clipboard fields into the style in-place, only for sub-fields
// that are present in the pasted value.
function mergeStyleField(style, field, value) {
    if (field === 'radius') {
        style.radius = Number.isInteger(value) || value === null ? value : style.radius;
    } else if (field === 'padding' || field === 'margin') {
        if (value === null) {
            style[field] = null;
        } else if (value && typeof value === 'object') {
            style[field] = {
                top: Number.isInteger(value.top) ? value.top : (style[field]?.top ?? 0),
                right: Number.isInteger(value.right) ? value.right : (style[field]?.right ?? 0),
                bottom: Number.isInteger(value.bottom) ? value.bottom : (style[field]?.bottom ?? 0),
                left: Number.isInteger(value.left) ? value.left : (style[field]?.left ?? 0),
            };
        }
    } else if (['background', 'border', 'blur', 'text', 'font'].includes(field)) {
        if (value && typeof value === 'object') {
            for (const [key, val] of Object.entries(value)) {
                if (!(key in style[field])) continue;
                if (key === 'gradient' && style.background?.gradient && val && typeof val === 'object') {
                    for (const [gk, gv] of Object.entries(val)) {
                        if (gk in style.background.gradient) style.background.gradient[gk] = gv;
                    }
                } else {
                    style[field][key] = val;
                }
            }
        }
    } else if (['shadow', 'glow', 'iconShadow', 'textShadow'].includes(field)) {
        style[field] = value;
    }
}

// The widgets whose presses belong to themselves: input controls, and the
// revealed content of an expander row (its own rows).
const ROW_INPUTS = [Gtk.Range, Gtk.SpinButton, Gtk.Entry, Gtk.Text, Gtk.Switch, Gtk.Button,
    Gtk.CheckButton, Gtk.DropDown, Gtk.MenuButton, Gtk.Revealer].filter(Boolean);

// Whether target is the row's own body rather than a control in it, so the
// row's context menu may open there. A press on no child counts as the body.
function onRowBody(widget, target) {
    for (let current = target; current && current !== widget; current = current.get_parent()) {
        if (ROW_INPUTS.some(type => current instanceof type))
            return false;
    }
    return true;
}

// Attaches a right-click, long-press and Menu key handler to widget that
// shows a Gtk.PopoverMenu. getMenuItems() returns [{id, label, enabled, action}].
// It opens only on the row's own body, never over a control inside it.
function attachContextMenu(widget, getMenuItems) {
    const showMenu = (x, y) => {
        const items = getMenuItems();
        if (!items.length) return;
        const group = new Gio.SimpleActionGroup();
        const menu = new Gio.Menu();
        for (const {id, label, enabled = true, action} of items) {
            const a = new Gio.SimpleAction({name: id, enabled});
            a.connect('activate', action);
            group.add_action(a);
            menu.append(label, `ctx.${id}`);
        }
        const popover = Gtk.PopoverMenu.new_from_model(menu);
        popover.set_parent(widget);
        widget.insert_action_group('ctx', group);
        if (x !== null && x !== undefined) {
            popover.set_pointing_to(
                new Gdk.Rectangle({x: Math.round(x), y: Math.round(y), width: 1, height: 1}));
        }
        popover.popup();
        popover.connect('closed', () => {
            popover.unparent();
            widget.insert_action_group('ctx', null);
        });
    };
    // Store for programmatic access in tests.
    widget._showContextMenu = () => showMenu(null, null);
    widget._contextMenuAt = target => onRowBody(widget, target);

    const pressed = (gesture, x, y) => {
        if (!onRowBody(widget, widget.pick(x, y, Gtk.PickFlags.DEFAULT))) {
            gesture.set_state(Gtk.EventSequenceState.DENIED);
            return;
        }
        gesture.set_state(Gtk.EventSequenceState.CLAIMED);
        showMenu(x, y);
    };
    const click = new Gtk.GestureClick({button: 3});
    click.connect('pressed', (gesture, _n, x, y) => pressed(gesture, x, y));
    widget.add_controller(click);

    const longPress = new Gtk.GestureLongPress();
    longPress.connect('pressed', pressed);
    widget.add_controller(longPress);

    const key = new Gtk.EventControllerKey();
    key.connect('key-pressed', (_ctrl, keyval, _keycode, state) => {
        if ((keyval === Gdk.KEY_Menu ||
            (keyval === Gdk.KEY_F10 && (state & Gdk.ModifierType.SHIFT_MASK))) &&
            onRowBody(widget, widget.get_root()?.get_focus() ?? widget)) {
            showMenu(null, null);
            return true;
        }
        return false;
    });
    widget.add_controller(key);
}

// Attaches copy/paste context menu to widget. copyFields() returns the
// fields to copy; acceptFields is an array of field names for compatibility
// check; doPaste(clipFields) applies the clipboard fields.
// Also sets widget._styleRowCopyPaste = {copy, paste, canPaste} for tests.
function withCopyPaste(widget, copyFields, acceptFields, doPaste) {
    const canPaste = () => !!getCompatibleClipboard(acceptFields);
    attachContextMenu(widget, () => [
        {id: 'copy', label: _('Copy'), action: () => copyStyleData(widget, copyFields())},
        {id: 'paste', label: _('Paste'), enabled: canPaste(), action: () => {
            const clip = getCompatibleClipboard(acceptFields);
            if (clip) doPaste(clip.fields);
        }},
    ]);
    widget._styleRowCopyPaste = {
        copy: () => copyStyleData(widget, copyFields()),
        paste: () => { const clip = getCompatibleClipboard(acceptFields); if (clip) doPaste(clip.fields); },
        canPaste,
    };
}

// What the sections of the editor of one style share: saving, reverting,
// pasting and the marks of inherited fields.
function createStyleEditing(sink, {connectSettings, style, original, fields, onChanged, onEdit, onPaste,
    inheritance}) {
    const sources = fields.has('noDominant')
        ? COLOR_SOURCES.filter(([source]) => source !== COLOR_SOURCE.DOMINANT)
        : COLOR_SOURCES;
    const {queue, flush} = delayedSave(onChanged, 150);
    const marks = [];
    const syncMarks = () => marks.forEach(update => update());
    // A field restored to the value the original inherits is inherited
    // again.
    const reverts = revertButtons(original, () => {
        if (inheritance?.restore(original))
            queueSave();
    });
    const queueSave = () => {
        queue();
        reverts.sync();
        inheritance?.update();
        syncMarks();
        onEdit?.();
    };
    const revert = reverts.add;
    const edit = part => change => {
        change(part(style));
        queueSave();
    };
    // Runs applyFn() on the style, saves immediately and rebuilds the Look
    // UI.
    const applyNow = onPaste ? applyFn => {
        applyFn();
        flush();      // cancel any pending queued save
        onChanged();  // always save immediately after paste
        reverts.sync();
        onEdit?.();
        onPaste();
    } : null;
    // Applies a paste; the pasted fields become the style's own.
    const forcePaste = applyNow ? applyFn => applyNow(() => {
        applyFn();
        Object.keys(_styleClipboard?.fields ?? {}).forEach(field => inheritance?.own(field));
    }) : null;
    // Shows a row of a field the style inherits as such, and gives an own
    // one a button that takes the field from the parent state again.
    const markInherit = (row, field) => {
        if (!inheritance || !applyNow)
            return;
        const label = new Gtk.Label({label: _('Inherited'), css_classes: ['dim-label'], valign: Gtk.Align.CENTER});
        const reset = () => applyNow(() => inheritance.reset(field));
        const button = iconButton('go-up-symbolic', _('Reset to inherited'), reset);
        row.add_suffix(label);
        row.add_suffix(button);
        const update = () => {
            label.visible = inheritance.inherits(field);
            button.visible = !label.visible;
        };
        marks.push(update);
        update();
        // For tests.
        row._styleInherit = {field, inherited: () => inheritance.inherits(field), reset};
    };
    const colorOptions = {sources, revert, queueSave};
    const addGroup = (title, options) => sink.group(title, options);
    return {connectSettings, style, fields, sources, flush, queueSave, revert, edit, forcePaste, markInherit,
        colorOptions, addGroup};
}

function addSurfaceEffectSection({connectSettings, style, queueSave, revert, forcePaste, markInherit, addGroup}) {
    const row = surfaceEffectRow(style, {connectSettings, queueSave, revert});
    markInherit(row, 'highlightEffect');
    if (forcePaste) {
        withCopyPaste(row,
            () => ({highlightEffect: JSON.parse(JSON.stringify(style.highlightEffect))}),
            ['highlightEffect'],
            clipFields => forcePaste(() => {
                if ('highlightEffect' in clipFields)
                    style.highlightEffect = clipFields.highlightEffect;
            }));
    }
    addGroup(null).add(row);
}

function addBackgroundSection({connectSettings, style, fields, sources, queueSave, revert, edit, forcePaste,
    markInherit, colorOptions, addGroup}) {
    const transparency = draws(fields, 'transparency', 'opacity', 'bgAlpha')
        ? revertSlider(revert, sliderRow(_('Transparency'), style.background.transparency, value => {
            style.background.transparency = value;
            queueSave();
        }, connectSettings), () => style.background.transparency, before => before.background.transparency)
        : null;
    let background;
    if (draws(fields, 'bg', 'hasBg', 'bgAlpha', 'bgSource')) {
        // The theme background is drawn as the theme has it, so its
        // transparency goes with the rows of an own colour.
        let kept = style.background.transparency;
        const fold = colorSwitchRow(_('Background'), _('Background Color'), style, target => target.background,
            edit(target => target.background), {...colorOptions,
                off: () => {
                    kept = style.background.transparency;
                    transparency?.set_value(0);
                },
                on: () => transparency?.set_value(kept),
            });
        background = addGroup(null, {row: fold.row});
        background.add(fold.colorRow);
        markInherit(fold.row, 'background');
        if (forcePaste) {
            withCopyPaste(fold.row,
                () => ({background: JSON.parse(JSON.stringify(style.background))}),
                ['background'],
                clipFields => forcePaste(() => {
                    if ('background' in clipFields) mergeStyleField(style, 'background', clipFields.background);
                }));
        }
    } else {
        background = addGroup(null);
        if (transparency)
            markInherit(transparency, 'background');
    }
    if (transparency)
        background.add(transparency);
    if (draws(fields, 'hasGradient'))
        background.add(gradientRow(style, {connectSettings, queueSave, revert, edit, sources}));
}

function addBorderSection({connectSettings, style, fields, queueSave, revert, edit, forcePaste, markInherit,
    colorOptions, addGroup}) {
    const fold = colorSwitchRow(_('Border'), _('Border Color'), style, target => target.border,
        edit(target => target.border), colorOptions);
    const border = addGroup(null, {row: fold.row});
    border.add(fold.colorRow);
    markInherit(fold.row, 'border');
    if (draws(fields, 'borderWidth')) {
        border.add(revertSlider(revert, sliderRow(_('Border Width'), style.border.width, value => {
            style.border.width = value;
            queueSave();
        }, connectSettings, {lower: 0, upper: MAX_BORDER_WIDTH, unit: 'px'}),
        () => style.border.width, before => before.border.width));
    }
    if (draws(fields, 'borderTransparency', 'borderAlpha')) {
        border.add(revertSlider(revert, sliderRow(_('Border Transparency'), style.border.transparency, value => {
            style.border.transparency = value;
            queueSave();
        }, connectSettings), () => style.border.transparency, before => before.border.transparency));
    }
    if (forcePaste) {
        withCopyPaste(fold.row,
            () => ({border: JSON.parse(JSON.stringify(style.border))}),
            ['border'],
            clipFields => forcePaste(() => {
                if ('border' in clipFields) mergeStyleField(style, 'border', clipFields.border);
            }));
    }
}

function addShadowsSection({connectSettings, style, fields, queueSave, revert, forcePaste, markInherit,
    addGroup}) {
    const shadows = addGroup(null);
    const effOpts = {connectSettings, queueSave, revert};
    if (draws(fields, 'shadow')) {
        const row = effectRow(style, 'shadow', _('Shadow'),
            _('Drawn outside the background of each state'), {...effOpts, offset: true});
        if (forcePaste) {
            withCopyPaste(row,
                () => ({shadow: style.shadow}),
                ['shadow'],
                clipFields => forcePaste(() => { if ('shadow' in clipFields) style.shadow = clipFields.shadow; }));
        }
        markInherit(row, 'shadow');
        shadows.add(row);
    }
    if (draws(fields, 'glow')) {
        const row = effectRow(style, 'glow', _('Glow'), _('Drawn inside the edge of each state'), effOpts);
        if (forcePaste) {
            withCopyPaste(row,
                () => ({glow: style.glow}),
                ['glow'],
                clipFields => forcePaste(() => { if ('glow' in clipFields) style.glow = clipFields.glow; }));
        }
        markInherit(row, 'glow');
        shadows.add(row);
    }
    if (draws(fields, 'iconShadow')) {
        const row = effectRow(style, 'iconShadow', _('Icon shadow'), '', {...effOpts, offset: true});
        if (forcePaste) {
            withCopyPaste(row,
                () => ({iconShadow: style.iconShadow}),
                ['iconShadow'],
                clipFields => forcePaste(() => {
                    if ('iconShadow' in clipFields) style.iconShadow = clipFields.iconShadow;
                }));
        }
        markInherit(row, 'iconShadow');
        shadows.add(row);
    }
}

function addBlurSection({connectSettings, style, fields, queueSave, revert, forcePaste, markInherit, addGroup}) {
    const row = blurRow(style, {connectSettings, queueSave, revert,
        mode: draws(fields, 'blurMode')});
    if (forcePaste) {
        withCopyPaste(row,
            () => ({blur: JSON.parse(JSON.stringify(style.blur))}),
            ['blur'],
            clipFields => forcePaste(() => {
                if ('blur' in clipFields) mergeStyleField(style, 'blur', clipFields.blur);
            }));
    }
    markInherit(row, 'blur');
    addGroup(null).add(row);
}

function addShapeSections({connectSettings, style, fields, queueSave, revert, forcePaste, markInherit, addGroup},
    {want, inherited, radiusShown, marginShown, paddingSides}) {
    const shapeOptions = {connectSettings, queueSave, revert, inherited, forcePaste};
    const shapeRow = (field, row) => {
        markInherit(row, field);
        addGroup(null).add(row);
    };
    // A bar draws corners only while it floats or fits its contents.
    if (want('cornerRadius') && draws(fields, 'radius') && radiusShown)
        shapeRow('radius', radiusRow(style, shapeOptions));
    if (want('padding') && draws(fields, 'padding'))
        shapeRow('padding', sidesRow(style, 'padding', {...shapeOptions, shownSides: paddingSides}));
    // Margins are the space a floating bar keeps around it.
    if (want('margin') && draws(fields, 'margin') && marginShown)
        shapeRow('margin', sidesRow(style, 'margin', shapeOptions));
}

function addTextSection({connectSettings, style, fields, queueSave, revert, edit, forcePaste, markInherit,
    colorOptions, addGroup}, {lookTitles, fontSizeShown, textAxes}) {
    const text = addGroup(null);
    if (draws(fields, 'text', 'hasText')) {
        const textTitle = lookTitles.textColor ? _(lookTitles.textColor) : _('Text Color');
        const fold = colorSwitchRow(textTitle, _('Color'), style, target => target.text,
            edit(target => target.text), colorOptions);
        addGroup(null, {row: fold.row}).add(fold.colorRow);
        markInherit(fold.row, 'text');
        if (forcePaste) {
            withCopyPaste(fold.row,
                () => ({text: JSON.parse(JSON.stringify(style.text))}),
                ['text'],
                clipFields => forcePaste(() => {
                    if ('text' in clipFields) mergeStyleField(style, 'text', clipFields.text);
                }));
        }
        // Text drawn in the theme colour fades too.
        const transparencyTitle = lookTitles.textTransparency
            ? _(lookTitles.textTransparency) : _('Text Transparency');
        text.add(revertSlider(revert, sliderRow(transparencyTitle, style.text.transparency, value => {
            style.text.transparency = value;
            queueSave();
        }, connectSettings), () => style.text.transparency, before => before.text.transparency));
    }
    if (draws(fields, 'font', 'fontFace', 'fontSize')) {
        const font = new Adw.ExpanderRow({
            title: _('Font'),
            subtitle: _('Parts left at Theme keep the font of the theme'),
        });
        addFontRows(font, style, queueSave, revert, fontSizeShown);
        if (forcePaste) {
            withCopyPaste(font,
                () => ({font: JSON.parse(JSON.stringify(style.font))}),
                ['font'],
                clipFields => forcePaste(() => {
                    if ('font' in clipFields) mergeStyleField(style, 'font', clipFields.font);
                }));
        }
        markInherit(font, 'font');
        text.add(font);
    }
    if (draws(fields, 'textAlign'))
        addTextAlignRows(text, style, fields, queueSave, revert, textAxes).forEach(row => markInherit(row, 'textAlign'));
    if (draws(fields, 'textShadow')) {
        const row = effectRow(style, 'textShadow', _('Text shadow'), '',
            {connectSettings, queueSave, revert, offset: true});
        if (forcePaste) {
            withCopyPaste(row,
                () => ({textShadow: style.textShadow}),
                ['textShadow'],
                clipFields => forcePaste(() => {
                    if ('textShadow' in clipFields) style.textShadow = clipFields.textShadow;
                }));
        }
        markInherit(row, 'textShadow');
        text.add(row);
    }
}

// The controls of the style of one state, in the groups of sink
// (styleEditorRows.js:rowGroups): the given sections of its look, or the
// rows of an option page. Only the fields the places of the state draw with
// are shown. onEdit runs after each change. onPaste is called after a paste
// to rebuild the style UI. Returns a flush of the pending save.
function addStyleSections(sink, {connectSettings, style, original, fields, onChanged, onEdit, inherited,
    sections = null, optionPage = null, bar, storedSettings, setValue, ownsKey, writeOption,
    marginShown = true, radiusShown = true, paddingSides = null, textAxes = null, fontSizeShown = true,
    onPaste = null, inheritance = null, lookTitles = {}}) {
    const editing = createStyleEditing(sink, {connectSettings, style, original, fields, onChanged, onEdit, onPaste,
        inheritance});
    const {flush, queueSave, revert} = editing;
    if (optionPage) {
        addOptionPage(sink, optionPage,
            {style, bar, connectSettings, queueSave, revert, storedSettings, setValue, ownsKey, writeOption});
        return {flush};
    }
    const want = section => !sections || sections.includes(section);
    if (want('surfaceEffect') && draws(fields, 'highlightEffect'))
        addSurfaceEffectSection(editing);
    if (want('background') && draws(fields, 'bg', 'hasBg', 'bgAlpha', 'bgSource', 'transparency', 'opacity'))
        addBackgroundSection(editing);
    if (want('border') && draws(fields, 'border', 'hasBorder', 'borderWidth'))
        addBorderSection(editing);
    if (want('shadows') && draws(fields, 'shadow', 'glow', 'iconShadow'))
        addShadowsSection(editing);
    if (want('blur') && draws(fields, 'blurEnabled'))
        addBlurSection(editing);
    if (draws(fields, 'radius', 'padding', 'margin'))
        addShapeSections(editing, {want, inherited, radiusShown, marginShown, paddingSides});
    if (want('text') && draws(fields, 'text', 'hasText', 'font', 'fontFace', 'fontSize', 'textShadow', 'textAlign'))
        addTextSection(editing, {lookTitles, fontSizeShown, textAxes});
    return {flush};
}

function gradientRow(style, {connectSettings, queueSave, revert, edit, sources}) {
    const gradient = switchFoldRow({
        title: _('Gradient'),
        enable_expansion: style.background.gradient.enabled,
    });
    gradient.connect('notify::enable-expansion', () => {
        style.background.gradient.enabled = gradient.enable_expansion;
        queueSave();
    });
    revert(gradient, before => style.background.gradient.enabled !== before.background.gradient.enabled,
        before => {
            gradient.enable_expansion = before.background.gradient.enabled;
        });
    const color = colorSourceRows(rowsOf(gradient), _('Second Color'), sources.slice(1),
        style.background.gradient, _('Second Color'), edit(target => target.background.gradient));
    revert(color.row, before => colorSourceChanged(style.background.gradient, before.background.gradient),
        before => color.restore(before.background.gradient));
    // A CSS angle: 180° runs from the top down, 90° from the left.
    gradient.add_row(revertSlider(revert, sliderRow(_('Angle'), style.background.gradient.angle, value => {
        style.background.gradient.angle = value;
        queueSave();
    }, connectSettings, {lower: 0, upper: 359, unit: '°'}),
    () => style.background.gradient.angle, before => before.background.gradient.angle));
    const midpoint = sliderRow(_('Mid point'), style.background.gradient.midpoint, value => {
        style.background.gradient.midpoint = value;
        queueSave();
    }, connectSettings, {lower: 1, upper: 99});
    midpoint.subtitle = _('Where the two colors meet');
    gradient.add_row(revertSlider(revert, midpoint,
        () => style.background.gradient.midpoint, before => before.background.gradient.midpoint));
    return gradient;
}

// The corners each part has without a style: those of its highlight
// setting, of the stylesheet of the extension, or of the GNOME Shell theme
// for the popups it draws (a pill shows as the largest radius).
const UNSTYLED_RADIUS = {
    'spotlight-corner-radius': 16,
    'start-menu-app-corner-radius': 7,
    'start-menu-button-corner-radius': 6,
    'start-menu-search-corner-radius': 7,
    'start-menu-heading-corner-radius': 0,
    'start-menu-footer-corner-radius': 11,
    'folder-popup-title-corner-radius': 0,
    'window-title-corner-radius': 0,
    'window-card-corner-radius': 12,
    'alt-tab-title-corner-radius': 0,
    'alt-tab-card-corner-radius': 12,
    // The stylesheet rounds the preview box, but nothing clips the window.
    'alt-tab-miniature-corner-radius': 0,
    'tray-item-corner-radius': 6,
    'popup-corner-radius': 20,
    'app-folder-popup-corner-radius': 14,
    'tray-overflow-corner-radius': 8,
    // stylesheet.css: .simple-taskbar-application-overflow-menu .popup-menu-content.
    'app-overflow-popup-corner-radius': 8,
    'folder-menu-corner-radius': 20,
    'start-menu-corner-radius': 12,
    'window-preview-corner-radius': 20,
    // The theme draws tooltips as pills, which the slider shows at 40 px.
    'tooltip-corner-radius': 40,
    'grid-alt-tab-popup-corner-radius': 12,
};
const DEFAULT_PADDING = 8;
// stylesheet.css: .simple-taskbar-tray-overflow-cell.
const TRAY_ITEM_PADDING = 2;

// The bar of the panel mode in use.
function currentBar(settings) {
    return settings.get_boolean('dock-mode') ? 'dock' : 'taskbar';
}

// The padding a part has without a style.
function unstyledPadding(settings, groupId, partId) {
    if (groupId === 'taskbar' || groupId === 'dock')
        return barUnstyledPadding(settings);
    if (groupId === 'appButtons' && partId === 'buttons')
        return appButtonUnstyledPadding(settings);
    if (groupId === 'otherButtons' && partId === 'buttons') {
        const dynamic = settings.get_boolean('taskbar-dynamic') && !settings.get_boolean('windows-xp-theme-enabled');
        const key = dynamic ? 'taskbar-dynamic-panel-button-padding' : 'panel-button-padding';
        const configured = settings.get_int(key);
        const padding = configured < 0 ? 3 : configured;
        const vertical = ['left', 'right'].includes(settings.get_string('panel-position'));
        const [along, across] = vertical ? [0, padding] : [padding, 0];
        return {top: across, right: along, bottom: across, left: along};
    }
    if (groupId === 'windowPopups' && ['popups', 'cards', 'miniatures'].includes(partId)) {
        const padding = partId === 'popups' && settings.get_boolean('window-preview-enhanced-style') ? 7 : 0;
        return {top: padding, right: padding, bottom: padding, left: padding};
    }
    // The stylesheet pads the Alt-Tab switcher and its cards by 10 px.
    if (groupId === 'altTab') {
        const padding = ['popups', 'cards'].includes(partId) ? 10 : 0;
        return {top: padding, right: padding, bottom: padding, left: padding};
    }
    if (groupId === 'startMenu' && partId === 'footer')
        return {top: 11, right: 30, bottom: 11, left: 30};
    const padding = groupId === 'trayPopups' && partId === 'trayItems' ? TRAY_ITEM_PADDING : DEFAULT_PADDING;
    return {top: padding, right: padding, bottom: padding, left: padding};
}

function unstyledRadius(settings, placeId) {
    const key = partRadiusKey(placeId);
    // Each bar keeps its stored radius without a style
    // (cornerRadius.js:BAR_RADIUS_KEY).
    if (key === 'window-miniature-corner-radius')
        return settings.get_boolean('window-preview-enhanced-style') ? 12 : 0;
    if (key === 'bar-corner-radius')
        return settings.get_int(placeId.startsWith('dock') ? 'dock-corner-radius' : 'taskbar-corner-radius');
    return UNSTYLED_RADIUS[key] ?? settings.get_int(CLASSIC_HIGHLIGHT_SETTINGS.borderRadius);
}

// The corners of a state. Until the state has corners of its own it draws
// those it inherits, which the slider shows: the corners of the normal
// state, or for the normal state the corners the part has without a style.
function radiusRow(style, {connectSettings, queueSave, revert, inherited, forcePaste}) {
    let syncing = false;
    const row = sliderRow(_('Corner radius'), style.radius ?? inherited.radius, radius => {
        if (syncing)
            return;
        style.radius = radius;
        syncSubtitle();
        queueSave();
    }, connectSettings, {lower: 0, upper: MAX_CORNER_RADIUS, unit: 'px'});
    const syncSubtitle = () => {
        row.subtitle = style.radius === null ? inherited.radiusLabel : '';
    };
    revert(row, before => style.radius !== before.radius, before => {
        style.radius = before.radius;
        syncing = true;
        row.set_value(before.radius ?? inherited.radius);
        syncing = false;
        syncSubtitle();
        queueSave();
    });
    syncSubtitle();
    if (forcePaste) {
        withCopyPaste(row,
            () => ({radius: style.radius}),
            ['radius'],
            clipFields => forcePaste(() => {
                if ('radius' in clipFields) mergeStyleField(style, 'radius', clipFields.radius);
            }));
    }
    return row;
}

// A shadow of a style: off, or a color with its transparency, size, spread
// and, for a shadow cast downwards, offset. The size is a solid outline
// along the edge and the spread is the blur that fades it.
function effectRow(style, field, title, subtitle, {connectSettings, queueSave, revert, offset = false}) {
    const row = switchFoldRow({
        title,
        subtitle,
        enable_expansion: style[field] !== null,
    });
    const value = {...normalizeEffect(style[field] ?? {})};
    const write = () => {
        style[field] = row.enable_expansion ? {...value} : null;
        queueSave();
    };
    row.connect('notify::enable-expansion', write);
    revert(row, before => (style[field] === null) !== (before[field] === null), before => {
        row.enable_expansion = before[field] !== null;
    });
    // A style that had no such shadow compares with the values a new one
    // starts from.
    const originalValue = before => normalizeEffect(before[field] ?? {});

    const colorRow = new Adw.ActionRow({title: _('Color')});
    const button = colorButton(title, value.color, color => {
        value.color = color;
        write();
    });
    colorRow.add_suffix(button);
    colorRow.activatable_widget = button;
    row.add_row(colorRow);
    revert(colorRow, before => originalValue(before).color !== value.color, before => {
        const color = new Gdk.RGBA();
        color.parse(originalValue(before).color);
        button.rgba = color;
    });
    const slider = (name, key, options) => {
        const control = sliderRow(name, value[key], number => {
            value[key] = number;
            write();
        }, connectSettings, options);
        row.add_row(revertSlider(revert, control, () => value[key], before => originalValue(before)[key]));
    };
    slider(_('Transparency'), 'transparency');
    slider(pgettext('shadow', 'Weight'), 'size', {lower: 0, upper: MAX_SHADOW_SIZE, unit: 'px'});
    slider(pgettext('shadow', 'Spread'), 'spread', {lower: 0, upper: MAX_SHADOW_SPREAD, unit: 'px'});
    if (offset) {
        slider(_('Offset'), 'offset', {lower: 0, upper: MAX_SHADOW_OFFSET, unit: 'px'});
        // The direction the shadow falls: 0° up, 180° down.
        slider(_('Angle'), 'angle', {lower: 0, upper: 359, unit: '°'});
    }
    return row;
}

// The padding or the margins of a state, inherited like its corners until
// it has its own. While the sides are linked one slider sets all four.
// shownSides lists the sides an element pads, or null for all four.
function sidesRow(style, field, {connectSettings, queueSave, revert, inherited, forcePaste, shownSides = null}) {
    const SIDES = [
        ['top', pgettext('padding side', 'Top')],
        ['right', pgettext('padding side', 'Right')],
        ['bottom', pgettext('padding side', 'Bottom')],
        ['left', pgettext('padding side', 'Left')],
    ];
    const title = field === 'margin' ? _('Margins') : _('Padding');
    const upper = field === 'margin' ? MAX_MARGIN : MAX_PADDING;
    const row = new Adw.ExpanderRow({title});
    const shown = () => style[field] ?? inherited[field];
    const value = {...shown()};
    const same = sides => sides.every(side => sides[0] === side);
    let syncing = false;
    const syncSubtitle = () => {
        row.subtitle = style[field] === null ? inherited[`${field}Label`] : '';
    };
    const write = () => {
        style[field] = {...value};
        syncSubtitle();
        queueSave();
    };

    const linked = new Adw.SwitchRow({
        title: _('Same on every side'),
        active: same(Object.values(value)),
    });
    row.add_row(linked);
    const all = sliderRow(title, value.top, size => {
        if (syncing)
            return;
        for (const [side] of SIDES)
            value[side] = size;
        write();
    }, connectSettings, {lower: 0, upper, unit: 'px'});
    row.add_row(all);
    const sides = SIDES.filter(([side]) => !shownSides || shownSides.includes(side)).map(([side, sideTitle]) => {
        const slider = sliderRow(sideTitle, value[side], size => {
            if (syncing)
                return;
            value[side] = size;
            write();
        }, connectSettings, {lower: 0, upper, unit: 'px'});
        row.add_row(slider);
        return [side, slider];
    });
    const syncSliders = () => {
        all.visible = linked.active;
        for (const [, slider] of sides)
            slider.visible = !linked.active;
        syncing = true;
        all.set_value(value.top);
        for (const [side, slider] of sides)
            slider.set_value(value[side]);
        syncing = false;
    };
    linked.connect('notify::active', () => {
        if (linked.active && !same(Object.values(value))) {
            for (const [side] of SIDES)
                value[side] = value.top;
            write();
        }
        syncSliders();
    });
    const changed = before => JSON.stringify(style[field]) !== JSON.stringify(before[field]);
    const restore = before => {
        style[field] = before[field] ? {...before[field]} : null;
        Object.assign(value, shown());
        linked.active = same(Object.values(value));
        syncSliders();
        syncSubtitle();
        queueSave();
    };
    revert(row, changed, restore);
    // Each row puts back what it sets: the switch and the slider of all
    // sides every side, a side slider its side.
    const originalSides = before => before[field] ?? inherited[field];
    revert(linked, before => changed(before) && linked.active !== same(Object.values(originalSides(before))),
        restore);
    revert(all, changed, restore);
    for (const [side, slider] of sides) {
        revert(slider, before => style[field] !== null && value[side] !== originalSides(before)[side], before => {
            value[side] = originalSides(before)[side];
            if (SIDES.every(([name]) => value[name] === originalSides(before)[name]))
                restore(before);
            else
                write();
            syncSliders();
        });
    }
    syncSliders();
    syncSubtitle();
    if (forcePaste) {
        withCopyPaste(row,
            () => ({[field]: style[field]}),
            [field],
            clipFields => forcePaste(() => {
                if (field in clipFields) mergeStyleField(style, field, clipFields[field]);
            }));
    }
    return row;
}

function blurRow(style, {connectSettings, queueSave, revert, mode}) {
    const blur = switchFoldRow({
        title: _('Blur'),
        subtitle: _('Blurs what is behind a transparent background'),
        enable_expansion: style.blur.enabled,
    });
    blur.connect('notify::enable-expansion', () => {
        style.blur.enabled = blur.enable_expansion;
        queueSave();
    });
    revert(blur, before => style.blur.enabled !== before.blur.enabled, before => {
        blur.enable_expansion = before.blur.enabled;
    });
    blur.add_row(revertSlider(revert, sliderRow(_('Blur Radius'), style.blur.radius, value => {
        style.blur.radius = value;
        queueSave();
    }, connectSettings, {lower: 1, upper: MAX_BLUR_RADIUS, unit: 'px'}), () => style.blur.radius, before => before.blur.radius));
    if (!mode)
        return blur;

    const blurModes = [['static', N_('Static')], ['dynamic', N_('Dynamic')]];
    const modeRow = comboRow(_('Blur Mode'), blurModes, style.blur.mode, value => {
        style.blur.mode = value;
        queueSave();
    }, _('Static blurs the wallpaper; dynamic blurs everything behind'));
    revert(modeRow, before => style.blur.mode !== before.blur.mode,
        before => selectChoice(modeRow, blurModes, before.blur.mode));
    blur.add_row(modeRow);
    return blur;
}

function addFontRows(group, style, queueSave, revert, sizeShown = true) {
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

    if (sizeShown) {
        const size = new Adw.SpinRow({
            title: _('Font Size'),
            subtitle: _('0 keeps the size of the theme'),
            digits: 1,
            adjustment: new Gtk.Adjustment({lower: 0, upper: MAX_FONT_SIZE, step_increment: 0.5,
                page_increment: 2, value: style.font.size ?? 0}),
        });
        size.connect('notify::value', () => {
            style.font.size = size.value >= MIN_FONT_SIZE ? size.value : null;
            queueSave();
        });
        revert(size, original => style.font.size !== original.font.size, original => {
            size.value = original.font.size ?? 0;
        });
        group.add_row(size);
    }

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

// Where the text sits in its element (textAlign.js); Default keeps the
// alignment the element gives it.
const TEXT_ALIGN_CHOICES = {
    textHalign: [[null, N_('Default')], ['left', N_('Left')], ['center', N_('Center')], ['right', N_('Right')]],
    textValign: [[null, N_('Default')], ['top', N_('Top')], ['center', N_('Center')], ['bottom', N_('Bottom')]],
};

// fields holds the axes the part draws; axes lists the axes where the element
// gives its text room, or null for both.
function addTextAlignRows(group, style, fields, queueSave, revert, axes = null) {
    const titles = {textHalign: _('Horizontal alignment'), textValign: _('Vertical alignment')};
    return Object.entries(TEXT_ALIGN_CHOICES)
        .filter(([field]) => fields.has(field) && (!axes || axes.includes(field)))
        .map(([field, choices]) => {
            const row = comboRow(titles[field], choices, style[field], value => {
                style[field] = value;
                queueSave();
            });
            revert(row, original => style[field] !== original[field],
                original => selectChoice(row, choices, original[field]));
            group.add(row);
            return row;
        });
}

// Writes a set of the library and keeps the elements on it while they use
// it, so the desktop shows each change at once.
function writeSet(settings, setRef, change) {
    const library = readLibrary(settings);
    const current = librarySet(library, setRef);
    if (!current)
        return;

    // The desktop shows the set in use and the previewed set as they change.
    const shown = readPreview(settings)?.ref === setRef ||
        isSetInUse(setRef, current, inUseAssignments(settings, library));
    const set = JSON.parse(JSON.stringify(current));
    change(set);
    const next = putSet(library, setRef, set);
    writeLibrary(settings, next);
    if (shown)
        writeAssignments(settings, setAssignments(setRef, librarySet(next, setRef)));
}

// The states of a part in the order the switcher shows them.
function partStates(part) {
    return Object.keys(STYLE_STATES).filter(state => state in part.states);
}

// The look a state draws, in sections of the group page that unfold: each
// with the sections of addStyleSections it shows. An inline look puts its
// rows, such as the switch row of the background, in the list itself.
const LOOK_PAGES = [
    {id: 'surfaceEffect', inline: true, sections: ['surfaceEffect'], fields: ['highlightEffect']},
    {id: 'background', inline: true, sections: ['background'],
        fields: ['bg', 'hasBg', 'bgAlpha', 'bgSource', 'transparency', 'opacity']},
    {id: 'border', inline: true, sections: ['border'], fields: ['border', 'hasBorder', 'borderWidth']},
    {id: 'cornerRadius', inline: true, sections: ['cornerRadius'], fields: ['radius']},
    {id: 'padding', inline: true, sections: ['padding'], fields: ['padding']},
    {id: 'margin', inline: true, sections: ['margin'], fields: ['margin']},
    {id: 'text', title: N_('Text'), sections: ['text'],
        fields: ['text', 'hasText', 'font', 'fontFace', 'fontSize', 'textShadow', 'textAlign']},
    {id: 'effects', title: N_('Effects'), sections: ['shadows', 'blur'],
        fields: ['shadow', 'glow', 'iconShadow', 'blurEnabled']},
];

// The settings that make the taskbar or the dock float
// (panelModeSettings.js:floatingTaskbarEnabled, dockFloatingEnabled).
const FLOATING_KEYS = ['taskbar-dynamic', 'taskbar-dynamic-floating', 'taskbar-floating', 'dock-panel-mode',
    'dock-panel-mode-floating', 'dock-floating', 'windows-xp-theme-enabled', 'windows-10-theme-enabled',
    'macos-dock-theme-enabled', 'default-gnome-panel'];
// The settings that decide where the bar draws corners and which way the
// taskbar runs (GroupPage._shapeShown).
const SHAPE_KEYS = [...FLOATING_KEYS, 'panel-position', 'app-folder-popup-layout', 'taskbar-app-folders'];

// The title of the options of a group, where it is not Options.
const OPTIONS_TITLES = {
    otherButtons: N_('Items'),
    appPopups: N_('Items'),
    trayPopups: N_('Items'),
    windowPopups: N_('Items'),
};

// Parts whose options show first, without a heading: what they draw is
// switched on there.
const OPTIONS_FIRST_PARTS = new Set(['appButtons-badges', 'appButtons-progress']);

// A preferences group of rows that are each a card of their own, shown
// while any of its rows is. groups takes the groups of a style editor
// (styleEditorRows.js:rowGroups).
function sectionList(title = null) {
    const group = new Adw.PreferencesGroup({title});
    const list = separateList(group);
    const groups = rowGroups(group, row => list.append(row));
    const rows = groups.group('');
    return {group, groups, add: row => rows.add(row)};
}

// The page of one style group: a preview of the group, switchers of its
// parts and of the states of the part, then sections that
// unfold: the look of the state and the options of the part. An option
// page that leads a state (page.lead) shows first while that state is
// edited.
class GroupPage {
    constructor({window, settings, connectSettings, setRef, group}) {
        this._stylesNavigation = window._stylesNavigation;
        this._settings = settings;
        this._connectSettings = connectSettings;
        this._setRef = setRef;
        this._group = group;
        this._part = group.parts[0];
        this._state = partStates(this._part)[0];
        // The bar the options and the preview show: that of the group, else
        // that of the panel mode in use.
        this._bar = group.mode ?? currentBar(settings);
        // The styles being edited, by id, shared by the sections of a state.
        this._styles = new Map();
        // The styles the states inherit from, by id.
        this._parents = new Map();
        this._editors = [];
        // The sections left unfolded, kept while the page is rebuilt.
        this._expanded = new Set();
        this._page = new Adw.PreferencesPage();
        this.navigation = navigationPage(_(group.title), this._page);
        this.navigation._styleSetRef = setRef;
        this._preview = this._createPreview((partId, state) => this._select(partId, state));
        this._page.add(this._preview.widget);
        this._switchers = new Adw.PreferencesGroup();
        this._page.add(this._switchers);
        this._box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12});
        this._switchers.add(this._box);
        this._partSwitcher = null;
        this._showParts();
        this._stateSwitcher = null;
        this._groups = [];
        this._showStates();
        this._showStyle();
        this.navigation.connect('hidden', () => this._flush());
        // The margins show while the bar floats, the corners while it floats
        // or fits its contents, and some rows only along or across the
        // taskbar.
        const shape = () => JSON.stringify([this._barFloats(), this._shapeShown()]);
        let shown = shape();
        const floatIds = SHAPE_KEYS.map(key => settings.connect(`changed::${key}`, () => {
            if (shape() === shown)
                return;
            shown = shape();
            if (this._group.mode || ['across', 'folderLayout'].includes(this._part.textAlignAxes) ||
                this._part.paddingSides === 'along')
                this._showStyle();
        }));
        // A group of no bar of its own follows the panel mode.
        const modeId = settings.connect('changed::dock-mode', () => {
            if (this._group.mode || currentBar(settings) === this._bar)
                return;
            this._bar = currentBar(settings);
            this._showStyle();
        });
        whenGone(window, this.navigation, () => {
            floatIds.forEach(handler => settings.disconnect(handler));
            settings.disconnect(modeId);
            this._flush();
            this._preview.destroy();
        });
    }

    _createPreview(onSelect) {
        const settings = this._settings;
        return new GroupPreview({
            settings,
            setRef: this._setRef,
            group: this._group,
            unstyled: {
                radius: placeId => unstyledRadius(settings, placeId),
                padding: (groupId, partId) => unstyledPadding(settings, groupId, partId),
                margin: () => this._unstyledMargin(),
            },
            selection: () => ({part: this._part.id, state: this._state}),
            bar: () => this._bar,
            onSelect,
        });
    }

    // Picks a part and a state, as a click on the preview does.
    _select(partId, state) {
        if (partId !== this._part.id)
            this._partSwitcher.active_name = partId;
        if (state !== this._state)
            this._stateSwitcher.active_name = state;
    }

    // The switcher of the parts of the group.
    _showParts() {
        const parts = this._group.parts;
        if (parts.length < 2)
            return;
        this._partSwitcher = toggleGroup(parts.map(part => [part.id, _(part.title)]), this._part.id, id => {
            this._part = parts.find(part => part.id === id);
            this._state = partStates(this._part)[0];
            this._showStates();
            this._showStyle();
        });
        this._box.prepend(this._partSwitcher);
    }

    _showStates() {
        if (this._stateSwitcher)
            this._box.remove(this._stateSwitcher);
        const states = partStates(this._part);
        this._stateSwitcher = toggleGroup(states.map(state => [state, _(stateTitle(this._part, state))]), this._state,
            state => {
                this._state = state;
                this._showStyle();
            });
        this._stateSwitcher.visible = states.length > 1;
        this._box.append(this._stateSwitcher);
        this._switchers.visible = Boolean(this._partSwitcher) || states.length > 1;
    }

    // The shape a state draws until it has its own: that of the normal state,
    // or for the normal state the shape the part has without a style.
    _inherited(id) {
        const normalId = groupStyleId(this._group.id, this._part.id, 'normal');
        const stored = id === normalId ? null
            : librarySet(readLibrary(this._settings), this._setRef)?.styles[normalId];
        const normal = stored ? normalizeStyle(stored) : null;
        const label = id === normalId ? '' : _('Same as Normal');
        const place = GROUP_STYLES.find(entry => entry.id === id)?.places[0];
        return {
            radius: normal?.radius ?? unstyledRadius(this._settings, place),
            padding: normal?.padding ?? unstyledPadding(this._settings, this._group.id, this._part.id),
            margin: normal?.margin ?? this._unstyledMargin(),
            radiusLabel: label,
            paddingLabel: label,
            marginLabel: label,
        };
    }

    // The style of an id as it is being edited: a field it inherits holds
    // the value of the state it inherits from.
    _style(id) {
        if (!this._styles.has(id)) {
            const stored = librarySet(readLibrary(this._settings), this._setRef)?.styles[id];
            this._styles.set(id, this._withInherited(id, normalizeStyle(stored ?? newStateStyle(id))));
        }
        return this._styles.get(id);
    }

    // The style the state of an id inherits its fields from, as it draws,
    // or null for a state that inherits from none.
    _parentStyle(id) {
        const parentId = parentStyleId(id);
        if (!parentId)
            return null;
        if (!this._parents.has(parentId)) {
            const styles = librarySet(readLibrary(this._settings), this._setRef)?.styles ?? {};
            this._parents.set(parentId, effectiveStyle(styles, parentId) ?? newStyle(''));
        }
        return this._parents.get(parentId);
    }

    _withInherited(id, style) {
        const parent = this._parentStyle(id);
        for (const field of parent ? style.inherit ?? [] : [])
            setInheritableValue(style, field, inheritableValue(parent, field));
        return style;
    }

    // A field edited away from the value it inherits becomes the style's
    // own.
    _syncInherit(id) {
        const style = this._styles.get(id);
        const parent = this._parentStyle(id);
        if (!style?.inherit || !parent)
            return;
        style.inherit = style.inherit.filter(field =>
            sameValue(inheritableValue(style, field), inheritableValue(parent, field)));
        if (!style.inherit.length)
            delete style.inherit;
    }

    // What the editor of a state that inherits from another needs to show
    // and change which fields it inherits.
    _inheritance(id) {
        if (!parentStyleId(id))
            return null;
        const style = () => this._style(id);
        return {
            inherits: field => style().inherit?.includes(field) ?? false,
            update: () => this._syncInherit(id),
            reset: field => {
                setInheritableValue(style(), field, inheritableValue(this._parentStyle(id), field));
                style().inherit = [...new Set([...style().inherit ?? [], field])];
            },
            // Inherits again each field the original inherits and the style
            // holds at the original's value; whether any did.
            restore: original => {
                const fields = (original.inherit ?? []).filter(field => !style().inherit?.includes(field) &&
                    sameValue(inheritableValue(style(), field), inheritableValue(original, field)));
                if (fields.length)
                    style().inherit = [...style().inherit ?? [], ...fields];
                return fields.length > 0;
            },
            own: field => {
                if (!style().inherit)
                    return;
                style().inherit = style().inherit.filter(name => name !== field);
                if (!style().inherit.length)
                    delete style().inherit;
            },
        };
    }

    _save(id) {
        this._syncInherit(id);
        const style = normalizeStyle(this._styles.get(id));
        writeSet(this._settings, this._setRef, set => {
            if (isEmptyStyle(style))
                delete set.styles[id];
            else
                set.styles[id] = style;
        });
    }

    _storedSettings() {
        return this._settings.storedValue
            ? {get_value: key => this._settings.storedValue(key)} : this._settings;
    }

    // An option of the edited set, or else the stored setting.
    _value(key) {
        const owner = optionStyleId(key);
        const options = this._styles.has(owner) ? this._styles.get(owner).options
            : owner ? librarySet(readLibrary(this._settings), this._setRef)?.styles[owner]?.options : null;
        return options?.[key] ?? this._storedSettings().get_value(key).deepUnpack();
    }

    // The editor of the style of a state in the groups of sink, with the
    // given sections or option page.
    _editStyle(sink, state, extra) {
        const id = groupStyleId(this._group.id, this._part.id, state);
        // The size rules read and change the options of the other styles of
        // the set.
        const writeOption = (key, value) => {
            const owner = optionStyleId(key);
            if (this._styles.has(owner)) {
                this._styles.get(owner).options[key] = value;
                this._save(owner);
                return;
            }
            writeSet(this._settings, this._setRef, set => {
                const other = normalizeStyle(set.styles[owner] ?? newStateStyle(owner));
                other.options[key] = value;
                set.styles[owner] = other;
            });
        };
        this._editors.push(addStyleSections(sink, {
            inherited: this._inherited(id),
            storedSettings: this._storedSettings(),
            setValue: key => this._value(key),
            ownsKey: key => optionStyleId(key) === id,
            writeOption,
            connectSettings: this._connectSettings,
            style: this._style(id),
            // A state that inherits goes back to the fields it inherits.
            original: this._withInherited(id, originalStyle(this._setRef, id) ?? newStateStyle(id)),
            inheritance: this._inheritance(id),
            fields: groupStyleFields(id),
            marginShown: ['windowPopups', 'altTab'].includes(this._group.id) || this._barFloats(),
            ...this._shapeShown(),
            // A part may name its Look rows after what they draw (styleGroupData.js).
            lookTitles: this._part.lookTitles ?? {},
            onChanged: () => this._save(id),
            onEdit: () => this._onEdit(),
            onPaste: () => { this._flush(); this._showStyle(); },
            ...extra,
        }));
    }

    _unstyledMargin() {
        return ['windowPopups', 'altTab'].includes(this._group.id) ? {top: 0, right: 0, bottom: 0, left: 0} :
            barUnstyledMargin(this._settings);
    }

    // Whether the bar the editor shows floats, so it keeps margins.
    _barFloats() {
        return this._bar === 'dock' ? dockFloatingEnabled(this._settings) : floatingTaskbarEnabled(this._settings);
    }

    // The rows of the part that depend on the bars: the corners of the
    // taskbar, drawn only while it floats or fits its contents
    // (panelGeometry.js:floatingPanelCornerRadius; the Dock bar has no
    // corner row), and the sides and text axes of the taskbar buttons,
    // which every bar holding them shares (panel-position), and the text
    // axes of folder popup items, which only the list layout gives room
    // vertically.
    _shapeShown() {
        const settings = this._settings;
        const vertical = panelIsVertical(settings);
        const axes = this._part.textAlignAxes;
        return {
            radiusShown: this._group.mode !== 'taskbar' || taskbarGeometryEnabled(settings),
            paddingSides: this._part.paddingSides === 'along'
                ? vertical ? ['top', 'bottom'] : ['left', 'right'] : null,
            textAxes: axes === 'across' ? [vertical ? 'textHalign' : 'textValign']
                : axes === 'folderLayout' ? this._folderListShown() ? null : ['textHalign']
                    : axes ?? null,
            fontSizeShown: !this._part.fontSizeHidden,
        };
    }

    // Whether a folder popup of the set shows the list layout: the layout
    // option of the edited set, or a folder that overrides it.
    _folderListShown() {
        if (this._value('app-folder-popup-layout') === 'list')
            return true;
        return this._settings.get_strv('taskbar-app-folders')
            .filter(pinnedFolderIsValid)
            .some(value => knownFolderLayout(decodePinnedFolder(value).layout) === 'list');
    }

    // Writes the pending saves.
    _flush() {
        const editors = this._editors;
        this._editors = [];
        editors.forEach(editor => editor.flush());
    }

    // A section that unfolds, built by build(sink).
    _section(key, title, subtitle, build) {
        const row = new Adw.ExpanderRow({title, subtitle});
        build(rowGroups(row, child => row.add_row(child), {heading: true}));
        row.expanded = this._expanded.has(key);
        row.connect('notify::expanded', () => {
            if (row.expanded)
                this._expanded.add(key);
            else
                this._expanded.delete(key);
        });
        return row;
    }

    _showStyle() {
        this._flush();
        const part = this._part.id;
        // The Attention state of the buttons samples the attention mark.
        const sample = part === 'buttons' && this._state === 'attention' ? 'attention' : part;
        this.navigation._styleAppButtonSample = this._group.id === 'appButtons' &&
            ['progress', 'badges', 'attention'].includes(sample) ? sample : '';
        syncAppButtonSample(this._stylesNavigation, this._settings);
        this._styles.clear();
        this._parents.clear();
        // Rows built below can write a value at once (a clamped option).
        this._reset = null;
        this._preview.redraw();
        for (const group of this._groups)
            this._page.remove(group);
        this._groups = [];
        const add = group => {
            this._page.add(group);
            this._groups.push(group);
            return group;
        };
        // A state that inherits from another names it.
        const parent = parentState(this._part, this._state);
        if (parent) {
            add(new Adw.PreferencesGroup({
                description: _('Inherits from %s').replace('%s', _(stateTitle(this._part, parent))),
            }));
        }
        const states = partStates(this._part);
        const optionPages = partOptionPages(this._group.id, this._part.id);
        const leads = optionPages.filter(page => page.lead && page.state === this._state);
        for (const page of leads) {
            const list = sectionList();
            add(list.group);
            this._editStyle(list.groups, page.state,
                {optionPage: page, bar: this._bar});
        }

        const id = groupStyleId(this._group.id, this._part.id, this._state);
        const fields = groupStyleFields(id);
        const looks = LOOK_PAGES.filter(look => look.fields.some(field => fields.has(field)));
        // A page of another state than the first one shows only while that
        // state is edited.
        const pages = optionPages.filter(page => !page.lead &&
            (page.state === states[0] || page.state === this._state));
        // A page with look shows in the Look list: first, last or in the
        // section of that look; one whose look section is not shown stays
        // among the options.
        const lookShown = page => ['first', 'last'].includes(page.look) ||
            looks.some(look => look.id === page.look);
        const lookPages = where => pages.filter(page => page.look === where && lookShown(page));
        const editPage = page => sink => this._editStyle(sink, page.state, {optionPage: page, bar: this._bar});
        // A page of one option shows that option in place of a section.
        const addPage = (list, page) => {
            const shown = page.groups.flatMap(group => group.options).filter(option => barShows(option, this._bar));
            if (shown.length === 1) {
                editPage(page)({group: () => {
                    const rows = [];
                    return {rows, add: row => {
                        rows.push(row);
                        list.add(row);
                    }};
                }});
                return;
            }
            const subtitle = states.length > 1 && page.state !== states[0]
                ? _(stateTitle(this._part, page.state)) : '';
            list.add(this._section(`options-${page.state}-${page.id}`, _(page.title), subtitle, editPage(page)));
        };
        const addLook = () => {
            if (!looks.length && !lookPages('first').length && !lookPages('last').length)
                return;
            const list = sectionList(_('Look'));
            lookPages('first').forEach(page => addPage(list, page));
            for (const look of looks) {
                if (look.inline) {
                    this._editStyle(list.groups, this._state, {sections: look.sections});
                    lookPages(look.id).forEach(page => editPage(page)(list.groups));
                    continue;
                }
                list.add(this._section(`look-${look.id}`, _(this._part.lookTitles?.[look.id] ?? look.title), '', sink => {
                    this._editStyle(sink, this._state, {sections: look.sections});
                    // Options drawn with this look, such as the blur of the
                    // dock, go in its section.
                    lookPages(look.id).forEach(page => editPage(page)(sink));
                }));
            }
            lookPages('last').forEach(page => addPage(list, page));
            add(list.group);
        };
        const addOptions = () => {
            const optionList = pages.filter(page => !page.look || !lookShown(page));
            if (!optionList.length)
                return;
            const first = OPTIONS_FIRST_PARTS.has(`${this._group.id}-${this._part.id}`);
            const list = sectionList(first ? null : _(OPTIONS_TITLES[this._group.id] ?? N_('Options')));
            optionList.forEach(page => addPage(list, page));
            add(list.group);
        };
        if (OPTIONS_FIRST_PARTS.has(`${this._group.id}-${this._part.id}`)) {
            addOptions();
            addLook();
        } else {
            addLook();
            addOptions();
        }

        // A built-in set goes back to its shipped look, any other to none.
        this._reset = add(new Adw.PreferencesGroup());
        const button = new Adw.ButtonRow({
            title: isBuiltinRef(this._setRef) ? _('Restore original') : _('Reset to Defaults'),
            start_icon_name: 'edit-undo-symbolic',
        });
        button.connect('activated', () => {
            this._flush();
            const original = originalStyle(this._setRef, id) ?? newStyle('');
            writeSet(this._settings, this._setRef, set => {
                if (isEmptyStyle(original))
                    delete set.styles[id];
                else
                    set.styles[id] = original;
            });
            this._showStyle();
        });
        this._reset.add(button);
        this._onEdit();
    }

    // Shows the reset while the style of the state has something to put
    // back, and the look of a gated state while its switch is on.
    _onEdit() {
        if (!this._reset)
            return;
        const id = groupStyleId(this._group.id, this._part.id, this._state);
        const original = originalStyle(this._setRef, id);
        const current = normalizeStyle(this._style(id));
        this._reset.visible = original ? !sameValue({...current, name: ''}, {...original, name: ''})
            : !isEmptyStyle(current);
    }
}

// The page of one set: its actions and its style groups.
class SetPage {
    constructor({window, settings, connectSettings, setRef}) {
        this._window = window;
        this._settings = settings;
        this._connectSettings = connectSettings;
        this._setRef = setRef;
        this._page = new Adw.PreferencesPage();
        this._groups = [];
        this._editors = [];
        this.navigation = navigationPage('', this._page);
        this.navigation._styleSetRef = setRef;
        this._rebuild();
        this._changedId = settings.connect(`changed::${STYLE_LIBRARY_KEY}`, () => {
            if (!this._editing)
                this._rebuild();
        });
        this._assignmentsId = settings.connect(`changed::${STYLE_ASSIGNMENTS_KEY}`,
            () => this._syncInUse());
        this.navigation.connect('hidden', () => this._flushEdits());
        // A page that left the stack stays alive while its handlers hold
        // it, so they go with it.
        whenGone(window, this.navigation, () => {
            this._flushEdits();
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
        writeSet(this._settings, this._setRef, change);
    }

    // Include a pending name in the next action.
    _flushEdits() {
        for (const editor of this._editors)
            editor.flush();
    }

    _rebuild() {
        this._flushEdits();
        this._editors = [];
        const set = this._set();
        if (!set) {
            // The set was deleted: back to the page under this one.
            const navigation = this._window._stylesNavigation;
            const previous = navigation?.get_previous_page(this.navigation);
            if (previous)
                navigation.pop_to_page(previous);
            return;
        }
        for (const group of this._groups)
            this._page.remove(group);
        this._groups = [];
        this.navigation.title = setName(set, this._builtin);
        if (!this._builtin)
            this._addGroup(this._nameGroup(set));
        this._addGroup(this._applyGroup());
        this._addGroup(this._manageGroup());
        this._addGroup(this._styleGroupsGroup(set));
    }

    _addGroup(group) {
        this._page.add(group);
        this._groups.push(group);
    }

    _syncInUse() {
        if (!this._applyRow)
            return;

        const set = this._set();
        const library = readLibrary(this._settings);
        const inUse = !!set && isSetInUse(this._setRef, set, inUseAssignments(this._settings, library));
        this._applyButton.sensitive = !inUse;
        // The mark is only added while shown, so the title otherwise lines
        // up with the rows below.
        const shown = !!this._inUseIcon.get_parent();
        if (inUse && !shown)
            this._applyRow.add_prefix(this._inUseIcon);
        else if (!inUse && shown)
            this._applyRow.remove(this._inUseIcon);
        this._applyRow.subtitle = inUse
            ? _('In use: changes show on the desktop at once and are saved in this set')
            : _('The desktop shows the styles of this set while it is open. Apply it to keep it, with its settings.');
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
        this._applyButton = textButton(_('Apply'), () => this._apply(), ['suggested-action']);
        this._applyRow.add_suffix(this._applyButton);
        group.add(this._applyRow);
        this._syncInUse();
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
        } else if (isBuiltinSetChanged(readLibrary(this._settings), this._setRef)) {
            manage.subtitle = _('Duplicate this set, export it to a file or restore its original styles and settings');
            manage.add_suffix(iconButton('edit-undo-symbolic', _('Restore Original'), () => {
                this._flushEdits();
                confirm(this._window, {
                    heading: _('Restore the Original Set?'),
                    body: _('Your changes to the styles and settings of this set are lost.'),
                    response: _('Restore'),
                }, () => this._restore());
            }));
        } else {
            manage.subtitle = _('Duplicate this set or export it to a file');
        }
        group.add(manage);
        return group;
    }

    // Makes the set the one in use, with its settings.
    _apply() {
        this._flushEdits();
        const set = this._set();
        dropPreview(this._settings);
        applySet(this._settings, this._setRef, set);
        toast(this._window, _('Style set applied'));
    }

    // A set in use gives the desktop its original settings again too.
    _restore() {
        const library = readLibrary(this._settings);
        const inUse = isSetInUse(this._setRef, librarySet(library, this._setRef),
            inUseAssignments(this._settings, library));
        const next = restoreSet(library, this._setRef);
        writeLibrary(this._settings, next);
        if (inUse)
            applySet(this._settings, this._setRef, librarySet(next, this._setRef));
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
            if (readPreview(this._settings)?.ref === this._setRef)
                endPreview(this._settings);
            const library = readLibrary(this._settings);
            const assignments = inUseAssignments(this._settings, library);
            for (const [elementId, ref] of Object.entries(assignments)) {
                if (splitStyleRef(ref).setRef === this._setRef)
                    setElementStyle(this._settings, elementId, null);
            }
            writeLibrary(this._settings, deleteSet(library, this._setRef));
        });
    }

    // A row for each style group, which opens its page.
    _styleGroupsGroup(set) {
        const group = new Adw.PreferencesGroup({
            title: _('Style groups'),
            description: _('Each group styles one kind of thing on the desktop, in each of its states'),
        });
        const list = separateList(group);
        // The taskbar and the dock show the group of the bar in use.
        const barRows = [];
        const syncBarRows = () => {
            for (const [row, styleGroup] of barRows)
                row.visible = groupShown(styleGroup, currentBar(this._settings));
        };
        for (const styleGroup of STYLE_GROUPS) {
            if (!styleGroup.parts.length)
                continue;

            const styled = GROUP_STYLES.filter(entry => entry.group === styleGroup && entry.id in set.styles).length;
            const row = new Adw.ActionRow({
                title: _(styleGroup.title),
                subtitle: styled ? ngettext('%d state styled', '%d states styled', styled).replace('%d', styled) : '',
                activatable: true,
            });
            row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            row.connect('activated', () => {
                this._flushEdits();
                const page = new GroupPage({
                    window: this._window,
                    settings: this._settings,
                    connectSettings: this._connectSettings,
                    setRef: this._setRef,
                    group: styleGroup,
                });
                pushPage(this._window, page.navigation);
            });
            list.append(row);
            if (styleGroup.mode)
                barRows.push([row, styleGroup]);
        }
        syncBarRows();
        this._connectSettings(this._settings, 'changed::dock-mode', syncBarRows);
        return group;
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

function createSetsGroup(window, settings, connectSettings) {
    const group = new Adw.PreferencesGroup({
        title: _('Styles'),
        description: _('A style set is a complete look: the style of each part of the desktop and every setting.'),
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

    const list = separateList(group);
    let rows = [];
    const sync = () => {
        for (const row of rows)
            list.remove(row);
        const library = readLibrary(settings);
        const assignments = inUseAssignments(settings, library);
        rows = listSets(library).map(entry => {
            const notes = [];
            if (entry.builtin)
                notes.push(entry.changed ? _('Built-in, changed') : _('Built-in'));
            const inUse = isSetInUse(entry.ref, entry.set, assignments);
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
                    margin_end: 12,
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
    connectSettings(settings, `changed::${STYLE_PREVIEW_KEY}`, sync);
    sync();
    return group;
}

// The desktop shows the styles of the set whose pages are open, while that
// set is not in use, and goes back to the set in use when they close.
function syncPreview(navigation, settings) {
    if (navigation._styleClosing)
        return;
    const ref = navigation.visible_page?._styleSetRef ?? null;
    const library = readLibrary(settings);
    const set = ref ? librarySet(library, ref) : null;
    if (!set || isSetInUse(ref, set, inUseAssignments(settings, library))) {
        endPreview(settings);
        return;
    }
    if (readPreview(settings)?.ref !== ref)
        startPreview(settings, ref, set);
}

function syncAppButtonSample(navigation, settings) {
    const part = !navigation._styleClosing && navigation.get_mapped()
        ? navigation.visible_page?._styleAppButtonSample ?? '' : '';
    if (settings.get_string(STYLE_APP_BUTTON_SAMPLE_KEY) !== part)
        settings.set_string(STYLE_APP_BUTTON_SAMPLE_KEY, part);
}

// The style sets, at the end of the Appearance page. Set pages open inside
// that page.
export function addStyleSets({window, settings, connectSettings, appearance}) {
    const navigation = appearance.navigation;
    window._stylesNavigation = navigation;
    // A preview left behind by preferences that were killed.
    endPreview(settings);
    const sync = () => syncPreview(navigation, settings);
    navigation.connect('notify::visible-page', sync);
    const syncSample = () => syncAppButtonSample(navigation, settings);
    navigation.connect('notify::visible-page', syncSample);
    navigation.connect('map', syncSample);
    navigation.connect('unmap', syncSample);
    settings.reset(STYLE_APP_BUTTON_SAMPLE_KEY);
    connectSettings(settings, `changed::${STYLE_PREVIEW_KEY}`, sync);
    connectSettings(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    window.connect('close-request', () => {
        window._stylesNavigation = null;
        navigation._styleClosing = true;
        syncSample();
        endPreview(settings);
    });
    const group = createSetsGroup(window, settings, connectSettings);
    appearance.setFooter(group);
    return group;
}
