// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Attention page of a part with an Attention state (see styleOptions.js
// for the shape of a page): the animation that repeats while a window wants
// attention, and on icons the spark that runs around the mark.

import {ATTENTION_ANIMATION_CHOICES, ATTENTION_PLACE_KEYS, SPARK_PATH} from '../windowAttentionSettings.js';

const N_ = text => text;

// The sources of the spark color, as the style colors name them
// (styleSectionRows.js:COLOR_SOURCES).
const SPARK_COLOR_SOURCES = [['custom', N_('Custom')], ['dominant', N_('Icon Dominant')],
    ['accent', N_('Accent')], ['none', N_('None')]];
// Those without a color dialog, which take a transparency of their own.
const FADED_SOURCES = ['dominant', 'accent'];

const SPARK_PATHS = [[SPARK_PATH.BUTTON, N_('Button edge')], [SPARK_PATH.ICON, N_('Icon edge')]];

function sparkOption(keys) {
    return {key: keys.spark, title: N_('Spark'),
        subtitle: N_('A spark runs around the border each time the animation plays'), kind: 'switch', children: [
            {key: keys.sparkPath, title: N_('Spark path'), kind: 'choice', choices: SPARK_PATHS},
            {key: keys.sparkColor, title: N_('Spark color'), kind: 'color-source', choices: SPARK_COLOR_SOURCES,
                relatedKeys: [{key: keys.sparkColorSource,
                    valid: value => SPARK_COLOR_SOURCES.some(([source]) => source === value)}]},
            {key: keys.sparkColorTransparency, title: N_('Color transparency'), kind: 'int', lower: 0, upper: 100,
                unit: '%', visible: value => FADED_SOURCES.includes(value(keys.sparkColorSource))},
            {key: keys.sparkSize, title: N_('Spark size'), kind: 'int', lower: 1, upper: 40, unit: 'px'},
            {key: keys.sparkTrail, title: N_('Trail length'), kind: 'int', lower: 0, upper: 200, unit: '%'},
            {key: keys.sparkGlow, title: N_('Spark glow'), kind: 'int', lower: 0, upper: 100, unit: '%'},
            {key: keys.borderWidth, title: N_('Border width'), kind: 'int', lower: 1, upper: 16, unit: 'px'},
        ]};
}

// The page of the place whose style holds the options.
export function attentionPage(placeId) {
    const keys = ATTENTION_PLACE_KEYS[placeId];
    return {id: 'attention', title: N_('Attention'), state: 'attention', groups: [
        {title: N_('Attention'), options: [
            {key: keys.animation, title: N_('Animation'),
                subtitle: N_('Plays while the window wants attention, timed in Window Attention'),
                kind: 'choice', choices: ATTENTION_ANIMATION_CHOICES},
            ...keys.spark ? [sparkOption(keys)] : [],
        ]},
    ]};
}
