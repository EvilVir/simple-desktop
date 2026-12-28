// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {HIGHLIGHT_THEME, highlightTheme} from '../shared/highlightSettings.js';
import {NO_EFFECTS, connectElementStyles, elementEffects, elementStyleAssigned, elementSurface} from '../shared/elementStyle.js';
import {placeRadius} from '../shared/cornerRadius.js';
import {elementStyleKey} from '../shared/elementStylePlaces.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {placePadding, readMargin, SHOW_DESKTOP_MARGIN_KEY} from '../shared/stylePadding.js';
import {cssRgba, INSET_BORDER_FILL} from '../shared/surfaceStyle.js';
import {themedKey, withThemedSiblings} from '../shared/themedKeys.js';
import {WINDOWS_XP_PANEL_HEIGHT} from '../shared/windowsXpTheme.js';
import {
    PANEL_BUTTON_FOLLOW_KEYS,
    panelButtonFadeStyle,
    pointerOverButton,
    syncButtonStateLayer,
} from './panelButtonStateStyle.js';
import {ShowDesktopCornerArea} from './showDesktopCornerArea.js';

const CLEAR_BUTTON_FILL = ' background-color: transparent; background-gradient-direction: none; box-shadow: none;';

// The states of the style of the button. Its border is the line beside it.
const SHOW_DESKTOP_PLACES = ['showDesktopRest', 'showDesktopHover', 'showDesktopPressed', 'showDesktopShown'];

// Whether the button sits in a panel with the light theme.
function lightThemed(button) {
    return highlightTheme(button) !== HIGHLIGHT_THEME.DARK;
}

// The hover and focus look of the shell theme, an inset shadow over the button
// (.panel-button), as CSS for the fill that stands for it.
function themeShadowCss(button) {
    const shadow = button.get_stage() ? button.get_theme_node().get_box_shadow() : null;
    if (!shadow?.inset)
        return '';

    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const lengths = [shadow.xoffset, shadow.yoffset, shadow.blur, shadow.spread]
        .map(length => `${length / scale}px`).join(' ');
    const {red, green, blue, alpha} = shadow.color;
    // A quarter more reads back as the same 8-bit alpha.
    return ` box-shadow: inset ${lengths} ${cssRgba([red, green, blue, Math.min(1, (alpha + 0.25) / 255)])};`;
}

export function showDesktopPanelCorner({
    settings,
    padded = false,
    hasGeometry,
    button,
    panel,
    leftBox,
    rightBox,
    thickness,
}) {
    if (settings.get_boolean('windows-xp-theme-enabled'))
        return null;

    const box = button?.get_parent();
    if (!box)
        return null;

    const visibleChildren = box.get_children().filter(child => child.visible);
    let edge = null;
    if (hasGeometry && box === leftBox && visibleChildren[0] === button)
        edge = 'start';
    else if (hasGeometry && box === rightBox && visibleChildren.at(-1) === button)
        edge = 'end';

    // Away from the ends of the panel, and on a panel without corners, only a
    // style rounds the button, by its own radius (free). The button is then
    // measured where it is, as on a bar with padding.
    const free = !edge;
    const themeNode = panel.get_theme_node();
    return {
        edge,
        free,
        panel,
        radius: free ? 0 : themeNode.get_border_radius(St.Corner.TOPLEFT),
        border: themeNode.get_border_width(St.Side.TOP),
        thickness,
        padded: padded || free ? panel : null,
    };
}

// Where the button sits in the panel: its allocation and the allocations
// of the boxes it sits in, with their shifts. Not the transformation
// matrix: while the extension rebuilds the bar the stage waits for a new
// layout, the matrix then gives NaN and the corner drew at NaN.
function originInPanel(button, panel) {
    const origin = {x: 0, y: 0};
    for (let actor = button; actor && actor !== panel; actor = actor.get_parent()) {
        const box = actor.get_allocation_box();
        origin.x += box.x1 + actor.translation_x;
        origin.y += box.y1 + actor.translation_y;
    }
    return origin;
}

