// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {bindPanelLabels, panelLabel} from './panelLabels.js';
import {normalizeAccelerator} from '../shared/keybindingUtils.js';
import {
    isDefaultPanelWithoutDock,
    PANEL_PROFILE_STATE_KEYS,
} from '../shared/panelModeProfiles.js';
import {STYLE_LIBRARY_KEY} from '../shared/styles.js';
import {
    THEMED_VALUES_MIGRATED_KEY,
    themedKey,
    themedSectionKeys,
} from '../shared/themedKeys.js';

export const SETTINGS_BATCH_SIZE = 255;

function confirmReset(window, settings, createSettings) {
    const dialog = new Adw.AlertDialog({
        heading: _('Reset all settings?'),
        body: panelLabel(settings, [
            _('This will restore taskbar and Start Menu settings. Pinned taskbar apps, taskbar folders and Start Menu items, including folders and their order, will be kept.'),
            _('This will restore panel and Start Menu settings. Pinned apps, panel folders and Start Menu items, including folders and their order, will be kept.'),
        ]),
    });
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('reset', _('Reset'));
    dialog.set_response_appearance(
        'reset',
        Adw.ResponseAppearance.DESTRUCTIVE
    );
    dialog.set_default_response('cancel');
    dialog.set_close_response('cancel');
    dialog.choose(window, null, (source, result) => {
        if (source.choose_finish(result) !== 'reset')
            return;

        const resetSettings = createSettings();
        const keptKeys = new Set([
            'start-menu-displaced-overlay-key',
            'spotlight-displaced-input-source-keys',
            'start-menu-pinned-apps',
            'taskbar-app-folders',
            'notification-badge-hidden-apps',
            'panel-profile-transition',
            THEMED_VALUES_MIGRATED_KEY,
            // Saved styles and sets are kept like folders; the places
            // return to their default look.
            STYLE_LIBRARY_KEY,
        ]);
        const profileStateKeys = new Set(PANEL_PROFILE_STATE_KEYS);
        const storesUserValue = key =>
            resetSettings.get_user_value(key) !== null;
        resetSettings.set_boolean('panel-profile-transition', true);
        resetSettings.delay();
        let batchSize = 0;
        const resetKey = key => {
            resetSettings.reset(key);
            batchSize++;
            if (batchSize === SETTINGS_BATCH_SIZE) {
                resetSettings.apply();
                batchSize = 0;
            }
        };
        for (const key of resetSettings.settings_schema.list_keys()) {
            if (keptKeys.has(key) || profileStateKeys.has(key) ||
                !storesUserValue(key))
                continue;

            resetKey(key);
        }
        for (const key of PANEL_PROFILE_STATE_KEYS) {
            if (storesUserValue(key))
                resetKey(key);
        }
        resetSettings.reset('panel-profile-transition');
        resetSettings.apply();
    });
}

export function addResetGroup(page, window, settings, createSettings, connectSettings) {
    const resetGroup = new Adw.PreferencesGroup({
        title: _('Reset'),
        description: _('Restore the default settings'),
    });
    page.add(resetGroup);

    const resetRow = new Adw.ActionRow({
        title: _('Reset All Settings'),
    });
    resetRow.add_prefix(new Gtk.Image({icon_name: 'document-revert-symbolic'}));
    bindPanelLabels(settings, connectSettings, [[resetRow, 'subtitle', [
        _('Restore defaults without changing pinned taskbar apps or Start Menu items'),
        _('Restore defaults without changing pinned apps or Start Menu items'),
    ]]]);
    const resetButton = new Gtk.Button({
        label: _('Reset…'),
        valign: Gtk.Align.CENTER,
    });
    resetButton.add_css_class('destructive-action');
    resetButton.connect('clicked', () => {
        confirmReset(window, settings, createSettings);
    });
    resetRow.add_suffix(resetButton);
    resetRow.activatable_widget = resetButton;
    resetGroup.add(resetRow);
}

// The keys of the values that the taskbar sections show in the taskbar theme
// and the Dock sections in the Dock theme. The Start menu style is shown in
// the theme of the Start menu.
function themeResetKeys(themes) {
    return new Set([
        ...themedSectionKeys(false).map(({key, startMenu}) =>
            themedKey(key, startMenu ? themes.taskbarStartMenu : themes.taskbar)),
        ...themedSectionKeys(true).map(({key, startMenu}) =>
            themedKey(key, startMenu ? themes.dockStartMenu : themes.dock)),
    ]);
}

function resetThemeValues(settings, keys) {
    settings.delay();
    for (const key of keys) {
        if (settings.get_user_value(key) !== null)
            settings.reset(key);
    }
    settings.apply();
}

// The Dock theme counts only in Dock mode, as the Dock sections can't be
// opened otherwise.
function resetThemes(themedSettings, dockThemedSettings,
    taskbarStartMenu = themedSettings, dockStartMenu = dockThemedSettings) {
    const taskbar = themedSettings.light;
    if (!themedSettings.get_boolean('dock-mode')) {
        const startMenu = taskbarStartMenu.light;
        return {taskbar, dock: taskbar, taskbarStartMenu: startMenu, dockStartMenu: startMenu};
    }
    return {
        taskbar,
        dock: dockThemedSettings.light,
        taskbarStartMenu: taskbarStartMenu.light,
        dockStartMenu: dockStartMenu.light,
    };
}

