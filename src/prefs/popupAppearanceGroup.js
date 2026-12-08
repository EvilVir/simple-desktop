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
import {addPopupStyleCopyButton} from './styleCopyMenu.js';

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
        startKey: `${prefix}-color`,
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

// The style rows edit the style of the active theme, which the subtitle
// names.
export function addPopupAppearanceGroup(appearancePage, settings, connectSettings, {
    themedSettings,
    blurMyShellPopupBlurEnabled,
}) {
    const group = appearancePage.addGroup({
        title: _('Menus and Popups'),
        description: _('Background, border and blur of the folder popup, clock, system menu, tray icon arrow, folder menu, Start menu and window previews. Right-click menus keep their own look. Each popup can override this in its own options.'),
    });
    const prefix = 'popup-dark';
    const {expander: styleExpander, rows} = addExpander(group, themedSettings, connectSettings, {
        title: _('Custom Style'),
        subtitle: '',
        key: `${prefix}-style-enabled`,
    });
    addColorRow(rows, themedSettings, {
        key: `${prefix}-color`,
        title: _('Background Color'),
    }, connectSettings);
    addGradientRows(rows, themedSettings, connectSettings, prefix);
    addTransparencyRow(rows, themedSettings, connectSettings, {
        key: `${prefix}-transparency`,
        title: _('Background Transparency'),
        subtitle: _('0% is opaque and 100% is fully transparent'),
    });
    addColorRow(rows, themedSettings, {
        key: `${prefix}-border-color`,
        title: _('Border Color'),
    }, connectSettings);
    addTransparencyRow(rows, themedSettings, connectSettings, {
        key: `${prefix}-border-transparency`,
        title: _('Border Transparency'),
        subtitle: _('0% is opaque and 100% is fully transparent'),
    });
    const syncStyleSubtitle = () => {
        styleExpander.subtitle = themedSettings.light
            ? _('Used while menus and popups have a light theme')
            : _('Used while menus and popups have a dark theme');
    };
    // A themed handler runs again when the theme changes.
    connectSettings(themedSettings, `changed::${prefix}-style-enabled`, syncStyleSubtitle);
    syncStyleSubtitle();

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

// The subtitles are whole sentences naming the popup, so that translations
// can inflect its name: override, transparency, borderTransparency, blur and
// blurMode.
export function addPopupStyleOverrideRows(group, settings, connectSettings, scope, subtitles) {
    const {expander: override, rows} = addExpander(group, settings, connectSettings, {
        title: _('Override Menus and Popups Style'),
        subtitle: subtitles.override,
        key: `${scope}-style-override`,
    });
    addPopupStyleCopyButton(override, settings, scope);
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
        subtitle: subtitles.transparency,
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
        subtitle: subtitles.borderTransparency,
    });
    const {rows: blurRows} = addExpander(rows, settings, connectSettings, {
        title: _('Blur'),
        subtitle: subtitles.blur,
        key: `${scope}-blur-enabled`,
    });
    addBlurRows(blurRows, settings, connectSettings, {
        prefix: scope,
        modeSubtitle: subtitles.blurMode,
    });
    return override;
}
