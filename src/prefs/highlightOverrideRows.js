// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {highlightOverrideKey} from '../shared/highlightStyleScopes.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addColorRow, createSwitchExpanderRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleCopyButton} from './styleCopyMenu.js';

function addExpander(group, settings, connectSettings, {title, subtitle, key}) {
    const expander = createSwitchExpanderRow(settings, {
        title,
        subtitle,
        getKey: () => key,
    }, connectSettings);
    group.add(expander);
    return {expander, rows: {add: row => expander.add_row(row)}};
}

function addTransparencyRow(rows, settings, connectSettings, key, title) {
    addSliderRow(rows, settings, {
        key,
        title,
        subtitle: _('0% is opaque and 100% is fully transparent'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
}

// The rows of a highlight that overrides the application icon highlight.
// The override subtitle is a whole sentence naming the place, so that
// translations can inflect its name.
export function addHighlightStyleOverrideRows(group, settings, connectSettings, scope, {override}) {
    const key = field => `${scope}-${field}`;
    const {expander, rows} = addExpander(group, settings, connectSettings, {
        title: _('Override Icon Highlight'),
        subtitle: override,
        key: highlightOverrideKey(scope),
    });
    addHighlightStyleCopyButton(expander, settings, scope);
    const {rows: colorRows} = addExpander(rows, settings, connectSettings, {
        title: _('Custom Highlight Color'),
        subtitle: _('Use a chosen color instead of the light or dark theme color, drawn like the popup background'),
        key: key('custom-color-enabled'),
    });
    addColorRow(colorRows, settings, {
        key: key('color'),
        title: _('Highlight Color'),
    }, connectSettings);
    addGradientExpanderRow(colorRows, settings, connectSettings, {
        enabledKey: key('gradient-enabled'),
        startKey: key('color'),
        colorKey: key('gradient-color'),
        directionKey: key('gradient-direction'),
        title: _('Use Gradient'),
        subtitle: _('Blend the highlight color with a second color'),
        colorTitle: _('Gradient Color'),
        directionTitle: _('Gradient Direction'),
    });
    addTransparencyRow(colorRows, settings, connectSettings, key('transparency'), _('Highlight Transparency'));
    const {rows: borderRows} = addExpander(rows, settings, connectSettings, {
        title: _('Custom Highlight Border'),
        subtitle: _('Use a chosen border color for the highlight'),
        key: key('border-custom-color-enabled'),
    });
    addColorRow(borderRows, settings, {
        key: key('border-color'),
        title: _('Border Color'),
    }, connectSettings);
    addTransparencyRow(borderRows, settings, connectSettings, key('border-transparency'), _('Border Transparency'));
    const {rows: blurRows} = addExpander(rows, settings, connectSettings, {
        title: _('Blur Highlights'),
        subtitle: _('Frost the area behind each highlight. Best with a translucent highlight color.'),
        key: key('blur-enabled'),
    });
    addSliderRow(blurRows, settings, {
        key: key('blur-radius'),
        title: _('Blur Amount'),
        subtitle: _('Blur strength in pixels'),
        lower: 1,
        upper: 100,
    }, connectSettings);
    return expander;
}
