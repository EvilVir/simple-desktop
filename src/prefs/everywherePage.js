// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _, ngettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {barUnstyledMargin} from '../shared/barShape.js';
import {highlightEffect} from '../shared/highlightEffects/index.js';
import {
    applyEverywhere, everywhereCounts, everywhereSet, planEverywhere, previewEverywhere, readEverywhere,
    undoEverywhere, undoStyles,
} from '../shared/styleEverywhere.js';
import {STYLE_GROUPS} from '../shared/styleGroups.js';
import {setInUse} from '../shared/styleSetState.js';
import {STYLE_ASSIGNMENTS_KEY, STYLE_LIBRARY_KEY, isBuiltinRef} from '../shared/styles.js';
import {unstyledPadding} from '../shared/unstyledPadding.js';
import {addEverywhereRows, elements} from './everywhereRows.js';
import {SettingsSignalTracker} from './settingsSignalTracker.js';
import {currentBar, navigationPage, unstyledRadius, whenGone, writeSet} from './styleGroupPage.js';
import {GroupPreview} from './styleGroupPreview.js';
import {readLibrary, setName} from './styleNames.js';
import {delayedSave, separateList} from './styleSectionRows.js';
import {heightFollowsWidth, wrapChoiceValue, wrapCutLabels, wrappingLabel} from './wrappingLabels.js';

const N_ = text => text;
export const ACTIONS = {
    shadows: [N_('Turn off all shadows'), N_('Shadows turned off')],
    surface: [N_('Same surface effect everywhere'), N_('Surface effect changed')],
    font: [N_('Same font everywhere'), N_('Font changed')],
    buttons: [N_('Same style for all taskbar buttons'), N_('Button styles copied')],
    radius: [N_('Same corner radius everywhere'), N_('Corner radius changed')],
    borders: [N_('Change all borders'), N_('Borders changed')],
    text: [N_('Same text color everywhere'), N_('Text color changed')],
    gradients: [N_('Turn off all gradients'), N_('Gradients turned off')],
};

function subtitle(action, {count, effect}) {
    const n = count(action);
    switch (action) {
    case 'shadows':
        return n ? ngettext('%d element has a shadow', '%d elements have a shadow', n).replace('%d', n)
            : _('No element has a shadow');
    case 'gradients':
        return n ? ngettext('%d element has a gradient', '%d elements have a gradient', n).replace('%d', n)
            : _('No element has a gradient');
    case 'surface':
        return effect ? _('%d bars and popups, now all %s').replace('%d', n).replace('%s', _(highlightEffect(effect).title))
            : _('%d bars and popups').replace('%d', n);
    case 'buttons':
        return _('Copy the look of one kind of button to the others');
    case 'borders':
        return ngettext('%d element has a border', '%d elements have a border', n).replace('%d', n);
    default:
        return elements(n);
    }
}

function link(title, open) {
    const row = new Adw.ActionRow({title, activatable: true, use_markup: false});
    row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
    row.connect('activated', open);
    return row;
}

function previewPicker(page, settings, ref, action) {
    const groups = STYLE_GROUPS.filter(group => group.parts.length);
    const picker = new Gtk.DropDown({
        model: Gtk.StringList.new(groups.map(group => _(group.title))),
        halign: Gtk.Align.END, hexpand: true,
    });
    picker.update_property([Gtk.AccessibleProperty.LABEL], [_('Preview')]);
    wrapChoiceValue(picker, heightFollowsWidth);
    picker.selected = groups.findIndex(group => group.id === ({
        font: 'startMenu', text: 'startMenu', buttons: 'otherButtons',
    }[action] ?? 'appButtons'));
    const container = new Adw.PreferencesGroup();
    // The header of a group cuts a picker that wraps onto two lines.
    const header = new Gtk.Box({spacing: 12, margin_bottom: 12});
    header.append(new Gtk.Label({label: _('Preview'), css_classes: ['heading']}));
    header.append(picker);
    container.add(header);
    page.add(container);
    let preview;
    function show() {
        if (preview) {
            preview.destroy();
            container.remove(preview.widget);
        }
        const group = groups[picker.selected];
        preview = new GroupPreview({
            group, settings, setRef: ref, sampleWidth: 540,
            selection: () => ({}), onSelect: () => {},
            bar: () => group.mode ?? currentBar(settings),
            unstyled: {
                radius: place => unstyledRadius(settings, place),
                padding: (groupId, partId) => unstyledPadding(settings, groupId, partId),
                margin: () => ['windowPopups', 'altTab'].includes(group.id)
                    ? {top: 0, right: 0, bottom: 0, left: 0} : barUnstyledMargin(settings),
            },
        });
        container.add(preview.widget);
    }
    show();
    picker.connect('notify::selected', show);
    wrapCutLabels(container);
    return () => preview.destroy();
}

