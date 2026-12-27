// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

export function createWindowsXpMenuRow({
    icon,
    title,
    subtitle = null,
    styleClass,
    arrow = null,
    wrapTitle = false,
    onHover,
    onActivate,
}) {
    const content = new St.BoxLayout({
        style_class: 'simple-taskbar-xp-start-row-content',
        x_expand: true,
    });
    icon.y_align = Clutter.ActorAlign.CENTER;
    content.add_child(icon);

    const labels = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const titleLabel = new St.Label({
        text: title,
        style_class: subtitle ? 'simple-taskbar-xp-start-caption' : null,
    });
    if (wrapTitle)
        titleLabel.clutter_text.set({line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
    labels.add_child(titleLabel);
    if (subtitle) {
        labels.add_child(new St.Label({
            text: subtitle,
            style_class: 'simple-taskbar-xp-start-subtitle',
        }));
    }
    content.add_child(labels);

    if (arrow) {
        arrow.y_align = Clutter.ActorAlign.CENTER;
        content.add_child(arrow);
    }

    const row = createWindowsXpButton({child: content, styleClass, onHover, onActivate});
    row.accessible_name = subtitle ? `${title}, ${subtitle}` : title;
    row.x_expand = true;
    return row;
}

export function createWindowsXpButton({child, styleClass, onHover, onActivate}) {
    const button = new St.Button({
        style_class: styleClass,
        reactive: true,
        can_focus: true,
        track_hover: true,
        child,
    });
    button.connect('notify::hover', () => {
        if (!button.hover)
            return;
        button.grab_key_focus();
        onHover();
    });
    button.connect('clicked', onActivate);
    return button;
}

export function connectWindowsXpKey(actor, keyval, activate) {
    actor.connect('key-press-event', (_actor, event) => {
        if (event.get_key_symbol() !== keyval)
            return Clutter.EVENT_PROPAGATE;
        activate();
        return Clutter.EVENT_STOP;
    });
}

export function createWindowsXpScrollView(params) {
    const list = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
    });
    const scrollView = new St.ScrollView({
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.EXTERNAL,
        child: list,
        x_expand: true,
        ...params,
    });
    return {scrollView, list};
}

export function revealWindowsXpRowOnFocus(scrollView, row) {
    row.connect('key-focus-in', () => {
        if (!row.hover)
            ensureActorVisibleInScrollView(scrollView, row);
    });
}

export function createWindowsXpFadingLine(styleClass) {
    const line = new St.BoxLayout({
        style_class: styleClass,
        x_expand: true,
        y_expand: false,
    });
    for (const part of ['fade-in', 'solid', 'fade-out'])
        line.add_child(new St.Widget({style_class: `simple-taskbar-xp-start-${part}`, x_expand: true}));
    return line;
}
