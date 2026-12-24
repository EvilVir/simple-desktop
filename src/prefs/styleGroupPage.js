// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The page of one style group of a set: its preview, parts and states, and
// the editor of the style in use.

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    STYLE_APP_BUTTON_SAMPLE_KEY,
    STYLE_LIBRARY_KEY,
    inheritableValue,
    isBuiltinRef,
    isEmptyStyle,
    isSetInUse,
    librarySet,
    newEditedStyle,
    newStyle,
    normalizeStyle,
    originalStyle,
    putSet,
    sameValue,
    serializeLibrary,
    setAssignments,
    setInheritableValue,
    writeAssignments,
} from '../shared/styles.js';
import {decodePinnedFolder, knownFolderLayout, pinnedFolderIsValid} from '../shared/pinnedItemFormat.js';
import {inUseAssignments, readPreview} from '../shared/styleSetState.js';
import {APP_HIGHLIGHT_SETTINGS} from '../shared/highlightSettings.js';
import {partRadiusKey} from '../shared/cornerRadius.js';
import {barShows, optionStyleId, partOptionPages} from '../shared/styleOptions.js';
import {barUnstyledMargin, barUnstyledPadding} from '../shared/barShape.js';
import {dockFloatingEnabled, floatingTaskbarEnabled, taskbarGeometryEnabled} from '../shared/panelModeSettings.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {appButtonUnstyledPadding} from '../shared/appButtonShape.js';
import {
    GROUP_STYLES,
    STYLE_STATES,
    groupStyleFields,
    groupStyleId,
    stateTitle,
} from '../shared/styleGroups.js';
import {effectiveStyle, parentState, parentStyleId} from '../shared/styleInheritance.js';
import {readLibrary} from './styleNames.js';
import {GroupPreview} from './styleGroupPreview.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {wrapCutLabels, wrappingHeaderBar} from './wrappingLabels.js';
import {rowGroups, toggleGroup} from './styleEditorRows.js';
import {addStyleSections, separateList} from './styleSectionRows.js';

const N_ = text => text;

export function writeLibrary(settings, library) {
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
}

// Widgets that a second dispose, when GTK frees them, breaks (Gtk-CRITICAL,
// or a crash for Adw.ToggleGroup), and controls inside which the pages add
// nothing: they are left to be freed with their parent.
const KEEP_UNDISPOSED = [Adw.ComboRow, Adw.ToggleGroup, Gtk.Scrollbar, Gtk.Range, Gtk.SpinButton,
    Gtk.Text, Gtk.Entry, Gtk.Label, Gtk.Image];

// Disposes a widget, then the widgets it let go, so no widget is held by a
// handler of a widget inside it. Disposing keeps the event controllers,
// whose handlers often hold their widget, so they go first.
function disposeTree(widget) {
    // A native other than a popover of the page is GTK's (the tooltip
    // window, shown on a widget under the pointer).
    if (widget instanceof Gtk.Native && !(widget instanceof Gtk.Popover))
        return;
    const controllers = widget.observe_controllers();
    for (const controller of [...Array(controllers.get_n_items()).keys()].map(i => controllers.get_item(i)))
        widget.remove_controller(controller);
    if (KEEP_UNDISPOSED.some(type => widget instanceof type)) {
        if (widget instanceof Adw.ActionRow)
            disposeRowEnds(widget);
        return;
    }
    const children = [];
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        children.push(child);
    widget.run_dispose();
    for (const child of children) {
        if (!child.get_parent())
            disposeTree(child);
    }
}

// Takes out and disposes the widgets a page put at the start or the end of
// a row left undisposed (the revert button of an Adw.ComboRow).
function disposeRowEnds(row) {
    const ends = [];
    const visit = widget => {
        for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
            if (child.has_css_class('prefixes') || child.has_css_class('suffixes')) {
                for (let end = child.get_first_child(); end; end = end.get_next_sibling())
                    ends.push(end);
            } else {
                visit(child);
            }
        }
    };
    visit(row);
    for (const end of ends) {
        row.remove(end);
        disposeTree(end);
    }
}

// Disposes a widget the page took out, once the handler that took it out
// (maybe one of its own) has returned.
export function disposeLater(widget) {
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (!widget.get_parent())
            disposeTree(widget);
        return GLib.SOURCE_REMOVE;
    });
}

// A closed page whose rows have handlers that hold the page, or the
// widgets around the rows, makes cycles GJS cannot free, and each widget
// it keeps holds weak references GLib counts per object (a few hundred
// pages abort with "Too many GWeakRef registered"). Once the navigation
// view has let the page go, disposing its widgets breaks the cycles
// (tests/stylePagesFreed.js).
function disposeWhenRemoved(page) {
    const dispose = () => GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (!page.get_parent())
            disposeTree(page);
        return GLib.SOURCE_REMOVE;
    });
    if (!page.get_parent()) {
        dispose();
        return;
    }
    const unrealizeId = page.connect('unrealize', () => {
        page.disconnect(unrealizeId);
        dispose();
    });
}

