// SPDX-License-Identifier: GPL-2.0-or-later
// No text in the preferences is cut. Opens every page, tab, style set,
// style group with each part and state, unfolding row, drop-down, menu,
// dialog, toast and search result of the preferences window, at the
// default and at the narrowest width, and lists every shown text that is
// ellipsized, wider or taller than its room, broken inside a word, clipped
// by a widget around it, or drawn past its drawing (Cairo previews), with
// the page, the widget and the text.
//
// Environment: CROP_LOCALE_DIR (compiled catalogues to use), CROP_NAME
// (the name of the run in the report), CROP_SCOPE=main (only the pages of
// the sidebar and the switchers of the style groups), CROP_TEXT_SCALE (the
// text scaling factor), CROP_SHOTS (a folder for screenshots of the app
// button states and of the pages with findings).
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import PangoCairo from 'gi://PangoCairo';
import Gettext from 'gettext';
import {findAll, openPreferences, wait} from './prefsWindow.js';

const env = name => GLib.getenv(name);
const RUN = env('CROP_NAME') ?? 'en';
const SCOPE = env('CROP_SCOPE') ?? 'all';
const TEXT_SCALE = Number(env('CROP_TEXT_SCALE') ?? 1);
const SHOTS = env('CROP_SHOTS');
const DOMAIN = 'simple-taskbar@sultech';
const started = GLib.get_monotonic_time();

// What is cut, by what it is and where, each once with how often.
const findings = new Map();
let place = [];
function note(where, text, reason) {
    const key = `${where}\u0000${text}\u0000${reason}`;
    const finding = findings.get(key);
    if (finding) {
        finding.count++;
        return;
    }
    findings.set(key, {page: place.join(' › '), where, text, reason, count: 1});
    if (env('CROP_VERBOSE'))
        printerr(`CUT ${place.join(' › ')} | ${where} | "${text.slice(0, 80)}" | ${reason}`);
}
const elapsed = () => Math.round((GLib.get_monotonic_time() - started) / 1e5) / 10;
const progress = text => env('CROP_VERBOSE') && printerr(`[${elapsed()} s] ${text}`);

// Text drawn with Cairo: the preview drawings, each found by the source
// file that draws it. A drawing may cut text only where its widget is
// still being drawn at a size smaller than any window gives it.
let drawing = null;
const setDrawFunc = Gtk.DrawingArea.prototype.set_draw_func;
Gtk.DrawingArea.prototype.set_draw_func = function (func) {
    if (!func)
        return setDrawFunc.call(this, func);
    return setDrawFunc.call(this, (area, cr, width, height) => {
        const previous = drawing;
        drawing = {area, width, height};
        try {
            func(area, cr, width, height);
        } finally {
            drawing = previous;
        }
    });
};
const showLayout = PangoCairo.show_layout;
PangoCairo.show_layout = (cr, layout) => {
    if (drawing)
        checkDrawnText(cr, layout);
    showLayout(cr, layout);
};

