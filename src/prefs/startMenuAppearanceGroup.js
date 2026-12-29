// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {startMenuLookReason} from './availabilityNotices.js';

export const START_MENU_TRANSPARENCY_KEYS = [
    'start-menu-style',
    'spotlight-enabled',
    'start-menu-style-override',
    'popup-dark-style-enabled',
    'popup-light-style-enabled',
    'start-menu-theme',
    'start-menu-follow-panel-theme',
];

// The scheme is known when the menu uses its own light or dark theme.
export function startMenuTransparencyAvailability(settings, blurMyShell) {
    const panelBlur = blurMyShell.blurMyShellPanelBlurEnabled();
    const popupBlur = blurMyShell.blurMyShellPopupBlurEnabled();
    const dark = settings.get_boolean('popup-dark-style-enabled');
    const light = settings.get_boolean('popup-light-style-enabled');
    const theme = settings.get_string('start-menu-theme');
    const known = !settings.get_boolean('start-menu-follow-panel-theme') && theme !== 'shell';
    let reason = startMenuLookReason(settings);
    if (reason)
        return {reason, note: ''};
    if (panelBlur && popupBlur)
        reason = _('Disable Blur My Shell panel and popup blur to use this option');
    else if (panelBlur)
        reason = _('Disable Blur My Shell panel blur to use this option');
    else if (popupBlur)
        reason = _('Disable Blur My Shell popup blur to use this option');
    else if (settings.get_boolean('start-menu-style-override'))
        reason = _('Overridden by the Start Menu and Spotlight Style');
    else if (dark && light || known && (theme === 'dark' ? dark : light))
        reason = _('Overridden by the Other Menus and Popups style');

    const note = !reason && dark !== light && !known
        ? _('Has no effect while the Other Menus and Popups style styles the Start menu') : '';
    return {reason, note};
}