// A Start menu theme chosen without the panel theme is the same for the
// taskbar and the Dock. The body names it when it isn't the theme that
// would reset anyway.
function themeResetBody(themes) {
    const {taskbar, dock} = themes;
    const startMenu = themes.taskbarStartMenu;
    const startMenuOwnTheme = startMenu !== taskbar || themes.dockStartMenu !== dock;
    if (taskbar === dock) {
        if (!startMenuOwnTheme) {
            return taskbar
                ? _('The colors and styles of the light theme return to their defaults on the taskbar, the Dock, and in menus and popups. The dark theme and all other settings are kept.')
                : _('The colors and styles of the dark theme return to their defaults on the taskbar, the Dock, and in menus and popups. The light theme and all other settings are kept.');
        }
        return taskbar
            ? _('The colors and styles of the light theme return to their defaults on the taskbar, the Dock, and in menus and popups. The Start menu uses the dark theme, so its dark style returns to its defaults instead of its light one. All other values and settings are kept.')
            : _('The colors and styles of the dark theme return to their defaults on the taskbar, the Dock, and in menus and popups. The Start menu uses the light theme, so its light style returns to its defaults instead of its dark one. All other values and settings are kept.');
    }
    if (!startMenuOwnTheme) {
        return taskbar
            ? _('The colors and styles of the light theme of the taskbar and the dark theme of the Dock return to their defaults, with the menus and popups each shows. All other values and settings are kept.')
            : _('The colors and styles of the dark theme of the taskbar and the light theme of the Dock return to their defaults, with the menus and popups each shows. All other values and settings are kept.');
    }
    if (taskbar) {
        return startMenu
            ? _('The colors and styles of the light theme of the taskbar and the dark theme of the Dock return to their defaults, with the menus and popups each shows. The Start menu uses the light theme, so only its light style returns to its defaults. All other values and settings are kept.')
            : _('The colors and styles of the light theme of the taskbar and the dark theme of the Dock return to their defaults, with the menus and popups each shows. The Start menu uses the dark theme, so only its dark style returns to its defaults. All other values and settings are kept.');
    }
    return startMenu
        ? _('The colors and styles of the dark theme of the taskbar and the light theme of the Dock return to their defaults, with the menus and popups each shows. The Start menu uses the light theme, so only its light style returns to its defaults. All other values and settings are kept.')
        : _('The colors and styles of the dark theme of the taskbar and the light theme of the Dock return to their defaults, with the menus and popups each shows. The Start menu uses the dark theme, so only its dark style returns to its defaults. All other values and settings are kept.');
}

function themeResetText(themes) {
    const {taskbar, dock} = themes;
    const body = themeResetBody(themes);
    if (taskbar === dock) {
        return taskbar ? {
            subtitle: _('Reset the colors and styles of the light theme'),
            heading: _('Reset the light theme?'),
            body,
        } : {
            subtitle: _('Reset the colors and styles of the dark theme'),
            heading: _('Reset the dark theme?'),
            body,
        };
    }
    return {
        subtitle: taskbar
            ? _('Reset the colors and styles of the light theme of the taskbar and the dark theme of the Dock')
            : _('Reset the colors and styles of the dark theme of the taskbar and the light theme of the Dock'),
        heading: _('Reset the themes of the taskbar and the Dock?'),
        body,
    };
}

// Restores the values that the taskbar and the Dock sections show: the
// taskbar sections in the theme chosen under Theme and Styling, the Dock
// sections in the Dock theme, and the Start menu style in the theme of the
// Start menu. The values of the other themes and the theme choices are kept.
export function addThemeResetRow(group, themedSettings, dockThemedSettings, connectSettings, createSettings) {
    const row = new Adw.ActionRow({
        title: _('Reset to Defaults'),
    });
    const button = new Gtk.Button({
        label: _('Reset…'),
        valign: Gtk.Align.CENTER,
    });
    button.add_css_class('destructive-action');
    row.add_suffix(button);
    row.activatable_widget = button;
    group.add(row);

    const syncSubtitle = () => {
        row.subtitle = themeResetText(resetThemes(themedSettings, dockThemedSettings)).subtitle;
    };
    connectSettings(themedSettings, 'theme-changed', syncSubtitle);
    connectSettings(dockThemedSettings, 'theme-changed', syncSubtitle);
    connectSettings(themedSettings, 'changed::dock-mode', syncSubtitle);
    syncSubtitle();

    // The dialog closes when a theme it names changes.
    button.connect('clicked', () => {
        const taskbarStartMenu = themedSettings.fork({startMenu: true});
        const dockStartMenu = dockThemedSettings.fork({startMenu: true});
        const themes = resetThemes(themedSettings, dockThemedSettings, taskbarStartMenu, dockStartMenu);
        const {heading, body} = themeResetText(themes);
        const dialog = new Adw.AlertDialog({heading, body});
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('reset', _('Reset'));
        dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.set_default_response('cancel');
        dialog.set_close_response('cancel');

        const close = () => dialog.force_close();
        const connections = [themedSettings, dockThemedSettings, taskbarStartMenu, dockStartMenu]
            .map(settings => [settings, settings.connect('theme-changed', close)]);
        connections.push([themedSettings, themedSettings.connect('changed::dock-mode', close)]);
        dialog.connect('closed', () => {
            for (const [settings, id] of connections)
                settings.disconnect(id);
            taskbarStartMenu.destroy();
            dockStartMenu.destroy();
        });

        dialog.choose(button, null, (source, result) => {
            if (source.choose_finish(result) === 'reset')
                resetThemeValues(createSettings(), themeResetKeys(themes));
        });
    });
}

