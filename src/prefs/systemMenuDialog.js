// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import * as Config from 'resource:///org/gnome/Shell/Extensions/js/misc/config.js';

import {
    normalizeQuickSettingsIndicatorOrder,
    normalizeQuickSettingsItemOrder,
    swapItemOrderNeighbour,
} from '../shared/panelItemOrder.js';
import {START_BUTTON_LOCATION_KEY} from '../shared/panelModeSettings.js';
import {
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {
    OTHER_EXTENSIONS_ITEM,
    QUICK_SETTINGS_INDICATORS,
    QUICK_SETTINGS_ITEMS,
    VOLUME_MIXER_ITEM,
    quickSettingsItemAvailable,
} from '../shared/quickSettingsItems.js';
import {startMenuAvailable} from '../shared/startButtonLocation.js';
import {connectItemMoveButtons} from './panelItemOrderRows.js';
import {addPopupStyleOverrideRows} from './popupAppearanceGroup.js';
import {
    createPanelOrderRow,
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);

const SHUTDOWN_REPLACED_KEYS = [
    'start-menu-power-options-enabled',
    'windows-start-menu-enabled',
    'default-gnome-panel',
    'dock-mode',
    START_BUTTON_LOCATION_KEY,
];

export function createSystemMenuOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('System Menu Options'),
        SystemMenuOptionsDialog
    );
}

function listVisibility(settings, key, id) {
    return {
        get: () => !settings.get_strv(key).includes(id),
        set: visible => {
            const hidden = settings.get_strv(key).filter(other => other !== id);
            if (!visible)
                hidden.push(id);
            settings.set_strv(key, hidden);
        },
        changedKeys: [key],
    };
}

function createListSwitchRow(settings, visibility, {title, subtitle = ''}, connectSettings) {
    const row = new Adw.SwitchRow({title, subtitle, active: visibility.get()});
    let syncing = false;
    row.connect('notify::active', () => {
        if (!syncing)
            visibility.set(row.active);
    });
    for (const key of visibility.changedKeys) {
        connectSettings(settings, `changed::${key}`, () => {
            syncing = true;
            row.active = visibility.get();
            syncing = false;
        });
    }
    return row;
}

// Rows of one order key, split into groups. Unlike the Taskbar Items page,
// this never writes the normalized order back, so building the dialog for
// the settings search changes nothing.
function addItemOrderRows(settings, {
    key,
    normalizeOrder,
    rows,
    groups,
    getGroup,
}, connectSettings) {
    const groupOrder = (order, group) =>
        order.filter(id => rows.has(id) && getGroup(id) === group);
    const syncRows = () => {
        const order = normalizeOrder(settings.get_strv(key));
        for (const [group, preferencesGroup] of groups) {
            const ids = groupOrder(order, group);
            for (const [index, id] of ids.entries()) {
                const controls = rows.get(id);
                if (controls.group)
                    controls.group.remove(controls.row);
                preferencesGroup.add(controls.row);
                controls.group = preferencesGroup;
                controls.upButton.sensitive = index > 0;
                controls.downButton.sensitive = index < ids.length - 1;
            }
        }
    };
    connectItemMoveButtons(rows, (id, offset) => {
        const order = normalizeOrder(settings.get_strv(key));
        const swapped = swapItemOrderNeighbour(order, groupOrder(order, getGroup(id)), id, offset);
        if (swapped)
            settings.set_strv(key, swapped);
    });
    connectSettings(settings, `changed::${key}`, syncRows);
    syncRows();
}

