// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {ExtensionPreferences} = await import('resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js');
const {default: Preferences} = await import('../prefs.js');

function find(widget, matches) {
    if (matches(widget))
        return widget;

    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const match = find(child, matches);
        if (match)
            return match;
    }
    return null;
}

function wait(ms) {
    return new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

Adw.init();
Gtk.Settings.get_default().gtk_enable_animations = false;
const path = GLib.get_current_dir();
const dir = Gio.File.new_for_path(path);
const [, data] = dir.get_child('metadata.json').load_contents(null);
const prefs = new Preferences({...JSON.parse(new TextDecoder().decode(data)), dir, path});
prefs.initTranslations();
// Supply the extension lookup normally provided by the preferences service.
ExtensionPreferences.lookupByURL = () => prefs;
const window = new Adw.PreferencesWindow();
prefs.fillPreferencesWindow(window);
window.present();
const settings = window._settings;
const {applySet, librarySet, parseLibrary} = await import('../src/shared/styles.js');
const library = () => parseLibrary(settings.get_string('style-library'));
applySet(settings, 'builtin:midnight', librarySet(library(), 'builtin:midnight'));
const assigned = () => settings.get_value('style-assignments').deepUnpack();
if (assigned().iconPressedIdle)
    throw new Error('Midnight Glass should leave pressed app buttons alone');

// Edit a state the set in use has no style for yet.
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && widget.title === title).emit('activated');
activate('Midnight Glass');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal')
    .active_name = 'pressed';
await wait(100);
// The look of a state opens on a subpage with the preview on top.
activate('Colours');
await wait(100);
if (!find(navigation.visible_page, widget => widget._groupPreview))
    throw new Error('The Colours subpage has no preview');
const color = find(navigation.visible_page,
    widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color');
color.selected = 1;
await wait(400);
const pressed = 'builtin:midnight/appButtons-buttons-pressed';
if (assigned().iconPressedIdle !== pressed || assigned().highlightPressed !== pressed)
    throw new Error(`The edit did not reach the desktop: ${JSON.stringify(assigned())}`);
if (library().builtinSets.midnight?.styles['appButtons-buttons-pressed']?.background.source !== 'custom')
    throw new Error('The edit was not saved in the set');
navigation.pop();
await wait(100);

// Back at the default look, the state stops styling its places.
find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
    widget.title === 'Restore original').emit('activated');
await wait(100);
if (assigned().iconPressedIdle || library().builtinSets.midnight)
    throw new Error('Restore original did not give the state its shipped look back');
if (find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
    widget.title === 'Restore original'))
    throw new Error('Restore original is offered with nothing to restore');

// A set that is not in use shows on the desktop while its pages are open.
const {setAssignments} = await import('../src/shared/styles.js');
const midnight = JSON.stringify(setAssignments('builtin:midnight', librarySet(library(), 'builtin:midnight')));
const midday = JSON.stringify(setAssignments('builtin:midday', librarySet(library(), 'builtin:midday')));
const shows = expected => JSON.stringify(assigned()) === expected;
// Back from the group page and the set page to the list of sets.
navigation.pop();
navigation.pop();
await wait(100);
activate('Midday Glass');
await wait(100);
if (!shows(midday) || JSON.parse(settings.get_string('style-preview')).ref !== 'builtin:midday')
    throw new Error('Opening a set that is not in use did not preview it');
const apply = () => find(navigation.visible_page, widget => widget instanceof Gtk.Button && widget.label === 'Apply');
if (!apply().sensitive)
    throw new Error('Apply is off for a set that is not in use');
navigation.pop();
await wait(100);
if (!shows(midnight) || settings.get_string('style-preview'))
    throw new Error('Leaving a previewed set did not bring back the set in use');

// Apply makes the set the one in use, without a preview to undo.
activate('Midday Glass');
await wait(100);
apply().emit('clicked');
await wait(100);
if (!shows(midday) || settings.get_string('style-preview') || apply().sensitive)
    throw new Error('Apply did not make the set the one in use');
navigation.pop();
await wait(100);
if (!shows(midday))
    throw new Error('Leaving the set in use changed the desktop');

// Closing the window ends a preview.
activate('Midnight Glass');
await wait(100);
if (!shows(midnight))
    throw new Error('Midnight Glass was not previewed');

// The options of a part are fields of its style, and preview live.
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
    .active_name = 'indicators';