function drawnBy() {
    const line = new Error().stack.split('\n').find(frame => frame.includes('/src/prefs/'));
    return line?.replace(/^.*\/src\/prefs\//, '').replace(/:\d+$/, '') ?? 'a drawing';
}

function checkDrawnText(cr, layout) {
    const text = layout.get_text();
    if (!text.trim() || (!drawing.offscreen && !drawing.area.get_mapped()))
        return;
    const where = `${drawing.offscreen ?? describe(drawing.area)} drawn by ${drawnBy()}`;
    if (layout.is_ellipsized())
        note(where, text, 'ellipsized');
    const [x, y] = cr.getCurrentPoint();
    const [ink] = layout.get_pixel_extents();
    const [left, top, right, bottom] = cr.clipExtents();
    if (x + ink.x < left - 1 || x + ink.x + ink.width > right + 1 ||
        y + ink.y < top - 1 || y + ink.y + ink.height > bottom + 1)
        note(where, text, 'drawn past its room');
}

// A short name of a widget: its type and the title around it.
function describe(widget) {
    const parts = [];
    for (let current = widget; current && parts.length < 3; current = current.get_parent()) {
        const title = current instanceof Adw.PreferencesRow ? current.title
            : current instanceof Adw.PreferencesGroup ? current.title
                : current instanceof Adw.NavigationPage ? current.title
                    : current instanceof Adw.Dialog ? current.title : null;
        if (title)
            parts.unshift(`${current.constructor.$gtype.name.replace(/^Adw|^Gtk/, '')} "${title}"`);
    }
    const name = widget.constructor.$gtype.name.replace(/^Gjs_|^Adw|^Gtk/, '');
    return [...parts, name].join(' › ');
}

// The widgets around one that clip what they hold, innermost first, and
// whether each scrolls. A popover is a surface of its own: what is around
// it does not clip it.
function clippers(widget) {
    const found = [];
    const native = widget.get_native();
    for (let parent = widget.get_parent(); parent && parent !== native; parent = parent.get_parent()) {
        const scrolls = parent instanceof Gtk.Viewport || parent instanceof Gtk.ScrolledWindow ||
            parent instanceof Gtk.ListBase;
        if (scrolls || parent.get_overflow() === Gtk.Overflow.HIDDEN)
            found.push({parent, scrolls});
    }
    return found;
}

function boundsIn(widget, target) {
    const [ok, bounds] = widget.compute_bounds(target);
    return ok ? {x: bounds.get_x(), y: bounds.get_y(), right: bounds.get_x() + bounds.get_width(),
        bottom: bounds.get_y() + bounds.get_height()} : null;
}

// A text cut by a widget around it. What a view scrolls out of sight up
// or down is not cut; sideways it is.
function checkClipped(widget, root, text) {
    const native = widget.get_native();
    let shown = boundsIn(widget, native);
    if (!shown)
        return;
    for (const {parent, scrolls} of clippers(widget)) {
        const clip = boundsIn(parent, native);
        if (!clip)
            continue;
        const sideways = shown.x < clip.x - 1 || shown.right > clip.right + 1;
        if (sideways || (!scrolls && (shown.y < clip.y - 1 || shown.bottom > clip.bottom + 1))) {
            note(describe(widget), text, `clipped by ${parent.constructor.$gtype.name}`);
            return;
        }
        shown = {...shown, y: Math.max(shown.y, clip.y), bottom: Math.min(shown.bottom, clip.bottom)};
        if (shown.bottom <= shown.y)
            return;
    }
}

function checkLabel(label, root) {
    const text = label.get_text();
    if (!text.trim())
        return;
    const layout = label.get_layout();
    if (layout.is_ellipsized())
        note(describe(label), text, 'ellipsized');
    const [, logical] = layout.get_pixel_extents();
    if (logical.width > label.get_width() + 1)
        note(describe(label), text, `wider than its room (${logical.width} > ${label.get_width()})`);
    if (logical.height > label.get_height() + 1)
        note(describe(label), text, `taller than its room (${logical.height} > ${label.get_height()})`);
    checkClipped(label, root, text);
    checkWrapped(label, layout, text);
    checkWordBreaks(label, layout, text);
}

// A text wraps only between words: a line that starts inside a word (with
// or without the hyphen Pango adds there) breaks the word, as a drop-down
// that shows Acrylic as A-cr-yli-c did.
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
function checkWordBreaks(label, layout, text) {
    if (layout.get_line_count() < 2)
        return;
    const bytes = new TextEncoder().encode(layout.get_text());
    const decoder = new TextDecoder();
    const iter = layout.get_iter();
    while (iter.next_line()) {
        const index = iter.get_index();
        const before = Array.from(decoder.decode(bytes.slice(0, index))).at(-1) ?? '';
        const after = Array.from(decoder.decode(bytes.slice(index)))[0] ?? '';
        if (WORD_CHARACTER.test(before) && WORD_CHARACTER.test(after)) {
            note(describe(label), text, `breaks inside a word (${layout.get_line_count()} lines)`);
            return;
        }
    }
}

// A text wraps only where its row is too narrow for its texts on one line:
// a label that asks for less than the width of its text on one line wraps
// in a row with room (the centred "Restore original" of a style page did).
// The room is the natural width of the row with every wrapping text in it
// on one line. A label kept to a number of characters (lists of choices)
// wraps there on purpose, and an alert lays out its text in a width of its
// own.
const ROW_TYPES = [Gtk.ListBoxRow, Adw.PreferencesGroup, Adw.HeaderBar, Adw.Dialog, Gtk.Native];
function checkWrapped(label, layout, text) {
    if (!label.wrap || label.max_width_chars > 0 || layout.get_line_count() <= text.split('\n').length)
        return;
    let row = label.get_parent();
    while (row && !ROW_TYPES.some(type => row instanceof type) && row.constructor.$gtype.name !== 'AdwToastWidget')
        row = row.get_parent();
    if (!row || row instanceof Adw.AlertDialog)
        return;
    const wrapping = findAll(row, widget => widget instanceof Gtk.Label && widget.wrap && widget.get_mapped());
    wrapping.forEach(widget => {
        widget.wrap = false;
    });
    const [, natural] = row.measure(Gtk.Orientation.HORIZONTAL, -1);
    wrapping.forEach(widget => {
        widget.wrap = true;
    });
    if (natural <= row.get_width())
        note(describe(label), text, `wraps in a row with room for one line (${natural} <= ${row.get_width()} px)`);
}

// Text a widget lays out itself: the room it needs against its size.
function checkLaidOut(widget, text, root) {
    if (!text.trim())
        return;
    const [width, height] = widget.create_pango_layout(text).get_pixel_size();
    if (width > widget.get_width() + 1 || height > widget.get_height() + 1)
        note(describe(widget), text, `does not fit (${width}x${height} in ${widget.get_width()}x${widget.get_height()})`);
    checkClipped(widget, root, text);
}

// A window narrower than what it shows cuts it at the side: the finding
// follows the children that need the most room down to the widest one.
function checkFits(window) {
    const content = window.content;
    const room = window.get_width();
    const least = widget => widget.measure(Gtk.Orientation.HORIZONTAL, -1)[0];
    if (least(content) <= room)
        return;
    let widest = content;
    for (;;) {
        let next = null;
        for (let child = widest.get_first_child(); child; child = child.get_next_sibling()) {
            // The child that takes most of the room, margins aside.
            if (child.visible && least(child) > least(widest) - 40 && (!next || least(child) > least(next)))
                next = child;
        }
        if (!next)
            break;
        widest = next;
    }
    const inside = [];
    for (let child = widest.get_first_child(); child; child = child.get_next_sibling()) {
        if (child.visible)
            inside.push(`${child.constructor.$gtype.name} ${least(child)}`);
    }
    note(describe(widest), String(widest.label ?? widest.title ?? ''),
        `needs ${least(widest)} px, the window has ${room} px (${inside.join(', ')})`);
}

// Every shown text under root. A popover counts only as the root:
// openLists checks each while it is open.
function checkTexts(root) {
    if (root instanceof Gtk.Window)
        checkFits(root);
    const visit = widget => {
        if (!widget.get_mapped() || (widget instanceof Gtk.Popover && widget !== root))
            return;
        if (widget instanceof Gtk.Label)
            checkLabel(widget, root);
        else if (widget instanceof Gtk.Inscription)
            checkLaidOut(widget, widget.text ?? '', root);
        else if (widget instanceof Gtk.Text && widget.get_parent() instanceof Gtk.SpinButton)
            checkLaidOut(widget, widget.text, root);
        for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
            visit(child);
    };
    visit(root);
}

// The next frame of the window, by which a change is laid out and drawn.
function frame(widget) {
    return new Promise(resolve => {
        let done = false;
        const finish = () => {
            if (!done) {
                done = true;
                resolve();
            }
        };
        widget.add_tick_callback(() => {
            finish();
            return GLib.SOURCE_REMOVE;
        });
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            finish();
            return GLib.SOURCE_REMOVE;
        });
    });
}

