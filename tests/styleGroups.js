// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';
import {GROUP_STYLES, groupStyleFields, STYLE_GROUPS} from '../src/shared/styleGroups.js';
import {stateTitle} from '../src/shared/styleGroupData.js';
import {HIGHLIGHT_EFFECT_CHOICES, NO_HIGHLIGHT_EFFECT} from '../src/shared/highlightEffects/index.js';
import {optionKeys, partOptionPages} from '../src/shared/styleOptions.js';
import {find, openPreferences, wait} from './prefsWindow.js';

const equivalentOptionKeys = new Map([
    ['grid-alt-tab-max-card-size', 'window-preview-miniature-max-height'],
    ['grid-alt-tab-max-card-width', 'window-preview-miniature-max-width'],
    ['grid-alt-tab-icon-visible', 'window-preview-icon-visible'],
    ['grid-alt-tab-icon-size', 'window-preview-icon-size'],
    ['grid-alt-tab-icon-position', 'window-preview-icon-position'],
    ['grid-alt-tab-icon-x-align', 'window-preview-icon-x-align'],
    ['grid-alt-tab-icon-y-align', 'window-preview-icon-y-align'],
    ['grid-alt-tab-spacing', 'window-preview-spacing'],
    ['grid-alt-tab-enhanced-style', 'window-preview-enhanced-style'],
    ['alt-tab-attention-animation', 'window-preview-attention-animation'],
    ['grid-alt-tab-close-button-visible', 'window-preview-close-button-visible'],
    ['grid-alt-tab-close-button-position', 'window-preview-close-button-position'],
    ['grid-alt-tab-close-button-offset-x', 'window-preview-close-button-offset-x'],
    ['grid-alt-tab-close-button-offset-y', 'window-preview-close-button-offset-y'],
]);
const popupOnlyKeys = new Set([
    // The preview popup opens next to a taskbar icon. The switcher is
    // centered on the monitor and has no anchor from which to offset it.
    'window-preview-offset', 'window-preview-offset-enabled',
    // Window previews occupy a single row. The switcher wraps into rows.
    'grid-alt-tab-spacing-vertical',
]);
// Rows only the window previews show. The Alt-Tab Cards page hides Vertical
// alignment: its title moves only by its own, and the built-in Acrylic sets
// store one on the cards that never moved it (fix list F34,
// styleGroupData.js). Its Popups page hides the margin: nothing lies beside
// the switcher.
const previewOnlyFields = new Map([['cards', ['textValign']], ['popups', ['margin']]]);
if (groupStyleFields('altTab-popups-normal').has('margin') || !groupStyleFields('altTab-cards-normal').has('margin'))
    throw new Error('Alt-Tab offers a margin for its popup, or none for its cards');
function windowEditorContents(groupId) {
    return GROUP_STYLES.filter(({group}) => group.id === groupId).map(({id, part, state}) => ({
        part: part.id,
        title: part.title,
        state,
        look: [...groupStyleFields(id)].filter(field => !previewOnlyFields.get(part.id)?.includes(field)).sort(),
        options: partOptionPages(groupId, part.id).filter(page => page.state === state)
            .flatMap(page => page.groups.flatMap(group => group.options.flatMap(option => optionKeys(option)
                .filter(key => !popupOnlyKeys.has(key))
                .map(key => [page.id, group.title, option.title, equivalentOptionKeys.get(key) ?? key])))),
    }));
}
const previewContents = windowEditorContents('windowPopups');
const altTabContents = windowEditorContents('altTab');
const differences = previewContents.flatMap((entry, index) => JSON.stringify(entry) === JSON.stringify(altTabContents[index])
    ? [] : [[entry, altTabContents[index]]]);
if (previewContents.length !== altTabContents.length || differences.length)
    throw new Error(`The Window previews and Alt-Tab editors differ: ${JSON.stringify(differences)}`);

// The close buttons are laid out like the badges: a Look of colour, icon
// (text) colour and border, and options for the switch, corner and offsets.
// They draw no font, alignment, blur or shadow, so none of those rows show.
for (const groupId of ['windowPopups', 'altTab']) {
    const prefix = groupId === 'altTab' ? 'grid-alt-tab' : 'window-preview';
    for (const state of ['normal', 'hover']) {
        const look = groupStyleFields(`${groupId}-closeButtons-${state}`);
        const missing = ['bg', 'transparency', 'hasBorder', 'border', 'borderTransparency', 'borderWidth', 'text']
            .filter(field => !look.has(field));
        const dead = ['font', 'textAlign', 'textShadow', 'shadow', 'glow', 'iconShadow', 'blurEnabled']
            .filter(field => look.has(field));
        if (missing.length || dead.length)
            throw new Error(`${groupId} close buttons ${state}: missing ${missing}, undrawn ${dead}`);
    }
    const keys = partOptionPages(groupId, 'closeButtons').flatMap(page =>
        page.groups.flatMap(group => group.options.flatMap(optionKeys)));
    const wanted = ['visible', 'position', 'offset-x', 'offset-y'].map(name => `${prefix}-close-button-${name}`);
    if (JSON.stringify(keys) !== JSON.stringify(wanted))
        throw new Error(`${groupId} close button options: ${JSON.stringify(keys)}`);
}

// Where the Active state is the app whose window has the focus, it says so:
// the entry the keyboard stands on takes Hover (audit item N23).
for (const {id, part, state, places} of GROUP_STYLES) {
    if (state === 'active' && places.some(place => place.endsWith('RestFocused')) &&
        stateTitle(part, state) !== 'Focused app')
        throw new Error(`${id} is titled ${stateTitle(part, state)}`);
}

// Start menu headings are text-only labels with no icon, so they offer no Icon shadow.
{
    const look = groupStyleFields('startMenu-headings-normal');
    if (!look.has('textShadow') || look.has('iconShadow'))
        throw new Error(`Start menu headings look fields: ${[...look]}`);
}

// The Surface effect is a field of exactly these styles: the bars (also
// while a window touches them) and the popups of Alt-Tab, the Start menu (and Spotlight), the folders, the
// tray and the window previews, the tooltips, and every state of the app buttons, the other buttons, the folder
// items, the window preview cards and the Alt-Tab cards but Open, whose
// button draws the effect of Hover (Start) or Active (panel buttons).
// Open has no shape rows either: the button keeps the shape of that state.
{
    const effectStyles = GROUP_STYLES.filter(({id}) => groupStyleFields(id).has('highlightEffect')).map(({id}) => id);
    const states = (part, ids) => ids.map(state => `${part}-${state}`);
    const expected = [
        'taskbar-bar-normal', 'taskbar-bar-touched', 'dock-bar-normal', 'dock-bar-touched',
        ...states('appButtons-buttons', ['normal', 'running', 'hover', 'pressed', 'active', 'focusedHover',
            'attention']),
        ...states('otherButtons-buttons', ['normal', 'hover', 'pressed', 'active']),
        'appPopups-popups-normal',
        ...states('appPopups-items', ['normal', 'running', 'hover', 'pressed', 'active', 'focusedHover',
            'attention']),
        'trayPopups-popups-normal', 'startMenu-popups-normal',
        'windowPopups-popups-normal',
        ...states('windowPopups-cards', ['normal', 'hover', 'pressed', 'attention']),
        'altTab-popups-normal',
        ...states('altTab-cards', ['normal', 'hover', 'pressed', 'attention']),
        'tooltips-tooltips-normal',
    ];
    if (JSON.stringify([...effectStyles].sort()) !== JSON.stringify([...expected].sort()))
        throw new Error(`The Surface effect is a field of ${JSON.stringify(effectStyles)}`);
    const openShape = ['appButtons-buttons-open'].flatMap(id =>
        ['radius', 'padding', 'margin', 'iconSize'].filter(field => groupStyleFields(id).has(field))
            .map(field => `${id} ${field}`));
    if (openShape.length)
        throw new Error(`Open shows shape rows: ${openShape}`);
}

const window = openPreferences();

// The Styles page is split along its seams, and each piece imports only the
// pieces below it: rows, then the group page, the set list and the page.
const stylesModules = [
    ['styleSectionRows.js', ['addStyleSections', 'delayedSave', 'iconButton', 'separateList'], []],
    ['styleGroupPage.js', ['GroupPage', 'syncAppButtonSample'], ['styleSectionRows.js']],
    ['stylesSetList.js', ['createSetsGroup'], ['styleSectionRows.js', 'styleGroupPage.js']],
    ['stylesPage.js', ['addStyleSets'], ['styleGroupPage.js', 'stylesSetList.js']],
];
for (const [file, names, siblings] of stylesModules) {
    const module = await import(`../src/prefs/${file}`);
    const missing = names.filter(name => typeof module[name] !== 'function');
    const [, data] = Gio.File.new_for_path(`src/prefs/${file}`).load_contents(null);
    const imported = [...new TextDecoder().decode(data).matchAll(/from '\.\/(style\w+\.js)'/g)]
        .map(match => match[1]).filter(name => stylesModules.some(([sibling]) => sibling === name));
    if (missing.length || imported.sort().join() !== [...siblings].sort().join())
        throw new Error(`${file}: missing ${missing}, imports ${imported}`);
}
const settings = window._settings;
const {applySet, librarySet, parseLibrary} = await import('../src/shared/styles.js');
const library = () => parseLibrary(settings.get_string('style-library'));
applySet(settings, 'builtin:darkAcrylic', librarySet(library(), 'builtin:darkAcrylic'));
const assigned = () => settings.get_value('style-assignments').deepUnpack();
if (assigned().folderItemRestRunning)
    throw new Error('Dark Acrylic should leave running folder items alone');

// Edit a state the set in use has no style for yet.
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) && widget.title === title)
    .emit('activated');
// Unfolds a section of a group page.
const section = title => {
    const row = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === title &&
        !widget._enableSwitch);
    row.expanded = true;
    return row;
};
activate('Dark Acrylic');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
const selectPart = (from, to) => {
    find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === from)
        .active_name = to;
};
const sample = () => settings.get_string('style-app-button-sample');
selectPart('buttons', 'progress');
await wait(100);
if (sample() !== 'progress')
    throw new Error('Editing Progress did not start a desktop sample');
selectPart('progress', 'buttons');
await wait(100);
if (sample())
    throw new Error('Switching away from Progress did not clear the desktop sample');
// Dark Acrylic styles every state of the app buttons; it leaves running
// folder items alone.
navigation.pop();
await wait(100);
activate('Folder popups');
await wait(100);
selectPart('popups', 'items');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal')
    .active_name = 'running';
