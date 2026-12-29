// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const DEFAULT_PANEL_BACKGROUND = Object.freeze({
    dark: Object.freeze([24, 24, 27]),
    light: Object.freeze([224, 229, 238]),
});

export function appendStyle(baseStyle, addition) {
    const base = baseStyle ?? '';
    if (!base)
        return addition;

    return base.trimEnd().endsWith(';')
        ? `${base} ${addition}`
        : `${base}; ${addition}`;
}

export function setStylePseudoClass(actor, pseudoClass, enabled) {
    if (enabled)
        actor.add_style_pseudo_class(pseudoClass);
    else
        actor.remove_style_pseudo_class(pseudoClass);
}

export function setStyleClass(actor, styleClass, present) {
    if (present === actor.has_style_class_name(styleClass))
        return;

    if (present)
        actor.add_style_class_name(styleClass);
    else
        actor.remove_style_class_name(styleClass);
}

export function removeStyleClasses(actor, styleClasses) {
    const current = actor.get_style_class_name();
    if (!current)
        return;

    const kept = current.split(/\s+/).filter(styleClass => !styleClasses.includes(styleClass)).join(' ');
    if (kept !== current)
        actor.set_style_class_name(kept);
}