async function settle(ms = 0) {
    if (ms)
        await wait(ms);
    await frame(window);
    await frame(window);
}

// Without animations each change shows its final layout at once: the
// check reads layouts, and waiting out toasts, banners and pages took a
// third of its time.
Adw.init();
Gtk.Settings.get_default().gtk_enable_animations = false;
if (TEXT_SCALE !== 1)
    Gtk.Settings.get_default().gtk_xft_dpi = Math.round(96 * 1024 * TEXT_SCALE);
const window = openPreferences({localeDir: env('CROP_LOCALE_DIR')});
const _ = text => Gettext.dgettext(DOMAIN, text);
const settings = window._settings;
const layout = window._preferencesLayout;
await settle(300);
const DEFAULT_WIDTH = window.get_width();
const [NARROWEST] = window.measure(Gtk.Orientation.HORIZONTAL, -1);

async function setWidth(width) {
    window.default_width = width;
    await settle(150);
}

function screenshot(widget, name) {
    if (!SHOTS)
        return;
    const snapshot = new Gtk.Snapshot();
    new Gtk.WidgetPaintable({widget}).snapshot(snapshot, widget.get_width(), widget.get_height());
    const node = snapshot.to_node();
    if (node)
        widget.get_native().get_renderer().render_texture(node, null).save_to_png(`${SHOTS}/${name}.png`);
}