await wait(100);
// The look of a state unfolds below the preview.
const colours = navigation.visible_page;
await wait(100);
// A state without a style shows the background it inherits from Normal;
// turning its switch gives the state a background of its own.
const {effectiveStyle} = await import('../src/shared/styleInheritance.js');
const darkNormal = effectiveStyle(librarySet(library(), 'builtin:darkAcrylic').styles, 'appPopups-items-normal');
const hoverBackgroundOn = (darkNormal?.background.source ?? 'theme') !== 'theme';
const ownBackground = find(colours, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Background');
if (!ownBackground?._enableSwitch || ownBackground.enable_expansion !== hoverBackgroundOn ||
    !ownBackground._styleInherit?.inherited())
    throw new Error('The background of a state without a style does not show the one it inherits');
ownBackground.enable_expansion = !hoverBackgroundOn;
await wait(400);
const pressed = 'builtin:darkAcrylic/appPopups-items-running';
if (assigned().folderItemRestRunning !== pressed)
    throw new Error(`The edit did not reach the desktop: ${JSON.stringify(assigned())}`);
const pressedStyle = library().builtinSets.darkAcrylic?.styles['appPopups-items-running'];
if ((pressedStyle?.background.source !== 'theme') === hoverBackgroundOn || pressedStyle.inherit?.includes('background') ||
    !pressedStyle.inherit?.includes('border'))
    throw new Error(`The edit was not saved in the set: ${JSON.stringify(pressedStyle)}`);
// Applying the set left the window saving each edit: another settings
// object, as the desktop has, reads it.
const stored = new Gio.Settings({settings_schema: settings.mainSettings.settings_schema,
    path: settings.mainSettings.path});
if (settings.mainSettings.has_unapplied ||
    !parseLibrary(stored.get_string('style-library')).builtinSets.darkAcrylic)
    throw new Error('The edit waits unsaved in the window since the set was applied');

// Back at the default look, the state stops styling its places.
find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
    widget.title === 'Restore original').emit('activated');
await wait(100);
if (assigned().folderItemRestRunning || library().builtinSets.darkAcrylic)
    throw new Error('Restore original did not give the state its shipped look back');
if (find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
    widget.title === 'Restore original').is_visible())
    throw new Error('Restore original is offered with nothing to restore');

// A set that is not in use shows on the desktop while its pages are open.
const {setAssignments} = await import('../src/shared/styles.js');
const darkInUse = JSON.stringify(setAssignments('builtin:darkAcrylic', librarySet(library(), 'builtin:darkAcrylic')));
const lightInUse = JSON.stringify(setAssignments('builtin:lightAcrylic', librarySet(library(), 'builtin:lightAcrylic')));
const shows = expected => JSON.stringify(assigned()) === expected;
// Back from the group page and the set page to the list of sets.
navigation.pop();
navigation.pop();
await wait(100);
activate('Light Acrylic');
await wait(100);
if (!shows(lightInUse) || JSON.parse(settings.get_string('style-preview')).ref !== 'builtin:lightAcrylic')
    throw new Error('Opening a set that is not in use did not preview it');
const apply = () => find(navigation.visible_page, widget => widget instanceof Gtk.Button && widget.label === 'Apply');
if (!apply().sensitive)
    throw new Error('Apply is off for a set that is not in use');
navigation.pop();
await wait(100);
if (!shows(darkInUse) || settings.get_string('style-preview'))
    throw new Error('Leaving a previewed set did not bring back the set in use');

// Apply makes the set the one in use, without a preview to undo.
activate('Light Acrylic');
await wait(100);
apply().emit('clicked');
await wait(100);
if (!shows(lightInUse) || settings.get_string('style-preview') || apply().sensitive)
    throw new Error('Apply did not make the set the one in use');
navigation.pop();
await wait(100);
if (!shows(lightInUse))
    throw new Error('Leaving the set in use changed the desktop');

// Closing the window ends a preview.
activate('Dark Acrylic');
await wait(100);
if (!shows(darkInUse))
    throw new Error('Dark Acrylic was not previewed');

// The options of a part are fields of its style, and preview live.
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
    .active_name = 'indicators';
await wait(100);
find(section('Shape and position'), widget => widget instanceof Adw.ComboRow && widget.title === 'Style').selected = 3;
await wait(400);
const indicators = library().builtinSets.darkAcrylic?.styles['appButtons-indicators-running'];
if (indicators?.options['running-indicator-style'] !== 'dashes' ||
    settings.get_string('running-indicator-style') !== 'dashes')
    throw new Error(`The indicator style option did not reach the desktop: ${JSON.stringify(indicators)}`);
// Several groups of options each fold under a switch that keeps the
// style's own values; off, they are as without a style.
const shape = section('Shape and position');
const fold = title => find(shape, widget => widget instanceof Adw.ExpanderRow && widget.title === title &&
    widget._enableSwitch);
const ownShape = fold('Shape and position');
const ownLength = fold('Length and space');
if (!ownShape?.enable_expansion || !ownLength)
    throw new Error('The groups of the indicator options do not fold under switches, or an edited one is off');
const indicatorOptions = () => library().builtinSets.darkAcrylic?.styles['appButtons-indicators-running']?.options ?? {};
const lengthOwned = ownLength.enable_expansion;
ownLength.enable_expansion = !lengthOwned;
await wait(400);
const toggled = 'running-indicator-full-length' in indicatorOptions();
ownLength.enable_expansion = lengthOwned;
await wait(400);
if (toggled === lengthOwned || ('running-indicator-full-length' in indicatorOptions()) !== lengthOwned)
    throw new Error(`The length switch did not keep and drop the indicator's own values: ${JSON.stringify(indicatorOptions())}`);
// Fix list F10: switched off, a group parks its values like a colour;
// switched on again, it has the values it had, not those drawn without it.
{
    const runningStyle = () => library().builtinSets.darkAcrylic?.styles['appButtons-indicators-running'] ?? {};
    ownShape.enable_expansion = true;
    await wait(100);
    find(ownShape, widget => widget instanceof Adw.ComboRow && widget.title === 'Style').selected = 4;
    find(ownShape, widget => widget.title === 'Size' && 'get_adjustment' in widget).set_value(7);
    await wait(400);
    const before = ['running-indicator-style', 'running-indicator-size'].map(key => indicatorOptions()[key]);
    ownShape.enable_expansion = false;
    await wait(400);
    const off = runningStyle();
    ownShape.enable_expansion = true;
    await wait(400);
    const after = ['running-indicator-style', 'running-indicator-size'].map(key => indicatorOptions()[key]);
    if (JSON.stringify(before) !== '["segmented",7]' || 'running-indicator-style' in off.options ||
        off.parkedOptions?.['running-indicator-size'] !== 7 || JSON.stringify(after) !== JSON.stringify(before) ||
        runningStyle().parkedOptions?.['running-indicator-size'] !== undefined)
        throw new Error(`Shape and position switched off and on went ${before} to ${after}: ${JSON.stringify(off)}`);
}
navigation.pop();
await wait(100);
// Fix list F8: in a set without a folder icon style, changing only an
// option of the folder icons keeps the stock tile: the new style starts with
// the tile's Background and Border on, and draws the keys of no style.
{
    const {putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const {libraryEffectiveStyle} = await import('../src/shared/styleInheritance.js');
    const {drawnPlaceStyle, stylePlace, styleFieldValue} = await import('../src/shared/stylePlaces.js');
    const {STYLE_KEY_DEFAULTS} = await import('../src/shared/styleKeyDefaults.js');
    const darkSet = librarySet(library(), 'builtin:darkAcrylic');
    const styles = Object.fromEntries(Object.entries(darkSet.styles)
        .filter(([id]) => id !== 'appButtons-folderIcons-normal'));
    settings.set_string('style-library', serializeLibrary(putSet(library(), 'builtin:darkAcrylic', {...darkSet, styles})));
    await wait(100);
    activate('Taskbar app, folder and Start menu buttons');
    await wait(100);
    find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
        .active_name = 'folderIcons';
    await wait(100);
    const arrangement = find(section('Arrangement'), widget => widget instanceof Adw.ComboRow &&
        widget.title === 'Arrangement');
    arrangement.selected = arrangement.selected === 0 ? 1 : 0;
    await wait(800);
    const ref = 'builtin:darkAcrylic/appButtons-folderIcons-normal';
    const stored = library().builtinSets.darkAcrylic?.styles['appButtons-folderIcons-normal'];
    const place = stylePlace('folderIcon');
    const drawn = drawnPlaceStyle(place.id, libraryEffectiveStyle(library(), ref));
    const tileKeys = place.entries.map(([key]) => key).filter(key => /background|border/.test(key));
    const defaults = new Map(STYLE_KEY_DEFAULTS);
    const differ = tileKeys.filter(key => {
        const field = place.entries.find(([entry]) => entry === key)[1];
        return JSON.stringify(styleFieldValue(drawn, field, 'default')) !== JSON.stringify(defaults.get(key)?.[1]);
    });
    if (stored?.background?.source !== 'custom' || stored?.border?.source !== 'custom' || differ.length)
        throw new Error(`An options-only folder icon style draws ${differ} unlike the stock tile: ${JSON.stringify(stored)}`);
    navigation.pop();
    await wait(100);
}
// The bar has margins while it floats; the app buttons have padding.
for (const [key, value] of [['taskbar-dynamic', false], ['windows-xp-theme-enabled', false],
    ['taskbar-floating', false], ['dock-mode', false]])
    settings.set_boolean(key, value);
activate('Taskbar');
await wait(100);
const marginsRow = () => find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Margins' && !widget._enableSwitch);
if (marginsRow())
    throw new Error('The bar offers margins while it does not float');
settings.set_boolean('taskbar-floating', true);
await wait(100);
if (!marginsRow())
    throw new Error('The floating bar offers no margins');
// The theme heads the look, and the blur is an effect.
const lookList = find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup && widget.title === 'Look');
const firstLookRow = find(lookList, widget => widget instanceof Adw.PreferencesRow);
if (!(firstLookRow instanceof Adw.ComboRow) || firstLookRow.title !== 'Theme')
    throw new Error(`The look starts with ${firstLookRow?.title}, not the theme`);
if (find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Colours') ||
    !find(section('Effects'), widget => widget instanceof Adw.ExpanderRow && widget.title === 'Blur'))
    throw new Error('The blur is not among the effects');
// A spacing at its leftmost position keeps that of the theme.
const groupSpacing = find(section('Spacing'), widget => widget.title === 'Between groups' && 'get_adjustment' in widget);
groupSpacing.set_value(12);
await wait(400);
groupSpacing.set_value(groupSpacing.get_adjustment().get_lower());
await wait(400);
if (library().builtinSets.darkAcrylic?.styles['taskbar-bar-normal']?.options['panel-group-spacing'] !== -1)
    throw new Error('The leftmost spacing is not the spacing of the theme');
