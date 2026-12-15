// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {isSetInUse, normalizeSet, setAssignments} from '../src/shared/styles.js';

const schema = 'org.gnome.shell.extensions.simple-taskbar';
const main = new Gio.Settings({schema_id: schema});
const legacy = new Gio.Settings({schema_id: `${schema}.legacy`});
const dock = main.get_child('dock');
legacy.set_string('dock-position', 'left');
legacy.set_boolean('dock-mode', true);
dock.set_boolean('dock-mode', false);

const getChild = main.get_child.bind(main);
main.get_child = name => name === 'dock' ? dock : getChild(name);
dock.set_value = () => false;
createRoutedSettings(main, legacy).destroy();
if (legacy.get_string('dock-position') !== 'left')
    throw new Error('Rejected migration lost the saved position');

delete dock.set_value;
createRoutedSettings(main, legacy).destroy();
if (dock.get_string('dock-position') !== 'left' || dock.get_boolean('dock-mode') ||
    legacy.get_user_value('dock-position') || legacy.get_user_value('dock-mode'))
    throw new Error('Retry must migrate missing values and preserve existing ones');

// A set of free styles becomes a group set, and the elements that used it
// use its group styles.
const style = (color, transparency) => ({
    background: {source: 'custom', color, transparency},
    border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 80},
});
main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {
    name: 'Mine',
    styles: {bar: style('rgb(1,2,3)', 20), glow: style('rgb(9,9,9)', 50)},
    order: ['bar', 'glow'],
    elements: {taskbar: 'bar', highlightHover: 'glow', iconRestIdle: 'glow'},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    taskbar: 'user:mine/bar',
    highlightHover: 'user:mine/glow',
    iconRestIdle: 'user:mine/glow',
}));
createRoutedSettings(main, legacy).destroy();
const migrated = JSON.parse(main.get_string('style-library')).sets.mine;
const assignments = main.get_value('style-assignments').deepUnpack();
if (Object.keys(migrated.styles).sort().join() !==
    'appButtons-buttons-hover,appButtons-buttons-normal,taskbar-bar-normal' ||
    migrated.styles['taskbar-bar-normal'].background.color !== 'rgb(1,2,3)' ||
    assignments.dock !== 'user:mine/taskbar-bar-normal' ||
    assignments.iconHoverIdle !== 'user:mine/appButtons-buttons-hover' ||
    assignments.topPanelIconRestIdle !== 'user:mine/appButtons-buttons-normal' ||
    'iconRestRunning' in assignments)
    throw new Error(`Style groups migration gave ${JSON.stringify(migrated)} ${JSON.stringify(assignments)}`);

const before = main.get_string('style-library');
createRoutedSettings(main, legacy).destroy();
if (main.get_string('style-library') !== before)
    throw new Error('A migrated library must stay as it is');

// A set that styles nothing is never the set in use, even on a desktop
// with no styles, so editing a new set leaves the desktop alone.
if (isSetInUse('user:empty', normalizeSet({name: 'Empty'}), {}))
    throw new Error('A set that styles nothing must not count as in use');
if (!isSetInUse('user:mine', migrated, setAssignments('user:mine', normalizeSet(migrated))))
    throw new Error('A set whose styles the desktop uses must count as in use');

