// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const WINDOW_ATTENTION_SETTINGS = Object.freeze({
    action: 'window-attention-action',
    highlightEffect: 'window-attention-highlight-effect',
    effectColorSource: 'window-attention-effect-color-source',
    highlightColor: 'window-attention-highlight-color',
    highlightOpacity: 'window-attention-highlight-opacity',
    animation: 'window-attention-animation',
    animateHighlight: 'window-attention-animate-highlight',
    repeatCount: 'window-attention-repeat-count',
    repeatInterval: 'window-attention-repeat-interval',
    animationSpeed: 'window-attention-animation-speed',
    animationDistance: 'window-attention-animation-distance',
    animationZoom: 'window-attention-animation-zoom',
});

export const WINDOW_ATTENTION_SETTING_KEYS = Object.freeze(
    Object.values(WINDOW_ATTENTION_SETTINGS)
);

export const WINDOW_ATTENTION_ACTION = Object.freeze({
    NOTIFY: 'notify',
    FOCUS: 'focus',
    MARK: 'mark',
});

export const WINDOW_ATTENTION_HIGHLIGHT_EFFECT = Object.freeze({
    NONE: 'none',
    GLOW: 'glow',
    LINE: 'line',
    BORDER: 'border',
});

// Where the color of the extra effect comes from: the running indicator of
// the icon, the custom color, the dominant color of the icon or the accent
// color of GNOME.
export const WINDOW_ATTENTION_EFFECT_COLOR_SOURCE = Object.freeze({
    INDICATOR: 'indicator',
    CUSTOM: 'custom',
    DOMINANT: 'dominant',
    ACCENT: 'accent',
});

export const WINDOW_ATTENTION_ANIMATION = Object.freeze({
    NONE: 'none',
    BOUNCE: 'bounce',
    SQUEEZE: 'squeeze',
    SHAKE: 'shake',
    WIGGLE: 'wiggle',
});