// A shadow falls at an angle.
const effects = section('Effects');
find(effects, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Shadow').enable_expansion = true;
const angle = find(effects, widget => widget.title === 'Angle' && 'get_adjustment' in widget);
angle.set_value(90);
await wait(400);
if (library().builtinSets.darkAcrylic?.styles['taskbar-bar-normal']?.shadow?.angle !== 90)
    throw new Error('The shadow angle was not saved');
// Every changed value offers its own revert, also rows inside another row:
// the angle of a shadow the shipped style lacks, one side of the margins
// and the thickness of the bar.
const revertOf = row => find(row, widget => widget instanceof Gtk.Button &&
    widget.tooltip_text === 'Restore Default');
const barStyle = () => library().builtinSets.darkAcrylic?.styles['taskbar-bar-normal'];
const marginBefore = JSON.stringify(barStyle()?.margin ?? null);
const margins = section('Margins');
find(margins, widget => widget instanceof Adw.SwitchRow && widget.title === 'Same on every side').active = false;
const top = find(margins, widget => widget.title === 'Top' && 'get_adjustment' in widget);
top.set_value(top.get_value() + 3);
// An option page of one option shows that option in place of a section.
const barThickness = find(section('Thickness'), widget => widget.title === 'Thickness' && 'get_adjustment' in widget);
barThickness.set_value(barThickness.get_value() + 4);
await wait(400);
for (const row of [angle, top, barThickness]) {
    if (!revertOf(row)?.is_visible())
        throw new Error(`${row.title} was changed but offers no revert`);
}
for (const row of [top, angle, barThickness])
    revertOf(row).emit('clicked');
await wait(400);
const reverted = barStyle();
if (JSON.stringify(reverted?.margin ?? null) !== marginBefore || reverted?.shadow?.angle === 90 ||
    [top, angle, barThickness].some(row => revertOf(row).is_visible()))
    throw new Error(`A row revert did not put its value back: ${JSON.stringify(reverted)}`);
// The color of a shadow is Custom or Accent; Accent keeps the custom color,
// which is hidden meanwhile, and Custom holds no source, as a style saved
// before there was one.
const effectColor = find(find(section('Effects'), widget => widget instanceof Adw.ExpanderRow &&
    widget.title === 'Shadow'), widget => widget instanceof Adw.ComboRow && widget.title === 'Color');
const effectSources = Array.from({length: effectColor?.model.get_n_items() ?? 0},
    (_, index) => effectColor.model.get_string(index));
const effectButton = effectColor && find(effectColor, widget => widget instanceof Gtk.ColorDialogButton);
const customShadow = JSON.stringify(barStyle()?.shadow);
if (JSON.stringify(effectSources) !== JSON.stringify(['Custom', 'Accent']) || effectColor.selected !== 0 ||
    !effectButton.visible || 'source' in barStyle().shadow)
    throw new Error(`The shadow color offers ${effectSources} for ${customShadow}`);
effectColor.selected = 1;
await wait(400);
if (JSON.stringify(barStyle().shadow) !== JSON.stringify({...JSON.parse(customShadow), source: 'accent'}) ||
    effectButton.visible || !revertOf(effectColor).is_visible())
    throw new Error(`The accent color of the shadow was not saved: ${JSON.stringify(barStyle().shadow)}`);
revertOf(effectColor).emit('clicked');
await wait(400);
if (JSON.stringify(barStyle().shadow) !== customShadow || effectColor.selected !== 0 || !effectButton.visible ||
    revertOf(effectColor).is_visible())
    throw new Error(`The revert of the shadow color left ${JSON.stringify(barStyle().shadow)}`);
settings.set_boolean('taskbar-floating', false);
await wait(100);
// The bar has no application icon to take a color from, and the theme
// colour is the switch of the border.
const borderColors = find(navigation.visible_page, widget => widget instanceof Adw.ComboRow &&
    widget.title === 'Border Color').model;
const borderChoices = Array.from({length: borderColors.get_n_items()}, (_, index) => borderColors.get_string(index));
if (JSON.stringify(borderChoices) !== JSON.stringify(['Custom', 'Accent']))
    throw new Error(`The bar offers the border colours ${borderChoices}`);
// The dock is a group of its own, shown in the dock mode: its preview
// draws the dock and its options keep the dock's values in its own style.
const barPreview = () => find(navigation.visible_page, widget => widget._groupPreview)._groupPreview;
const barWidth = () => barPreview().elements(600, 200).find(element => element.kind === 'bar').rect.width;
const taskbarWidth = barWidth();
navigation.pop();
await wait(100);
settings.set_boolean('dock-panel-mode', false);
settings.set_boolean('dock-mode', true);
await wait(100);
activate('Dock');
await wait(100);
if (barWidth() >= taskbarWidth)
    throw new Error('The preview did not draw the dock');
// A dock that does not span the screen has no thickness to set.
if (find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Thickness')?.visible)
    throw new Error('The dock shows a thickness');
find(navigation.visible_page, widget => widget instanceof Adw.ComboRow && widget.title === 'Theme').selected = 1;
await wait(400);
const barOptions = library().builtinSets.darkAcrylic?.styles['dock-bar-normal']?.options;
const taskbarBarOptions = library().builtinSets.darkAcrylic?.styles['taskbar-bar-normal']?.options ?? {};
if (barOptions?.['dock-panel-theme'] !== 'light' || barOptions?.['dock-panel-theme-follow-system'] !== false ||
    'panel-theme' in barOptions || 'dock-panel-theme' in taskbarBarOptions ||
    settings.get_string('dock-panel-theme') !== 'light')
    throw new Error(`The dock theme was not kept apart: ${JSON.stringify(barOptions)}`);
// Window touching has no switch: its options lead the state and its look
// is always open to edit.
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal')
    .active_name = 'touched';
await wait(100);
const look = find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup && widget.title === 'Look');
if (find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Dynamic Transparency') ||
    !look?.sensitive || !find(navigation.visible_page, widget => widget instanceof Adw.ComboRow &&
        widget.title === 'Windows That Touch It'))
    throw new Error('Window touching still has its switch or a closed look');
// Window touching has a Surface effect row of its own. Left alone it shows
// the effect of Normal, inherited; an effect chosen there is its own, and
// Reset to inherited takes Normal's again.
async function checkTouchedEffect(bar) {
    const barState = name => {
        find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
            Boolean(widget.get_toggle_by_name('touched'))).active_name = name;
    };
    const effectRow = () => find(navigation.visible_page, widget => widget._surfaceEffect);
    const choose = (row, id) => {
        row._surfaceEffect.dropDown.selected = row._surfaceEffect.choices.findIndex(([choice]) => choice === id);
    };
    const shown = row => row._surfaceEffect.choices[row._surfaceEffect.dropDown.selected]?.[0];
    const stored = () => library().builtinSets.darkAcrylic?.styles[`${bar}-bar-touched`];
    const keyEffect = place => JSON.parse(settings.get_string(`${bar}${place}-surface-effect`) || 'null')?.id ?? null;
    barState('normal');
    await wait(150);
    choose(effectRow(), 'aurora');
    await wait(400);
    barState('touched');
    await wait(150);
    let row = effectRow();
    if (!row || !row._styleInherit?.inherited() || shown(row) !== 'aurora')
        throw new Error(`${bar} Window touching shows no inherited Normal effect: ${row && shown(row)}`);
    choose(row, 'iridescent');
    await wait(400);
    if (row._styleInherit.inherited() || stored()?.highlightEffect?.id !== 'iridescent' ||
        stored().inherit?.includes('highlightEffect') || keyEffect('-touched') !== 'iridescent' || keyEffect('') !== 'aurora')
        throw new Error(`${bar} Window touching did not keep its own effect: ${JSON.stringify(stored())}`);
    row._styleInherit.reset();
    await wait(400);
    row = effectRow();
    if (!row._styleInherit.inherited() || shown(row) !== 'aurora' || keyEffect('-touched') !== 'aurora')
        throw new Error(`${bar} Reset to inherited left ${shown(row)}`);
    barState('normal');
    await wait(150);
    choose(effectRow(), NO_HIGHLIGHT_EFFECT);
    await wait(400);
}
await checkTouchedEffect('dock');
navigation.pop();
await wait(100);
settings.set_boolean('dock-mode', false);
await wait(100);
activate('Taskbar');
await wait(100);
await checkTouchedEffect('taskbar');
navigation.pop();
await wait(100);
// The popups of Dark Acrylic show the Acrylic they draw in place of a blur
// (user report 2026-12-24: the tray popup of Light Acrylic said None and
// blurred; both sets come from builtinSetUpgrade.js:withAcrylicSurfaces).
for (const title of ['Overflow and tray popups', 'Window previews', 'Alt-Tab', 'Tooltips']) {
    activate(title);
    await wait(100);
    const row = find(navigation.visible_page, widget => widget._surfaceEffect);
    const shown = row?._surfaceEffect.choices[row._surfaceEffect.dropDown.selected]?.[0];
    const blur = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Blur');
    if (shown !== 'acrylic' || !blur || blur.enable_expansion)
        throw new Error(`The ${title} popup of Dark Acrylic shows the surface effect ${shown} and blur ${blur?.enable_expansion}`);
    navigation.pop();
    await wait(100);
}

// A spacing row saves both axes and updates the routed settings.
activate('Folder popups');
await wait(100);
// The folder popups show only their own options; the tray menu has a
// group of its own.
const optionCard = title => find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
    widget.title === title && !widget._enableSwitch);
if (optionCard('Tray menu') || find(navigation.visible_page,
    widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'popups')?.get_toggle_by_name?.('trayItems'))
    throw new Error('The folder popups show the tray menu');
const spacing = find(section('Folder popup'),
    widget => widget instanceof Adw.ExpanderRow && widget.title === 'Spacing');
if (spacing._enableSwitch)
    throw new Error('The grid spacing has a switch');
spacing.expanded = true;
await wait(100);
const verticalSpacing = find(spacing, widget => widget.title === 'Vertical' && 'set_value' in widget);
verticalSpacing.set_value(19);
await wait(400);
const folderOptions = library().builtinSets.darkAcrylic?.styles['appPopups-popups-normal']?.options;
if (!Number.isInteger(folderOptions?.['app-folder-popup-spacing']) ||
    settings.get_int('app-folder-popup-spacing') !== folderOptions['app-folder-popup-spacing'] ||
    folderOptions['app-folder-popup-spacing-vertical'] !== 19 ||
    settings.get_int('app-folder-popup-spacing-vertical') !== 19)
    throw new Error(`The grid spacing was not saved and routed: ${JSON.stringify(folderOptions)}`);
// Icon shadow and Text shadow offer a Weight slider alongside Spread.
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'popups')
    .active_name = 'items';
await wait(100);
const itemEffects = section('Effects');
const iconShadowRow = find(itemEffects, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Icon shadow');
iconShadowRow.enable_expansion = true;
iconShadowRow.expanded = true;
const iconShadowWeight = find(iconShadowRow, widget => widget.title === 'Weight' && 'get_adjustment' in widget);
if (!iconShadowWeight)
    throw new Error('Icon shadow offers no Weight slider');
iconShadowWeight.set_value(5);
const itemText = section('Text');
const textShadowRow = find(itemText, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Text shadow');
textShadowRow.enable_expansion = true;
textShadowRow.expanded = true;
const textShadowWeight = find(textShadowRow, widget => widget.title === 'Weight' && 'get_adjustment' in widget);
if (!textShadowWeight)
    throw new Error('Text shadow offers no Weight slider');
textShadowWeight.set_value(4);
await wait(400);
const itemStyle = library().builtinSets.darkAcrylic?.styles['appPopups-items-normal'];
if (itemStyle?.iconShadow?.size !== 5 || itemStyle?.textShadow?.size !== 4)
    throw new Error(`Icon and text shadow sizes were not saved: ${JSON.stringify(itemStyle)}`);
// The folder title is one line as tall as its text: it aligns only
// horizontally. So do the item names in the default grid layout; the list
// layout gives them room up and down (checked with the other layout rows).
const alignRows = () => ['Horizontal alignment', 'Vertical alignment'].filter(title =>
    find(section('Text'), widget => widget instanceof Adw.ComboRow && widget.title === title));
if (JSON.stringify(alignRows()) !== JSON.stringify(['Horizontal alignment']))
    throw new Error(`Folder popup items in the grid layout show the text alignment rows ${alignRows()}`);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'items')
    .active_name = 'titles';
await wait(100);
if (JSON.stringify(alignRows()) !== JSON.stringify(['Horizontal alignment']))
    throw new Error(`Folder popup titles show the text alignment rows ${alignRows()}`);
navigation.pop();
await wait(100);

// The overflow and tray popups show the tray menu options, not those of
// the folder popup. Dark Acrylic styles the tray items; without those
// styles the items show the padding the menu draws them with.
{
    const {putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const darkSet = librarySet(library(), 'builtin:darkAcrylic');
    const styles = Object.fromEntries(Object.entries(darkSet.styles)
        .filter(([id]) => !id.startsWith('trayPopups-trayItems-')));
    settings.set_string('style-library', serializeLibrary(putSet(library(), 'builtin:darkAcrylic', {...darkSet, styles})));
    await wait(100);
}
activate('Overflow and tray popups');
await wait(100);
if (!optionCard('Tray menu') || optionCard('Folder popup'))
    throw new Error('The overflow and tray popups show the wrong options');
// Unstyled tray items show the padding the menu draws them with.
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'popups')
    .active_name = 'trayItems';
await wait(100);
const trayPadding = find(section('Padding'), widget => widget.title === 'Padding' && 'get_adjustment' in widget);
if (trayPadding?.get_value() !== 2)
    throw new Error(`Tray items without a style show a padding of ${trayPadding?.get_value()}`);
navigation.pop();
await wait(100);

// Audit items N12, N13: the folder popup, its title and its items without a
// padding of their own show the one they are drawn with, and moving one side keeps the
// others as drawn.
activate('Folder popups');
await wait(100);
for (const [part, drawn] of [['popups', [10, 10, 10, 10]], ['titles', [5, 8, 4, 8]],
    ['items', [6, 6, 6, 6]]]) {
    find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
        ['popups', 'titles'].includes(widget.active_name)).active_name = part;
    await wait(100);
    const side = title => find(section('Padding'), widget => widget.title === title && 'get_adjustment' in widget);
    const shown = ['Top', 'Right', 'Bottom', 'Left'].map(title => side(title)?.get_value());
    if (JSON.stringify(shown) !== JSON.stringify(drawn))
        throw new Error(`The unstyled folder popup ${part} show a padding of ${shown}`);
    side('Right').set_value(3);
    await wait(800);
    const stored = librarySet(library(), 'builtin:darkAcrylic').styles[`appPopups-${part}-normal`]?.padding;
    const [top, , bottom, left] = drawn;
    if (JSON.stringify(stored) !== JSON.stringify({top, right: 3, bottom, left}))
        throw new Error(`Moving the right padding of the folder popup ${part} stored ${JSON.stringify(stored)}`);
}
navigation.pop();
await wait(100);

