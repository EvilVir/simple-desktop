// SPDX-License-Identifier: GPL-2.0-or-later
import {createRoutedSettings} from '../src/shared/routedSettings.js';

const saved = new Map([['dock-position', 'left'], ['dock-mode', true]]);
const current = new Map([['dock-mode', false]]);
let writable = false;
const legacy = {
    settings_schema: {list_keys: () => [...saved.keys()]},
    get_user_value: key => saved.get(key),
    reset: key => saved.delete(key),
};
const settings = {
    get_child: () => settings,
    get_user_value: key => current.get(key) ?? null,
    set_value(key, value) {
        if (writable)
            current.set(key, value);
        return writable;
    },
};
createRoutedSettings(settings, legacy);
if (saved.get('dock-position') !== 'left')
    throw new Error('Rejected migration lost the saved position');
writable = true;
createRoutedSettings(settings, legacy);
if (current.get('dock-position') !== 'left' || current.get('dock-mode') !== false || saved.size)
    throw new Error('Retry must migrate missing values and preserve existing ones');
