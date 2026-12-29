// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The sections and rows of the style editor: background, border, shadows,
// blur, shape and text, with their copy and paste.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {
    gettext as _,
    pgettext,
} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    COLOR_SOURCE,
    FADED_COLOR_SOURCES,
    FONT_WEIGHTS,
    MAX_BLUR_RADIUS,
    MAX_BORDER_WIDTH,
    MAX_CORNER_RADIUS,
    MAX_FONT_SIZE,
    MIN_FONT_SIZE,
} from '../shared/styles.js';
import {MAX_MARGIN, MAX_PADDING} from '../shared/stylePadding.js';
import {MAX_ICON_SIZE, MIN_ICON_SIZE} from '../shared/styleIconSize.js';
import {MAX_SHADOW_OFFSET, MAX_SHADOW_SIZE, MAX_SHADOW_SPREAD, normalizeEffect} from '../shared/styleEffects.js';
import {
    colorButton,
    comboRow,
    insertChoice,
    removeChoice,
    revertSlider,
    selectChoice,
    sliderRow,
    switchFoldRow,
} from './styleEditorRows.js';
import {addOptionPage} from './styleOptionRows.js';
import {BLEND_MODES, NORMAL_BLEND, hasMaterial} from '../shared/backgroundBlend.js';
import {surfaceEffectRow} from './surfaceEffectRow.js';

const N_ = text => text;

const COLOR_SOURCES = [
    [COLOR_SOURCE.THEME, N_('Theme')],
    [COLOR_SOURCE.CUSTOM, N_('Custom')],
    [COLOR_SOURCE.DOMINANT, N_('Icon Dominant')],
    [COLOR_SOURCE.ACCENT, N_('Accent')],
    [COLOR_SOURCE.NONE, N_('None')],
];

// The sources of the color of a shadow.
const EFFECT_COLOR_SOURCES = COLOR_SOURCES.filter(([source]) =>
    [COLOR_SOURCE.CUSTOM, COLOR_SOURCE.ACCENT, COLOR_SOURCE.NONE].includes(source));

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