// Unfolds every unfolding row under root, switching on the ones with a
// switch so their rows show, until no new one appears.
async function unfold(root) {
    const done = new Set();
    for (let round = 0; round < 6; round++) {
        const rows = findAll(root, widget => widget instanceof Adw.ExpanderRow && widget.get_mapped() &&
            !done.has(widget));
        if (!rows.length)
            return;
        for (const row of rows) {
            done.add(row);
            if (row._enableSwitch)
                row._enableSwitch.active = true;
            else if (row.show_enable_switch)
                row.enable_expansion = true;
            row.expanded = true;
        }
        await settle();
    }
}

// The texts of a list a drop-down offers, to open each list once.
function choiceTexts(model) {
    if (!model)
        return null;
    const texts = [];
    for (let index = 0; index < model.get_n_items(); index++) {
        const item = model.get_item(index);
        texts.push(item?.string ?? item?.label ?? item?.title ?? `#${index}`);
    }
    return texts.join('\n');
}

const openedLists = new Set();
// Waits up to a second for a popover to show or to go.
async function until(condition) {
    for (let waited = 0; waited < 1000 && !condition(); waited += 20)
        await wait(20);
}

async function checkPopover(popover, label) {
    if (!popover)
        return;
    await until(() => popover.get_mapped() && popover.get_width() > 0);
    await settle(50);
    if (popover.get_mapped()) {
        const saved = place;
        place = [...place, label];
        checkTexts(popover);
        place = saved;
    } else {
        note(label, '', 'did not open');
    }
    popover.popdown();
    // A popover opened before the last one closed does not show.
    await until(() => !popover.get_mapped());
    await settle();
}

// Opens every drop-down and menu under root once per list, and checks it.
async function openLists(root) {
    const widgets = findAll(root, widget => widget.get_mapped() && widget.is_sensitive() &&
        (widget instanceof Gtk.DropDown || widget instanceof Adw.ComboRow || widget instanceof Gtk.MenuButton));
    for (const widget of widgets) {
        const key = widget instanceof Gtk.MenuButton ? null : `${window.get_width()}\n${choiceTexts(widget.model)}`;
        if (key !== null && openedLists.has(key))
            continue;
        if (key !== null)
            openedLists.add(key);
        if (widget instanceof Gtk.MenuButton) {
            widget.popup();
            await checkPopover(widget.popover, `menu of ${describe(widget)}`);
        } else if (widget instanceof Gtk.DropDown) {
            widget.emit('activate');
            await checkPopover(findAll(widget, child => child instanceof Gtk.Popover)[0], `list of ${describe(widget)}`);
        } else {
            widget.activate();
            await checkPopover(findAll(widget, child => child instanceof Gtk.Popover)[0], `list of ${describe(widget)}`);
        }
    }
}

// All the values of the settings, to put back what the unfolding switched.
function allSettings() {
    const source = Gio.SettingsSchemaSource.get_default();
    const ids = [settings.schema_id ?? 'org.gnome.shell.extensions.simple-taskbar'];
    return ids.flatMap(id => {
        const schema = source.lookup(id, true);
        if (!schema)
            return [];
        const gsettings = new Gio.Settings({settings_schema: schema});
        return [gsettings, ...schema.list_children().map(child => gsettings.get_child(child))];
    });
}
const stores = allSettings();
const snapshotSettings = () => stores.map(store => [store, store.settings_schema.list_keys()
    .map(key => [key, store.get_value(key)])]);
function restoreSettings(saved) {
    for (const [store, values] of saved) {
        for (const [key, value] of values) {
            if (!store.get_value(key).equal(value))
                store.set_value(key, value);
        }
    }
}

// Checks what root shows, unfolded, and the lists it opens.
async function checkContent(root, label) {
    const saved = place;
    place = [...place, label].filter(Boolean);
    await settle();
    checkTexts(root);
    await unfold(root);
    checkTexts(root);
    if (SCOPE !== 'main')
        await openLists(root);
    place = saved;
}

