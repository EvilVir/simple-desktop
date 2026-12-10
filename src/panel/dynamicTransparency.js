// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {hasWindowAffectingPanel} from './panelWindowQueries.js';

export function hasDynamicTransparencyWindow(settings, monitor, geometry) {
    return hasWindowAffectingPanel(
        monitor,
        geometry,
        settings.get_string('transparency-dynamic-behavior'),
        settings.get_int('transparency-dynamic-distance')
    );
}

// Whether a window touches the panel, which then draws its touched style,
// and how long the change between the two looks takes.
export function dynamicTransparencyStyle(
    settings,
    enabled,
    monitor,
    getGeometry
) {
    if (!enabled)
        return {touched: false, transitionDuration: 0};

    return {
        touched: Boolean(monitor) &&
            hasDynamicTransparencyWindow(settings, monitor, getGeometry()),
        transitionDuration: settings.get_int(
            'transparency-dynamic-animation-time'
        ),
    };
}
