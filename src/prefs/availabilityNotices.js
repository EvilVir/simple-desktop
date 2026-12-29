// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {usesWindowsXpStartMenu} from '../shared/startButtonLocation.js';

const STYLE_KEYS = Object.freeze({
    windowsXp: 'windows-xp-theme-enabled',
    windows10: 'windows-10-theme-enabled',
});

export function setUnavailableReason(widget, reason = '') {
    widget.sensitive = !reason;
    widget._unavailableReason = reason;
    if (widget instanceof Adw.PreferencesGroup)
        widget.description = reason;
    else
        widget.subtitle = reason;
}

// A widget that several conditions hide shows only while none of them does.
export function setHiddenBy(widget, condition, hidden) {
    widget._hiddenBy ??= new Set();
    if (hidden)
        widget._hiddenBy.add(condition);
    else
        widget._hiddenBy.delete(condition);
    widget.visible = widget._hiddenBy.size === 0;
}

export function windowsXpStartMenuReason(settings) {
    return usesWindowsXpStartMenu(settings) ? _('Not used by the Windows XP Start Menu') : '';
}

export function startMenuLookReason(settings) {
    return settings.get_boolean('spotlight-enabled') ? '' : windowsXpStartMenuReason(settings);
}

export function addPageBanner(page) {
    const banner = new Adw.Banner({use_markup: false});
    page.banner = banner;
    let action = null;
    banner.connect('button-clicked', () => action());
    const show = (title = '', {buttonLabel = '', onActivate = null} = {}) => {
        banner.title = title;
        banner.button_label = buttonLabel;
        action = onActivate;
        banner.revealed = Boolean(title);
    };
    const showStyle = windows10 => show(
        windows10 ? _('Some settings are set by the Windows 10 style') : _('Some settings are set by the Windows XP style'),
        {buttonLabel: _('Change Style'), onActivate: () => showModesPage(page)});
    return {show, showStyle};
}

function showModesPage(widget) {
    const window = widget.get_root();
    window._preferencesLayout.showPage(window._modesPage);
}

export function addStyleBanner(page, settings, connectSettings, {windowsXp = false, windows10 = false}) {
    const banner = addPageBanner(page);
    const sync = () => {
        if (windowsXp && settings.get_boolean(STYLE_KEYS.windowsXp))
            banner.showStyle(false);
        else if (windows10 && settings.get_boolean(STYLE_KEYS.windows10))
            banner.showStyle(true);
        else
            banner.show();
    };
    for (const key of Object.values(STYLE_KEYS))
        connectSettings(settings, `changed::${key}`, sync);
    sync();
    return banner;
}