// The pages of the sidebar: each page, each tab of a page with a Panel
// and a Dock tab; the settings go back after each.
async function checkPages() {
    const rows = [...layout._rows.entries()].filter(([, entry]) => entry.page);
    for (const [row, entry] of rows) {
        if (!layout.isRowAvailable(row) || entry.page === window._stylesNavigation)
            continue;
        const before = snapshotSettings();
        progress(`page ${layout.pagePath(row).join(' › ')}`);
        layout.showPage(entry.page);
        await settle(100);
        const title = layout.pagePath(row).join(' › ');
        const stacks = findAll(entry.page, widget => widget instanceof Gtk.Stack && widget.get_parent() !== null &&
            widget !== layout._stack);
        const tabs = stacks.length ? [...stacks[0]] : [null];
        for (const tab of tabs) {
            if (tab) {
                if (!tab.visible)
                    continue;
                stacks[0].visible_child = tab;
                await settle(50);
            }
            const where = tab ? `${title} › tab ${tabs.indexOf(tab) + 1}` : title;
            place = [`${RUN} ${window.get_width()}px`, where];
            checkTexts(window);
            await checkContent(tab ?? entry.page, '');
        }
        restoreSettings(before);
        await settle(50);
    }
}

// The sidebar: every section unfolded in turn.
async function checkSidebar() {
    place = [`${RUN} ${window.get_width()}px`, 'sidebar'];
    layout._splitView.show_content = false;
    await settle(100);
    for (const section of layout._sections) {
        if (!section.header.visible)
            continue;
        layout._expand(section);
        await settle();
        checkTexts(layout._sidebarPage);
    }
}

const navigation = window._stylesNavigation;
const activateRow = (root, title) => {
    const row = findAll(root, widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) &&
        widget.get_mapped() && widget.title === title)[0];
    row?.emit('activated');
    return Boolean(row);
};
// The part and state switchers of the group page shown.
const switchers = () => findAll(navigation.visible_page, widget => widget.constructor.$gtype.name.endsWith('WrappingToggleGroup'));
function pick(name) {
    const switcher = switchers().find(widget => widget._names.includes(name));
    if (!switcher)
        return false;
    switcher.active_name = name;
    return true;
}

// The size of the preview of each style group at each window width, as
// the group page gives it.
const previewSizes = new Map();
const previewOf = page => findAll(page, widget => widget._groupPreview)[0] ?? null;

// Every part and state of every style group of a set: the editor of each,
// or only its switchers (CROP_SCOPE=main).
async function checkGroups(setTitle) {
    const {GROUP_STYLES} = await import('../src/shared/styleGroups.js');
    const groups = [...new Set(GROUP_STYLES.map(({group}) => group))];
    for (const group of groups) {
        if (group.mode)
            settings.set_boolean('dock-mode', group.mode === 'dock');
        await settle();
        progress(`group ${group.title} of ${setTitle}`);
        if (!activateRow(navigation.visible_page.get_child(), _(group.title))) {
            note(`Appearance › ${setTitle}`, _(group.title), 'no row of the group');
            continue;
        }
        await settle(100);
        const area = previewOf(navigation.visible_page);
        if (area)
            previewSizes.set(`${window.get_width()} ${group.id}`, [area.get_width(), area.get_height()]);
        for (const {part, state} of GROUP_STYLES.filter(entry => entry.group === group)) {
            if ((group.parts.length > 1 && !pick(part.id)) || !pick(state))
                note(`${group.title} ${part.id} ${state}`, '', 'no switcher toggle');
            await settle(30);
            place = [`${RUN} ${window.get_width()}px`, `Appearance › ${setTitle} › ${_(group.title)}`,
                `${_(part.title)} / ${state}`];
            if (SCOPE === 'main') {
                for (const switcher of switchers())
                    checkTexts(switcher);
                continue;
            }
            checkTexts(window);
            await checkContent(navigation.visible_page.get_child(), '');
        }
        if (SHOTS && group.id === 'appButtons') {
            pick('buttons');
            pick('normal');
            await settle(50);
            screenshot(navigation.visible_page, `${RUN}-${window.get_width()}-appButtons`);
        }
        navigation.pop();
        await settle(50);
    }
    settings.reset('dock-mode');
}