// Fix list F27: a tooltip without a style draws GNOME's dash label padding,
// 6 px above and below and 12 px at the ends, and its rows show that; moving
// one side keeps the others as drawn.
{
    const {putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const darkSet = librarySet(library(), 'builtin:darkAcrylic');
    const styles = Object.fromEntries(Object.entries(darkSet.styles)
        .filter(([id]) => !id.startsWith('tooltips-')));
    settings.set_string('style-library', serializeLibrary(putSet(library(), 'builtin:darkAcrylic', {...darkSet, styles})));
    await wait(100);
}
activate('Tooltips');
await wait(100);
{
    const padding = section('Padding');
    const side = title => find(padding, widget => widget.title === title && 'get_adjustment' in widget);
    const shown = ['Top', 'Right', 'Bottom', 'Left'].map(title => side(title)?.get_value());
    if (JSON.stringify(shown) !== '[6,12,6,12]')
        throw new Error(`An unstyled tooltip shows a padding of ${shown}`);
    side('Top').set_value(9);
    await wait(800);
    const stored = librarySet(library(), 'builtin:darkAcrylic').styles['tooltips-tooltips-normal']?.padding;
    if (JSON.stringify(stored) !== JSON.stringify({top: 9, right: 12, bottom: 6, left: 12}))
        throw new Error(`Moving the top padding of a tooltip stored ${JSON.stringify(stored)}`);
}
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
const setStyles = () => library().builtinSets.darkAcrylic?.styles ?? {};
activate('Taskbar');
await wait(100);
find(section('Thickness'), widget => widget instanceof Adw.SwitchRow &&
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
// The default GNOME panel never takes the size of its icons: the switch for
// it is not shown there, also when the mode changes while the page is open,
// and does not lock the thickness, which that panel draws (audit item M1).
{
    const follow = find(section('Thickness'), widget => widget instanceof Adw.SwitchRow &&
        widget.title === 'Match Thickness to Icon Size');
    follow.active = true;
    const state = () => [follow.visible, thickness.sensitive, thickness.subtitle].join();
    const taskbar = state();
    settings.set_boolean('default-gnome-panel', true);
    await wait(100);
    const gnomePanel = state();
    settings.set_boolean('default-gnome-panel', false);
    await wait(100);
    if (taskbar !== 'true,false,Set by Match Thickness to Icon Size' || gnomePanel !== 'false,true,' ||
        state() !== taskbar)
        throw new Error(`Thickness on the taskbar ${taskbar}, the GNOME panel ${gnomePanel}, back ${state()}`);
    follow.active = false;
    await wait(400);
}
// The Thickness section shows just where the thickness changes the bar: a
// dynamic taskbar always takes the size of its icons (audit item N32). The
// mode changes while the page is open, from a floating taskbar too, whose
// page is not built again for it.
{
    const {taskbarPanelHeight} = await import('../src/shared/panelSizing.js');
    const row = section('Thickness');
    const height = settings.get_int('panel-height');
    const wrong = [];
    for (const [floating, dynamic, defaultPanel] of [[false, false, false], [true, false, false], [true, true, false],
        [true, true, true], [true, false, false], [false, true, false], [false, false, false]]) {
        settings.set_boolean('taskbar-floating', floating);
        settings.set_boolean('taskbar-dynamic', dynamic);
        settings.set_boolean('default-gnome-panel', defaultPanel);
        await wait(100);
        const heights = [height + 20, height + 60].map(value => taskbarPanelHeight({
            get_boolean: key => settings.get_boolean(key), get_string: key => settings.get_string(key),
            get_int: key => key === 'panel-height' ? value : settings.get_int(key)}, 32));
        const shown = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
            widget.title === 'Thickness')?.is_visible() ?? false;
        if (shown !== (heights[0] !== heights[1]))
            wrong.push(`floating ${floating}, dynamic ${dynamic}, GNOME panel ${defaultPanel}: ` +
                `the rows ${shown ? 'show' : 'are hidden'}, the bar is ${heights} px`);
    }
    if (wrong.length || !row)
        throw new Error(`Thickness: ${wrong.join('; ')}`);
}
// The Hover and Focus Effect of the bar is gone: the effect is a row of
// the look of the places that draw one (the bar among them).
const surfaceRow = () => find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
    widget._surfaceEffect);
if (find(navigation.visible_page, widget => widget.title === 'Hover and Focus Effect') || !surfaceRow())
    throw new Error('The bar still offers the Hover and Focus Effect, or offers no Surface effect');
navigation.pop();
await wait(100);
// Each state chooses its own effect: the row offers None and every
// registered effect, shows the options of the chosen one only (Glass: a
// refraction width of 4 to 96 px, 28 by default, and a chromatic
// aberration of 0 to 100 %, 50 by default), and saves the effect in the
// style of the state, which the desktop reads from the key of its places.
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal')
    .active_name = 'hover';
await wait(100);
{
    const row = surfaceRow();
    const {dropDown, optionRows} = row._surfaceEffect;
    const titles = Array.from({length: dropDown.model.get_n_items()}, (_unused, i) => dropDown.model.get_string(i));
    // Classic is retired: the effects are None and the registered ones, in
    // registry order.
    if (JSON.stringify(titles) !== JSON.stringify(HIGHLIGHT_EFFECT_CHOICES.map(([, title]) => title)) ||
        JSON.stringify(titles) !== JSON.stringify(['None', 'Glass', 'Frosted', 'Mica', 'Acrylic', 'Reveal light', 'Emboss', 'Aurora', 'Iridescent']))
        throw new Error(`The Surface effect offers ${JSON.stringify(titles)}`);
    const hoverStyle = () => library().builtinSets.darkAcrylic?.styles['appButtons-buttons-hover'];
    dropDown.selected = 0;
    await wait(400);
    if (optionRows().length || row.enable_expansion || row.subtitle !== 'Draws the style as it is' ||
        hoverStyle()?.highlightEffect || settings.get_string('icon-hover-idle-surface-effect'))
        throw new Error(`None left ${optionRows().length} option rows, the field ${JSON.stringify(hoverStyle()?.highlightEffect)}`);
    dropDown.selected = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'liquid-glass');
    await wait(400);
    const glassRow = title => optionRows().find(option => option.title === title)?.get_adjustment();
    const [refraction, chroma] = [glassRow('Refraction width'), glassRow('Chromatic aberration')];
    if (optionRows().length !== 2 || !row.enable_expansion ||
        row.subtitle !== 'Glass bends what is behind the highlight at its edge' ||
        refraction?.get_lower() !== 4 || refraction.get_upper() !== 96 || refraction.get_value() !== 28 ||
        chroma?.get_lower() !== 0 || chroma.get_upper() !== 100 || chroma.get_value() !== 50)
        throw new Error(`Glass shows ${optionRows().map(option => option.title)}`);
    refraction.set_value(40);
    await wait(400);
    const saved = JSON.stringify({id: 'liquid-glass', options: {refractionWidth: 40, chromaticAberration: 50}});
    if (JSON.stringify(hoverStyle()?.highlightEffect) !== saved ||
        settings.get_string('icon-hover-idle-surface-effect') !== saved ||
        settings.get_string('icon-rest-idle-surface-effect') === saved)
        throw new Error(`Glass on hover saved ${JSON.stringify(hoverStyle()?.highlightEffect)}, the desktop reads ${settings.get_string('icon-hover-idle-surface-effect')}`);
    // Another effect shows its own options only.
    const frosted = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'frosted');
    dropDown.selected = frosted;
    await wait(400);
    if (optionRows().some(option => ['Refraction width', 'Chromatic aberration'].includes(option.title)) ||
        hoverStyle()?.highlightEffect?.id !== 'frosted')
        throw new Error(`Frosted shows ${optionRows().map(option => option.title)}`);
    // Mica: a tint strength of 0 to 100 %, 50 by default, and a wallpaper
    // blur of 0 to 48 px, 24 by default.
    dropDown.selected = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'mica');
    await wait(400);
    const micaRow = title => optionRows().find(option => option.title === title)?.get_adjustment();
    const [micaTint, micaBlur] = [micaRow('Tint strength'), micaRow('Wallpaper blur')];
    if (row.subtitle !== 'Mica tints the highlight with the blurred desktop wallpaper' || optionRows().length !== 2 ||
        micaTint?.get_lower() !== 0 || micaTint.get_upper() !== 100 || micaTint.get_value() !== 50 ||
        micaBlur?.get_lower() !== 0 || micaBlur.get_upper() !== 48 || micaBlur.get_value() !== 24)
        throw new Error(`Mica shows ${optionRows().map(option => option.title)}`);
    // Reveal light: a light strength of 0 to 100 %, 50 by default, a light
    // size of 16 to 96 px, 56 by default, and a border glow of 0 to 100 %,
    // 60 by default.
    dropDown.selected = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'reveal');
    await wait(400);
    const revealRows = optionRows().map(option => [option.title, option.get_adjustment().get_lower(),
        option.get_adjustment().get_upper(), option.get_adjustment().get_value()]);
    if (JSON.stringify(revealRows) !== JSON.stringify([['Light strength', 0, 100, 50], ['Light size', 16, 96, 56],
        ['Border glow', 0, 100, 60]]) ||
        row.subtitle !== 'A light follows the pointer inside the highlight and along its edge' ||
        hoverStyle()?.highlightEffect?.id !== 'reveal')
        throw new Error(`Reveal light shows ${JSON.stringify(revealRows)} ${row.subtitle}`);
    // Aurora: speed 0 to 100 %, 30 by default, border width 1 to 8 px, 2 by
    // default, and glow 0 to 100 %, 50 by default.
    dropDown.selected = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'aurora');
    await wait(400);
    const auroraRows = optionRows().map(option => [option.title, option.get_adjustment().get_lower(),
        option.get_adjustment().get_upper(), option.get_adjustment().get_value()]);
    if (JSON.stringify(auroraRows) !== JSON.stringify([['Speed', 0, 100, 30], ['Border width', 1, 8, 2],
        ['Glow', 0, 100, 50]]) ||
        row.subtitle !== 'A rotating aurora gradient glows along the highlight border' ||
        hoverStyle()?.highlightEffect?.id !== 'aurora')
        throw new Error(`Aurora shows ${JSON.stringify(auroraRows)} ${row.subtitle}`);
    // Iridescent: a strength of 0 to 100 %, 40 by default, and a hue spread
    // of 25 to 300 %, 100 by default.
    dropDown.selected = HIGHLIGHT_EFFECT_CHOICES.findIndex(([id]) => id === 'iridescent');
    await wait(400);
    const iridescentRows = optionRows().map(option => [option.title, option.get_adjustment().get_lower(),
        option.get_adjustment().get_upper(), option.get_adjustment().get_value()]);
    if (JSON.stringify(iridescentRows) !== JSON.stringify([['Strength', 0, 100, 40], ['Hue spread', 25, 300, 100]]) ||
        row.subtitle !== 'A rainbow sheen like a soap bubble shifts its colours with the pointer' ||
        hoverStyle()?.highlightEffect?.id !== 'iridescent')
        throw new Error(`Iridescent shows ${JSON.stringify(iridescentRows)} ${row.subtitle}`);
    find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
        widget.title === 'Restore original').emit('activated');
    await wait(100);
}
navigation.pop();
await wait(100);
// The Start menu items draw no effect, so their look has no row.
activate('Start menu and Spotlight popups');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'popups')
    .active_name = 'buttons';
