// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const N_ = text => text;

// The first option of every surface effect but Iridescent, whose own Strength
// scales its body and its edge each: the opacity of the whole effect, its edge
// light included.
// The base multiplies what each pass draws by it (effect_share). A style keeps
// it only below its default, so an effect stored without it is a whole one.
export const STRENGTH = Object.freeze({
    name: 'strength', title: N_('Strength'), subtitle: N_('Opacity of the whole effect'),
    kind: 'int', lower: 0, upper: 100, unit: '%', default: 100, leftOut: true,
});