// The previews of every part and state of every style group of each set,
// drawn off screen at the sizes the window gives them.
async function checkPreviews(sets) {
    const [{GROUP_STYLES}, {GroupPage}] = await Promise.all([import('../src/shared/styleGroups.js'),
        import('../src/prefs/styleGroupPage.js')]);
    const Cairo = (await import('cairo')).default;
    for (const {ref, title} of sets) {
        for (const group of [...new Set(GROUP_STYLES.map(entry => entry.group))]) {
            // A page without its rows: the preview reads only these.
            const page = Object.create(GroupPage.prototype);
            Object.assign(page, {_settings: settings, _setRef: ref, _group: group,
                _bar: group.mode ?? 'taskbar', _part: group.parts[0], _state: 'normal'});
            const preview = page._createPreview(() => {});
            for (const {part, state} of GROUP_STYLES.filter(entry => entry.group === group)) {
                page._part = part;
                page._state = state;
                for (const [key, [width, height]] of previewSizes) {
                    const [windowWidth, groupId] = key.split(' ');
                    if (groupId !== group.id)
                        continue;
                    place = [`${RUN} ${windowWidth}px`, `Appearance › ${title} › ${_(group.title)}`,
                        `${_(part.title)} / ${state}`];
                    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, height);
                    const cr = new Cairo.Context(surface);
                    drawing = {offscreen: `preview of ${_(group.title)}`, area: preview.area, width, height};
                    try {
                        preview.paint(cr, width, height);
                    } finally {
                        drawing = null;
                        cr.$dispose();
                        surface.finish();
                    }
                }
            }
            preview.destroy();
        }
    }
}

// The list of sets, the first built-in set with the editor of every
// state, and the previews of every state of each built-in set.
async function checkStyles() {
    layout.showPage(navigation);
    await settle(100);
    place = [`${RUN} ${window.get_width()}px`, 'Appearance'];
    if (SCOPE !== 'main') {
        checkTexts(window);
        await checkContent(navigation.visible_page.get_child(), '');
    }
    const {listSets, parseLibrary} = await import('../src/shared/styles.js');
    const sets = listSets(parseLibrary(settings.get_string('style-library')))
        .filter(entry => entry.builtin).map(entry => ({ref: entry.ref, title: _(entry.name)}));
    while (navigation.get_previous_page(navigation.visible_page))
        navigation.pop();
    await settle();
    if (!activateRow(navigation.visible_page.get_child(), sets[0].title)) {
        note('Appearance', sets[0].title, 'no row of the set');
        return sets;
    }
    await settle(100);
    place = [`${RUN} ${window.get_width()}px`, `Appearance › ${sets[0].title}`];
    if (SCOPE !== 'main') {
        checkTexts(window);
        await checkContent(navigation.visible_page.get_child(), '');
    }
    await checkGroups(sets[0].title);
    navigation.pop();
    await settle(50);
    const {ACTIONS} = await import('../src/prefs/everywherePage.js');
    const {librarySet, setAssignments, writeAssignments} = await import('../src/shared/styles.js');
    const assigned = settings.get_value('style-assignments');
    const set = librarySet(parseLibrary(settings.get_string('style-library')), sets[0].ref);
    writeAssignments(settings, setAssignments(sets[0].ref, set));
    if (!activateRow(navigation.visible_page, _('Change everywhere')))
        throw new Error('Missing Change everywhere row');
    await settle();
    place = [RUN, 'Change everywhere'];
    checkTexts(window);
    for (const [label] of Object.values(ACTIONS)) {
        if (!activateRow(navigation.visible_page, _(label)))
            throw new Error('Missing action ' + label);
        await settle();
        place = [RUN, label];
        checkTexts(window);
        if (SCOPE !== 'main')
            await checkContent(navigation.visible_page.child, '');
        navigation.pop();
        await settle();
    }
    navigation.pop();
    settings.set_value('style-assignments', assigned);
    await settle();
    return sets;
}

// The dialogs the preferences present, each checked while it shows.
const presented = [];
for (const [type, method] of [[Adw.Dialog, 'present'], [Adw.AlertDialog, 'choose'], [Gtk.Window, 'present']]) {
    const original = type.prototype[method];
    type.prototype[method] = function (...args) {
        if (this !== window)
            presented.push(this);
        return original.apply(this, args);
    };
}

// Opens a dialog, checks it and what each change makes it show, and
// closes it.
async function checkDialog(label, open, changes = [[null, () => {}]]) {
    const count = presented.length;
    open();
    await until(() => presented.length > count && presented.at(-1).get_mapped());
    const dialog = presented.at(-1);
    if (!dialog?.get_mapped()) {
        note(label, '', 'did not open');
        return;
    }
    for (const [name, change] of changes) {
        change(dialog);
        await settle(50);
        place = [`${RUN} ${window.get_width()}px`, `dialog ${label}${name ? ` › ${name}` : ''}`];
        checkTexts(dialog);
    }
    dialog.close();
    await until(() => !dialog.get_mapped());
    await settle();
}

