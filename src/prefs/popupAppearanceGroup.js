// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {
    addColorRow,
    addComboRow,
    createSwitchExpanderRow,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';

const SCHEMES = ['dark', 'light'];

function addExpander(group, settings, connectSettings, {title, subtitle, key}) {
    const expander = createSwitchExpanderRow(settings, {
        title,
        subtitle,
        getKey: () => key,
    }, connectSettings);
    group.add(expander);
    return {expander, rows: {add: row => expander.add_row(row)}};
}

function addGradientRows(rows, settings, connectSettings, prefix) {
    addGradientExpanderRow(rows, settings, connectSettings, {
        enabledKey: `${prefix}-gradient-enabled`,
        colorKey: `${prefix}-gradient-color`,
        directionKey: `${prefix}-gradient-direction`,
        title: _('Use Gradient'),
        subtitle: _('Blend the background color with a second color'),
        colorTitle: _('Gradient Color'),
        directionTitle: _('Gradient Direction'),
    });
}

function addTransparencyRow(rows, settings, connectSettings, {key, title, subtitle}) {
    addSliderRow(rows, settings, {
        key,
        title,
        subtitle,
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
}

function addBlurRows(rows, settings, connectSettings, {prefix, modeSubtitle}) {
    addComboRow(rows, settings, {
        key: `${prefix}-blur-mode`,
        title: _('Blur Mode'),
        subtitle: modeSubtitle,
        choices: [
            {value: 'static', label: _('Static (wallpaper only)')},
            {value: 'dynamic', label: _('Dynamic (windows behind too)')},
        ],
    }, connectSettings);
    addSliderRow(rows, settings, {
        key: `${prefix}-blur-radius`,
        title: _('Blur Amount'),
        subtitle: _('Blur strength in pixels'),
        lower: 1,
        upper: 100,
    }, connectSettings);
}

export function addPopupAppearanceGroup(appearancePage, settings, connectSettings, {
    blurMyShellPopupBlurEnabled,
}) {
    const group = appearancePage.addGroup({
        title: _('Menus and Popups'),
        description: _('Background, border and blur of the folder popup, clock, system menu, tray icon arrow, folder menu, Start menu and window previews. Right-click menus keep their own look. Each popup can override this in its own options.'),
    });
    const schemeTitles = {
        dark: _('Custom Dark Style'),
        light: _('Custom Light Style'),
    };
    const schemeSubtitles = {
        dark: _('Used while menus and popups have a dark theme'),
        light: _('Used while menus and popups have a light theme'),
    };
    for (const scheme of SCHEMES) {
        const prefix = `popup-${scheme}`;
        const {rows} = addExpander(group, settings, connectSettings, {
            title: schemeTitles[scheme],
            subtitle: schemeSubtitles[scheme],
            key: `${prefix}-style-enabled`,
        });
        addColorRow(rows, settings, {
            key: `${prefix}-color`,
            title: _('Background Color'),
        }, connectSettings);
        addGradientRows(rows, settings, connectSettings, prefix);
        addTransparencyRow(rows, settings, connectSettings, {
            key: `${prefix}-transparency`,
            title: _('Background Transparency'),
            subtitle: _('0% is opaque and 100% is fully transparent'),
        });
        addColorRow(rows, settings, {
            key: `${prefix}-border-color`,
            title: _('Border Color'),
        }, connectSettings);
        addTransparencyRow(rows, settings, connectSettings, {
            key: `${prefix}-border-transparency`,
            title: _('Border Transparency'),
            subtitle: _('0% is opaque and 100% is fully transparent'),
        });
    }

    const blurSubtitle = _('Blur the content behind menus and popups that use a custom style');
    const {expander: blurExpander, rows: blurRows} = addExpander(
        group, settings, connectSettings, {
            title: _('Blur'),
            subtitle: blurSubtitle,
            key: 'popup-blur-enabled',
        });
    addBlurRows(blurRows, settings, connectSettings, {
        prefix: 'popup',
        modeSubtitle: _('Static blur is computed once and uses the least resources.'),
    });
    const syncBlur = () => {
        const blocked = blurMyShellPopupBlurEnabled();
        blurExpander.sensitive = !blocked && SCHEMES.some(scheme =>
            settings.get_boolean(`popup-${scheme}-style-enabled`));
        blurExpander.subtitle = blocked
            ? _('Disable Blur My Shell popup blur to use this option')
            : blurSubtitle;
    };
    for (const scheme of SCHEMES)
        connectSettings(settings, `changed::popup-${scheme}-style-enabled`, syncBlur);
    syncBlur();
    return syncBlur;
}

// The subject names the popup in the subtitles, such as 'the folder popup'.
export function addPopupStyleOverrideRows(group, settings, connectSettings, scope, {subject}) {
    const named = text => text.replace('%s', subject);
    const {expander: override, rows} = addExpander(group, settings, connectSettings, {
        title: _('Override Menus and Popups Style'),
        subtitle: named(_('Give %s its own background, border and blur')),
        key: `${scope}-style-override`,
    });
    const {rows: customColorRows} = addExpander(rows, settings, connectSettings, {
        title: _('Custom Background Color'),
        subtitle: _('Use a chosen color instead of the light or dark theme color'),
        key: `${scope}-custom-color-enabled`,
    });
    addColorRow(customColorRows, settings, {
        key: `${scope}-color`,
        title: _('Background Color'),
    }, connectSettings);
    addGradientRows(customColorRows, settings, connectSettings, scope);
    addTransparencyRow(rows, settings, connectSettings, {
        key: `${scope}-transparency`,
        title: _('Background Transparency'),
        subtitle: named(_('How see-through %s is')),
    });
    const {rows: customBorderRows} = addExpander(rows, settings, connectSettings, {
        title: _('Custom Border Color'),
        subtitle: _('Use a chosen color instead of the light or dark theme border'),
        key: `${scope}-border-custom-color-enabled`,
    });
    addColorRow(customBorderRows, settings, {
        key: `${scope}-border-color`,
        title: _('Border Color'),
    }, connectSettings);
    addTransparencyRow(customBorderRows, settings, connectSettings, {
        key: `${scope}-border-transparency`,
        title: _('Border Transparency'),
        subtitle: named(_('How see-through the border of %s is')),
    });
    const {rows: blurRows} = addExpander(rows, settings, connectSettings, {
        title: _('Blur'),
        subtitle: named(_('Blur the content behind %s')),
        key: `${scope}-blur-enabled`,
    });
    addBlurRows(blurRows, settings, connectSettings, {
        prefix: scope,
        modeSubtitle: named(_('Choose what is blurred behind %s')),
    });
    return override;
}
