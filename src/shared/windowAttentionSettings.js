// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const WINDOW_ATTENTION_SETTINGS = Object.freeze({
    action: 'window-attention-action',
    highlightEnabled: 'window-attention-highlight-enabled',
    highlightEffect: 'window-attention-highlight-effect',
    highlightCustomColor: 'window-attention-highlight-custom-color',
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

export const WINDOW_ATTENTION_ANIMATION = Object.freeze({
    NONE: 'none',
    BOUNCE: 'bounce',
    SQUEEZE: 'squeeze',
    SHAKE: 'shake',
    WIGGLE: 'wiggle',
});
