// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';

import {createRoutedSettings} from '../src/shared/routedSettings.js';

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
