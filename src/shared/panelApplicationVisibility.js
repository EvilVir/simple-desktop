// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {panelIsVertical} from './panelPositionUtils.js';

export function defaultPanelWindowsEnabled(settings) {
    return settings.get_boolean('default-gnome-panel') &&
        settings.get_boolean('default-panel-show-running-windows') &&
        !panelIsVertical(settings);
}

export function panelApplicationsEnabled(settings) {
    return !settings.get_boolean('default-gnome-panel') ||
        defaultPanelWindowsEnabled(settings);
}

export function panelApplicationsVisible(settings, isSecondary) {
    // The default panel window list ignores the global unpinned filter, so
    // only the secondary-monitor filter can empty it.
    if (defaultPanelWindowsEnabled(settings))
        return !secondaryHidesUnpinnedApplications(settings, isSecondary);

    return !settings.get_boolean('default-gnome-panel') &&
        !(shouldHidePinnedApplications(settings, isSecondary) &&
            shouldHideUnpinnedApplications(settings, isSecondary));
}

export function shouldHidePinnedApplications(settings, isSecondary) {
    return settings.get_boolean('hide-pinned-taskbar-apps') ||
        (isSecondary &&
            settings.get_boolean('hide-pinned-secondary-monitors'));
}

export function shouldHideUnpinnedApplications(settings, isSecondary) {
    return settings.get_boolean('hide-unpinned-taskbar-apps') ||
        secondaryHidesUnpinnedApplications(settings, isSecondary);
}

function secondaryHidesUnpinnedApplications(settings, isSecondary) {
    return isSecondary && !settings.isDock &&
        settings.get_boolean('hide-unpinned-secondary-monitors');
}