export function openCustomShortcutDialog(window, key) {
    const dialog = new Adw.Window({
        title: _('Set Custom Shortcut'),
        transient_for: window,
        modal: true,
        resizable: false,
        default_width: 420,
        default_height: 230,
    });
    const content = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
    });
    content.append(new Adw.HeaderBar());
    const statusPage = new Adw.StatusPage({
        icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic',
        title: _('Press a keyboard shortcut'),
        description: _('Press Backspace to clear it, or Escape to cancel.'),
        vexpand: true,
    });
    content.append(statusPage);
    dialog.content = content;

    const keyController = new Gtk.EventControllerKey();
    dialog.add_controller(keyController);
    keyController.connect(
        'key-pressed',
        (controller, keyval, _keycode, state) => {
            let modifiers = state & Gtk.accelerator_get_default_mod_mask();
            modifiers &= ~Gdk.ModifierType.LOCK_MASK;

            if (keyval === Gdk.KEY_Escape) {
                dialog.close();
                return Gdk.EVENT_STOP;
            }
            if (keyval === Gdk.KEY_BackSpace && modifiers === 0) {
                window._settings.set_strv(key, []);
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            const event = controller.get_current_event();
            if (event.is_modifier())
                return Gdk.EVENT_STOP;

            let normalizedKeyval = Gdk.keyval_to_lower(keyval);
            if (normalizedKeyval === Gdk.KEY_ISO_Left_Tab)
                normalizedKeyval = Gdk.KEY_Tab;
            if (normalizedKeyval !== keyval)
                modifiers |= Gdk.ModifierType.SHIFT_MASK;

            const valid = Gtk.accelerator_valid(
                normalizedKeyval,
                modifiers
            ) || (normalizedKeyval === Gdk.KEY_Tab && modifiers !== 0);
            if (!valid) {
                statusPage.description = _(
                    'That shortcut needs a modifier key. Try another shortcut.'
                );
                return Gdk.EVENT_STOP;
            }

            const accelerator = Gtk.accelerator_name(
                normalizedKeyval,
                modifiers
            );
            if (findManagedShortcutConflict(
                window._settings,
                accelerator
            )) {
                statusPage.description = _(
                    'That shortcut is already in use. Press a different shortcut.'
                );
                return Gdk.EVENT_STOP;
            }

            window._settings.set_strv(key, [accelerator]);
            dialog.close();
            return Gdk.EVENT_STOP;
        }
    );
    dialog.present();
}

export function selectFolderMenuLocation(window) {
    const dialog = new Gtk.FileDialog({
        title: _('Choose a Folder'),
    });
    const currentLocation = window._settings.get_string('folder-menu-uri');
    if (currentLocation) {
        dialog.initial_folder = currentLocation.includes('://')
            ? Gio.File.new_for_uri(currentLocation)
            : Gio.File.new_for_path(currentLocation);
    }
    dialog.select_folder(window, null, (source, result) => {
        let folder;
        try {
            folder = source.select_folder_finish(result);
        } catch {
            return;
        }
        window._settings.set_string('folder-menu-uri', folder.get_uri());
    });
}

function findManagedShortcutConflict(settings, accelerator) {
    const managed = [];
    if (settings.get_boolean('grid-alt-tab-enabled')) {
        managed.push(
            ...settings.get_strv('grid-alt-tab-hotkey'),
            ...settings.get_strv('grid-alt-tab-backward-hotkey')
        );
    }
    if (settings.get_boolean('super-e-file-manager-enabled')) {
        managed.push(
            ...settings.get_strv('super-e-file-manager-hotkey')
        );
    }
    const startMenuAvailable =
        settings.get_boolean('windows-start-menu-enabled') &&
        !isDefaultPanelWithoutDock(settings);
    if (startMenuAvailable &&
        (settings.get_boolean('start-menu-super-key') ||
            settings.get_boolean('start-menu-super-tab'))) {
        managed.push(
            ...settings.get_strv('start-menu-super-tab-hotkey')
        );
    }

    const normalized = normalizeAccelerator(accelerator);
    return managed.some(candidate =>
        normalizeAccelerator(candidate) === normalized);
}
