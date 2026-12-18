// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Window previews" and "Alt-Tab" groups (see styleOptions.js for the shape of
// a page).

import {ALT_TAB_GRID_SPACING, POPUP_SPACING_KEYS} from '../popupSpacing.js';
import {attentionPage} from './attention.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;
const GRID_ALT_TAB = {requires: ['grid-alt-tab-enabled', true, N_('Needs Grid Alt-Tab')]};

export const WINDOW_MINIATURE_HEIGHT_KEY = 'window-preview-miniature-max-height';
export const WINDOW_MINIATURE_WIDTH_KEY = 'window-preview-miniature-max-width';
export const ALT_TAB_MAX_HEIGHT_KEY = 'grid-alt-tab-max-card-size';
export const ALT_TAB_MAX_WIDTH_KEY = 'grid-alt-tab-max-card-width';
export const ALT_TAB_ENHANCED_KEY = 'grid-alt-tab-enhanced-style';
export const ALT_TAB_ICON_VISIBLE_KEY = 'grid-alt-tab-icon-visible';
export const ALT_TAB_ICON_SIZE_KEY = 'grid-alt-tab-icon-size';
export const ALT_TAB_ICON_POSITION_KEY = 'grid-alt-tab-icon-position';
export const ALT_TAB_ICON_X_ALIGN_KEY = 'grid-alt-tab-icon-x-align';
export const ALT_TAB_ICON_Y_ALIGN_KEY = 'grid-alt-tab-icon-y-align';
export const ALT_TAB_ICON_KEYS = Object.freeze({
    visible: ALT_TAB_ICON_VISIBLE_KEY, size: ALT_TAB_ICON_SIZE_KEY, position: ALT_TAB_ICON_POSITION_KEY,
    horizontal: ALT_TAB_ICON_X_ALIGN_KEY, vertical: ALT_TAB_ICON_Y_ALIGN_KEY,
});
export const WINDOW_PREVIEW_ICON_KEYS = Object.freeze({
    visible: 'window-preview-icon-visible', size: 'window-preview-icon-size', position: 'window-preview-icon-position',
    horizontal: 'window-preview-icon-x-align', vertical: 'window-preview-icon-y-align',
});

// A size whose leftmost position (0) leaves it as the popup has it.
const maxSize = (key, title, subtitle, lower, upper, extra = {}) => ({
    key, title, subtitle, kind: 'popup-size', lower, upper, step: 10, defaultLabel: N_('No limit'),
    valid: value => Number.isInteger(value) && value >= lower && value <= upper, ...extra,
});

function sizePage(height, width, minimumHeight, maximumWidth, extra = {}) {
    return {id: 'size', title: N_('Size'), look: 'first', groups: [
        {title: N_('Size'), options: [
            maxSize(height, N_('Maximum height'),
                N_('Largest miniature height; each window keeps its shape'), minimumHeight, 1000, extra),
            maxSize(width, N_('Maximum width'),
                N_('Largest miniature width; each window keeps its shape'), 0, maximumWidth, extra),
        ]},
    ]};
}

function iconPage({visible, size, position, horizontal, vertical}, extra = {}) {
    const iconShown = value => value(visible);
    const iconOverPreview = value => iconShown(value) && value(position) === 'preview';
    const align = (key, title, start, end) => ({key, title, kind: 'choice',
        choices: [['start', start], ['center', N_('Center')], ['end', end]],
        ...extra, visible: iconOverPreview});
    return {id: 'icon', title: N_('Icon'), look: 'first', groups: [
        {title: N_('Icon'), options: [
            {key: visible, title: N_('Show icon'), kind: 'bool', ...extra},
            {key: size, title: N_('Size'), kind: 'int', lower: 8, upper: 128, unit: 'px',
                ...extra, visible: iconShown},
            {key: position, title: N_('Position'), kind: 'choice', choices: [
                ['title', N_('Beside the title')], ['preview', N_('Over the preview')],
            ], ...extra, visible: iconShown},
            align(horizontal, N_('Horizontal'), N_('Left'), N_('Right')),
            align(vertical, N_('Vertical'), N_('Top'), N_('Bottom')),
        ]},
    ]};
}

export const PAGES = {
    'windowPopups-miniatures': [sizePage(WINDOW_MINIATURE_HEIGHT_KEY, WINDOW_MINIATURE_WIDTH_KEY, 0, 1000)],
    'altTab-miniatures': [sizePage(ALT_TAB_MAX_HEIGHT_KEY, ALT_TAB_MAX_WIDTH_KEY, 60, 2000, GRID_ALT_TAB)],
    'windowPopups-popups': [
        {id: 'previews', title: N_('Previews'), groups: [
            {title: N_('Previews'), options: [
                {key: 'window-preview-offset', enabledKey: 'window-preview-offset-enabled', kind: 'off-slider',
                    title: N_('Custom preview distance'),
                    subtitle: N_('Distance of the preview from the icon; negative values tuck it under the icons'),
                    lower: -128, upper: 128, unit: 'px'},
                {key: 'window-preview-enhanced-style', title: N_('Enhanced'), kind: 'bool',
                    subtitle: N_('Use a more spacious style for the preview box')},
                spacingOption(POPUP_SPACING_KEYS.preview, N_('Spacing'),
                    N_('Space between the window previews'), 80,
                    settings => settings.get_boolean('window-preview-enhanced-style') ? 11 : 8),
            ]},
        ]},
    ],
    'altTab-icons': [iconPage(ALT_TAB_ICON_KEYS, GRID_ALT_TAB)],
    'windowPopups-icons': [iconPage(WINDOW_PREVIEW_ICON_KEYS)],
    'altTab-popups': [
        {id: 'previews', title: N_('Previews'), groups: [
            {title: N_('Previews'), options: [
                {key: ALT_TAB_ENHANCED_KEY, title: N_('Enhanced'), kind: 'bool',
                    subtitle: N_('Use a more spacious style for the preview box'), ...GRID_ALT_TAB},
                spacingOption(ALT_TAB_GRID_SPACING, N_('Spacing'),
                    N_('Space between the window cards of the Alt-Tab grid'), 96, [12, 12], GRID_ALT_TAB),
            ]},
        ]},
    ],
    'windowPopups-cards': [attentionPage('previewItemAttention')],
    'altTab-cards': [attentionPage('altTabItemAttention')],
};