await wait(100);
if (surfaceRow())
    throw new Error('The Start menu items offer a Surface effect');
// Each Start menu button is as tall and as wide as its text, so Vertical
// alignment would move nothing; Horizontal moves the user button along the
// footer and says so (fix list F60). In every state.
{
    const buttonStates = find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
        widget.active_name === 'normal');
    for (const state of ['normal', 'hover', 'pressed']) {
        buttonStates.active_name = state;
        await wait(100);
        const text = section('Text');
        const rows = ['Horizontal alignment', 'Vertical alignment'].map(title =>
            find(text, widget => widget instanceof Adw.ComboRow && widget.title === title));
        if (!rows[0] || rows[1] || rows[0].subtitle !== 'Moves the user button along the footer')
            throw new Error(`Start menu buttons ${state} show the alignment rows ${rows.map(row => row?.subtitle ?? null)}`);
    }
    buttonStates.active_name = 'normal';
    await wait(100);
}
navigation.pop();
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
section('Icons');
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
section('Spacing');
await wait(100);
if (slider('Highlight Edge Gap')?.visible !== false)
    throw new Error('Highlight Edge Gap shows without the dynamic taskbar');
// The highlight of hovered apps is an option of the Hover state, that of
// the focused app one of the Focused app state.
const switchRow = title => find(navigation.visible_page, widget => widget instanceof Adw.SwitchRow &&
    widget.title === title && widget.is_visible());
const stateToggles = find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
    widget.active_name === 'normal');
if (switchRow('Highlight Hovered Apps') || switchRow('Highlight the Focused App'))
    throw new Error('The Normal state offers the hover or focus highlight');
stateToggles.active_name = 'hover';
await wait(100);
if (!switchRow('Highlight Hovered Apps') || switchRow('Highlight the Focused App'))
    throw new Error('The Hover state does not offer only the hover highlight');
stateToggles.active_name = 'active';
await wait(100);
if (switchRow('Highlight Hovered Apps') || !switchRow('Highlight the Focused App'))
    throw new Error('The Focused app state does not offer only the focus highlight');
const toggleLabels = toggles => Array.from({length: toggles.get_n_toggles()}, (_, index) => toggles.get_toggle(index).label);
if (!toggleLabels(stateToggles).includes('Focused app'))
    throw new Error(`The app button states are ${toggleLabels(stateToggles)}`);
navigation.pop();
await wait(100);

// The other buttons call their options Items.
activate('Taskbar other buttons');
await wait(100);
if (!find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup && widget.title === 'Items') ||
    find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup && widget.title === 'Options'))
    throw new Error('The other buttons do not call their options Items');
// The rows of settings that do nothing are hidden, live as the setting
// they depend on changes.
const comboTitled = title => find(navigation.visible_page, widget => widget instanceof Adw.ComboRow &&
    widget.title === title);
const comboShown = async (title, wanted, where, values) => {
    for (const [key, value] of Object.entries(values))
        settings[typeof value === 'boolean' ? 'set_boolean' : 'set_string'](key, value);
    await wait(100);
    if ((comboTitled(title)?.get_visible() ?? false) !== wanted)
        throw new Error(`${title} is ${wanted ? 'hidden' : 'shown'} with ${where}`);
};
// The lines of a clock of one line have nothing to align to.
for (const [wanted, where, values] of [
    [false, 'the GNOME clock', {'clock-style': 'gnome'}],
    [true, 'the Windows clock', {'clock-style': 'windows'}],
    [true, 'a custom clock of two lines', {'clock-style': 'custom', 'clock-custom-format': '%R\\n%x'}],
    [false, 'a custom clock of one line', {'clock-custom-format': '%R'}],
    [true, 'a vertical taskbar', {'panel-position': 'left'}],
    [false, 'a horizontal taskbar', {'panel-position': 'bottom'}],
    [true, 'the Windows clock of the GNOME panel', {'default-gnome-panel': true, 'dock-mode': true,
        'default-panel-clock-style': 'windows'}],
    [false, 'the GNOME clock of the GNOME panel', {'default-panel-clock-style': 'gnome'}],
])
    await comboShown('Clock text alignment', wanted, where, values);
for (const key of ['clock-style', 'clock-custom-format', 'panel-position', 'default-panel-clock-style', 'dock-mode'])
    settings.reset(key);
settings.set_boolean('default-gnome-panel', false);
navigation.pop();
await wait(100);

// Icons line up where the bar has room: not on a dynamic taskbar, which
// centers them, and on the Dock only while it spans the screen.
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
section('Icons');
for (const [wanted, where, values] of [
    [true, 'a taskbar', {}],
    [false, 'a dynamic taskbar', {'taskbar-dynamic': true}],
    [true, 'a taskbar again', {'taskbar-dynamic': false}],
    [false, 'a Dock', {'default-gnome-panel': true, 'dock-mode': true, 'dock-panel-mode': false,
        'default-panel-show-running-windows': false}],
    [true, 'a Dock that spans the screen', {'dock-panel-mode': true}],
    [true, 'a Dock under a GNOME panel with windows', {'dock-panel-mode': false,
        'default-panel-show-running-windows': true}],
]) {
    // The mode builds the page again.
    await comboShown('Icon Alignment', wanted, where, values);
}
for (const key of ['dock-mode', 'dock-panel-mode', 'default-panel-show-running-windows'])
    settings.reset(key);
settings.set_boolean('default-gnome-panel', false);
navigation.pop();
await wait(100);