await wait(100);
activate('Shape and position');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ComboRow && widget.title === 'Style').selected = 3;
await wait(400);
const indicators = library().builtinSets.midnight?.styles['appButtons-indicators-running'];
if (indicators?.options['running-indicator-style'] !== 'dashes' ||
    settings.get_string('running-indicator-style') !== 'dashes')
    throw new Error(`The indicator style option did not reach the desktop: ${JSON.stringify(indicators)}`);
navigation.pop();
await wait(100);
navigation.pop();
await wait(100);
// The bar has margins; the app buttons have padding.
activate('Taskbar and dock');
await wait(100);
activate('Shape');
await wait(100);
if (!find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Margins'))
    throw new Error('The bar offers no margins');
navigation.pop();
await wait(100);
// A page of bar options keeps a value for the taskbar and one for the dock.
activate('Theme');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
    ['taskbar', 'dock'].includes(widget.active_name)).active_name = 'dock';
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ComboRow && widget.title === 'Theme').selected = 1;
await wait(400);
const barOptions = library().builtinSets.midnight?.styles['taskbar-bar-normal']?.options;
if (barOptions?.['dock-panel-theme'] !== 'light' || barOptions?.['dock-panel-theme-follow-system'] !== false ||
    'panel-theme' in barOptions || settings.get_string('dock-panel-theme') !== 'light')
    throw new Error(`The dock theme was not kept apart: ${JSON.stringify(barOptions)}`);
navigation.pop();
await wait(100);
navigation.pop();
await wait(100);

// A spacing row saves both axes and updates the routed settings.
activate('Folder, overflow and tray popups');
await wait(100);
activate('Folder popup');
await wait(100);
const spacing = find(navigation.visible_page,
    widget => widget instanceof Adw.ExpanderRow && widget.title === 'Spacing');
spacing.enable_expansion = true;
spacing.expanded = true;
await wait(100);
const sameSpacing = find(spacing,
    widget => widget instanceof Adw.SwitchRow && widget.title === 'Same in both directions');
sameSpacing.active = false;
const verticalSpacing = find(spacing, widget => widget.title === 'Vertical' && 'set_value' in widget);
verticalSpacing.set_value(19);
await wait(400);
const folderOptions = library().builtinSets.midnight?.styles['appPopups-popups-normal']?.options;
if (!Number.isInteger(folderOptions?.['app-folder-popup-spacing']) ||
    settings.get_int('app-folder-popup-spacing') !== folderOptions['app-folder-popup-spacing'] ||
    folderOptions['app-folder-popup-spacing-vertical'] !== 19 ||
    settings.get_int('app-folder-popup-spacing-vertical') !== 19)
    throw new Error(`The grid spacing was not saved and routed: ${JSON.stringify(folderOptions)}`);
navigation.pop();
await wait(100);
navigation.pop();
await wait(100);

// The size options keep the ranges and fits of the rows they replace.
const {MIN_ICON_SIZE, panelHeightForIconSize, standardMinimumPanelHeight} =
    await import('../src/shared/panelSizing.js');
for (const [key, value] of [['taskbar-dynamic', false], ['default-gnome-panel', false],
    ['windows-xp-theme-enabled', false]])
    settings.set_boolean(key, value);
const slider = (title, root = navigation.visible_page) =>
    find(root, widget => widget.title === title && 'get_adjustment' in widget);
const setStyles = () => library().builtinSets.midnight?.styles ?? {};
activate('Taskbar and dock');
await wait(100);
activate('Size');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.SwitchRow &&
    widget.title === 'Match Thickness to Icon Size').active = false;
await wait(100);
const thickness = slider('Thickness');
if (thickness.get_adjustment().get_lower() !== standardMinimumPanelHeight(settings))
    throw new Error(`The thickness starts at ${thickness.get_adjustment().get_lower()}`);
thickness.set_value(standardMinimumPanelHeight(settings));
await wait(400);
const thinIcon = setStyles()['appButtons-buttons-normal']?.options['icon-size'];
if (thinIcon !== MIN_ICON_SIZE)
    throw new Error(`The thinnest bar left icons of ${thinIcon} px`);
navigation.pop();
await wait(100);
navigation.pop();
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
activate('Icons');
await wait(100);
slider('Icon Size').set_value(48);
await wait(400);
const grownBar = setStyles()['taskbar-bar-normal']?.options['panel-height'];
if (grownBar < panelHeightForIconSize(settings, 48))
    throw new Error(`Icons of 48 px left the bar at ${grownBar} px`);
const minimumIcon = slider('Minimum Icon Size');
minimumIcon.set_value(40);
await wait(100);
slider('Icon Size').set_value(32);
await wait(400);
if (minimumIcon.get_adjustment().get_upper() !== 32 ||
    setStyles()['appButtons-buttons-normal']?.options['dock-min-icon-size'] !== 32)
    throw new Error('The minimum icon size stayed above the icon size');