function changesList(page) {
    const group = new Adw.PreferencesGroup();
    const row = new Adw.ExpanderRow({title: _('What changes')});
    group.add(row);
    page.add(group);
    const rows = new Map();
    for (const section of STYLE_GROUPS.filter(item => item.parts.length)) {
        const child = new Adw.ActionRow({title: _(section.title)});
        row.add_row(child);
        rows.set(section, child);
    }
    wrapCutLabels(group);
    return changed => {
        let states = 0;
        for (const ids of changed.values())
            states += ids.size;
        for (const [section, child] of rows) {
            const parts = section.parts.filter(part => changed.has(section.id + '-' + part.id));
            child.visible = parts.length > 0;
            child.subtitle = parts.map(part => _(part.title)).join(', ');
        }
        row.sensitive = states > 0;
        row.subtitle = states ? ngettext('%s in %d state', '%s in %d states', states)
            .replace('%s', elements(changed.size)).replace('%d', states) : _('Nothing changes');
    };
}

function bottomBar(toolbar, action, name, apply) {
    const box = new Gtk.Box({spacing: 12, margin_start: 16, margin_end: 16, margin_top: 8, margin_bottom: 8});
    const labels = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, hexpand: true});
    const title = wrappingLabel({xalign: 0, css_classes: ['heading']});
    const hint = wrappingLabel({xalign: 0, css_classes: ['caption', 'dim-label']});
    const button = new Gtk.Button({label: _('Apply'), valign: Gtk.Align.CENTER, css_classes: ['suggested-action']});
    button.connect('clicked', apply);
    labels.append(title);
    labels.append(hint);
    box.append(labels);
    box.append(button);
    toolbar.add_bottom_bar(box);
    return (count, empty) => {
        title.label = count ? ngettext('%d element changes', '%d elements change', count).replace('%d', count)
            : _('Nothing changes');
        hint.label = empty && action === 'shadows' ? _('No element of “%s” has a shadow').replace('%s', name)
            : action === 'surface' ? _('Look at your taskbar and open a popup to see it. Go back to leave everything as it was.')
                : _('The desktop shows the result. Go back to leave everything as it was.');
        button.sensitive = count > 0;
    };
}

function openAction(window, settings, action, entry, {active, applied}) {
    const {set, ref} = entry;
    const page = new Adw.PreferencesPage();
    const nav = navigationPage(_(ACTIONS[action][0]), page);
    const navigation = window._stylesNavigation;
    const signals = new SettingsSignalTracker();
    const save = delayedSave(update, 120);
    const context = {...everywhereCounts(set), options: {}, queue: save.queue, connect: signals.connect.bind(signals)};
    addEverywhereRows(page, action, context);
    const destroyPreview = action === 'surface' ? null : previewPicker(page, settings, ref, action);
    const changes = changesList(page);
    const bar = bottomBar(nav.child, action, setName(set, isBuiltinRef(ref)), () => {
        save.flush();
        if (!endIfSwitched() && hasChanges) {
            const record = applyEverywhere(settings);
            navigation.pop();
            if (record)
                applied(record);
        }
    });
    let hasChanges = false;
    // Another writer can switch the desktop to another set, or delete this
    // one, while the page is open: the change being tried goes back.
    function endIfSwitched() {
        if (!context.closed && active()?.ref !== ref) {
            end();
            if (navigation.visible_page === nav)
                navigation.pop();
        }
        return context.closed;
    }
    function update() {
        if (endIfSwitched())
            return;
        // Another writer can change the set while the page is open.
        const base = everywhereSet(settings, ref);
        const plan = planEverywhere(base, action, context.options, place => unstyledRadius(settings, place));
        changes(plan.changed);
        bar(plan.changed.size, !context.count('shadows'));
        hasChanges = plan.changed.size > 0;
        if (!hasChanges) {
            undoEverywhere(settings, true);
            return;
        }
        // The record, library and assignments land together, even when
        // replacing an earlier result while a slider moves. The set first:
        // the record before can be what tells that it is the one in use.
        settings.batch(target => {
            writeSet(target, ref, current => {
                current.styles = plan.styles;
            });
            previewEverywhere(target, ref, action, plan);
        });
    }
    const end = () => {
        if (context.closed)
            return;
        context.closed = true;
        save.flush();
        undoEverywhere(settings, true);
        destroyPreview?.();
        signals.destroy();
    };
    nav._endEverywhere = end;
    whenGone(window, nav, end);
    for (const key of [STYLE_LIBRARY_KEY, STYLE_ASSIGNMENTS_KEY])
        signals.connect(settings, 'changed::' + key, endIfSwitched);
    navigation.push(nav);
    update();
}