// Runs cleanup once, when a page leaves the stack of the style pages or is
// destroyed; a page that left the stack is then disposed.
export function whenGone(window, page, cleanup) {
    const navigation = window._stylesNavigation;
    let poppedId = 0;
    const done = popped => {
        if (!poppedId)
            return;
        navigation.disconnect(poppedId);
        poppedId = 0;
        cleanup();
        if (popped)
            disposeWhenRemoved(page);
    };
    poppedId = navigation.connect('popped', (_navigation, popped) => {
        if (popped === page)
            done(true);
    });
    page.connect('destroy', () => done(false));
}

export function navigationPage(title, page) {
    const toolbar = new Adw.ToolbarView({content: page});
    const navigation = new Adw.NavigationPage({title, child: toolbar});
    // The window header above already has the close button.
    toolbar.add_top_bar(wrappingHeaderBar(navigation, {show_end_title_buttons: false}));
    return navigation;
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
export function currentBar(settings) {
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
    // A tooltip is GNOME's dash label: 6 px above and below, 12 px at the
    // ends (fix list F27).
    if (groupId === 'tooltips')
        return {top: 6, right: 12, bottom: 6, left: 12};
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
    return UNSTYLED_RADIUS[key] ?? settings.get_int(APP_HIGHLIGHT_SETTINGS.borderRadius);
}

// Writes a set of the library and keeps the elements on it while they use
// it, so the desktop shows each change at once.
export function writeSet(settings, setRef, change) {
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
    {id: 'iconSize', inline: true, sections: ['iconSize'], fields: ['iconSize']},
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
export class GroupPage {
    constructor({window, settings, setRef, group}) {
        this._stylesNavigation = window._stylesNavigation;
        this._settings = settings;
        // The handlers of the rows of the state shown: they go with the
        // rows, so the rows of a state left and a closed page are freed.
        this._rowSignals = null;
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
            this._rowSignals?.destroy();
            this._rowSignals = null;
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
        if (this._stateSwitcher) {
            this._box.remove(this._stateSwitcher);
            disposeLater(this._stateSwitcher);
        }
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
            this._styles.set(id, this._withInherited(id, normalizeStyle(stored ?? newEditedStyle(id))));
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

    // Whether a state the edited one inherits from has a style.
    _chainStyled() {
        const styles = librarySet(readLibrary(this._settings), this._setRef)?.styles ?? {};
        for (let id = parentStyleId(groupStyleId(this._group.id, this._part.id, this._state)); id;
            id = parentStyleId(id)) {
            if (styles[id])
                return true;
        }
        return false;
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
                const other = normalizeStyle(set.styles[owner] ?? newEditedStyle(owner));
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
            connectSettings: (object, signal, callback) => this._rowSignals.connect(object, signal, callback),
            style: this._style(id),
            // A state that inherits goes back to the fields it inherits.
            original: this._withInherited(id, originalStyle(this._setRef, id) ?? newEditedStyle(id)),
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
        for (const group of this._groups) {
            this._page.remove(group);
            disposeLater(group);
        }
        this._groups = [];
        this._rowSignals?.destroy();
        this._rowSignals = new SettingsSignalTracker();
        const add = group => {
            this._page.add(group);
            this._groups.push(group);
            return group;
        };
        // A state that inherits from another names it. While no state it
        // inherits from has a style, it draws the theme's look for itself
        // (stylePlaces.js:drawnPlaceStyle).
        const parent = parentState(this._part, this._state);
        if (parent) {
            add(new Adw.PreferencesGroup({
                description: this._chainStyled()
                    ? _('Inherits from %s').replace('%s', _(stateTitle(this._part, parent)))
                    : _('Uses the theme’s look until you change it'),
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
        // A page of one option shows that option in place of a section,
        // unless it is always a section (alwaysExpander).
        const addPage = (list, page) => {
            const shown = page.groups.flatMap(group => group.options).filter(option => barShows(option, this._bar));
            if (shown.length === 1 && !page.alwaysExpander) {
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
        for (const group of this._groups)
            wrapCutLabels(group);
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

export function syncAppButtonSample(navigation, settings) {
    const part = !navigation._styleClosing && navigation.get_mapped()
        ? navigation.visible_page?._styleAppButtonSample ?? '' : '';
    if (settings.get_string(STYLE_APP_BUTTON_SAMPLE_KEY) !== part)
        settings.set_string(STYLE_APP_BUTTON_SAMPLE_KEY, part);
}
