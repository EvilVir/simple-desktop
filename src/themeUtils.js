// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {blurMyShellTintsWithPipelines, dockBlurStylesDock} from './integration/blurMyShellRuntime.js';
import {panelNativeBlurEnabled} from './panel/panelNativeBlurController.js';
import {
    BLUR_MY_SHELL_DOCK_DARK,
    BLUR_MY_SHELL_DOCK_LIGHT,
    BLUR_MY_SHELL_DOCK_TRANSPARENT,
    blurMyShellDockStyle,
} from './shared/blurMyShellUtils.js';

function _luminance(color) {
    return (0.299 * color.red +
        0.587 * color.green +
        0.114 * color.blue) / 255;
}

// Popup menus reflect the Shell palette more reliably than the panel.
export function shellMenusUseLightTheme() {
    const probeMenu = new St.BoxLayout({style_class: 'popup-menu'});
    const probeContent = new St.BoxLayout({style_class: 'popup-menu-content'});
    probeMenu.add_child(probeContent);
    Main.uiGroup.add_child(probeMenu);

    try {
        const background = probeContent.get_theme_node()
            .get_background_color();
        if (background.alpha > 0)
            return _luminance(background) >= 0.5;

        // Fully transparent menu surfaces are better classified by their
        // intended text contrast: dark glyphs indicate light Shell chrome.
        const foreground = probeMenu.get_theme_node()
            .get_foreground_color();
        return _luminance(foreground) < 0.5;
    } finally {
        probeMenu.destroy();
    }
}

// A panel that draws dark while the Shell theme is light. Shell's own colors
// of the panel buttons suit a light panel then, so the stylesheet gives the
// buttons those of the dark Shell theme. The Windows XP look has its own.
export const DARK_ON_LIGHT_CLASS = 'simple-taskbar-theme-dark-on-light';

export function panelIsDarkOnLight(settings, light) {
    return !light && !settings.get_boolean('windows-xp-theme-enabled') && shellMenusUseLightTheme();
}

export function panelUsesLightTheme(settings) {
    if (!settings.isDock)
        return Main.panel.has_style_class_name(
            'simple-taskbar-theme-light'
        );

    const blurStyle = !panelNativeBlurEnabled(settings) && dockBlurStylesDock(settings)
        ? blurMyShellDockStyle(blurMyShellTintsWithPipelines())
        : null;
    if (blurStyle === BLUR_MY_SHELL_DOCK_LIGHT)
        return true;
    if (blurStyle === BLUR_MY_SHELL_DOCK_DARK)
        return false;
    if (blurStyle !== null && blurStyle !== BLUR_MY_SHELL_DOCK_TRANSPARENT)
        return shellMenusUseLightTheme();

    if (!settings.get_boolean('panel-theme-follow-system'))
        return settings.get_string('panel-theme') === 'light';

    return shellMenusUseLightTheme();
}

// Calls back whenever panelUsesLightTheme can change. A panel reads the class
// of the top panel, which is only set once its theme is known, and a Dock
// works out its own theme. The settings handlers go with the other handlers
// of the owner on the settings.
export function connectPanelThemeChanged(settings, callback, owner) {
    Main.panel.connectObject('notify::style-class', callback, owner);
    if (!settings.isDock)
        return;

    settings.connectObject(
        'changed::panel-theme', callback,
        'changed::panel-theme-follow-system', callback,
        owner
    );
    St.Settings.get().connectObject('notify::color-scheme', callback, owner);
    St.ThemeContext.get_for_stage(global.stage).connectObject('changed', callback, owner);
}

export function disconnectPanelThemeChanged(owner) {
    Main.panel.disconnectObject(owner);
    St.Settings.get().disconnectObject(owner);
    St.ThemeContext.get_for_stage(global.stage).disconnectObject(owner);
}