export function addEverywhere(window, settings, connectSettings, appearance) {
    const {navigation} = appearance;
    const title = _('Change everywhere');
    const page = new Adw.PreferencesPage();
    const list = navigationPage(title, page);
    const root = navigation.visible_page;
    const active = () => setInUse(settings, readLibrary(settings));
    const show = () => {
        if (!active())
            return;
        if (navigation.visible_page !== root)
            navigation.pop_to_page(root);
        navigation.push(list);
    };
    const entry = link(title, show);
    const top = new Adw.PreferencesGroup();
    top.add(entry);
    wrapCutLabels(top);
    appearance.setFooter(top);

    const intro = new Adw.PreferencesGroup();
    const main = new Adw.PreferencesGroup();
    const more = new Adw.PreferencesGroup({title: _('More settings')});
    const undo = new Adw.ActionRow({use_markup: false});
    const button = new Gtk.Button({label: _('Undo'), valign: Gtk.Align.CENTER});
    undo.add_suffix(button);
    undo.activatable_widget = button;
    intro.add(undo);
    const rows = {};
    let links = separateList(main);
    let toast;
    function revert() {
        const record = readEverywhere(settings);
        if (!record || record.pending || active()?.ref !== record.ref)
            return;
        toast?.dismiss();
        undoEverywhere(settings);
        sync();
        const text = record.action === 'shadows' ? _('Shadows are back in %s') : _('Change undone in %s');
        toast = new Adw.Toast({title: text.replace('%s', elements(record.count)), timeout: 3});
        window._preferencesLayout.addToast(toast);
    }
    button.connect('clicked', revert);
    function applied(record) {
        sync();
        const message = _('%s in %s').replace('%s', _(ACTIONS[record.action][1])).replace('%s', elements(record.count));
        toast = new Adw.Toast({title: message, button_label: _('Undo'), timeout: 4});
        toast.connect('button-clicked', revert);
        window._preferencesLayout.addToast(toast);
    }
    for (const [id, [label]] of Object.entries(ACTIONS)) {
        if (id === 'radius')
            links = separateList(more);
        rows[id] = link(_(label), () => {
            const current = active();
            if (current) {
                toast?.dismiss();
                openAction(window, settings, id, current, {active, applied});
            }
        });
        links.append(rows[id]);
    }
    for (const group of [intro, main, more]) {
        wrapCutLabels(group);
        page.add(group);
    }
    navigation.add(list);
    window._settingsSearch.addSubpage({page: navigation, row: appearance.header, root: page,
        extraPath: () => [title], isIncluded: () => entry.sensitive, select: show});

    function sync() {
        const current = active();
        entry.sensitive = Boolean(current);
        const name = current && setName(current.set, isBuiltinRef(current.ref));
        entry.subtitle = current ? _('Shadows, surfaces, fonts, buttons and more, in all of “%s” at once').replace('%s', name)
            : _('Apply a style set first');
        if (!current || navigation.visible_page !== list)
            return;
        const text = _('Each action changes all elements of “%s” once. You can change single elements again afterwards.')
            .replace('%s', name);
        const counts = everywhereCounts(current.set);
        for (const [action, row] of Object.entries(rows))
            row.subtitle = subtitle(action, counts);
        const record = readEverywhere(settings);
        intro.visible = record?.ref === current.ref && !record.pending && Object.hasOwn(ACTIONS, record.action);
        intro.description = intro.visible ? text : '';
        main.description = intro.visible ? '' : text;
        if (intro.visible) {
            const kept = new Set();
            undoStyles(current.set.styles, record.states, kept);
            undo.title = _(ACTIONS[record.action][1]);
            undo.subtitle = (kept.size ? _('Last change everywhere: %s. Undo keeps the %d you changed since.')
                : _('Last change everywhere: %s')).replace('%s', elements(record.count)).replace('%d', kept.size);
        }
    }
    navigation.connect('notify::visible-page', sync);
    // Another page of the preferences ends the action. A window that folds
    // or unfolds its sidebar unmaps the page for a frame only.
    let leaving = false;
    navigation.connect('unmap', () => {
        if (leaving || navigation._styleClosing)
            return;
        leaving = true;
        let frames = 0;
        window.add_tick_callback(() => {
            if (!navigation._styleClosing && !navigation.get_mapped()) {
                if (++frames < 4)
                    return GLib.SOURCE_CONTINUE;
                if (navigation.visible_page?._endEverywhere)
                    navigation.pop();
            }
            leaving = false;
            return GLib.SOURCE_REMOVE;
        });
    });
    for (const key of [STYLE_LIBRARY_KEY, STYLE_ASSIGNMENTS_KEY])
        connectSettings(settings, 'changed::' + key, sync);
    sync();
}
