// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const HIGHLIGHT_FADE_DURATION_KEY = 'highlight-transition-duration';

// As long as the look of a highlight with a style takes to fade into the look
// of another state. A live binding: the extension keeps it at the user's
// setting, so every importer reads the current value.
export let HIGHLIGHT_FADE_DURATION = 150;

export function setHighlightFadeDuration(duration) {
    HIGHLIGHT_FADE_DURATION = Math.max(0, duration);
}

// The CSS that makes an inline style fade into the next one.
export function highlightFadeCss() {
    return `transition-duration: ${HIGHLIGHT_FADE_DURATION}ms; `;
}
