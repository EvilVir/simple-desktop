// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {APPLICATION_CLICK_ANIMATION} from './applicationAnimations.js';

// The global settings of the Window Attention section: what happens, and
// the timing and size of the animation each Attention style picks.
export const WINDOW_ATTENTION_SETTINGS = Object.freeze({
    action: 'window-attention-action',
    highlightOpacity: 'window-attention-highlight-opacity',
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

// Settings that only the migration reads (styleOptionMigration.js,
// styles.js:migrateAttention): the Mark the Icon switch and its extra
// effect, and the animation that was one for every icon. The Attention
// styles draw the mark and pick the animation now.
export const RETIRED_ATTENTION_SETTINGS = Object.freeze({
    highlightEnabled: 'window-attention-highlight-enabled',
    highlightEffect: 'window-attention-highlight-effect',
    animation: 'window-attention-animation',
});

export const WINDOW_ATTENTION_ACTION = Object.freeze({
    NOTIFY: 'notify',
    FOCUS: 'focus',
    MARK: 'mark',
});

// The motions of the attention animation that grow with the Distance and
// Zoom settings (taskbarWindowAttention.js:attentionFrames). Hop was called
// Bounce before the click animations joined the list.
export const ATTENTION_MOTION = Object.freeze({
    HOP: 'hop',
    SQUEEZE: 'squeeze',
    SHAKE: 'shake',
    WIGGLE: 'wiggle',
});

// The retired global animation by its value, as the Attention animation.
export const RETIRED_ANIMATION_MOTIONS = Object.freeze({
    none: 'none',
    bounce: ATTENTION_MOTION.HOP,
    squeeze: ATTENTION_MOTION.SQUEEZE,
    shake: ATTENTION_MOTION.SHAKE,
    wiggle: ATTENTION_MOTION.WIGGLE,
});

const N_ = text => text;
const CLICK = APPLICATION_CLICK_ANIMATION;

// The animations an Attention style can pick: the click animations of the
// application icons and the motions of the old attention animation.
export const ATTENTION_ANIMATION_CHOICES = Object.freeze([
    [CLICK.NONE, N_('None')],
    [CLICK.GNOME_ZOOM_OUT, N_('GNOME Launch Zoom')],
    [CLICK.BOUNCE, N_('Bounce')],
    [CLICK.JUMP, N_('Jump')],
    [CLICK.HEARTBEAT, N_('Heartbeat')],
    [CLICK.SQUISH, N_('Squish')],
    [CLICK.JELLY, N_('Jelly')],
    [CLICK.SPIN, N_('Spin')],
    [CLICK.SPIN_3D, N_('3D Spin')],
    [CLICK.FLIP, N_('Horizontal Flip')],
    [CLICK.ROLL, N_('Roll')],
    [ATTENTION_MOTION.HOP, N_('Hop')],
    [ATTENTION_MOTION.SQUEEZE, N_('Squeeze')],
    [ATTENTION_MOTION.SHAKE, N_('Shake')],
    [ATTENTION_MOTION.WIGGLE, N_('Wiggle')],
]);

// The path the spark runs along: the edge of the button, or the outline of
// the application's icon (iconOutline.js).
export const SPARK_PATH = Object.freeze({BUTTON: 'button', ICON: 'icon'});

// The option keys of the Attention style of each place that animates: the
// animation, and for icons the spark that runs around the mark. Each place
// has keys of its own, so each style keeps its own values.
const sparkKeys = prefix => ({
    spark: `${prefix}spark-enabled`,
    sparkColor: `${prefix}spark-color`,
    sparkColorSource: `${prefix}spark-color-source`,
    sparkColorTransparency: `${prefix}spark-color-transparency`,
    sparkPath: `${prefix}spark-path`,
    sparkSize: `${prefix}spark-size`,
    sparkTrail: `${prefix}spark-trail`,
    sparkGlow: `${prefix}spark-glow`,
    borderWidth: `${prefix}border-width`,
});

export const ATTENTION_PLACE_KEYS = Object.freeze({
    // The application buttons keep the spark keys they had.
    attention: Object.freeze({
        animation: 'app-attention-animation',
        ...sparkKeys('window-attention-'),
    }),
    folderItemAttention: Object.freeze({
        animation: 'folder-item-attention-animation',
        ...sparkKeys('folder-item-attention-'),
    }),
    startMenuPinnedAttention: Object.freeze({animation: 'start-menu-attention-animation'}),
    previewItemAttention: Object.freeze({animation: 'window-preview-attention-animation'}),
    altTabItemAttention: Object.freeze({animation: 'alt-tab-attention-animation'}),
});

// The keys of the spark of an icon.
export const SPARK_FIELDS = Object.freeze(['spark', 'sparkColor', 'sparkColorSource',
    'sparkColorTransparency', 'sparkPath', 'sparkSize', 'sparkTrail', 'sparkGlow', 'borderWidth']);
