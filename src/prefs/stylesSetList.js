// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The list of style sets and the page of one set: apply, restore, duplicate,
// delete, import and export.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {
    gettext as _,
    ngettext,
} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    addSet,
    applySet,
    deleteSet,
    duplicateSet,
    exportSet,
    importSet,
    isBuiltinSetChanged,
    isSetInUse,
    librarySet,
    listSets,
    newSet,
    restoreSet,
    setElementStyle,
    splitStyleRef,
} from '../shared/styles.js';
import {
    STYLE_PREVIEW_KEY,
    captureSetInUse,
    dropPreview,
    endPreview,
    inUseAssignments,
    readPreview,
    restoreOriginalSet,
} from '../shared/styleSetState.js';
import {GROUP_STYLES, STYLE_GROUPS, groupShown} from '../shared/styleGroups.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {readLibrary, setName} from './styleNames.js';
import {delayedSave, iconButton, separateList} from './styleSectionRows.js';
import {wrapCutLabels} from './wrappingLabels.js';
import {
    GroupPage,
    currentBar,
    disposeLater,
    navigationPage,
    whenGone,
    writeLibrary,
    writeSet,
} from './styleGroupPage.js';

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

// The name, or the name with the first free number after it, that no set
// of the library has.
function freeSetName(library, name) {
    const taken = new Set(listSets(library).map(entry => entry.set.name));
    let free = name;
    for (let number = 2; taken.has(free); number++)
        free = `${name} ${number}`;
    return free;
}

// The page of one set: its actions and its style groups.
class SetPage {
    constructor({window, settings, setRef}) {
        this._window = window;
        this._settings = settings;
        this._setRef = setRef;
        // The handlers of the rows of the last rebuild: they go with the
        // rows, so a closed page is freed.
        this._rowSignals = null;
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
        // The set in use follows the preview too (inUseAssignments): Apply
        // of a previewed set ends the preview and writes the assignments it
        // already shows, which changes no key (settingsUtils.js:writeChanges).
        this._assignmentsIds = [STYLE_ASSIGNMENTS_KEY, STYLE_PREVIEW_KEY]
            .map(key => settings.connect(`changed::${key}`, () => this._syncInUse()));
        this.navigation.connect('hidden', () => this._flushEdits());
        // A page that left the stack stays alive while its handlers hold
        // it, so they go with it.
        whenGone(window, this.navigation, () => {
            this._flushEdits();
            settings.disconnect(this._changedId);
            for (const id of this._assignmentsIds)
                settings.disconnect(id);
            this._rowSignals?.destroy();
            this._rowSignals = null;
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
        for (const group of this._groups) {
            this._page.remove(group);
            disposeLater(group);
        }
        this._groups = [];
        this._rowSignals?.destroy();
        this._rowSignals = new SettingsSignalTracker();
        this.navigation.title = setName(set, this._builtin);
        if (!this._builtin)
            this._addGroup(this._nameGroup(set));
        this._addGroup(this._applyGroup());
        this._addGroup(this._manageGroup());
        this._addGroup(this._styleGroupsGroup(set));
    }

    _addGroup(group) {
        wrapCutLabels(group);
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

    // Makes the set the one in use, with its settings. A built-in set is
    // applied as it ships, the state the user sets up more from: its
    // changes go, after a warning that offers to keep them as a new set.
    _apply() {
        this._flushEdits();
        if (!this._builtin || !isBuiltinSetChanged(readLibrary(this._settings), this._setRef)) {
            this._applyShown();
            return;
        }
        const dialog = new Adw.AlertDialog({
            heading: _('Apply the original set?'),
            body: _('Your changes to “%s” will be lost. You can keep them as a new set.')
                .replace('%s', setName(this._set(), true)),
        });
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('save', _('Save as new set'));
        dialog.add_response('apply', _('Apply original'));
        dialog.set_response_appearance('apply', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.set_default_response('cancel');
        dialog.set_close_response('cancel');
        dialog.connect('response', (_dialog, id) => {
            if (id === 'save')
                this._applyShown(this._saveChanges());
            else if (id === 'apply')
                this._applyShown();
        });
        dialog.present(this._window);
    }

    // Applies the set, a built-in one without the user's changes; savedName
    // names the set that keeps them.
    _applyShown(savedName = null) {
        // The Shell stores a change in the set in use only a moment after
        // the last one (StyleSetCapture), and a rebuild of the bar waits
        // again: a change made just before Apply goes into that set first,
        // while the preview still names it, or the other set overwrites it.
        captureSetInUse(this._settings);
        dropPreview(this._settings);
        if (this._builtin)
            writeLibrary(this._settings, restoreSet(readLibrary(this._settings), this._setRef));
        applySet(this._settings, this._setRef, this._set());
        toast(this._window, savedName
            ? _('Your changes are saved as “%s”; the original set is applied').replace('%s', savedName)
            : _('Style set applied'));
    }

    // Stores the changed built-in set as a new set under a free name, and
    // returns that name.
    _saveChanges() {
        const library = readLibrary(this._settings);
        const set = librarySet(library, this._setRef);
        const name = freeSetName(library, _('%s (changed)').replace('%s', setName(set, true)));
        writeLibrary(this._settings, addSet(library, {...set, name}).library);
        return name;
    }

    // A set in use gives the desktop its original settings again too.
    _restore() {
        restoreOriginalSet(this._settings, this._setRef);
    }

    _duplicate() {
        this._flushEdits();
        const library = readLibrary(this._settings);
        const set = librarySet(library, this._setRef);
        const result = duplicateSet(library, this._setRef,
            _('%s Copy').replace('%s', setName(set, this._builtin)));
        writeLibrary(this._settings, result.library);
        popPage(this._window);
        openSetPage(this._window, this._settings, result.ref);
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
        this._rowSignals.connect(this._settings, 'changed::dock-mode', syncBarRows);
        return group;
    }
}

function openSetPage(window, settings, setRef) {
    const page = new SetPage({window, settings, setRef});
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

export function createSetsGroup(window, settings, connectSettings) {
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
        openSetPage(window, settings, result.ref);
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
            }));
            row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            row.connect('activated', () => openSetPage(window, settings, entry.ref));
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