// Every toast shows on its own, checked in the overlay of the window.
async function checkToast(label, show) {
    show();
    await settle(100);
    place = [`${RUN} ${window.get_width()}px`, `toast ${label}`];
    for (const toast of findAll(window, widget => widget.constructor.$gtype.name === 'AdwToastWidget'))
        checkTexts(toast);
    layout._toastOverlay.dismiss_all();
    await settle(50);
}

const button = (root, test) => findAll(root, widget => widget instanceof Gtk.Button && widget.get_mapped() && test(widget))[0];

// The search, the dialogs, the toasts and the banners.
async function checkDialogs() {
    const before = snapshotSettings();
    const search = window._settingsSearch;
    const entry = dialog => findAll(dialog, widget => widget instanceof Gtk.SearchEntry)[0];
    const query = text => [`"${text}"`, dialog => {
        entry(dialog).text = text;
        entry(dialog).emit('search-changed');
    }];
    // Every result of a vowel, and none.
    await checkDialog('Search Settings', () => search.open(),
        [[null, () => {}], ...['a', 'e', 'i', 'o', 'u', 'zzzzzz'].map(query)]);

    // A setting another one turns off: its page with the reason in a
    // toast, once for each reason.
    const reasons = new Map();
    for (const result of search._buildIndex()) {
        if (!result.available && result.reason && !reasons.has(result.reason))
            reasons.set(result.reason, result);
    }
    for (const [reason, result] of reasons)
        await checkToast(reason, () => search._activate(result));

    const {showPage} = layout;
    const pageOf = title => [...layout._rows.values()].find(entry => entry.page && entry.title === title)?.page;
    // The About page copies an address and says so.
    const about = pageOf(_('About'));
    if (about) {
        showPage.call(layout, about);
        await settle(100);
        const copy = button(about, widget => widget.tooltip_text?.startsWith(_('Copy %s address').split('%s')[0]));
        if (copy)
            await checkToast('copied address', () => copy.emit('clicked'));
    }
    // The toasts of reading and writing files.
    for (const text of [_('Profile exported.'), _('Profile imported.'),
        _('The profile operation failed: %s').replace('%s', 'Permission denied'),
        _('Style set exported'), _('The style set could not be saved'), _('The style set could not be read'),
        _('This file is not a style set'), _('Style set imported'), _('Style set applied')])
        await checkToast(text, () => layout.addToast(new Adw.Toast({title: text, timeout: 3})));

    // Reset all settings asks first.
    const profiles = pageOf(_('Profiles and Reset'));
    if (profiles) {
        showPage.call(layout, profiles);
        await settle(100);
        const reset = button(profiles, widget => widget.label === _('Reset…'));
        if (reset)
            await checkDialog('Reset all settings?', () => reset.emit('clicked'));
        else
            note('Profiles and Reset', _('Reset…'), 'no button');
    }

    // Deleting a set asks first: a copy of a built-in set to delete.
    layout.showPage(navigation);
    await settle(100);
    const {listSets, parseLibrary} = await import('../src/shared/styles.js');
    const first = listSets(parseLibrary(settings.get_string('style-library'))).find(set => set.builtin);
    if (activateRow(navigation.visible_page.get_child(), _(first.name))) {
        await settle(100);
        const duplicate = button(navigation.visible_page, widget => widget.tooltip_text === _('Duplicate'));
        duplicate?.emit('clicked');
        await settle(100);
        const remove = button(navigation.visible_page, widget => widget.tooltip_text === _('Delete'));
        if (remove)
            await checkDialog('delete a set', () => remove.emit('clicked'));
        else
            note('Appearance', _('Delete'), 'no button');
        while (navigation.get_previous_page(navigation.visible_page))
            navigation.pop();
        await settle(50);
    }

    // Applying a changed built-in set warns that the changes go.
    const {librarySet, putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const changed = JSON.parse(JSON.stringify(librarySet(parseLibrary(''), first.ref)));
    changed.styles['taskbar-bar-normal'] = {...changed.styles['taskbar-bar-normal'], radius: 7};
    settings.set_string('style-library', serializeLibrary(putSet(parseLibrary(''), first.ref, changed)));
    await settle(50);
    if (activateRow(navigation.visible_page.get_child(), _(first.name))) {
        await settle(100);
        const apply = button(navigation.visible_page, widget => widget.label === _('Apply'));
        if (apply)
            await checkDialog('apply the original set', () => apply.emit('clicked'));
        else
            note('Appearance', _('Apply'), 'no button');
        while (navigation.get_previous_page(navigation.visible_page))
            navigation.pop();
        await settle(50);
    }
    await checkToast('saved changes', () => layout.addToast(new Adw.Toast({
        title: _('Your changes are saved as “%s”; the original set is applied')
            .replace('%s', _('%s (changed)').replace('%s', _(first.name))),
        timeout: 3,
    })));

    // The shortcut dialog with each of its messages.
    const {openCustomShortcutDialog} = await import('../src/prefs/preferencesDialogs.js');
    const status = dialog => findAll(dialog, widget => widget instanceof Adw.StatusPage)[0];
    await checkDialog('Set Custom Shortcut', () => openCustomShortcutDialog(window, 'overview-custom-hotkey'), [
        [null, () => {}],
        ...[_('That shortcut needs a modifier key. Try another shortcut.'),
            _('That shortcut is already in use. Press a different shortcut.')].map(text =>
            [text, dialog => {
                status(dialog).description = text;
            }]),
    ]);

    // The icon choosers.
    const {SymbolicIconChooserDialog} = await import('../src/prefs/symbolicIconChooser.js');
    const {StartIconChooserDialog} = await import('../src/prefs/startIconChooser.js');
    for (const symbolic of [true, false]) {
        await checkDialog(`Choose an Icon${symbolic ? '' : ' (all)'}`, () => new SymbolicIconChooserDialog({
            parent: window, symbolic, onChosen: () => {}}).present());
    }
    await checkDialog('Choose a Start Button Icon', () => new StartIconChooserDialog({
        extensionPath: GLib.get_current_dir(), current: '', onChosen: () => {}, parent: window}).present());

    // Each banner with each of its messages.
    const banners = [_('Some settings are set by the Windows XP style'),
        _('Some settings are set by the Windows 10 style'), _('Managed by V-Shell'),
        _('The Start button is hidden. Set Location to Panel to show it.'),
        _('The Start button is hidden. Turn on the Eleven Start Menu or the App Grid Button to show it.'),
        _('No Start menu is available')];
    for (const [row, entry] of layout._rows) {
        const banner = entry.page && findAll(entry.page, widget => widget instanceof Adw.Banner)[0];
        if (!banner || !layout.isRowAvailable(row))
            continue;
        layout.showPage(entry.page);
        const [title, buttonLabel, revealed] = [banner.title, banner.button_label, banner.revealed];
        for (const text of banners) {
            banner.title = text;
            banner.button_label = _('Change Style');
            banner.revealed = true;
            await settle(50);
            place = [`${RUN} ${window.get_width()}px`, `${layout.pagePath(row).join(' › ')} › banner`];
            checkTexts(banner);
        }
        Object.assign(banner, {title, button_label: buttonLabel, revealed});
    }
    restoreSettings(before);
    await settle(50);
}

async function checkWidth(width) {
    await setWidth(width);
    await checkSidebar();
    layout._splitView.show_content = true;
    if (env('CROP_PARTS') !== 'styles')
        await checkPages();
    if (env('CROP_PARTS') !== 'pages')
        builtinSets = await checkStyles();
    if (SCOPE !== 'main' && !env('CROP_PARTS'))
        await checkDialogs();
}
let builtinSets = [];

// CROP_WIDTHS=narrow or default checks one width only: tests/shell/prefs.sh
// runs each width in a process of its own.
for (const [name, width] of [['default', DEFAULT_WIDTH], ['narrow', NARROWEST]]) {
    if (!env('CROP_WIDTHS') || env('CROP_WIDTHS').split(',').includes(name))
        await checkWidth(width);
}
if (SCOPE !== 'main' && builtinSets.length) {
    progress('previews of the built-in sets');
    await checkPreviews(builtinSets);
}

const seconds = Math.round((GLib.get_monotonic_time() - started) / 1e6);
window.close();
if (findings.size) {
    print(`${RUN}: ${findings.size} cut texts`);
    for (const {page, where, text, reason, count} of findings.values())
        print(`  ${page} | ${where} | "${text.replace(/\n/g, '\\n').slice(0, 80)}" | ${reason}${count > 1 ? ` (${count}×)` : ''}`);
}
print(`${RUN}: checked in ${seconds} s`);
if (findings.size && !env('CROP_REPORT_ONLY'))
    throw new Error(`${findings.size} texts in the preferences are cut`);