export const SystemMenuOptionsDialog = GObject.registerClass(
class SystemMenuOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('System Menu'),
            width: 600,
            height: 720,
        });

        const {addGroup, connectSettings} = this._dialogContent;
        const itemLabels = new Map([
            ['system', {
                title: _('System Buttons'),
                subtitle: _('Battery, Screenshot, Settings, Lock and Power Off'),
            }],
            ['volume-output', {title: _('Volume')}],
            ['volume-input', {title: _('Microphone')}],
            ['brightness', {title: _('Brightness')}],
            ['network-wired', {title: _('Wired')}],
            ['network-wireless', {title: _('Wi-Fi')}],
            ['network-modem', {title: _('Mobile Broadband')}],
            ['network-bluetooth', {title: _('Bluetooth Tethering')}],
            ['network-vpn', {title: _('VPN')}],
            ['bluetooth', {title: _('Bluetooth')}],
            ['power-profiles', {title: _('Power Mode')}],
            ['night-light', {title: _('Night Light')}],
            ['dark-mode', {title: _('Dark Style')}],
            ['do-not-disturb', {title: _('Do Not Disturb')}],
            ['keyboard-brightness', {title: _('Keyboard Brightness')}],
            ['airplane-mode', {title: _('Airplane Mode')}],
            ['auto-rotate', {title: _('Auto Rotate')}],
            [VOLUME_MIXER_ITEM, {
                title: _('Application Volume Mixer'),
                subtitle: _('Add per-application volume controls to Quick Settings'),
            }],
            [OTHER_EXTENSIONS_ITEM, {
                title: _('Other Extensions'),
                subtitle: _('Toggles added by other extensions'),
            }],
        ]);
        const privacySubtitle = _('Privacy indicator, always shown while in use');
        const indicatorLabels = new Map([
            ['screen-sharing', {title: _('Screen Sharing'), subtitle: privacySubtitle}],
            ['camera', {title: _('Camera'), subtitle: privacySubtitle}],
            ['microphone', {title: _('Microphone'), subtitle: privacySubtitle}],
            ['location', {title: _('Location Services'), subtitle: privacySubtitle}],
            [OTHER_EXTENSIONS_ITEM, {
                title: _('Other Extensions'),
                subtitle: _('Icons added by other extensions'),
            }],
            ['thunderbolt', {title: _('Thunderbolt')}],
            ['night-light', {title: _('Night Light')}],
            ['network', {title: _('Network')}],
            ['do-not-disturb', {title: _('Do Not Disturb')}],
            ['bluetooth', {title: _('Bluetooth')}],
            ['airplane-mode', {title: _('Airplane Mode')}],
            ['volume', {title: _('Volume')}],
            ['power-profiles', {title: _('Power Mode')}],
            ['system', {
                title: _('Battery'),
                subtitle: _('Battery level, or the power icon without a battery'),
            }],
        ]);

        const fullGroup = addGroup({
            title: _('Full-Width Rows'),
            description: _('Sliders and buttons that span the whole menu'),
        });
        const togglesGroup = addGroup({
            title: _('Toggles'),
            description: _('A toggle only appears while its device or service is available'),
        });
        const itemRows = new Map();
        for (const item of QUICK_SETTINGS_ITEMS) {
            if (!quickSettingsItemAvailable(item, SHELL_VERSION))
                continue;

            let visibility = {};
            if (item.id === VOLUME_MIXER_ITEM)
                visibility = {visibleKey: 'volume-mixer-enabled'};
            else if (item.canHide !== false)
                visibility = {visibleState: listVisibility(settings, 'system-menu-hidden-items', item.id)};
            itemRows.set(item.id, createPanelOrderRow(settings, {
                ...itemLabels.get(item.id),
                ...visibility,
            }, connectSettings));
        }
        const itemSections = new Map(QUICK_SETTINGS_ITEMS.map(item => [item.id, item.section]));
        addItemOrderRows(settings, {
            key: 'system-menu-item-order',
            normalizeOrder: normalizeQuickSettingsItemOrder,
            rows: itemRows,
            groups: new Map([['full', fullGroup], ['toggles', togglesGroup]]),
            getGroup: id => itemSections.get(id),
        }, connectSettings);

        const buttonsGroup = addGroup({
            title: _('System Buttons'),
            description: _('Buttons in the top row of the menu'),
        });
        for (const [id, title] of [
            ['screenshot', _('Screenshot')],
            ['settings', _('Settings')],
            ['lock', _('Lock')],
        ]) {
            buttonsGroup.add(createListSwitchRow(
                settings,
                listVisibility(settings, 'system-menu-hidden-items', id),
                {title},
                connectSettings
            ));
        }
        const shutdownRow = createListSwitchRow(
            settings,
            listVisibility(settings, 'system-menu-hidden-items', 'shutdown'),
            {title: _('Power Off')},
            connectSettings
        );
        buttonsGroup.add(shutdownRow);
        const syncShutdownRow = () => {
            const replaced = settings.get_boolean('start-menu-power-options-enabled') &&
                startMenuAvailable(settings);
            shutdownRow.sensitive = !replaced;
            shutdownRow.subtitle = replaced
                ? _('The Start Menu shows the power options')
                : '';
        };
        for (const key of SHUTDOWN_REPLACED_KEYS)
            connectSettings(settings, `changed::${key}`, syncShutdownRow);
        syncShutdownRow();

        const indicatorsGroup = addGroup({
            title: _('Status Icons'),
            description: _('Icons on the System Menu button'),
        });
        const indicatorRows = new Map();
        for (const item of QUICK_SETTINGS_INDICATORS) {
            if (!quickSettingsItemAvailable(item, SHELL_VERSION))
                continue;

            indicatorRows.set(item.id, createPanelOrderRow(settings, {
                ...indicatorLabels.get(item.id),
                visibleState: item.canHide === false
                    ? null
                    : listVisibility(settings, 'system-menu-hidden-indicators', item.id),
            }, connectSettings));
        }
        addItemOrderRows(settings, {
            key: 'system-menu-indicator-order',
            normalizeOrder: normalizeQuickSettingsIndicatorOrder,
            rows: indicatorRows,
            groups: new Map([['icons', indicatorsGroup]]),
            getGroup: () => 'icons',
        }, connectSettings);

        const appearanceGroup = addGroup({
            title: _('Menu Appearance'),
            description: _('Background, border and blur of the system menu'),
        });
        addPopupStyleOverrideRows(appearanceGroup, settings, connectSettings,
            POPUP_STYLE_SCOPES.system, {
                override: _('Give the system menu its own background, border and blur'),
                transparency: _('How see-through the system menu is'),
                borderTransparency: _('How see-through the system menu border is'),
                blur: _('Blur the content behind the system menu'),
                blurMode: _('Choose what is blurred behind the system menu'),
            });
    }

    _resetKeys() {
        return [
            'system-menu-item-order',
            'system-menu-hidden-items',
            'system-menu-indicator-order',
            'system-menu-hidden-indicators',
            'volume-mixer-enabled',
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.system),
        ];
    }
}
);