// Icon Dominant is offered where an icon gives the colour: never on the
// Start menu buttons, and for the text of the other buttons only while the
// focused app shows. A style that holds it keeps showing it, unwritten,
// until another source is picked.
{
    const {newEditedStyle, normalizeStyle, putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const saved = settings.get_string('style-library');
    const ref = 'builtin:darkAcrylic';
    const store = change => {
        const styles = JSON.parse(JSON.stringify(librarySet(library(), ref).styles));
        for (const id of ['otherButtons-buttons-normal', 'startMenu-buttons-normal'])
            change(styles[id] = normalizeStyle(styles[id] ?? newEditedStyle(id)));
        settings.set_string('style-library', serializeLibrary(putSet(library(), ref,
            {...librarySet(library(), ref), styles})));
        return wait(100);
    };
    const paint = source => style => {
        style.background = {...style.background, source, gradient: {...style.background.gradient, enabled: true, source}};
        style.border = {...style.border, source};
        style.text = {...style.text, source};
        style.inherit = (style.inherit ?? []).filter(field => !['background', 'border', 'text'].includes(field));
    };
    const combos = () => {
        const found = [];
        const walk = widget => {
            // The Color rows of the shadows never offer Icon Dominant.
            if (widget instanceof Adw.ExpanderRow && ['Shadow', 'Glow', 'Icon shadow', 'Text shadow'].includes(widget.title))
                return;
            if (widget instanceof Adw.ComboRow && ['Background Color', 'Second Color', 'Border Color', 'Color']
                .includes(widget.title))
                found.push(widget);
            for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
                walk(child);
        };
        walk(navigation.visible_page);
        return found;
    };
    const labels = row => Array.from({length: row.model.get_n_items()}, (_, index) => row.model.get_string(index));
    const chosen = row => labels(row)[row.selected];
    const state = () => Object.fromEntries(combos().map(row => [row.title,
        `${labels(row).includes('Icon Dominant') ? 'offered' : 'not offered'}, ${chosen(row)}`]));
    const same = (what, wanted) => {
        const actual = state();
        if (JSON.stringify(Object.entries(actual).sort()) !== JSON.stringify(Object.entries(wanted).sort()))
            throw new Error(`${what}: ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`);
    };
    const all = value => ({'Background Color': value, 'Second Color': value, 'Border Color': value, 'Color': value});
    const styleOf = id => librarySet(library(), ref).styles[id];
    const openStart = async () => {
        activate('Start menu and Spotlight popups');
        await wait(100);
        selectPart('popups', 'buttons');
        await wait(100);
        section('Text');
        await wait(100);
    };
    await store(paint('accent'));
    settings.set_boolean('focused-app-visible', false);
    await openStart();
    same('Start menu buttons', all('not offered, Accent'));
    navigation.pop();
    await wait(100);
    activate('Taskbar other buttons');
    await wait(100);
    section('Text');
    await wait(100);
    const others = text => ({...all('offered, Accent'), 'Color': text});
    same('Other buttons without the focused app', others('not offered, Accent'));
    settings.set_boolean('focused-app-visible', true);
    await wait(100);
    same('Other buttons with the focused app', others('offered, Accent'));
    settings.set_boolean('focused-app-visible', false);
    await wait(100);
    same('Other buttons without it again', others('not offered, Accent'));
    navigation.pop();
    await wait(400);

    await store(paint('dominant'));
    const stored = settings.get_string('style-library');
    await openStart();
    same('Start menu buttons that hold Icon Dominant', all('offered, Icon Dominant'));
    await wait(400);
    navigation.pop();
    await wait(100);
    activate('Taskbar other buttons');
    await wait(100);
    section('Text');
    await wait(100);
    same('Other buttons that hold Icon Dominant', all('offered, Icon Dominant'));
    for (const visible of [true, false]) {
        settings.set_boolean('focused-app-visible', visible);
        await wait(300);
        same(`Other buttons that hold it, focused app ${visible}`, all('offered, Icon Dominant'));
    }
    if (settings.get_string('style-library') !== stored)
        throw new Error('Opening a page whose style holds Icon Dominant wrote the style');
    const text = combos().find(row => row.title === 'Color');
    text.selected = labels(text).indexOf('Accent');
    await wait(400);
    if (styleOf('otherButtons-buttons-normal').text.source !== 'accent' ||
        styleOf('otherButtons-buttons-normal').border.source !== 'dominant')
        throw new Error('Picking another source did not replace the stored one alone');
    navigation.pop();
    await wait(100);
    settings.reset('focused-app-visible');
    settings.set_string('style-library', saved);
    await wait(100);
}

// A row shows only where its element gives it room (styleGroupPage.js:
// GroupPage._shapeShown). The other buttons are as long as their labels
// along the taskbar, so their text aligns across it, and the Show desktop
// button pads along it, the Buttons across a horizontal one only; all follow the taskbar position while the editor
// is open. Tray items align their text vertically, tooltips horizontally,
// the Dock shows no text of its own size, the taskbar draws corners
// only while it floats or fits its contents, and folder popup items align
// their text vertically only in the list layout.
{
    const titled = title => find(navigation.visible_page, widget => widget instanceof Adw.PreferencesRow &&
        widget.title === title);
    const shows = (titles, wanted, where) => {
        const shown = titles.filter(title => titled(title));
        if (JSON.stringify(shown) !== JSON.stringify(wanted))
            throw new Error(`${where} shows ${JSON.stringify(shown)}, expected ${JSON.stringify(wanted)}`);
    };
    const align = ['Horizontal alignment', 'Vertical alignment'];
    const sides = ['Top', 'Right', 'Bottom', 'Left'];
    const toPart = (from, to) => {
        selectPart(from, to);
        return wait(100);
    };
    for (const [key, value] of [['taskbar-dynamic', false], ['taskbar-floating', false], ['dock-mode', false],
        ['default-gnome-panel', false], ['windows-xp-theme-enabled', false]])
        settings.set_boolean(key, value);
    settings.set_string('panel-position', 'bottom');
    await wait(100);
    activate('Taskbar other buttons');
    await wait(100);
    section('Text');
    shows(align, ['Vertical alignment'], 'Other buttons on a horizontal taskbar');
    settings.set_string('panel-position', 'left');
    await wait(100);
    section('Text');
    shows(align, ['Horizontal alignment'], 'Other buttons on a vertical taskbar');
    // Across a vertical taskbar a button is centred in the thickness of the
    // bar, so Left and Right could only move both sides (N26).
    section('Padding');
    shows(sides, ['Top', 'Bottom'], 'The Buttons padding on a vertical taskbar');
    settings.set_string('panel-position', 'bottom');
    await wait(100);
    section('Padding');
    shows(sides, sides, 'The Buttons padding on a horizontal taskbar');
    settings.set_string('panel-position', 'left');
    await wait(100);
    await toPart('buttons', 'showDesktop');
    section('Padding');
    shows(sides, ['Top', 'Bottom'], 'The Show desktop padding on a vertical taskbar');
    settings.set_string('panel-position', 'bottom');
    await wait(100);
    section('Padding');
    shows(sides, ['Right', 'Left'], 'The Show desktop padding on a horizontal taskbar');
    navigation.pop();
    await wait(100);
    activate('Overflow and tray popups');
    await wait(100);
    await toPart('popups', 'trayItems');
    section('Text');
    shows(align, ['Vertical alignment'], 'Tray items');
    navigation.pop();
    await wait(100);
    // The layout is an option of the edited set, chosen on the Popups part.
    activate('Folder popups');
    await wait(100);
    const layoutRow = () => find(navigation.visible_page, widget => widget instanceof Adw.ComboRow &&
        widget.title === 'Layout');
    const layoutBefore = layoutRow().selected;
    layoutRow().selected = 0;
    await wait(400);
    await toPart('popups', 'items');
    section('Text');
    shows(align, ['Horizontal alignment'], 'Folder popup items in the grid layout');
    await toPart('items', 'popups');
    layoutRow().selected = 1;
    await wait(400);
    await toPart('popups', 'items');
    section('Text');
    shows(align, align, 'Folder popup items in the list layout');
    await toPart('items', 'popups');
    layoutRow().selected = layoutBefore;
    await wait(400);
    navigation.pop();
    await wait(100);
    activate('Tooltips');
    await wait(100);
    section('Text');
    shows(align, ['Horizontal alignment'], 'Tooltips');
    navigation.pop();
    await wait(100);
    activate('Taskbar');
    await wait(100);
    section('Text');
    shows(['Font Size', 'Corner radius'], ['Font Size'], 'A taskbar that does not float');
    settings.set_boolean('taskbar-floating', true);
    await wait(100);
    shows(['Corner radius'], ['Corner radius'], 'A floating taskbar');
    settings.set_boolean('taskbar-floating', false);
    navigation.pop();
    await wait(100);
    settings.set_boolean('dock-mode', true);
    await wait(100);
    activate('Dock');
    await wait(100);
    section('Text');
    shows(['Font Family', 'Font Size'], ['Font Family'], 'The Dock');
    navigation.pop();
    await wait(100);
    for (const key of ['dock-mode', 'panel-position'])
        settings.reset(key);
    await wait(100);
}

// The spacing of tray icons shows only while they sit in the panel, not
// behind the tray overflow arrow, and the width of the focused app only
// while that button shows.
{
    const shownRow = title => find(navigation.visible_page, widget => widget instanceof Adw.PreferencesRow &&
        widget.title === title)?.get_visible() ?? false;
    const rows = ['Between tray icons', 'Focused app maximum width'];
    for (const [overflow, focused] of [[true, false], [false, true]]) {
        settings.set_boolean('tray-overflow-enabled', overflow);
        settings.set_boolean('focused-app-visible', focused);
        activate('Taskbar other buttons');
        await wait(100);
        const shown = rows.map(shownRow);
        if (JSON.stringify(shown) !== JSON.stringify([!overflow, focused]))
            throw new Error(`With tray overflow ${overflow} and the focused app ${focused} the rows ${rows} show ${shown}`);
        navigation.pop();
        await wait(100);
    }
    settings.reset('tray-overflow-enabled');
    settings.reset('focused-app-visible');
}

// The window previews and the Alt-Tab switcher are groups of their own:
// each preview draws its kind, and an edit reaches only that kind.
const toggleNames = toggles => Array.from({length: toggles.get_n_toggles()}, (_, index) => toggles.get_toggle(index).name);
const toggleGroupOf = name => find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
    widget.active_name === name);
const previewArea = () => find(navigation.visible_page, widget => widget._groupPreview);
const previewParts = () => [...new Set(previewArea()._groupPreview.elements(600, 170)
    .map(entry => entry.part).filter(Boolean))].sort().join();
// The text colour of a close button colours its icon: its Look rows say
// Icon in both states, and nothing says Text.
async function checkCloseButtonTitles(groupTitle) {
    toggleGroupOf('popups').active_name = 'closeButtons';
    await wait(100);
    for (const state of ['normal', 'hover']) {
        toggleGroupOf('normal').active_name = state;
        await wait(100);
        const section = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
            widget.title === 'Icon');
        if (section)
            section.expanded = true;
        await wait(100);
        const titled = title => find(navigation.visible_page, widget => widget.title === title);
        if (!section || !titled('Icon colour') || !titled('Icon transparency') ||
            titled('Text Color') || titled('Text Transparency') || titled('Text'))
            throw new Error(`${groupTitle} close buttons ${state} do not name the icon colour rows`);
        toggleGroupOf(state).active_name = 'normal';
        await wait(100);
    }
    toggleGroupOf('closeButtons').active_name = 'popups';
    await wait(100);
}
activate('Window previews');
await wait(100);
await checkCloseButtonTitles('Window previews');
if (toggleNames(toggleGroupOf('popups')).join() !== 'popups,titles,icons,miniatures,cards,closeButtons' ||
    // Dark Acrylic shows the icons of the applications.
    previewParts() !== 'cards,closeButtons,icons,miniatures,popups,titles')
    throw new Error(`The window previews show ${toggleNames(toggleGroupOf('popups'))}, preview ${previewParts()}`);
// The distance from the icon is off at the leftmost position.
const distance = slider('Custom preview distance');
distance.set_value(10);
await wait(400);
const previewOptions = () => setStyles()['windowPopups-popups-normal']?.options ?? {};
if (previewOptions()['window-preview-offset-enabled'] !== true || previewOptions()['window-preview-offset'] !== 10)
    throw new Error(`The preview distance wrote ${JSON.stringify(previewOptions())}`);
distance.set_value(distance.get_adjustment().get_lower());
await wait(400);
if (previewOptions()['window-preview-offset-enabled'] !== false || !slider('Spacing'))
    throw new Error(`The preview distance at Off wrote ${JSON.stringify(previewOptions())}`);
const preview = previewArea()._groupPreview;
const miniature = preview.elements(600, 170).find(entry => entry.part === 'miniatures');
preview.select(miniature.rect.x + miniature.rect.width / 2,
    miniature.rect.y + miniature.rect.height / 2, 600, 170);
await wait(100);
const miniatureRow = title => find(navigation.visible_page, widget => widget.title === title);
if (!toggleGroupOf('miniatures') || !miniatureRow('Maximum height') || !miniatureRow('Maximum width') ||
    miniatureRow('Margins') || !miniatureRow('Padding') || !miniatureRow('Shadow') ||
    !miniatureRow('Border') || !miniatureRow('Border Color') || !miniatureRow('Border Width') ||
    !miniatureRow('Border Transparency') ||
    miniatureRow('Text') || miniatureRow('Font'))
    throw new Error('The window miniature editor did not show the expected controls');
navigation.pop();
await wait(100);
activate('Alt-Tab');
await wait(100);
await checkCloseButtonTitles('Alt-Tab');
const altTabParts = toggleGroupOf('popups');
if (!altTabParts || toggleLabels(altTabParts).join() !== 'Popups,Titles,Icons,Window miniature,Window cards,Close buttons' ||
    // Dark Acrylic shows the close buttons.
    previewParts() !== 'cards,closeButtons,icons,miniatures,popups,titles')
    throw new Error(`Alt-Tab shows ${altTabParts && toggleNames(altTabParts)}, preview ${previewParts()}`);
