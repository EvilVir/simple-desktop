// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {HIGHLIGHT_THEME, highlightTheme} from '../shared/classicHighlightSettings.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {styleSignal} from '../shared/styleService.js';
import {cssRgba, surfaceCss} from '../shared/surfaceStyle.js';
import {WINDOWS_XP_PANEL_HEIGHT} from '../shared/windowsXpTheme.js';

const LEFT_CLASS = 'simple-taskbar-show-desktop-left';
// The separator line is one side of the border of the button, the side that
// faces the rest of the panel.
const LINE_SIDES = Object.freeze({
    horizontal: Object.freeze({start: 'left', end: 'right'}),
    vertical: Object.freeze({start: 'top', end: 'bottom'}),
});

// Whether the button sits in a panel with the light theme.
function lightThemed(button) {
    return highlightTheme(button) !== HIGHLIGHT_THEME.DARK;
}

export function showDesktopPanelCorner({
    settings,
    hasGeometry,
    button,
    panel,
    leftBox,
    rightBox,
    thickness,
}) {
    if (!hasGeometry || settings.get_boolean('windows-xp-theme-enabled'))
        return null;

    const box = button?.get_parent();
    if (!box)
        return null;

    const visibleChildren = box.get_children().filter(child => child.visible);
    let edge = null;
    if (box === leftBox && visibleChildren[0] === button)
        edge = 'start';
    else if (box === rightBox && visibleChildren.at(-1) === button)
        edge = 'end';
    if (!edge)
        return null;

    const themeNode = panel.get_theme_node();
    return {
        edge,
        radius: themeNode.get_border_radius(St.Corner.TOPLEFT),
        border: themeNode.get_border_width(St.Side.TOP),
        thickness,
    };
}

export class ShowDesktopButtonController {
    constructor(settings, extensionDir, onClicked, onReplaced, onHoverChanged) {
        this._settings = settings;
        this._extensionDir = extensionDir;
        this._onClicked = onClicked;
        this._onReplaced = onReplaced;
        this._onHoverChanged = onHoverChanged;
        this._button = null;
        this._visual = null;
        this._panelCorner = null;
        this._styleState = null;
        this._createButton();
    }

    get actor() {
        return this._button;
    }

    enable() {
        this._settings.connectObject(
            'changed::windows-xp-theme-enabled',
            () => {
                this._syncIcon();
                this._syncStyle();
            },
            'changed::show-desktop-button-width',
            () => this._syncStyle(),
            'changed::show-desktop-button-invisible',
            () => this._syncStyle(),
            styleSignal('showDesktop'),
            () => this._syncStyle(),
            this
        );
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._destroyButton();
        this._onReplaced = null;
        this._onClicked = null;
        this._onHoverChanged = null;
        this._extensionDir = null;
        this._settings = null;
    }

    setPanelCorner(corner) {
        this._panelCorner = corner;
        this._syncIcon();
        this._syncStyle();
    }

    replace(button) {
        const checked = button.checked;
        const oldButton = button;
        this._destroyButton();
        this._createButton();
        this._button.checked = checked;
        this._onReplaced(this._button, oldButton);
        this._onHoverChanged(this._button.hover);
        return this._button;
    }

