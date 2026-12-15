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
