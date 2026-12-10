// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    NOTIFICATION_BADGE_HIDDEN_APPS_KEY,
    NOTIFICATION_BADGE_POSITION,
    NOTIFICATION_BADGE_SETTINGS,
    NOTIFICATION_BADGE_SETTING_KEYS,
} from '../shared/iconOverlaySettings.js';
import {
    addComboRow,
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';

export function createNotificationBadgeOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Notification Badge Options'),
        NotificationBadgeOptionsDialog
    );
}

const NotificationBadgeOptionsDialog = GObject.registerClass(
class NotificationBadgeOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Notification Badge Options'),
            width: 640,
            height: 650,
        });

        const {addGroup, connectSettings} = this._dialogContent;

        const sizeGroup = addGroup({
            title: _('Size'),
            description: _('Make notification badges larger or smaller than their automatic size'),
        });
        addSliderRow(
            sizeGroup,
            settings,
            {
                key: NOTIFICATION_BADGE_SETTINGS.size,
                unit: '%',
                title: _('Badge Size'),
                subtitle: _('Percentage of the automatic badge size'),
                lower: 50,
                upper: 200,
                step: 5,
            },
            connectSettings
        );


        const positionGroup = addGroup({
            title: _('Position'),
            description: _('Choose where on the application icon the badge is shown'),
        });
        addComboRow(
            positionGroup,
            settings,
            {
                key: NOTIFICATION_BADGE_SETTINGS.position,
                title: _('Badge Position'),
                choices: [
                    {value: NOTIFICATION_BADGE_POSITION.TOP_RIGHT, label: _('Top Right')},
                    {value: NOTIFICATION_BADGE_POSITION.TOP_LEFT, label: _('Top Left')},
                    {value: NOTIFICATION_BADGE_POSITION.TOP_CENTER, label: _('Top Center')},
                    {value: NOTIFICATION_BADGE_POSITION.BOTTOM_RIGHT, label: _('Bottom Right')},
                    {value: NOTIFICATION_BADGE_POSITION.BOTTOM_LEFT, label: _('Bottom Left')},
                    {value: NOTIFICATION_BADGE_POSITION.BOTTOM_CENTER, label: _('Bottom Center')},
                ],
            },
            connectSettings
        );

        const styleGroup = addGroup({
            title: _('Appearance'),
            description: _('Styles are made on the Styles page'),
        });
        addStyleSelectorRow(styleGroup, settings, connectSettings, 'badge', {
            title: _('Style'),
        });

        const hiddenGroup = addGroup({
            title: _('Hidden Applications'),
            description: _('Applications that never show a notification badge'),
        });
        let hiddenRows = [];
        const syncHiddenApps = () => {
            for (const row of hiddenRows)
                hiddenGroup.remove(row);
            hiddenRows = [];

            const appIds = settings.get_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY);
            if (appIds.length === 0) {
                const emptyRow = new Adw.ActionRow({
                    title: _('No applications have hidden badges'),
                    sensitive: false,
                });
                hiddenGroup.add(emptyRow);
                hiddenRows.push(emptyRow);
                return;
            }

            for (const appId of appIds) {
                const appInfo = Gio.DesktopAppInfo.new(appId);
                const row = new Adw.ActionRow({
                    title: GLib.markup_escape_text(appInfo?.get_name() ?? appId, -1),
                });
                if (appInfo?.get_icon()) {
                    row.add_prefix(new Gtk.Image({
                        gicon: appInfo.get_icon(),
                        pixel_size: 32,
                    }));
                }
                const removeButton = new Gtk.Button({
                    icon_name: 'edit-delete-symbolic',
                    tooltip_text: _('Show Badge Again'),
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                });
                removeButton.connect('clicked', () => {
                    settings.set_strv(
                        NOTIFICATION_BADGE_HIDDEN_APPS_KEY,
                        settings.get_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY)
                            .filter(id => id !== appId)
                    );
                });
                row.add_suffix(removeButton);
                hiddenGroup.add(row);
                hiddenRows.push(row);
            }
        };
        connectSettings(
            settings,
            `changed::${NOTIFICATION_BADGE_HIDDEN_APPS_KEY}`,
            syncHiddenApps
        );
        syncHiddenApps();
    }

    _resetKeys() {
        return NOTIFICATION_BADGE_SETTING_KEYS;
    }

    _resetElements() {
        return ['badge'];
    }
}
);
