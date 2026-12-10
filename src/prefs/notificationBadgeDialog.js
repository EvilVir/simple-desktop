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
    addColorRow,
    addComboRow,
    createPreferencesDialogButton,
    createSwitchExpanderRow,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addFontRows} from './fontRows.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addSliderRow} from './sliderRow.js';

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
        const keys = NOTIFICATION_BADGE_SETTINGS;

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

        const backgroundGroup = addGroup({title: _('Background')});
        addColorRow(backgroundGroup, settings, {
            key: keys.color,
            title: _('Background Color'),
        }, connectSettings);
        addGradientExpanderRow(backgroundGroup, settings, connectSettings, {
            enabledKey: keys.gradientEnabled,
            startKey: keys.color,
            colorKey: keys.gradientColor,
            directionKey: keys.gradientDirection,
            title: _('Use Gradient'),
            subtitle: _('Blend the background color with a second color'),
            colorTitle: _('Gradient Color'),
            directionTitle: _('Gradient Direction'),
        });
        addSliderRow(backgroundGroup, settings, {
            key: keys.transparency,
            title: _('Background Transparency'),
            subtitle: _('0% is opaque and 100% is fully transparent'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);
        const blurExpander = createSwitchExpanderRow(settings, {
            title: _('Blur Background'),
            subtitle: _('Visible only while the badge background is translucent'),
            getKey: () => keys.blurEnabled,
        }, connectSettings);
        backgroundGroup.add(blurExpander);
        addSliderRow({add: row => blurExpander.add_row(row)}, settings, {
            key: keys.blurRadius,
            title: _('Blur Radius'),
            subtitle: _('Higher values blur more'),
            lower: 1,
            upper: 100,
        }, connectSettings);

        const borderGroup = addGroup({title: _('Border')});
        const borderExpander = createSwitchExpanderRow(settings, {
            title: _('Show Border'),
            getKey: () => keys.borderEnabled,
        }, connectSettings);
        borderGroup.add(borderExpander);
        addColorRow({add: row => borderExpander.add_row(row)}, settings, {
            key: keys.borderColor,
            title: _('Border Color'),
        }, connectSettings);

        const textGroup = addGroup({title: _('Text')});
        addColorRow(textGroup, settings, {
            key: keys.textColor,
            title: _('Text Color'),
        }, connectSettings);
        const fontExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Font'),
            getKey: () => keys.customFontEnabled,
        }, connectSettings);
        textGroup.add(fontExpander);
        // The count's size follows the badge size and the icon size unless it
        // is set here, so it has its own switch next to the font.
        addFontRows({add: row => fontExpander.add_row(row)}, settings, {
            key: keys.font,
            showSize: false,
        }, connectSettings);
        const fontSizeExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Font Size'),
            getKey: () => keys.customFontSizeEnabled,
        }, connectSettings);
        textGroup.add(fontSizeExpander);
        addSliderRow({add: row => fontSizeExpander.add_row(row)}, settings, {
            key: keys.fontSize,
            title: _('Font Size'),
            subtitle: _('Font size in pixels at 100% badge size'),
            lower: 5,
            upper: 32,
        }, connectSettings);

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
}
);