    _createButton() {
        const icon = new St.Icon({
            gicon: new Gio.FileIcon({
                file: this._extensionDir
                    .get_child('icons')
                    .get_child('taskbar')
                    .get_child('xp')
                    .get_child('desktop.png'),
            }),
            icon_size: 16,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        icon.translation_y = 1;
        const glass = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-glass',
            x: 2,
            y: 5,
            width: 26,
            height: 21,
        });
        const texture = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-texture',
            x: 2,
            y: 5,
            width: 26,
            height: 21,
        });
        texture.set_style('background-size: 26px 21px;');
        const border = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-border',
            x: 0,
            y: 3,
            width: 30,
            height: 25,
        });
        const iconHost = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x: 0,
            y: 0,
            width: 30,
            height: WINDOWS_XP_PANEL_HEIGHT,
        });
        iconHost.add_child(icon);
        this._visual = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            width: 30,
            height: WINDOWS_XP_PANEL_HEIGHT,
            clip_to_allocation: false,
        });
        this._visual.add_child(glass);
        this._visual.add_child(texture);
        this._visual.add_child(border);
        this._visual.add_child(iconHost);
        this._cornerFill = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-fill',
        });
        this._cornerLine = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-line',
        });
        this._cornerVisual = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
            clip_to_allocation: true,
        });
        this._cornerVisual.add_child(this._cornerFill);
        this._cornerVisual.add_child(this._cornerLine);
        this._button = new St.Button({
            style_class: 'panel-button simple-taskbar-show-desktop',
            reactive: true,
            can_focus: true,
            track_hover: true,
            toggle_mode: true,
            accessible_name: _('Show desktop'),
        });
        this._button.connectObject(
            'clicked',
            () => this._onClicked(),
            'notify::hover',
            () => {
                this._onHoverChanged(this._button.hover);
                this._syncStyle();
            },
            'notify::checked',
            () => this._syncStyle(),
            // A switch of the panel theme or of the side of the button moves
            // the line of the style.
            'style-changed',
            () => {
                if (this._styleState !== this._currentStyleState())
                    this._syncStyle();
            },
            this
        );
        this._syncIcon();
        this._syncStyle();
    }

    _syncIcon() {
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            this._button.child = this._visual;
        else
            this._button.child = this._panelCorner ? this._cornerVisual : null;
    }

    // What the look of the button depends on besides the settings.
    _currentStyleState() {
        return [
            lightThemed(this._button),
            this._button.has_style_class_name(LEFT_CLASS),
        ].join('|');
    }

    // Without a style the stylesheet draws the button. A style draws the
    // background at rest, leaving the hovered and checked look to the
    // stylesheet, and its border is the separator line.
    _syncStyle() {
        const vertical = panelIsVertical(this._settings);
        this._styleState = this._currentStyleState();
        if (this._settings.get_boolean('windows-xp-theme-enabled')) {
            this._button.set_style(null);
            this._button.x_expand = false;
            this._button.y_expand = false;
            return;
        }

        const width = this._settings.get_int('show-desktop-button-width');
        const dimension = vertical
            ? `height: ${width}px; min-height: ${width}px;`
            : `width: ${width}px; min-width: ${width}px;`;
        const invisible = this._settings.get_boolean('show-desktop-button-invisible');
        const surface = this._settings.styles.surface('showDesktop', {
            light: lightThemed(this._button),
        });
        const line = invisible
            ? {color: 'transparent', width: null}
            : {
                color: surface?.border ? cssRgba(surface.border) : null,
                width: surface?.borderWidth ?? null,
            };
        const background = surface?.start && !invisible &&
            !this._button.hover && !this._button.checked
            ? surfaceCss({start: surface.start, end: surface.end, direction: surface.direction})
            : '';
        this._button.x_expand = vertical;
        this._button.y_expand = !vertical;
        if (this._panelCorner) {
            this._button.set_style(`${dimension} border-width: 0; background-color: transparent;`);
            this._syncCornerVisual(width, vertical, line, background);
            return;
        }

        const side = LINE_SIDES[vertical ? 'vertical' : 'horizontal'][
            this._button.has_style_class_name(LEFT_CLASS) ? 'end' : 'start'];
        this._button.set_style(
            dimension +
            (line.color ? ` border-color: ${line.color};` : '') +
            (line.width !== null ? ` border-${side}-width: ${line.width}px;` : '') +
            (background ? ` ${background}` : '')
        );
    }

    _syncCornerVisual(width, vertical, line, background) {
        const {edge, radius, border, thickness} = this._panelCorner;
        const cornerRadius = Math.max(0, Math.min(radius, thickness / 2) - border);
        const extent = thickness - border * 2;
        const start = edge === 'start';
        const lineWidth = line.width ?? 1;
        const fillLength = Math.max(width, cornerRadius);
        const lineInset = width >= cornerRadius ? 0
            : Math.ceil(cornerRadius - Math.sqrt(cornerRadius ** 2 - (cornerRadius - width) ** 2));
        const corners = vertical
            ? [start, start, !start, !start]
            : [start, !start, !start, start];
        const radii = corners.map(rounded => `${rounded ? cornerRadius : 0}px`).join(' ');
        const fillOffset = start ? 0 : width - fillLength;
        const lineOffset = start ? width - lineWidth : 0;
        if (vertical) {
            this._cornerFill.set_position(0, fillOffset);
            this._cornerFill.set_size(extent, fillLength);
            this._cornerLine.set_position(lineInset, lineOffset);
            this._cornerLine.set_size(extent - lineInset * 2, lineWidth);
        } else {
            this._cornerFill.set_position(fillOffset, 0);
            this._cornerFill.set_size(fillLength, extent);
            this._cornerLine.set_position(lineOffset, lineInset);
            this._cornerLine.set_size(lineWidth, extent - lineInset * 2);
        }
        this._cornerFill.set_style(`border-radius: ${radii};${background ? ` ${background}` : ''}`);
        this._cornerLine.visible = lineWidth > 0;
        this._cornerLine.set_style(line.color ? `background-color: ${line.color};` : null);
    }

    _destroyButton() {
        if (this._button.hover)
            this._onHoverChanged(false);
        this._button.disconnectObject(this);
        this._button.child = null;
        this._visual.destroy();
        this._visual = null;
        this._cornerVisual.destroy();
        this._cornerVisual = null;
        this._cornerFill = null;
        this._cornerLine = null;
        this._button.destroy();
        this._button = null;
    }
}