export function iconButton(iconName, tooltip, onClicked) {
    const button = new Gtk.Button({
        icon_name: iconName,
        tooltip_text: tooltip,
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    button.connect('clicked', onClicked);
    return button;
}

// A colour source with the custom colour beside it, shown while custom.
// The button shows and stores the colour as it was picked, with its alpha.
// Icon Dominant and Accent have no dialog, so a Color transparency row
// below the list, shown for them alone, gives them theirs.
// Icon Dominant is offered while dominant.offered(), checked again by
// dominant.watch(callback); a style that holds it keeps showing it until
// another source is picked, and opening the page writes nothing.
function colorSourceRows(group, title, sources, field, colorTitle, update, dominant, connectSettings) {
    let restoring = false;
    let syncing = false;
    let picked = field.source;
    const offers = source => source !== COLOR_SOURCE.DOMINANT || picked === source || dominant.offered();
    const choices = sources.filter(([source]) => offers(source));
    const button = colorButton(colorTitle, field.color, color => {
        if (restoring)
            return;
        update(target => {
            target.color = color;
        });
    });
    const transparency = colorTransparencyRow(field, update, connectSettings);
    const show = source => {
        button.visible = source === COLOR_SOURCE.CUSTOM;
        transparency.visible = FADED_COLOR_SOURCES.includes(source);
    };
    const row = comboRow(title, choices, field.source, source => {
        if (syncing)
            return;
        picked = source;
        update(target => {
            target.source = source;
        });
        show(source);
    });
    show(field.source);
    row.add_suffix(button);
    group.add(row);
    group.add(transparency);
    const syncDominant = () => {
        const at = choices.findIndex(([source]) => source === COLOR_SOURCE.DOMINANT);
        const shown = offers(COLOR_SOURCE.DOMINANT);
        if (shown === at >= 0)
            return;
        // The place of the selected choice may move, not the choice.
        syncing = true;
        if (shown) {
            const before = sources.findIndex(([source]) => source === COLOR_SOURCE.DOMINANT);
            insertChoice(row, choices, before, sources[before]);
        } else {
            removeChoice(row, choices, at);
        }
        selectChoice(row, choices, picked);
        syncing = false;
    };
    dominant.watch(syncDominant);
    const restore = original => {
        const color = new Gdk.RGBA();
        color.parse(original.color);
        restoring = true;
        button.rgba = color;
        restoring = false;
        // The source too: the list says nothing when it shows it already, as
        // while the switch of the colour is off.
        update(target => {
            target.color = original.color;
            target.source = original.source;
        });
        if (original.source === COLOR_SOURCE.DOMINANT) {
            const before = picked;
            picked = original.source;
            syncDominant();
            picked = before;
        }
        selectChoice(row, choices, original.source);
    };
    return {row, restore, transparency};
}

// The transparency of a colour without a dialog, which a style holds only
// while there is one (styles.js:colorTransparency).
function colorTransparencyRow(field, update, connectSettings) {
    return sliderRow(_('Color transparency'), colorTransparencyOf(field), value => update(target => {
        if (value)
            target.colorTransparency = value;
        else
            delete target.colorTransparency;
    }), connectSettings);
}

function colorTransparencyOf(field) {
    return field.colorTransparency ?? 0;
}

// The Transparency of a part of a style: of a background, a border
// or a text on top of the alpha of its colour. pick gives the part.
// setStored sets it from outside (the switch of the colour).
function transparencyRow(title, style, pick, {connectSettings, queueSave, revert}) {
    const row = revertSlider(revert, sliderRow(title, pick(style).transparency, value => {
        pick(style).transparency = value;
        queueSave();
    }, connectSettings), () => pick(style).transparency, before => pick(before).transparency);
    return {row, setStored: value => row.set_value(value), stored: () => pick(style).transparency};
}

// How a background mixes with the material under it, shown while the state has
// one. sync follows a change of its surface effect.
function blendModeRow(style, {queueSave, revert}) {
    const mode = of => of.background.blendMode ?? NORMAL_BLEND;
    const row = comboRow(_('Blend mode'), BLEND_MODES, mode(style), chosen => {
        if (chosen === mode(style))
            return;
        if (chosen === NORMAL_BLEND)
            delete style.background.blendMode;
        else
            style.background.blendMode = chosen;
        queueSave();
    }, _('How it mixes with the surface effect'));
    revert(row, before => mode(before) !== mode(style), before => selectChoice(row, BLEND_MODES, mode(before)));
    const sync = () => {
        row.visible = hasMaterial(style);
    };
    sync();
    return {row, sync};
}

// A colour the theme draws until the switch of its unfolding row is on:
// off is the Theme source, on one of the others, picked in colorRow. pick
// gives the colour of a style. The caller adds colorRows and the rows that
// tune the colour to the group of row; off() and on() run after the switch
// turns.
function colorSwitchRow(title, colorTitle, style, pick, update,
    {sources, dominant, revert, queueSave, connectSettings, off = () => {}, on = () => {}}) {
    const THEME = COLOR_SOURCE.THEME;
    const field = () => pick(style);
    const own = sources.filter(([source]) => source !== THEME);
    let lastSource = field().source !== THEME ? field().source : COLOR_SOURCE.CUSTOM;
    const row = switchFoldRow({title, enable_expansion: field().source !== THEME});
    const color = colorSourceRows({add: () => {}}, colorTitle, own, {...field(), source: lastSource}, colorTitle,
        change => update(target => {
            change(target);
            lastSource = target.source;
        }), dominant, connectSettings);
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
            color.restore(before);
            color.transparency.set_value(colorTransparencyOf(before));
            lastSource = before.source;
        }
        row.enable_expansion = before.source !== THEME;
    });
    revert(color.row, original => field().source !== THEME && pick(original).source !== THEME &&
        colorSourceChanged(field(), pick(original)), original => color.restore(pick(original)));
    revertSlider(revert, color.transparency, () => colorTransparencyOf(field()),
        original => colorTransparencyOf(pick(original)));
    return {row, colorRows: [color.row, color.transparency]};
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
// restored(before) runs after a row is restored, with what before()
// returned just before it.
function revertButtons(original, restored = () => {}, before = () => null) {
    const syncs = [];
    const sync = () => syncs.forEach(update => update());
    const add = (row, changed, restore) => {
        if (!original)
            return;

        const button = iconButton('edit-undo-symbolic', _('Restore Default'), () => {
            const previous = before();
            restore(original);
            restored(previous);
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
export function separateList(group) {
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
export function delayedSave(save, delay) {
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

// A pasted colour brings its Color transparency and its Blend mode, or none:
// both are left out while they change nothing.
function mergeLeftOut(target, value) {
    if (!('source' in value))
        return;
    for (const field of ['colorTransparency', 'blendMode']) {
        if (value[field])
            target[field] = value[field];
        else
            delete target[field];
    }
}

// Merges clipboard fields into the style in-place, only for sub-fields
// that are present in the pasted value.
function mergeStyleField(style, field, value) {
    if (field === 'radius') {
        style.radius = Number.isInteger(value) || value === null ? value : style.radius;
    } else if (field === 'iconSize') {
        style.iconSize = Number.isInteger(value) ? Math.min(Math.max(value, MIN_ICON_SIZE), MAX_ICON_SIZE)
            : style.iconSize;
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
                    mergeLeftOut(style.background.gradient, val);
                } else {
                    style[field][key] = val;
                }
            }
            mergeLeftOut(style[field], value);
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
    const sources = COLOR_SOURCES;
    const dominant = {offered: () => !fields.has('noDominant'), watch: () => {}};
    const {queue, flush} = delayedSave(onChanged, 150);
    const marks = [];
    // Called after an edit in any section of the state.
    const watchers = [];
    const syncMarks = () => marks.forEach(update => update());
    // A field restored to the value the original inherits is inherited
    // again; only the fields the row restored, so the other fields keep what
    // they draw (N9: restoring Font Family made an untouched Background
    // inherit the theme highlight again).
    const reverts = revertButtons(original, previous => {
        if (inheritance?.restore(original, previous))
            queueSave();
    }, () => JSON.parse(JSON.stringify(style)));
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
        const button = iconButton('simple-taskbar-inherit-symbolic', _('Reset to inherited'), reset);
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
    const colorOptions = {sources, dominant, revert, queueSave, connectSettings};
    const addGroup = (title, options) => sink.group(title, options);
    return {connectSettings, style, fields, sources, dominant, flush, queueSave, revert, edit, forcePaste, markInherit,
        colorOptions, addGroup, watchers};
}

// The size of the status, tray and other symbolic icons of the state;
// Normal always has one, and the other states inherit it until they get
// their own.
function addIconSizeSection({connectSettings, style, queueSave, revert, forcePaste, markInherit, addGroup}) {
    const row = revertSlider(revert, sliderRow(_('Icon size'), style.iconSize, size => {
        style.iconSize = size;
        queueSave();
    }, connectSettings, {lower: MIN_ICON_SIZE, upper: MAX_ICON_SIZE, unit: 'px'}),
    () => style.iconSize, before => before.iconSize);
    if (forcePaste) {
        withCopyPaste(row,
            () => ({iconSize: style.iconSize}),
            ['iconSize'],
            clipFields => forcePaste(() => {
                if ('iconSize' in clipFields) mergeStyleField(style, 'iconSize', clipFields.iconSize);
            }));
    }
    markInherit(row, 'iconSize');
    addGroup(null).add(row);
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

function addBackgroundSection({connectSettings, style, fields, sources, dominant, queueSave, revert, edit, forcePaste,
    markInherit, colorOptions, addGroup, watchers}) {
    // It fades the colours and the gradient, not the blur or the surface
    // effect.
    const fade = draws(fields, 'transparency', 'opacity', 'bgAlpha')
        ? transparencyRow(_('Transparency'), style, target => target.background,
            {connectSettings, queueSave, revert})
        : null;
    const transparency = fade?.row ?? null;
    let background;
    if (draws(fields, 'bg', 'hasBg', 'bgAlpha', 'bgSource')) {
        // The theme background is drawn as the theme has it, so its
        // transparency goes with the rows of an own colour.
        let kept = style.background.transparency;
        const fold = colorSwitchRow(_('Background'), _('Background Color'), style, target => target.background,
            edit(target => target.background), {...colorOptions,
                off: () => {
                    kept = fade?.stored() ?? kept;
                    fade?.setStored(0);
                },
                on: () => fade?.setStored(kept),
            });
        background = addGroup(null, {row: fold.row});
        fold.colorRows.forEach(row => background.add(row));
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
    if (draws(fields, 'highlightEffect')) {
        const blend = blendModeRow(style, {queueSave, revert});
        background.add(blend.row);
        watchers.push(blend.sync);
    }
    if (draws(fields, 'hasGradient')) {
        background.add(gradientRow(style, {connectSettings, queueSave, revert, sources, dominant, edit}));
    }
}

function addBorderSection({connectSettings, style, fields, queueSave, revert, edit, forcePaste, markInherit,
    colorOptions, addGroup}) {
    const fold = colorSwitchRow(_('Border'), _('Border Color'), style, target => target.border,
        edit(target => target.border), colorOptions);
    const border = addGroup(null, {row: fold.row});
    fold.colorRows.forEach(row => border.add(row));
    markInherit(fold.row, 'border');
    if (draws(fields, 'borderWidth')) {
        border.add(revertSlider(revert, sliderRow(_('Border Width'), style.border.width, value => {
            style.border.width = value;
            queueSave();
        }, connectSettings, {lower: 0, upper: MAX_BORDER_WIDTH, unit: 'px'}),
        () => style.border.width, before => before.border.width));
    }
    if (draws(fields, 'borderTransparency', 'borderAlpha')) {
        border.add(transparencyRow(_('Border Transparency'), style, target => target.border,
            {connectSettings, queueSave, revert}).row);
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
    {want, inherited, radiusShown, marginShown, paddingSides, lookTitles}) {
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
        shapeRow('margin', sidesRow(style, 'margin',
            {...shapeOptions, title: lookTitles.margin ? _(lookTitles.margin) : _('Margins')}));
}

function addTextSection({connectSettings, style, fields, queueSave, revert, edit, forcePaste, markInherit,
    colorOptions, addGroup}, {lookTitles, lookSubtitles = {}, fontSizeShown, textAxes, textDominant}) {
    const text = addGroup(null);
    if (draws(fields, 'text', 'hasText')) {
        const textTitle = lookTitles.textColor ? _(lookTitles.textColor) : _('Text Color');
        const fold = colorSwitchRow(textTitle, _('Color'), style, target => target.text,
            edit(target => target.text),
            textDominant ? {...colorOptions, dominant: textDominant} : colorOptions);
        const color = addGroup(null, {row: fold.row});
        fold.colorRows.forEach(row => color.add(row));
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
        text.add(transparencyRow(transparencyTitle, style, target => target.text,
            {connectSettings, queueSave, revert}).row);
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
        addTextAlignRows(text, style, fields, queueSave, revert, textAxes, lookSubtitles)
            .forEach(row => markInherit(row, 'textAlign'));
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
// to rebuild the style UI. Returns a flush of the pending save, and sync for
// the rows that depend on an edit in another section.
export function addStyleSections(sink, {connectSettings, style, original, fields, onChanged, onEdit, inherited,
    sections = null, optionPage = null, bar, settings, storedSettings, setValue, ownsKey,
    marginShown = true, radiusShown = true, paddingSides = null, textAxes = null, fontSizeShown = true,
    onPaste = null, inheritance = null, lookTitles = {}, lookSubtitles = {}, textDominantKey = null}) {
    const editing = createStyleEditing(sink, {connectSettings, style, original, fields, onChanged, onEdit, onPaste,
        inheritance});
    const {flush, queueSave, revert, watchers} = editing;
    const editor = {flush, sync: () => watchers.forEach(update => update())};
    if (optionPage) {
        addOptionPage(sink, optionPage,
            {style, bar, connectSettings, queueSave, revert, settings, storedSettings, setValue, ownsKey});
        return editor;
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
        addShapeSections(editing, {want, inherited, radiusShown, marginShown, paddingSides, lookTitles});
    if (want('iconSize') && draws(fields, 'iconSize'))
        addIconSizeSection(editing);
    if (want('text') && draws(fields, 'text', 'hasText', 'font', 'fontFace', 'fontSize', 'textShadow', 'textAlign'))
        addTextSection(editing, {lookTitles, lookSubtitles, fontSizeShown, textAxes, textDominant: textDominantKey && {
            offered: () => settings.get_boolean(textDominantKey),
            watch: callback => connectSettings(settings, `changed::${textDominantKey}`, callback),
        }});
    return editor;
}

function gradientRow(style, {connectSettings, queueSave, revert, edit, sources, dominant}) {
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
        style.background.gradient, _('Second Color'), edit(target => target.background.gradient), dominant, connectSettings);
    revert(color.row, before => colorSourceChanged(style.background.gradient, before.background.gradient),
        before => color.restore(before.background.gradient));
    revertSlider(revert, color.transparency, () => colorTransparencyOf(style.background.gradient),
        before => colorTransparencyOf(before.background.gradient));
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

    // An effect of its own color holds no source (styleEffects.js:
    // normalizeEffect).
    const sourceOf = effect => effect.source ?? COLOR_SOURCE.CUSTOM;
    const button = colorButton(title, value.color, color => {
        value.color = color;
        write();
    });
    const colorRow = comboRow(_('Color'), EFFECT_COLOR_SOURCES, sourceOf(value), source => {
        if (source === COLOR_SOURCE.CUSTOM)
            delete value.source;
        else
            value.source = source;
        show(source);
        write();
    });
    const transparency = colorTransparencyRow(value, update => {
        update(value);
        write();
    }, connectSettings);
    const show = source => {
        button.visible = source === COLOR_SOURCE.CUSTOM;
        transparency.visible = FADED_COLOR_SOURCES.includes(source);
    };
    show(sourceOf(value));
    colorRow.add_suffix(button);
    row.add_row(colorRow);
    row.add_row(revertSlider(revert, transparency, () => colorTransparencyOf(value),
        before => colorTransparencyOf(originalValue(before))));
    // A hidden custom color is not a change.
    revert(colorRow, before => sourceOf(originalValue(before)) !== sourceOf(value) ||
        (sourceOf(value) === COLOR_SOURCE.CUSTOM && originalValue(before).color !== value.color), before => {
        const color = new Gdk.RGBA();
        color.parse(originalValue(before).color);
        button.rgba = color;
        selectChoice(colorRow, EFFECT_COLOR_SOURCES, sourceOf(originalValue(before)));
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
        // The direction the shadow falls: 0° up, 180° down. A negative
        // offset casts it the opposite way.
        slider(_('Offset'), 'offset', {lower: -MAX_SHADOW_OFFSET, upper: MAX_SHADOW_OFFSET, unit: 'px'});
        slider(_('Angle'), 'angle', {lower: 0, upper: 359, unit: '°'});
    }
    return row;
}

// The padding or the margins of a state, inherited like its corners until
// it has its own. While the sides are linked one slider sets all four.
// shownSides lists the sides an element pads, or null for all four.
function sidesRow(style, field, {connectSettings, queueSave, revert, inherited, forcePaste, shownSides = null,
    title = _('Padding')}) {
    const SIDES = [
        ['top', pgettext('padding side', 'Top')],
        ['right', pgettext('padding side', 'Right')],
        ['bottom', pgettext('padding side', 'Bottom')],
        ['left', pgettext('padding side', 'Left')],
    ];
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
// gives its text room, or null for both. subtitles may say what a row moves
// (styleGroupData.js lookSubtitles).
function addTextAlignRows(group, style, fields, queueSave, revert, axes = null, subtitles = {}) {
    const titles = {textHalign: _('Horizontal alignment'), textValign: _('Vertical alignment')};
    return Object.entries(TEXT_ALIGN_CHOICES)
        .filter(([field]) => fields.has(field) && (!axes || axes.includes(field)))
        .map(([field, choices]) => {
            const row = comboRow(titles[field], choices, style[field], value => {
                style[field] = value;
                queueSave();
            }, subtitles[field] ? _(subtitles[field]) : '');
            revert(row, original => style[field] !== original[field],
                original => selectChoice(row, choices, original[field]));
            group.add(row);
            return row;
        });
}