// The running indicators of a set override their stored colors in both
// themes and on the GNOME top panel, and leave them alone under the
// Windows XP and macOS Dock themes and without a style.
const indicatorSet = (source, color) => JSON.stringify({version: 2, sets: {ind: {
    name: 'Indicators',
    styles: {'appButtons-indicators-active': {background: {source, color, transparency: 0}}},
}}});
const indicatorKeys = () => {
    const routed = createRoutedSettings(main, legacy);
    const values = {
        custom: routed.get_boolean('custom-indicator-colors-enabled'),
        customLight: routed.get_boolean('custom-indicator-colors-enabled-light'),
        match: routed.get_boolean('match-icon-color'),
        focused: routed.get_string('focused-indicator-color'),
        focusedLight: routed.get_string('focused-indicator-color-light'),
        unfocused: routed.get_string('unfocused-indicator-color'),
        topPanel: routed.get_string('default-panel-window-focused-indicator-color'),
        variant: routed.get_value('focused-indicator-color').get_type_string(),
    };
    routed.destroy();
    return values;
};
main.set_string('style-library', indicatorSet('custom', 'rgb(10,20,30)'));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    indicatorFocused: 'user:ind/appButtons-indicators-active',
}));
let indicators = indicatorKeys();
if (!indicators.custom || !indicators.customLight || indicators.match ||
    indicators.focused !== 'rgba(10,20,30,1)' || indicators.focusedLight !== 'rgba(10,20,30,1)' ||
    indicators.unfocused !== 'rgba(10,20,30,1)' || indicators.topPanel !== 'rgba(10,20,30,1)' ||
    indicators.variant !== 's' || main.get_user_value('focused-indicator-color'))
    throw new Error(`A custom indicator style gave ${JSON.stringify(indicators)}`);

main.set_string('style-library', indicatorSet('dominant', 'rgb(10,20,30)'));
indicators = indicatorKeys();
if (indicators.custom || !indicators.match || indicators.focused !== '#60aef7')
    throw new Error(`An Icon Dominant indicator style gave ${JSON.stringify(indicators)}`);

for (const theme of ['windows-xp-theme-enabled', 'macos-dock-theme-enabled']) {
    main.set_boolean(theme, true);
    indicators = indicatorKeys();
    main.reset(theme);
    if (indicators.match !== main.get_boolean('match-icon-color') || indicators.custom)
        throw new Error(`${theme} must keep the stored indicator colors: ${JSON.stringify(indicators)}`);
}

main.set_value('style-assignments', new GLib.Variant('a{ss}', {}));
indicators = indicatorKeys();
if (indicators.custom || indicators.match !== main.get_boolean('match-icon-color') || indicators.focused !== '#60aef7')
    throw new Error(`Without a style the stored indicator colors must stay: ${JSON.stringify(indicators)}`);

// The badge part of Midnight Glass draws the badges, here and on the GNOME
// top panel, and a progress bar style replaces the indicator color.
main.set_string('style-library', JSON.stringify({version: 2, sets: {bar: {
    name: 'Bars',
    styles: {'appButtons-progress-normal': {background: {source: 'custom', color: 'rgb(1,2,3)', transparency: 50}}},
}}}));
main.set_value('style-assignments', new GLib.Variant('a{ss}', {
    notificationBadges: 'builtin:midnight/appButtons-badges-normal',
    progressBars: 'user:bar/appButtons-progress-normal',
}));
const overlay = createRoutedSettings(main, legacy);
const badge = {
    color: overlay.get_string('notification-badge-color'),
    gradient: overlay.get_boolean('default-panel-window-notification-badge-gradient-enabled'),
    gradientColor: overlay.get_string('notification-badge-gradient-color'),
    font: overlay.get_boolean('notification-badge-custom-font-enabled') && overlay.get_string('notification-badge-font'),
    fontSize: overlay.get_boolean('notification-badge-custom-font-size-enabled'),
    border: overlay.get_boolean('notification-badge-border-enabled'),
    text: overlay.get_string('notification-badge-text-color'),
    follow: overlay.get_boolean('progress-bar-follow-indicator-colors'),
    progress: overlay.get_string('progress-bar-color'),
};
overlay.destroy();
if (badge.color !== 'rgb(224,27,36)' || !badge.gradient || badge.gradientColor !== 'rgb(122,0,16)' ||
    badge.font !== 'Sans Bold' || badge.fontSize || badge.border || badge.text !== '#ffffff' ||
    badge.follow || badge.progress !== 'rgba(1,2,3,0.5)')
    throw new Error(`The badge and progress styles gave ${JSON.stringify(badge)}`);