// The grid uses the same placement of the size and spacing controls as
// Window previews while retaining its size keys and lower height limit.
const altTabRow = title => find(navigation.visible_page, widget => widget.title === title);
if (!altTabRow('Spacing') || altTabRow('Maximum height') ||
    find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Alt-Tab'))
    throw new Error('Alt-Tab Spacing is missing from Popups or still shows the size controls');
const hoverPopupStyle = JSON.stringify(setStyles()['windowPopups-popups-normal']);
const altTabPopupStyle = JSON.stringify(setStyles()['altTab-popups-normal']);
const popupColour = find(navigation.visible_page, widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color');
popupColour.selected = popupColour.selected === 1 ? 2 : 1;
await wait(400);
if (JSON.stringify(setStyles()['windowPopups-popups-normal']) !== hoverPopupStyle ||
    JSON.stringify(setStyles()['altTab-popups-normal']) === altTabPopupStyle ||
    assigned().gridAltTabPopup !== 'builtin:darkAcrylic/altTab-popups-normal' ||
    assigned().previewPopup !== 'builtin:darkAcrylic/windowPopups-popups-normal')
    throw new Error(`The Alt-Tab popup edit reached ${JSON.stringify(assigned())}`);
const popupArea = previewArea();
const altTabCard = popupArea._groupPreview.elements(popupArea.get_width(), popupArea.get_height())
    .find(entry => entry.part === 'cards' && entry.state === 'hover');
popupArea._groupPreview.select(altTabCard.rect.x + altTabCard.rect.width / 2, altTabCard.rect.y + altTabCard.rect.height - 4,
    popupArea.get_width(), popupArea.get_height());
await wait(100);
if (!toggleGroupOf('cards') || !toggleGroupOf('hover'))
    throw new Error('A click on an Alt-Tab card did not pick the card hover state');
altTabParts.active_name = 'miniatures';
await wait(100);
const heightSlider = find(navigation.visible_page, widget => widget.title === 'Maximum height' && 'get_adjustment' in widget);
if (heightSlider?.get_adjustment().get_lower() !== 60 || !altTabRow('Maximum width'))
    throw new Error(`The Alt-Tab miniature height starts at ${heightSlider?.get_adjustment().get_lower()}`);
// The margin of the cards is the gap between them, and says so.
altTabParts.active_name = 'cards';
await wait(100);
if (!altTabRow('Space between cards') || altTabRow('Margins'))
    throw new Error('The margin row of the Alt-Tab cards is not named Space between cards');
navigation.pop();
await wait(100);

// The taskbar and the dock are groups of their own; the set shows the one
// of the panel mode in use, and no page switches between the bars.
const groupRow = title => find(navigation.visible_page, widget => widget instanceof Adw.ActionRow &&
    !(widget instanceof Adw.ExpanderRow) && widget.title === title);
settings.set_boolean('dock-mode', false);
await wait(100);
if (!groupRow('Taskbar').visible || groupRow('Dock').visible)
    throw new Error('The taskbar mode does not show the Taskbar group alone');
settings.set_boolean('dock-mode', true);
await wait(100);
if (groupRow('Taskbar').visible || !groupRow('Dock').visible)
    throw new Error('The dock mode does not show the Dock group alone');
activate('Dock');
await wait(100);
if (toggleGroupOf('taskbar') || toggleGroupOf('dock'))
    throw new Error('The Dock group still switches between the bars');
const dockSpacing = find(section('Spacing'), widget => widget.title === 'Between groups' && 'get_adjustment' in widget);
dockSpacing.set_value(14);
await wait(400);
if (setStyles()['dock-bar-normal']?.options['dock-panel-group-spacing'] !== 14 ||
    'dock-panel-group-spacing' in (setStyles()['taskbar-bar-normal']?.options ?? {}))
    throw new Error(`The dock spacing went to ${JSON.stringify(setStyles()['dock-bar-normal']?.options)}`);
dockSpacing.set_value(dockSpacing.get_adjustment().get_lower());
await wait(400);
navigation.pop();
await wait(100);
settings.set_boolean('dock-mode', false);
await wait(100);

// Each group page opens with a preview of the group. A click on an element
// picks its part and state below, and every scene paints with the set and
// with a loud style on every state.
const {default: Cairo} = await import('cairo');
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
    const targets = [picks.at(-1)];
    if (group.id === 'startMenu') {
        const footer = picks.find(element => element.part === 'footer');
        if (!footer)
            throw new Error('The Start menu preview has no pickable footer');
        if (footer !== targets[0])
            targets.push(footer);
    }
    for (const target of targets) {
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
    }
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
activate('Dark Acrylic');
await wait(100);
activate('Taskbar');
await wait(100);
const editing = navigation.visible_page;
// The bar draws its padding around its content (barPadding), set by the
// Padding row like every other part.
if (!find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Padding'))
    throw new Error('The Taskbar page has no Padding row');
find(navigation.visible_page, widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color').selected = 1;
await wait(400);
if (navigation.visible_page !== editing)
    throw new Error(`An edit closed the page: ${navigation.visible_page.title} shows`);

// Copy/paste: copy Background from Hover into Pressed, verify stored style.
navigation.pop();
await wait(100);
applySet(settings, 'builtin:darkAcrylic', librarySet(library(), 'builtin:darkAcrylic'));
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
const cpStateToggles = find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal');
cpStateToggles.active_name = 'hover';
await wait(100);
// Give Hover a background colour to copy.
const hoverBg = find(navigation.visible_page, widget => widget.title === 'Background' && widget._styleRowCopyPaste);
if (!hoverBg)
    throw new Error('Hover background has no copy/paste handle');
hoverBg.enable_expansion = true;
await wait(400);
hoverBg._styleRowCopyPaste.copy();
cpStateToggles.active_name = 'pressed';
await wait(100);
const pressedBg = find(navigation.visible_page, widget => widget.title === 'Background' && widget._styleRowCopyPaste);
if (!pressedBg)
    throw new Error('Pressed background has no copy/paste handle');
if (!pressedBg._styleRowCopyPaste.canPaste())
    throw new Error('Paste is not available on Pressed background after copying Hover background');
pressedBg._styleRowCopyPaste.paste();
await wait(400);
const pressedStyleCp = library().builtinSets.darkAcrylic?.styles['appButtons-buttons-pressed'];
if (!pressedStyleCp || pressedStyleCp.background.source !== 'custom')
    throw new Error(`Pasting Hover background into Pressed did not apply: ${JSON.stringify(pressedStyleCp?.background)}`);
// Copy/paste: copy corner radius from Hover into Pressed; a Background
// copy is not compatible with the radius field.
cpStateToggles.active_name = 'hover';
await wait(100);
const hoverRadius = find(navigation.visible_page, widget => widget._styleRowCopyPaste && widget.title === 'Corner radius');
if (!hoverRadius)
    throw new Error('Hover corner radius has no copy/paste handle');
hoverRadius._styleRowCopyPaste.copy();
cpStateToggles.active_name = 'pressed';
await wait(100);
const pressedRadius = find(navigation.visible_page, widget => widget._styleRowCopyPaste && widget.title === 'Corner radius');
if (!pressedRadius?._styleRowCopyPaste.canPaste())
    throw new Error('Paste is not available on Pressed corner radius after copying it from Hover');

// The copy/paste menu opens on a row's own body, never over a control in it:
// a long press on a slider must not open it.
const menuRows = [];
find(navigation.visible_page, widget => {
    if (widget._contextMenuAt)
        menuRows.push(widget);
    return false;
});
const controlTypes = [Gtk.Range, Gtk.SpinButton, Gtk.Entry, Gtk.Switch, Gtk.Button, Gtk.CheckButton, Gtk.DropDown];
const menuOverControls = [], menuControls = [];
for (const row of menuRows) {
    find(row, widget => {
        if (widget !== row && controlTypes.some(type => widget instanceof type)) {
            menuControls.push(widget);
            if (row._contextMenuAt(widget))
                menuOverControls.push(`${row.title}: ${widget.constructor.name}`);
        }
        return false;
    });
    const title = find(row, widget => widget instanceof Gtk.Label && widget.label === row.title);
    if (!title || !row._contextMenuAt(title))
        menuOverControls.push(`${row.title}: title refuses the menu`);
}
if (!menuRows.length || !menuControls.some(widget => widget instanceof Gtk.Range) || menuOverControls.length)
    throw new Error(`Row context menu over controls (${menuRows.length} rows, ${menuControls.length} controls):\n${menuOverControls.join('\n')}`);

// Per-field inheritance: a state that inherits names its parent state; a
// new Hover style takes every field from Running until a row is edited, and
// the edited row can take it back.
navigation.pop();
navigation.pop();
await wait(100);
const {addSet} = await import('../src/shared/styles.js');
const added = addSet(library(), {name: 'Inherit test', styles: {
    'appButtons-buttons-normal': {background: {source: 'custom', color: 'rgb(255,0,0)', transparency: 0}},
}});
settings.set_string('style-library', serializeLibrary(added.library));
await wait(100);
activate('Inherit test');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
const inheritNote = () => find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup &&
    widget.description?.startsWith('Inherits from'));
if (inheritNote())
    throw new Error('The Normal state shows an inheritance note');
const inheritStates = find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
    widget.active_name === 'normal');
inheritStates.active_name = 'hover';
await wait(100);
if (inheritNote()?.description !== 'Inherits from Running')
    throw new Error(`Hover shows the note ${inheritNote()?.description}`);
const lookRow = title => find(navigation.visible_page, widget => widget._styleInherit && widget.title === title);
const storedHover = () => librarySet(library(), added.ref).styles['appButtons-buttons-hover'];
if (!lookRow('Border')?._styleInherit.inherited() || !lookRow('Background')._styleInherit.inherited() ||
    !lookRow('Background').enable_expansion || storedHover())
    throw new Error('A new Hover style does not show the look it inherits');
lookRow('Border').enable_expansion = true;
await wait(400);
if (lookRow('Border')._styleInherit.inherited() || storedHover()?.inherit?.includes('border') ||
    !storedHover()?.inherit?.includes('background') || storedHover().border.source === 'theme')
    throw new Error(`Editing the Hover border did not make it its own: ${JSON.stringify(storedHover())}`);
// The inherit button draws the extension's own stemmed up arrow: Adwaita's
// go-up-symbolic is a chevron like the unfolding arrow beside it.
const inheritButton = find(navigation.visible_page, widget => widget instanceof Gtk.Button &&
    widget.tooltip_text === 'Reset to inherited' && widget.get_mapped());
if (inheritButton?.icon_name !== 'simple-taskbar-inherit-symbolic' ||
    !Gtk.IconTheme.get_for_display(inheritButton.get_display()).has_icon(inheritButton.icon_name))
    throw new Error(`Reset to inherited shows ${inheritButton?.icon_name}, not the bundled inherit arrow`);
lookRow('Border')._styleInherit.reset();
await wait(100);
if (!lookRow('Border')?._styleInherit.inherited() || storedHover())
    throw new Error(`Reset to inherited did not take the border back: ${JSON.stringify(storedHover())}`);
// Restore Default of a row a new style inherits puts the inherited value
// back, inherited.
lookRow('Border').enable_expansion = true;
await wait(400);
revertOf(lookRow('Border')).emit('clicked');
await wait(400);
if (!lookRow('Border')?._styleInherit.inherited() || storedHover())
    throw new Error(`Restore Default did not inherit the border again: ${JSON.stringify(storedHover())}`);
// A state whose chain has no style shows the theme hint until it has a
// style of its own; the first change turns it into the inheritance note at
// once (styleGroupPage.js:_hintText, N35: it kept the theme hint).
navigation.pop();
await wait(100);
activate('Folder popups');
await wait(100);
const folderParts = find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.get_toggle_by_name?.('items'));
folderParts.active_name = 'items';
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.get_toggle_by_name?.('attention')).active_name = 'attention';
await wait(100);
const stateHint = () => find(navigation.visible_page, widget => widget instanceof Adw.PreferencesGroup &&
    /^(Inherits from|Uses the theme)/.test(widget.description ?? ''))?.description;
if (!stateHint()?.startsWith('Uses the theme'))
    throw new Error(`Folder items › Attention without a style shows the hint ${stateHint()}`);
lookRow('Background').enable_expansion = true;
await wait(400);
if (!stateHint()?.startsWith('Inherits from'))
    throw new Error(`Folder items › Attention with Background on shows the hint ${stateHint()}`);
lookRow('Background').enable_expansion = false;
await wait(400);
// The icon size of the other buttons is a row of the Look of each state:
// Normal always has a size (16 px, GNOME's), the other states inherit it
// until edited. The Items options of before have no Icon size any more, and
// the Show desktop button, which has no icon, has no row.
navigation.pop();
await wait(100);
activate('Taskbar other buttons');
await wait(100);
const iconRow = () => find(navigation.visible_page, widget => widget._styleRowCopyPaste && widget.title === 'Icon size');
const storedOther = state => librarySet(library(), added.ref).styles[`otherButtons-buttons-${state}`];
const otherStates = () => find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
    widget.active_name && ['normal', 'hover', 'pressed', 'active'].includes(widget.active_name));