// The corner the button rounds on a bar with padding: the curve of the bar
// shrunk by the room between the button and the edges of the bar, so the
// button follows it. The button is measured where it is drawn, shifted to
// the edge of the bar included.
function paddedCorner(corner, button, vertical) {
    const panel = corner.padded;
    const origin = originInPanel(button, panel);
    // The last allocation: after a style change the size reads the
    // preferred size until the next allocation.
    const box = button.get_allocation_box();
    const [width, height] = [box.get_width(), box.get_height()];
    const start = corner.edge === 'start';
    const along = vertical
        ? start ? origin.y : panel.height - origin.y - height
        : start ? origin.x : panel.width - origin.x - width;
    const across = vertical
        ? Math.min(origin.x, panel.width - origin.x - width)
        : Math.min(origin.y, panel.height - origin.y - height);
    return {
        edge: corner.edge,
        free: corner.free,
        radius: Math.max(0, Math.round(corner.radius - Math.max(along, across, corner.border))),
        border: 0,
        thickness: Math.round(vertical ? width : height),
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
        this._drawnWidth = null;
        this._visual = null;
        this._panelCorner = null;
        this._paddedCorner = null;
        this._cornerLaterId = 0;
        this._cornerArea = null;
        this._lineLight = false;
        this._lineLeft = false;
        this._createButton();
    }

    get actor() {
        return this._button;
    }

    enable() {
        this._settings.connectObject(
            'changed::windows-xp-theme-enabled',
            () => this._syncStyle(),
            'changed::show-desktop-button-width',
            () => this._syncStyle(),
            `changed::${SHOW_DESKTOP_MARGIN_KEY}`,
            () => this._syncStyle(),
            'changed::show-desktop-button-extend-to-corner',
            () => this._syncCornerArea(),
            this
        );
        this._syncCornerArea();
        for (const key of withThemedSiblings([
            'show-desktop-button-custom-line-color-enabled',
            'show-desktop-button-custom-line-color',
        ]))
            this._settings.connectObject(`changed::${key}`, () => this._syncStyle(), this);
        for (const key of PANEL_BUTTON_FOLLOW_KEYS) {
            if (key !== 'windows-xp-theme-enabled')
                this._settings.connectObject(`changed::${key}`, () => this._syncStyle(), this);
        }
        connectElementStyles(this._settings, SHOW_DESKTOP_PLACES, () => this._syncStyle(), this);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._cornerArea?.destroy();
        this._cornerArea = null;
        if (this._cornerLaterId) {
            global.compositor.get_laters().remove(this._cornerLaterId);
            this._cornerLaterId = 0;
        }
        this._destroyButton();
        this._onReplaced = null;
        this._onClicked = null;
        this._onHoverChanged = null;
        this._extensionDir = null;
        this._settings = null;
    }

    // Extend to corner: the pointer acts on the button between it and the
    // nearest screen corner too, while the button keeps its look.
    _syncCornerArea() {
        const extend = this._settings.get_boolean('show-desktop-button-extend-to-corner');
        if (extend && !this._cornerArea) {
            this._cornerArea = new ShowDesktopCornerArea();
            this._cornerArea.attach(this._button);
        } else if (!extend && this._cornerArea) {
            this._cornerArea.destroy();
            this._cornerArea = null;
        }
    }

    setPanelCorner(corner) {
        this._panelCorner = corner;
        this._syncStyle();
    }

    // The corner of the bar the button rounds, measured again on a bar with
    // padding; null where neither the bar nor a radius of the style rounds
    // the button.
    _corner(ownRadius) {
        const corner = this._panelCorner;
        if (corner?.free && ownRadius <= 0) {
            this._paddedCorner = null;
            return null;
        }
        if (!corner?.padded)
            return corner;

        this._paddedCorner = paddedCorner(corner, this._button, panelIsVertical(this._settings));
        return this._paddedCorner;
    }

    // On a bar with padding the corner depends on where the button is, so a
    // move of the button measures it again.
    _queueCornerSync() {
        if (!this._panelCorner?.padded || this._cornerLaterId)
            return;

        this._cornerLaterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._cornerLaterId = 0;
            if (this._button && this._panelCorner?.padded && this._paddedCorner) {
                const corner = paddedCorner(this._panelCorner, this._button, panelIsVertical(this._settings));
                if (JSON.stringify(corner) !== JSON.stringify(this._paddedCorner))
                    this._syncStyle();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    replace(button) {
        const checked = button.checked;
        const oldButton = button;
        this._destroyButton();
        this._createButton();
        this._cornerArea?.attach(this._button);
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
        const highlightLayer = new St.Widget({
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
        this._visual.add_child(highlightLayer);
        this._visual.add_child(texture);
        this._visual.add_child(border);
        this._visual.add_child(iconHost);
        this._cornerFill = new St.Widget({
            style_class: 'simple-taskbar-show-desktop-fill',
        });
        this._elementLayer = new St.Widget({x_expand: true, y_expand: true, opacity: 0});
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
            () => this._onHoverChanged(this._button.hover),
            'notify::pressed', () => this._syncStyle(),
            'notify::pseudo-class', () => this._syncStyle(),
            'notify::allocation', () => this._queueCornerSync(),
            'notify::translation-x', () => this._queueCornerSync(),
            'notify::translation-y', () => this._queueCornerSync(),
            // A switch of the panel theme switches the custom line color.
            'style-changed',
            () => {
                if (this._lineLight !== lightThemed(this._button) ||
                    this._lineLeft !== this._button.has_style_class_name('simple-taskbar-show-desktop-left'))
                    this._syncStyle();
            },
            this
        );
        this._syncStyle();
    }

    _syncStyle() {
        const vertical = panelIsVertical(this._settings);
        const light = lightThemed(this._button);
        this._lineLight = light;
        if (this._settings.get_boolean('windows-xp-theme-enabled')) {
            syncStyleEffects(this._button);
            this._syncIcon(false, false);
            this._button.set_style(null);
            this._button.x_expand = false;
            this._button.y_expand = false;
            return;
        }

        // The button draws its own part only: a state the part leaves
        // unstyled shows the theme look, whatever the other buttons set
        // (it has a part of its own, styleGroupData.js showDesktop).
        const ownPlace = this._ownPlace();
        const assigned = elementStyleAssigned(this._settings, ownPlace);
        const own = assigned ? elementSurface(this._settings, ownPlace) : null;
        const surface = own;
        const effects = assigned ? elementEffects(this._settings, ownPlace) : NO_EFFECTS;
        const ownRadius = placeRadius(this._settings, ownPlace, 0);
        const corner = this._corner(ownRadius);
        // The highlight must stay mapped through states with no visible fill.
        this._syncIcon(Boolean(own || effects.shadow || effects.glow), Boolean(corner));
        const fill = surface?.custom ? CLEAR_BUTTON_FILL : '';
        // The button takes the padding of its state along the bar, also from
        // a style that sets only a padding (which counts as no style: it
        // leaves the look), and the margin its Normal style sets instead of
        // the gap of the stylesheet; a style without one keeps the gap, so
        // a Background or Border switched on moves nothing.
        const styled = elementStyleAssigned(this._settings, 'showDesktopRest');
        const padding = placePadding(this._settings, ownPlace);
        const width = this._keepUnderPointer(ownPlace, this._settings.get_int('show-desktop-button-width') +
            (padding ? vertical ? padding.top + padding.bottom : padding.left + padding.right : 0), vertical);
        const dimension = this._dimension(width, vertical);
        const margin = styled ? readMargin(this._settings, SHOW_DESKTOP_MARGIN_KEY) : null;
        const marginStyle = margin
            ? ` margin: ${margin.top}px ${margin.right}px ${margin.bottom}px ${margin.left}px;` : '';
        const customLineColor = this._settings.get_boolean(
            themedKey('show-desktop-button-custom-line-color-enabled', light)
        );
        const lineColor = customLineColor
            ? this._settings.get_string(themedKey('show-desktop-button-custom-line-color', light))
            : null;
        // A style with a line gives it its width; a style with Border off
        // draws none.
        const lineWidth = !styled ? 1 : customLineColor
            ? this._settings.get_int(elementStyleKey('showDesktopRest', 'borderWidth')) : 0;
        this._button.x_expand = vertical;
        this._button.y_expand = !vertical;
        const left = this._button.has_style_class_name('simple-taskbar-show-desktop-left');
        this._lineLeft = left;
        if (corner) {
            // Away from the end of the bar the line keeps its room beside the
            // fill, as without a radius.
            const lineRoom = corner.free ? lineWidth || 1 : 0;
            const buttonStyle = `${lineRoom ? this._dimension(width + lineRoom, vertical) : dimension} border-width: 0;` +
                `${marginStyle}${fill || ' background-color: transparent;'}`;
            this._button.set_style(buttonStyle);
            // St draws the shadow of the shell theme on a button without a
            // border or a fill only past some radius, so a radius of its own
            // must neither lose it nor, in the corner of the bar, add it.
            const shadow = corner.free && !surface?.custom ? themeShadowCss(this._button) : '';
            this._syncCornerVisual(corner.free ? {...corner, edge: left ? 'start' : 'end'} : corner,
                width, vertical, lineColor, surface, false, lineWidth, effects, ownRadius, lineRoom, shadow);
            if (ownRadius > 0)
                this._button.set_style(`${buttonStyle} box-shadow: none;`);
            return;
        }

        const side = vertical ? left ? 'bottom' : 'top' : left ? 'right' : 'left';
        // Border off draws no line in the room the theme line takes, so
        // nothing beside the button moves.
        const lineStyle = lineWidth === 0 ? ' border-color: transparent;'
            : lineWidth !== 1 ? ` border-${side}-width: ${lineWidth}px;` : '';
        this._button.set_style(dimension + (lineColor ? ` border-color: ${lineColor};` : '') + lineStyle +
            marginStyle + fill);
        this._syncElementLayer(surface, 'border-radius: 0;', false, effects);
    }

    _dimension(width, vertical) {
        return vertical
            ? `height: ${width}px; min-height: ${width}px;`
            : `width: ${width}px; min-width: ${width}px;`;
    }

    // The width to draw a state with: the one drawn before while the pointer
    // would end up beside the narrower button, which would lose the press or
    // the hover and grow back under the pointer, over and over (N36; the other
    // buttons: panelButtonPaddingController.js:_keepUnderPointer).
    _keepUnderPointer(place, width, vertical) {
        const last = this._drawnWidth;
        if (last?.place === place && last.wanted === width && last.vertical === vertical)
            return last.width;

        this._drawnWidth = {place, wanted: width, vertical, width};
        if (!last || last.vertical !== vertical || last.place === place || last.width <= width ||
            place === 'showDesktopRest' || !pointerOverButton(this._button))
            return width;

        // Checked before anything is painted.
        this._button.set_style(this._dimension(width, vertical));
        if (!pointerOverButton(this._button))
            this._drawnWidth.width = last.width;
        return this._drawnWidth.width;
    }

    _syncElementLayer(surface, radiusStyle, fade, effects, end = null) {
        const layer = this._elementLayer;
        syncButtonStateLayer(layer, null, surface, radiusStyle, {fade});
        if (!surface?.custom && (effects.shadow || effects.glow))
            layer.set_style(radiusStyle);
        // The clipped corner visual contains the shape, but the button
        // paints the shadow outside it.
        syncStyleEffects(this._button, effects, layer, end);
    }

    _syncIcon(useElementLayer, corner) {
        const parent = this._elementLayer.get_parent();
        if (corner !== (parent === this._cornerVisual)) {
            if (parent === this._button)
                this._button.child = null;
            else if (parent)
                parent.remove_child(this._elementLayer);

            if (corner)
                this._cornerVisual.insert_child_below(this._elementLayer, this._cornerLine);
            else {
                this._elementLayer.set_position(0, 0);
                this._elementLayer.set_size(-1, -1);
            }
        }
        if (this._settings.get_boolean('windows-xp-theme-enabled'))
            this._button.child = this._visual;
        else
            this._button.child = corner ? this._cornerVisual : useElementLayer ? this._elementLayer : null;
    }

    // The state of the style of the button: pressed, with the desktop
    // shown, hovered or at rest.
    _ownPlace() {
        const button = this._button;
        if (button.pressed)
            return 'showDesktopPressed';
        if (button.checked)
            return 'showDesktopShown';
        return button.hover || button.has_style_pseudo_class('focus') ? 'showDesktopHover' : 'showDesktopRest';
    }

    // Draws the button in the corner of the bar. A radius of its own rounds
    // its other corners too, and the corners of the bar no less than the bar
    // does.
    _syncCornerVisual(corner, width, vertical, lineColor, surface, fade, lineWidth, effects, ownRadius, lineRoom, shadow) {
        const {edge, radius, border, thickness} = corner;
        const extent = thickness - border * 2;
        const barCorner = Math.max(0, Math.min(radius, thickness / 2) - border);
        const cornerRadius = Math.max(barCorner, Math.min(ownRadius, width / 2, extent / 2));
        // What the curve of the bar leaves of the button for its inner corners.
        const innerRadius = Math.min(ownRadius, Math.max(0, width - cornerRadius), extent / 2);
        const start = edge === 'start';
        const fillLength = Math.max(width, cornerRadius);
        // Over the fill the line stays between its rounded corners.
        const lineInset = width >= cornerRadius ? lineRoom ? 0 : innerRadius
            : Math.ceil(cornerRadius - Math.sqrt(cornerRadius ** 2 - (cornerRadius - width) ** 2));
        const corners = vertical
            ? [start, start, !start, !start]
            : [start, !start, !start, start];
        const radii = corners.map(rounded => `${rounded ? cornerRadius : innerRadius}px`).join(' ');
        const fillOffset = start ? 0 : lineRoom + width - fillLength;
        const lineOffset = start ? lineRoom + width - lineWidth : 0;
        const [x, y, fillWidth, fillHeight] = vertical
            ? [0, fillOffset, extent, fillLength]
            : [fillOffset, 0, fillLength, extent];
        for (const layer of [this._cornerFill, this._elementLayer]) {
            layer.set_position(x, y);
            layer.set_size(fillWidth, fillHeight);
        }
        if (vertical) {
            this._cornerLine.set_position(lineInset, lineOffset);
            this._cornerLine.set_size(extent - lineInset * 2, lineWidth);
        } else {
            this._cornerLine.set_position(lineOffset, lineInset);
            this._cornerLine.set_size(lineWidth, extent - lineInset * 2);
        }
        const radiusStyle = `border-radius: ${radii};`;
        const fillStyle = radiusStyle + (surface?.custom ? CLEAR_BUTTON_FILL : '') + panelButtonFadeStyle(fade);
        this._cornerFill.set_style(fillStyle);
        if (shadow) {
            const unseenFill = this._cornerFill.get_theme_node().get_background_color().alpha === 0;
            this._cornerFill.set_style(`${fillStyle} ${unseenFill ? INSET_BORDER_FILL : ''}${shadow}`);
        }
        // The layer is as long as the curve of the bar, which the button can
        // be too narrow for: the effects follow the part the button shows,
        // as the fill does.
        const direction = start ? -1 : 1;
        this._syncElementLayer(surface, radiusStyle, fade, effects, barCorner > 0 ? {
            direction: vertical ? [0, direction] : [direction, 0],
            radius: cornerRadius,
            innerRadius,
            bar: this._panelCorner.panel,
        } : null);
        this._cornerLine.set_style(lineColor ? `background-color: ${lineColor};` : null);
    }

    _destroyButton() {
        this._cornerArea?.detach();
        if (this._button.hover)
            this._onHoverChanged(false);
        this._button.disconnectObject(this);
        this._button.child = null;
        this._elementLayer.destroy();
        this._elementLayer = null;
        this._visual.destroy();
        this._visual = null;
        this._cornerVisual.destroy();
        this._cornerVisual = null;
        this._cornerFill = null;
        this._cornerLine = null;
        this._button.destroy();
        this._button = null;
        this._drawnWidth = null;
    }
}