navigation.pop();
await wait(100);
activate('Spacing');
await wait(100);
if (slider('Highlight Edge Gap')?.visible !== false)
    throw new Error('Highlight Edge Gap shows without the dynamic taskbar');
navigation.pop();
await wait(100);
navigation.pop();
await wait(100);

// Each group page opens with a preview of the group. A click on an element
// picks its part and state below, and every scene paints with the set and
// with a loud style on every state.
const {default: Cairo} = await import('cairo');
const {GROUP_STYLES, STYLE_GROUPS} = await import('../src/shared/styleGroups.js');
const {normalizeStyle} = await import('../src/shared/styles.js');
const all = (widget, matches, found = []) => {
    if (matches(widget))
        found.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        all(child, matches, found);
    return found;
};
const loud = normalizeStyle({
    background: {source: 'custom', color: 'rgb(255,0,0)',
        gradient: {enabled: true, color: 'rgb(0,0,255)', angle: 45, midpoint: 30}},
    border: {source: 'custom', color: 'rgb(255,255,0)', width: 4},
    text: {source: 'accent'},
    font: {family: 'Serif', size: 11, weight: 700, italic: true},
    radius: 20,
    padding: {top: 4, right: 4, bottom: 4, left: 4},
    margin: {top: 8, right: 8, bottom: 8, left: 8},
    options: {'running-indicator-style': 'dashes', 'app-folder-icon-style': 'fan'},
    shadow: {color: 'rgb(0,0,0)', transparency: 20, size: 12, offset: 4},
    glow: {color: 'rgb(255,255,255)', transparency: 40, size: 6},
    iconShadow: {color: 'rgb(0,0,0)', transparency: 30, size: 6, offset: 2},
    textShadow: {color: 'rgb(0,0,0)', transparency: 30, size: 4, offset: 1},
});
for (const group of STYLE_GROUPS.filter(entry => entry.parts.length)) {
    activate(group.title);
    await wait(100);
    const area = find(navigation.visible_page, widget => widget._groupPreview);
    if (!area)
        throw new Error(`The ${group.title} page has no preview`);
    const preview = area._groupPreview;
    const [width, height] = [area.get_width(), area.get_height()];
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, height);
    const cr = new Cairo.Context(surface);
    preview.paint(cr, width, height);
    preview._styles = Object.fromEntries(GROUP_STYLES.map(entry => [entry.id, loud]));
    preview.paint(cr, width, height);
    preview._styles = null;
    cr.$dispose();

    const picks = preview.elements(width, height).filter(element => element.part);
    const target = picks.at(-1);
    const rect = target.hit ?? target.rect;
    const [x, y] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
    const hit = preview.hitTest(x, y, width, height);
    if (hit?.part !== target.part || hit?.state !== target.state)
        throw new Error(`The ${group.title} preview hit ${JSON.stringify(hit)} for ${target.part} ${target.state}`);
    preview.select(x, y, width, height);
    await wait(100);
    const active = all(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup)
        .map(toggles => toggles.active_name);
    if ((group.parts.length > 1 && !active.includes(target.part)) ||
        (Object.keys(group.parts.find(part => part.id === target.part).states).length > 1 &&
            !active.includes(target.state)))
        throw new Error(`A click on the ${group.title} preview picked ${active}, not ${target.part} ${target.state}`);
    navigation.pop();
    await wait(100);
}

// The page of a set that was deleted after it was left must not close the
// pages open later.
const {deleteSet, serializeLibrary} = await import('../src/shared/styles.js');
find(navigation.visible_page, widget => widget instanceof Gtk.Button && widget.tooltip_text === 'Duplicate')
    .emit('clicked');
await wait(100);
const copyRef = navigation.visible_page._styleSetRef;
navigation.pop();
await wait(100);
settings.set_string('style-library', serializeLibrary(deleteSet(library(), copyRef)));
await wait(100);
activate('Midnight Glass');
await wait(100);
activate('Taskbar and dock');
await wait(100);
activate('Colours');
await wait(100);
const editing = navigation.visible_page;
find(editing, widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color').selected = 2;
await wait(400);
if (navigation.visible_page !== editing)
    throw new Error(`An edit closed the page: ${navigation.visible_page.title} shows`);

window.close();
await wait(100);
if (!shows(midday) || settings.get_string('style-preview'))
    throw new Error('Closing the window did not end the preview');