if (!iconRow() || iconRow()._styleInherit || iconRow().get_value() !== 16 ||
    partOptionPages('otherButtons', 'buttons').some(page => page.groups.some(group =>
        group.options.some(option => optionKeys(option).includes('other-button-icon-size')))))
    throw new Error(`The Normal icon size row is wrong: ${iconRow()?.get_value()}`);
iconRow().set_value(20);
await wait(400);
const iconSizes = [storedOther('normal')?.iconSize];
for (const state of ['hover', 'pressed', 'active']) {
    otherStates().active_name = state;
    await wait(100);
    iconSizes.push([state, iconRow()?._styleInherit?.inherited(), iconRow()?.get_value()].join(' '));
}
otherStates().active_name = 'hover';
await wait(100);
iconRow().set_value(28);
await wait(400);
iconSizes.push(storedOther('hover')?.iconSize, storedOther('hover')?.inherit?.includes('iconSize'),
    iconRow()._styleInherit.inherited());
iconRow()._styleInherit.reset();
await wait(100);
iconSizes.push(iconRow()._styleInherit.inherited(), storedOther('hover') ?? null, iconRow().get_value());
if (JSON.stringify(iconSizes) !== JSON.stringify([20, 'hover true 20', 'pressed true 20', 'active true 20',
    28, false, false, true, null, 20]))
    throw new Error(`The icon size rows of the states are wrong: ${JSON.stringify(iconSizes)}`);
selectPart('buttons', 'showDesktop');
await wait(100);
if (iconRow())
    throw new Error('The Show desktop button shows an Icon size row');
// In every group, part and state, the inherit and revert buttons sit right
// of the controls of their row: after one, a row shows only more of them
// and the unfolding arrow.
navigation.pop();
await wait(100);
const ROW_BUTTONS = ['Restore Default', 'Reset to inherited'];
const trailing = widget => (widget instanceof Gtk.Button && ROW_BUTTONS.includes(widget.tooltip_text)) ||
    (widget instanceof Gtk.Label && widget.label === 'Inherited') || widget instanceof Gtk.Image;
const misplaced = [];
// No row says "As without a style": a row left to its default shows no label.
const unstyledLabels = [];
const checkButtonOrder = where => {
    for (const button of all(navigation.visible_page, widget => widget instanceof Gtk.Button &&
        ROW_BUTTONS.includes(widget.tooltip_text))) {
        for (let node = button; node && !(node instanceof Adw.PreferencesRow); node = node.get_parent()) {
            for (let next = node.get_next_sibling(); next; next = next.get_next_sibling()) {
                if (!next.get_visible() || trailing(next))
                    continue;
                let row = button.get_parent();
                while (row && !(row instanceof Adw.PreferencesRow && row.title))
                    row = row.get_parent();
                misplaced.push(`${where} ${row?.title}: ${button.tooltip_text} before ${next.constructor.name}`);
            }
        }
    }
};
for (const group of STYLE_GROUPS.filter(entry => entry.parts.length)) {
    activate(group.title);
    await wait(10);
    for (const part of group.parts) {
        const partToggles = group.parts.length > 1 ? find(navigation.visible_page, widget =>
            widget instanceof Adw.ToggleGroup && toggleNames(widget).includes(part.id)) : null;
        if (partToggles) {
            partToggles.active_name = part.id;
            await wait(10);
        }
        const states = Object.keys(part.states);
        for (const state of states) {
            const stateToggles = states.length > 1 ? find(navigation.visible_page, widget =>
                widget instanceof Adw.ToggleGroup && toggleNames(widget).join() === states.join()) : null;
            if (stateToggles) {
                stateToggles.active_name = state;
                await wait(10);
            }
            checkButtonOrder(`${group.id}-${part.id}-${state}`);
            if (`${group.id}-${part.id}-${state}` === 'startMenu-headings-normal' &&
                find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
                    widget.title === 'Icon shadow'))
                throw new Error('Start menu headings showed an Icon shadow row');
            for (const row of all(navigation.visible_page, widget => widget instanceof Adw.PreferencesRow &&
                widget.subtitle === 'As without a style'))
                unstyledLabels.push(`${group.id}-${part.id}-${state} ${row.title}`);
        }
    }
    navigation.pop();
    await wait(10);
}
if (misplaced.length)
    throw new Error(`Row buttons left of a control:\n${[...new Set(misplaced)].join('\n')}`);
if (unstyledLabels.length)
    throw new Error(`Rows still say As without a style:\n${unstyledLabels.slice(0, 20).join('\n')}`);
navigation.pop();
await wait(100);
settings.set_string('style-library', serializeLibrary(deleteSet(library(), added.ref)));
await wait(100);
activate('Dark Acrylic');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
navigation.pop();
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
selectPart('buttons', 'progress');
await wait(100);
if (sample() !== 'progress')
    throw new Error('Editing Progress in a previewed set did not start a desktop sample');
window.close();
await wait(100);
if (sample())
    throw new Error('Closing preferences did not clear the desktop sample');
if (!shows(lightInUse) || settings.get_string('style-preview'))
    throw new Error('Closing the window did not end the preview');

// Change everywhere previews on entry, cancels on Back and leaves one
// undo after Apply, including across preferences processes.
{
    const open = async () => {
        const win = openPreferences();
        const nav = win._stylesNavigation;
        win._preferencesLayout.showPage(nav);
        await new Promise(resolve => win.add_tick_callback(() => {
            if (!nav.get_mapped())
                return true;
            resolve();
            return false;
        }));
        const go = title => find(nav.visible_page, widget => widget instanceof Adw.ActionRow &&
            widget.title === title).emit('activated');
        const click = label => find(nav.visible_page, widget => widget instanceof Gtk.Button &&
            widget.label === label).emit('clicked');
        return {win, nav, go, click};
    };
    const first = await open();
    const store = first.win._settings;
    const text = () => store.get_string('style-library');
    applySet(store, 'builtin:darkAcrylic', librarySet(parseLibrary(text()), 'builtin:darkAcrylic'));
    const before = text();
    first.go('Change everywhere');
    first.go('Turn off all shadows');
    if (text() === before || !JSON.parse(store.get_string('style-everywhere')).pending)
        throw new Error('Opening Shadows did not preview the change');
    first.nav.pop();
    if (text() !== before || store.get_string('style-everywhere'))
        throw new Error('Back did not restore the set');
    // What another writer changes meanwhile stays.
    first.go('Turn off all shadows');
    const {putSet, serializeLibrary} = await import('../src/shared/styles.js');
    const setRadius = value => {
        const library = parseLibrary(text());
        const set = librarySet(library, 'builtin:darkAcrylic');
        set.styles['taskbar-bar-normal'].radius = value;
        store.set_string('style-library', serializeLibrary(putSet(library, 'builtin:darkAcrylic', set)));
    };
    const {radius} = librarySet(parseLibrary(before), 'builtin:darkAcrylic').styles['taskbar-bar-normal'];
    setRadius(33);
    const row = find(first.nav.visible_page, widget => widget instanceof Adw.ActionRow && widget.title === 'Glows');
    const tried = store.get_string('style-everywhere');
    row.activatable_widget.active = true;
    await new Promise(resolve => first.win.add_tick_callback(() => {
        if (store.get_string('style-everywhere') === tried)
            return true;
        resolve();
        return false;
    }));
    first.nav.pop();
    if (librarySet(parseLibrary(text()), 'builtin:darkAcrylic').styles['taskbar-bar-normal'].radius !== 33)
        throw new Error('Leaving the page took back a change made elsewhere');
    setRadius(radius);
    if (text() !== before)
        throw new Error('Leaving the page left a change behind');
    first.go('Turn off all shadows');
    first.click('Apply');
    const applied = text();
    first.win.close();
    const next = await open();
    if (next.win._settings.get_string('style-library') !== applied || applied === before)
        throw new Error('Apply did not keep the change across windows');
    next.go('Change everywhere');
    next.click('Undo');
    if (next.win._settings.get_string('style-library') !== before || next.win._settings.get_string('style-everywhere'))
        throw new Error('The lasting Undo did not restore the set');
    // Another writer switches sets while an action is tried: it goes back
    // and its page closes.
    const {setInUse} = await import('../src/shared/styleSetState.js');
    const nextStore = next.win._settings;
    const inUse = () => setInUse(nextStore, parseLibrary(nextStore.get_string('style-library')))?.ref;
    const list = next.nav.visible_page;
    next.go('Turn off all shadows');
    applySet(nextStore, 'builtin:lightAcrylic', librarySet(parseLibrary(before), 'builtin:lightAcrylic'));
    if (next.nav.visible_page !== list || nextStore.get_string('style-library') !== before ||
        nextStore.get_string('style-everywhere') || inUse() !== 'builtin:lightAcrylic')
        throw new Error('A set switch from outside left the change being tried on the old set');
    // An action that takes the last style of the set does not count as one.
    const {newSet, newStyle} = await import('../src/shared/styles.js');
    const shadow = {color: 'rgb(0,0,0)', transparency: 0, size: 2, spread: 0, offset: 1, angle: 180};
    const one = addSet(parseLibrary(before), {...newSet('One'),
        styles: {'taskbar-bar-normal': {...newStyle(''), shadow}}});
    nextStore.set_string('style-library', serializeLibrary(one.library));
    applySet(nextStore, one.ref, librarySet(one.library, one.ref));
    const styled = nextStore.get_string('style-library');
    next.go('Turn off all shadows');
    if (next.nav.visible_page === list || Object.keys(nextStore.get_value('style-assignments').deepUnpack()).length)
        throw new Error('Taking the last style of the set closed the page or left its assignments');
    next.click('Apply');
    if (nextStore.get_string('style-library') === styled)
        throw new Error('Apply did not keep the set without styles');
    next.click('Undo');
    if (nextStore.get_string('style-library') !== styled || inUse() !== one.ref ||
        !Object.keys(nextStore.get_value('style-assignments').deepUnpack()).length)
        throw new Error('Undo did not bring back the last style of the set in use');
    next.win.close();
}

// Tray pins are personal even when the new mode has no saved profile.
{
    const {applyMode} = await import('../src/prefs/panelModeGroup.js');
    const {writeChanges} = await import('../src/shared/settingsUtils.js');
    const {createRoutedSettings} = await import('../src/shared/routedSettings.js');
    const profile = createRoutedSettings(settings.mainSettings, {settings_schema: {list_keys: () => []}});
    const key = 'tray-overflow-visible-icons';
    const pins = ['status:app1', 'status:app2', 'legacy:Mail'];
    profile.set_strv(key, pins);
    const sets = parseLibrary(profile.get_string('style-library'));
    applySet(profile, 'builtin:darkAcrylic', librarySet(sets, 'builtin:darkAcrylic'));
    if (profile.get_strv(key).join() !== pins.join())
        throw new Error('Applying a style set replaced personal tray pins');
    for (const mode of ['dock', 'taskbar']) {
        writeChanges(profile, target => applyMode(target, mode));
        if (profile.get_strv(key).join() !== pins.join())
            throw new Error(`The ${mode} mode replaced personal tray pins`);
    }
    profile.destroy();
}
