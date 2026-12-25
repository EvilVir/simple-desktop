// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MINIMUM_HOVER_INSET, panelButtonHoverInset, taskbarHeightFollowsIcons} from '../shared/panelSizing.js';
import {appendStyle} from '../shared/styleUtils.js';
import {panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {barPadding, barSides} from '../shared/barShape.js';
import {
    BAR_MARGIN_KEY, BAR_PADDING_KEY, OTHER_BUTTON_PADDING_KEY, paddingKeysOf, placePadding,
} from '../shared/stylePadding.js';
import {floatingPanelEndGaps} from './panelGeometry.js';
import {clampPaddingPair} from '../shared/appButtonShape.js';
import {setBarCrossPadding} from './panelLayout.js';
import {PanelButtonCornerRadiusController} from './panelButtonCornerRadiusController.js';
import {PanelButtonHighlightLayer} from './panelButtonHighlightLayer.js';
import {connectElementStyles} from '../shared/elementStyle.js';
import {connectChangesOnce} from '../shared/settingsUtils.js';
import {surfaceEffectKeys} from '../shared/surfaceEffectPlaces.js';
import {
    MENU_BUTTON_ELEMENT_PLACES,
    PLAIN_BUTTON_ELEMENT_PLACES,
    pointerOverButton,
} from './panelButtonStateStyle.js';
import {PanelIconSizeController} from './panelIconSizeController.js';
import {
    dynamicTaskbarEnabled,
    panelButtonPaddingKey,
} from '../shared/panelModeSettings.js';

const AUTOMATIC_PADDING = -1;
const AUTOMATIC_FALLBACK_PADDING = 3;
const STATUS_ICON_CLASS = 'system-status-icon';
const SHOW_DESKTOP_CLASS = 'simple-taskbar-show-desktop';
const SELF_SIZED_BUTTON_CLASS = 'simple-taskbar-start';
const DEFAULT_BUTTON_PADDING_CLASS =
    'simple-taskbar-default-panel-button-padding';
const HOVER_INSET_CLASS_PREFIX =
    'simple-taskbar-panel-button-hover-inset-';
const JUST_PERFECTION_BUTTON_PADDING_PREFIX =
    'just-perfection-api-panel-button-padding-size';
const ICON_HORIZONTAL_PADDING_STYLE =
    'padding-left: 0; padding-right: 0;';
const OTHER_BUTTON_PLACES = {
    normal: 'menuButtonRest',
    hover: 'menuButtonHover',
    pressed: 'menuButtonPressed',
    active: 'menuButtonOpenRest',
};
let paddingStylesheetId = 0;

function shapePaddingKey(sp) {
    return sp ? `${sp.top},${sp.right},${sp.bottom},${sp.left}` : '';
}

function panelEdgeSides(box, vertical) {
    if (vertical)
        return ['top', 'bottom'];

    return box.get_text_direction() === Clutter.TextDirection.RTL
        ? ['right', 'left']
        : ['left', 'right'];
}

export function syncPanelSidePadding(boxes, startButtonController, settings, touched, padding, applyPadding, crossPadding = null) {
    const [startBox, , endBox] = boxes;
    const vertical = panelIsVertical(settings);
    const [startSide, endSide] = panelEdgeSides(startBox, vertical);
    const styled = barPadding(settings, touched);
    const startPadding = styled?.[startSide] ?? padding;
    const endPadding = styled?.[endSide] ?? padding;
    const {edge, inner} = barSides(panelPosition(settings));
    const [crossStart, crossEnd] = edge === 'top' || edge === 'left' ? [edge, inner] : [inner, edge];
    const [start, end] = crossPadding ?? [styled?.[crossStart] ?? 0, styled?.[crossEnd] ?? 0];
    for (const box of boxes)
        setBarCrossPadding(box, start, end, crossPadding === null);
    if (styled && crossPadding) {
        startButtonController.setEdgePadding(null, 0);
        applyPadding(startBox, startSide, null, startPadding);
        applyPadding(endBox, endSide, null, endPadding);
        return;
    }
    const visibleChildren = box => box.get_children().filter(child => child.visible);
    const startItem = visibleChildren(startBox)[0];
    const endItem = visibleChildren(endBox).at(-1);
    const startButton = startButtonController.panelActor;
    const startButtonAtStart = startItem === startButton;
    const startButtonAtEnd = endItem === startButton;
    startButtonController.setEdgePadding(startButtonAtStart ? startSide : startButtonAtEnd ? endSide : null,
        startButtonAtEnd ? endPadding : startPadding);
    applyPadding(startBox, startSide, startItem, startButtonAtStart ? 0 : startPadding);
    applyPadding(endBox, endSide, endItem, startButtonAtEnd ? 0 : endPadding);
}

export class PanelButtonPaddingController {
    constructor(
        settings,
        panelActor,
        panelBoxes,
        getQuickSettingsIndicators,
        getPanelHeight,
        getPanelEdgeGap,
        startButtonController,
        getIconSize,
        onBarPaddingChanged
    ) {
        this._settings = settings;
        this._panelActor = panelActor;
        this._panelBoxes = panelBoxes;
        this._getQuickSettingsIndicators = getQuickSettingsIndicators;
        this._getPanelHeight = getPanelHeight;
        this._onBarPaddingChanged = onBarPaddingChanged;
        this._crossPadding = [0, 0];
        this._getPanelEdgeGap = getPanelEdgeGap;
        this._startButtonController = startButtonController;
        this._styledActors = new Map();
        this._hoverInsetClass = null;
        this._hoverInset = MINIMUM_HOVER_INSET;
        this._highlightLayer = new PanelButtonHighlightLayer(settings, panelBoxes, getPanelHeight, getIconSize, button => {
            if (this._shapeActors.has(button))
                this._syncShapeActor(button);
            this._iconSizes.pressChanged(button);
        });
        panelActor.insert_child_below(this._highlightLayer, null);
        this._cornerRadiusController = new PanelButtonCornerRadiusController(
            settings, panelBoxes, () => panelButtonHoverInset(this._getPanelHeight()),
            (actor, highlighted) => this._highlightLayer.setTracked(actor, highlighted),
            undefined,
            () => this._highlightLayer._hasMenuElementEffects || this._highlightLayer._hasPlainElementEffects
        );
        this._appliedVertical = null;
        this._edgeBoxStyles = new Map();
        this._edgeShiftedActors = new Map();
        this._touched = false;
        this._shapeClass = `simple-taskbar-other-button-padding-${++paddingStylesheetId}`;
        this._shapes = new Map();
        this._shapeActors = new Map();
        // The padding of a hovered or pressed button that its own, smaller
        // one would take away from the pointer (_keepUnderPointer).
        this._heldPaddings = new Map();
        // The children of panel buttons that a style padding pads
        // (_syncShapeChild).
        this._shapeChildren = new Set();
        this._iconSizes = new PanelIconSizeController(settings, panelBoxes,
            button => this._highlightLayer.shapeState(button));
    }

    enable() {
        connectChangesOnce(this._settings, paddingKeysOf(BAR_PADDING_KEY), () => this._onBarPaddingChanged(), this);
        connectChangesOnce(this._settings, paddingKeysOf(OTHER_BUTTON_PADDING_KEY), () => {
            this._heldPaddings.clear();
            this.sync();
        }, this);
        this._settings.connectObject(
            'changed::panel-button-padding', () => this.sync(),
            'changed::taskbar-dynamic-panel-button-padding', () => this.sync(),
            'changed::taskbar-side-padding', () => this.syncEdgePadding(),
            'changed::taskbar-full-width-side-padding', () => this.syncEdgePadding(),
            `changed::${BAR_MARGIN_KEY}`, () => this.syncEdgePadding(),
            'changed::windows-xp-theme-enabled', () => {
                this._restoreAll();
                this.sync();
            },
            this
        );
        // Re-sync the corner radius controller (which controls highlight tracking)
        // when element style assignments change, so effects work without followAppHighlight.
        connectElementStyles(this._settings, [...MENU_BUTTON_ELEMENT_PLACES, ...PLAIN_BUTTON_ELEMENT_PLACES],
            () => this._cornerRadiusController.sync(), this);
        // A surface effect alone tracks the buttons too (N31); the layer
        // reads it first, as it connected first.
        connectChangesOnce(this._settings, [...surfaceEffectKeys('otherButtons'), 'windows-10-theme-enabled'],
            () => this._cornerRadiusController.sync(), this);
        Main.layoutManager.uiGroup.connectObject(
            'notify::style-class', () => this.sync(),
            this
        );
        for (const box of this._panelBoxes) {
            box.connectObject(
                'child-added', (_box, actor) => {
                    const padding = this.effectivePadding();
                    if (padding !== null || this._shapes.size) {
                        this._applyToSubtree(
                            actor,
                            padding,
                            panelIsVertical(this._settings)
                        );
                    }
                },
                'child-removed', (_box, actor) => this._restoreSubtree(actor),
                this
            );
        }
        this._syncHoverInset();
        this._cornerRadiusController.enable();
        this.sync();
        this._iconSizes.enable();
    }

    destroy() {
        this._settings.disconnectObject(this);
        Main.layoutManager.uiGroup.disconnectObject(this);
        for (const box of this._panelBoxes) {
            box.disconnectObject(this);
            setBarCrossPadding(box, 0, 0);
        }

        this._panelActor.remove_style_class_name(
            DEFAULT_BUTTON_PADDING_CLASS
        );
        if (this._hoverInsetClass) {
            this._panelActor.remove_style_class_name(
                this._hoverInsetClass
            );
            this._hoverInsetClass = null;
        }
        this._cornerRadiusController.destroy();
        this._cornerRadiusController = null;
        this._highlightLayer.destroy();
        this._highlightLayer = null;
        this._restoreAll();
        for (const actor of this._shapeActors.keys())
            this._forgetShapeActor(actor);
        this._iconSizes.destroy();
        this._iconSizes = null;
        for (const [box, style] of this._edgeBoxStyles)
            box.set_style(style);
        this._edgeBoxStyles.clear();
        for (const box of [...this._edgeShiftedActors.keys()])
            this._shiftEdgeActor(box, null);

        this._panelBoxes = null;
        this._panelActor = null;
        this._getQuickSettingsIndicators = null;
        this._getPanelHeight = null;
        this._onBarPaddingChanged = null;
        this._getPanelEdgeGap = null;
        this._startButtonController = null;
        this._settings = null;
    }

    sync() {
        const automatic =
            this._settings.get_int(panelButtonPaddingKey(this._settings)) ===
            AUTOMATIC_PADDING;
        const padding = this.effectivePadding();
        const vertical = panelIsVertical(this._settings);
        if (this._appliedVertical !== null &&
            this._appliedVertical !== vertical)
            this._restoreAll();
        this._appliedVertical = vertical;
        this._cornerRadiusController.sync();
        this._syncShapeStylesheet(vertical);
        if (padding !== null && automatic && !vertical)
            this._panelActor.add_style_class_name(DEFAULT_BUTTON_PADDING_CLASS);
        else
            this._panelActor.remove_style_class_name(DEFAULT_BUTTON_PADDING_CLASS);
        this.syncEdgePadding();
        if (padding === null)
            this._restoreAll();
        if (padding === null && !this._shapes.size)
            return;

        for (const box of this._panelBoxes)
            this._applyToSubtree(box, padding, vertical);
    }

    _externalPaddingIsActive() {
        const styleClasses =
            Main.layoutManager.uiGroup.get_style_class_name() ?? '';
        return styleClasses.split(/\s+/).some(style =>
            style.startsWith(JUST_PERFECTION_BUTTON_PADDING_PREFIX)
        );
    }

    _syncHoverInset() {
        const inset = panelButtonHoverInset(this._getPanelHeight());
        this._hoverInset = inset;
        const hoverInsetClass = `${HOVER_INSET_CLASS_PREFIX}${inset}`;
        if (hoverInsetClass === this._hoverInsetClass &&
            this._panelActor.has_style_class_name(hoverInsetClass))
            return;

        if (this._hoverInsetClass) {
            this._panelActor.remove_style_class_name(
                this._hoverInsetClass
            );
        }
        this._hoverInsetClass = hoverInsetClass;
        this._panelActor.add_style_class_name(this._hoverInsetClass);
    }

    effectivePadding() {
        const configured = this._settings.get_int(panelButtonPaddingKey(this._settings));
        if (configured !== AUTOMATIC_PADDING)
            return configured;
        if (this._externalPaddingIsActive())
            return null;
        return AUTOMATIC_FALLBACK_PADDING;
    }

    _applyToSubtree(actor, padding, vertical) {
        if (actor instanceof St.Widget) {
            if (actor.has_style_class_name(SHOW_DESKTOP_CLASS)) {
                this._restoreActor(actor);
            } else if (actor.has_style_class_name('panel-button')) {
                if (!actor.has_style_class_name(SELF_SIZED_BUTTON_CLASS))
                    this._trackShapeActor(actor);
                const target = this._paddingTarget(actor, vertical);
                const sp = target ? this._currentShapePaddingOf(target) : null;
                if (target === null || (padding === null && !sp)) {
                    this._restoreButton(actor);
                } else {
                    this._applyToActor(target, padding ?? 0, vertical);
                    this._syncShapeChild(actor, vertical);
                }
            } else if (this._padsClockLabel(vertical) && this._isClockLabel(actor)) {
                // Apply even when global padding is null if shape padding is set.
                const sp = this._currentShapePaddingOf(actor);
                if (padding !== null || sp)
                    this._applyToActor(actor, padding ?? 0, vertical);
            } else if (padding !== null && actor.has_style_class_name(STATUS_ICON_CLASS) &&
                !this._isPaddingTarget(actor, vertical) && !this._shapeChildren.has(actor)) {
                this._normalizeIconSpacing(actor, vertical);
            }
        }

        for (const child of actor.get_children())
            this._applyToSubtree(child, padding, vertical);
    }

    // Populates this._shapes with state-to-class entries for each state that has
    // a style padding set. Per-state padding is applied via inline styles (see
    // _paddingStyle / _syncShapeActor); the CSS classes serve as state markers.
    _syncShapeStylesheet(vertical) {
        const previousSize = this._shapes.size;
        this._shapes.clear();
        for (const [state, place] of Object.entries(OTHER_BUTTON_PLACES)) {
            if (!placePadding(this._settings, place))
                continue;
            this._shapes.set(state, `${this._shapeClass}-${state}`);
        }
        if (!this._shapes.size && previousSize)
            for (const actor of this._shapeActors.keys())
                this._forgetShapeActor(actor);
    }

    _trackShapeActor(actor) {
        if (!this._shapes.size)
            return;

        if (!this._shapeActors.has(actor)) {
            this._shapeActors.set(actor, null);
            actor.connectObject(
                'notify::pseudo-class', () => this._syncShapeActor(actor),
                'destroy', () => {
                    this._shapeActors.delete(actor);
                    this._heldPaddings.delete(actor);
                }, this);
            if (actor instanceof St.Button)
                actor.connectObject('notify::pressed', () => this._syncShapeActor(actor), this);
        }
        this._syncShapeActor(actor);
    }

    _syncShapeActor(actor) {
        const state = this._highlightLayer.shapeState(actor);
        const styleClass = this._shapes.get(state) ?? null;
        const previous = this._shapeActors.get(actor);
        if (styleClass === previous)
            return;

        const drawn = state !== 'normal' && pointerOverButton(actor)
            ? this._currentShapePaddingOf(actor) ?? this._fallbackPadding() : null;
        this._heldPaddings.delete(actor);
        if (previous)
            actor.remove_style_class_name(previous);
        if (styleClass)
            actor.add_style_class_name(styleClass);
        this._shapeActors.set(actor, styleClass);
        this._reapplyShape(actor);
        if (drawn)
            this._keepUnderPointer(actor, drawn);
    }

    // Re-apply inline padding to include the new state's shape padding. The
    // CSS class change alone doesn't trigger notify::style, so we drive it here.
    _reapplyShape(actor) {
        const padding = this.effectivePadding();
        if (padding !== null || this._shapes.size)
            this._applyToSubtree(actor, padding, panelIsVertical(this._settings));
    }

    _forgetShapeActor(actor) {
        if (!this._shapeActors.has(actor))
            return;

        const styleClass = this._shapeActors.get(actor);
        actor.disconnectObject(this);
        if (styleClass)
            actor.remove_style_class_name(styleClass);
        this._shapeActors.delete(actor);
        this._heldPaddings.delete(actor);
    }

    _fallbackPadding() {
        const padding = this.effectivePadding() ?? 0;
        return {top: padding, right: padding, bottom: padding, left: padding};
    }

    // A hovered or pressed button (Menu open on a press too) whose new
    // padding is so much smaller that the pointer ends up beside it keeps the
    // padding it had along the bar, drawn, until its state changes: the press
    // or the hover would be lost there and the button would grow back under
    // the pointer, over and over (N36).
    _keepUnderPointer(button, drawn) {
        const padding = this._currentShapePaddingOf(button) ?? this._fallbackPadding();
        const sides = panelIsVertical(this._settings) ? ['top', 'bottom'] : ['left', 'right'];
        if (sides.every(side => padding[side] >= drawn[side]))
            return;

        // Checked before anything is painted.
        if (pointerOverButton(button))
            return;
        this._heldPaddings.set(button, {...padding,
            ...Object.fromEntries(sides.map(side => [side, Math.max(padding[side], drawn[side])]))});
        this._reapplyShape(button);
    }

    _paddingTarget(actor, vertical) {
        if (vertical && actor.has_style_class_name(SELF_SIZED_BUTTON_CLASS))
            return null;
        if (!vertical)
            return actor;

        const child = actor.get_first_child();
        if (!child)
            return actor;

        // The System menu indicators keep their own spacing, but take the
        // padding of a style (N26).
        return child === this._getQuickSettingsIndicators() && !this._currentShapePaddingOf(actor)
            ? null
            : child;
    }

    // Returns the per-state shape padding for a button (from the style), or for a
    // clock label or a padded child its parent button's shape padding. Returns
    // null when no shape padding is set for the current state.
    _currentShapePaddingOf(actor) {
        if (this._isClockLabel(actor)) {
            const button = actor.get_parent()?.get_parent();
            return button ? this._currentShapePaddingOf(button) : null;
        }
        // On a vertical bar the child of a panel button takes its padding
        // (_paddingTarget), so it takes the padding of the button's state.
        if (this._isShapeChild(actor) || (panelIsVertical(this._settings) && this._isPaddingTarget(actor, true)))
            return this._currentShapePaddingOf(actor.get_parent());
        const held = this._heldPaddings.get(actor);
        if (held)
            return held;
        const shapeClass = this._shapeActors.get(actor);
        if (!shapeClass) return null;
        for (const [state, cls] of this._shapes) {
            if (cls === shapeClass)
                return placePadding(this._settings, OTHER_BUTTON_PLACES[state]);
        }
        return null;
    }

    // The child of a panel button whose state has a style padding, on a
    // horizontal bar. Shell's ButtonBox pads both sides of its child by one
    // -natural-hpadding and gives it the whole height, so what a style sets
    // beyond the smaller of left and right, and the top and bottom, go on the
    // child as a CSS margin: each side moves only its own side (N7,
    // 2026-12-25; _paddingStyle). An St.Button lays its child out in its own
    // CSS padding instead.
    _isShapeChild(actor) {
        const parent = actor?.get_parent();
        return !panelIsVertical(this._settings) && parent instanceof St.Widget &&
            !(parent instanceof St.Button) && parent.has_style_class_name('panel-button') &&
            parent.get_first_child() === actor &&
            Boolean(this._shapeActors.get(parent) ?? this._heldPaddings.get(parent));
    }

    _syncShapeChild(button, vertical) {
        const child = vertical ? null : button.get_first_child();
        if (!(child instanceof St.Widget))
            return;
        if (this._isShapeChild(child)) {
            // A status icon child gave up its icon spacing to the padding.
            if (!this._shapeChildren.has(child)) {
                this._restoreActor(child);
                this._shapeChildren.add(child);
            }
            this._applyToActor(child, 0, vertical);
        } else if (this._shapeChildren.delete(child)) {
            this._restoreActor(child);
        }
    }

    _isClockLabel(actor) {
        const parent = actor.get_parent();
        return actor.has_style_class_name('clock') &&
            parent instanceof St.Widget &&
            parent.has_style_class_name('clock-display-box');
    }

    _padsClockLabel(vertical) {
        return !vertical && !this._settings.get_boolean('windows-xp-theme-enabled');
    }

    // Returns the CSS style string for the button or clock label. When a per-state
    // shape padding is set it overrides the global padding for each side.
    _paddingStyle(actor, padding, vertical) {
        const sp = this._currentShapePaddingOf(actor);
        if (vertical) {
            // The child takes Top and Bottom in place of the bar padding;
            // centred across the bar, it has no Left and Right (the editor
            // hides them, styleGroupData.js paddingSides 'vertical', N26).
            const top = sp?.top ?? padding;
            const bottom = sp?.bottom ?? padding;
            return `padding-top: ${top}px; padding-bottom: ${bottom}px;`;
        }
        // A button without a menu (St.Button) lays its child out inside its
        // borders, the 3 px transparent sides of the theme that inset its
        // highlight, so it takes as CSS padding what each side sets beyond
        // its border: 3 draws it as unstyled, less than 3 as 3.
        if (sp && actor instanceof St.Button) {
            const node = actor.peek_theme_node();
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const [top, right, bottom, left] = [
                [sp.top, St.Side.TOP], [sp.right, St.Side.RIGHT], [sp.bottom, St.Side.BOTTOM], [sp.left, St.Side.LEFT],
            ].map(([value, side]) => Math.max(0, value - (node ? node.get_border_width(side) / scale : 0)));
            return `padding: ${top}px ${right}px ${bottom}px ${left}px;`;
        }
        // A panel button keeps the smaller of left and right as its
        // -natural-hpadding and its child takes the rest of each side and
        // the top and bottom as a margin, which adds to the padding of its
        // theme (the Activities dots pad 3 px each side), so each side moves
        // only its own side and an even padding draws as before.
        const even = sp ? Math.min(sp.left, sp.right) : 0;
        if (sp && this._isShapeChild(actor)) {
            // The clock label takes the left and right (below).
            if (this._padsClockLabel(vertical) && actor.has_style_class_name('clock-display-box'))
                return `margin-top: ${sp.top}px; margin-bottom: ${sp.bottom}px;`;
            return `margin: ${sp.top}px ${sp.right - even}px ${sp.bottom}px ${sp.left - even}px;`;
        }
        if (sp && actor.has_style_class_name('panel-button')) {
            const hpad = this._padsClockLabel(vertical) && actor.has_style_class_name('clock-display') ? 0 : even;
            return `-natural-hpadding: ${hpad}px; -minimum-hpadding: ${hpad}px;`;
        }
        // Shell's ButtonBox pads both sides by its -natural-hpadding and
        // ignores CSS padding, so a style's left and right meet halfway.
        const hpad = sp ? Math.round((sp.left + sp.right) / 2) : padding;
        if (!this._padsClockLabel(vertical))
            return `-natural-hpadding: ${hpad}px; -minimum-hpadding: ${hpad}px;`;
        if (actor.has_style_class_name('clock-display')) {
            // Horizontal panel: clock display uses 0 natural hpadding; actual L/R
            // padding lives on the inner .clock label. Apply T/B padding here.
            const top = sp?.top ?? 0;
            const bottom = sp?.bottom ?? 0;
            return '-natural-hpadding: 0; -minimum-hpadding: 0;'
                + (top || bottom ? ` padding-top: ${top}px; padding-bottom: ${bottom}px;` : '');
        }
        if (this._isClockLabel(actor)) {
            const left = sp?.left ?? padding;
            const right = sp?.right ?? padding;
            return `padding-left: ${left}px; padding-right: ${right}px;`;
        }
        return `-natural-hpadding: ${hpad}px; -minimum-hpadding: ${hpad}px;`;
    }

    _isPaddingTarget(actor, vertical) {
        const parent = actor.get_parent();
        return parent instanceof St.Widget &&
            parent.has_style_class_name('panel-button') &&
            this._paddingTarget(parent, vertical) === actor;
    }

    _restoreButton(actor) {
        this._restoreActor(actor);
        const child = actor.get_first_child();
        if (child) {
            this._restoreActor(child);
            this._shapeChildren.delete(child);
        }
    }

    _styleWithoutMargin(style) {
        return style
            .split(';')
            .filter(declaration => {
                const property = declaration.split(':')[0].trim();
                return property !== '' && property !== 'margin' &&
                    property !== 'margin-left' &&
                    property !== 'margin-right';
            })
            .map(declaration => `${declaration.trim()};`)
            .join(' ');
    }

    _normalizeIconSpacing(actor, vertical) {
        const currentStyle = actor.get_style() ?? '';
        const state = this._styledActors.get(actor);
        if (state && currentStyle === state.appliedStyle)
            return;

        const stripped = this._styleWithoutMargin(currentStyle);
        const appliedStyle = vertical
            ? stripped
            : appendStyle(stripped, ICON_HORIZONTAL_PADDING_STYLE);
        if (!state) {
            this._styledActors.set(actor, {
                originalStyle: currentStyle,
                appliedStyle,
                ...this._trackActor(
                    actor,
                    () => this._normalizeIconSpacing(
                        actor,
                        panelIsVertical(this._settings)
                    )
                ),
            });
        } else {
            state.originalStyle = currentStyle;
            state.appliedStyle = appliedStyle;
        }

        if (appliedStyle === currentStyle)
            return;

        actor.set_style(appliedStyle === '' ? null : appliedStyle);
        actor.queue_relayout();
    }

    _trackActor(actor, onStyleChanged) {
        return {
            styleNotifyId: actor.connect(
                'notify::style',
                onStyleChanged
            ),
            destroyId: actor.connect(
                'destroy',
                () => this._styledActors.delete(actor)
            ),
        };
    }

    _reapplyToActor(actor) {
        const padding = this.effectivePadding();
        if (padding !== null) {
            this._applyToActor(
                actor,
                padding,
                panelIsVertical(this._settings)
            );
        }
    }

    // The bar padding across the bar, [start, end], of the last barGeometry.
    get crossPadding() {
        return [...this._crossPadding];
    }

    barGeometry(height) {
        const padding = barPadding(this._settings, this._touched);
        const vertical = panelIsVertical(this._settings);
        const pair = vertical
            ? [padding?.left ?? 0, padding?.right ?? 0]
            : [padding?.top ?? 0, padding?.bottom ?? 0];
        const grows = taskbarHeightFollowsIcons(this._settings);
        this._crossPadding = grows ? pair : clampPaddingPair(...pair, height - 1);
        const [start, end] = this._crossPadding;
        return {
            height: grows ? height + start + end : height,
            contentHeight: grows ? height : height - start - end,
            styled: padding !== null,
        };
    }

    syncPanelHeight() {
        this._syncHoverInset();
        this._cornerRadiusController.sync();
        this.syncEdgePadding();
    }

    syncEdgePadding() {
        const floating = dynamicTaskbarEnabled(this._settings) || this._getPanelEdgeGap() > 0 ||
            floatingPanelEndGaps(this._settings)?.some(Boolean);
        const sidePadding = this._settings.get_int(floating ? 'taskbar-side-padding' : 'taskbar-full-width-side-padding');
        syncPanelSidePadding(this._panelBoxes, this._startButtonController, this._settings, this._touched, sidePadding,
            (box, side, item, padding) => this._setEdgePadding(box, side, item, padding), this._crossPadding);
    }

    setTouched(touched) {
        this._touched = touched;
        this._onBarPaddingChanged();
    }

    _setEdgePadding(box, side, edgeItem, sidePadding) {
        if (!this._edgeBoxStyles.has(box))
            this._edgeBoxStyles.set(box, box.get_style());
        const clockAtEdge = Boolean(edgeItem) &&
            !this._settings.get_boolean('windows-xp-theme-enabled') &&
            this._hasEdgeClass(edgeItem, 'clock-display');
        const showDesktopAtEdge = Boolean(edgeItem) &&
            this._hasEdgeClass(edgeItem, SHOW_DESKTOP_CLASS);
        this._shiftEdgeActor(box, showDesktopAtEdge ? edgeItem : null, side, sidePadding);
        const style = appendStyle(
            this._edgeBoxStyles.get(box),
            `padding-${side}: ${(clockAtEdge ? this._hoverInset : 0) + sidePadding}px;`
        );
        if (box.get_style() !== style)
            box.set_style(style);
    }

    _shiftEdgeActor(box, actor, side, offset) {
        const state = this._edgeShiftedActors.get(box);
        if (state && state.actor !== actor) {
            state.actor.disconnectObject(this);
            state.actor.translation_x = 0;
            state.actor.translation_y = 0;
            this._edgeShiftedActors.delete(box);
        }
        if (!actor)
            return;

        if (state && state.actor === actor && state.side === side && state.offset === offset)
            return;

        if (!state || state.actor !== actor)
            actor.connectObject('destroy', () => this._edgeShiftedActors.delete(box), this);
        this._edgeShiftedActors.set(box, {actor, side, offset});
        const shift = side === 'right' || side === 'bottom' ? offset : -offset;
        actor.translation_x = side === 'left' || side === 'right' ? shift : 0;
        actor.translation_y = side === 'top' || side === 'bottom' ? shift : 0;
    }

    _hasEdgeClass(actor, styleClass) {
        return [actor, actor.get_first_child()].some(candidate =>
            candidate instanceof St.Widget &&
            candidate.has_style_class_name(styleClass));
    }

    _applyToActor(actor, padding, vertical) {
        const sp = this._currentShapePaddingOf(actor);
        const spKey = shapePaddingKey(sp);
        let state = this._styledActors.get(actor);
        const currentStyle = actor.get_style() ?? '';
        if (!state) {
            state = {
                originalStyle: currentStyle,
                appliedStyle: null,
                appliedPadding: null,
                appliedVertical: null,
                appliedShapeKey: null,
                ...this._trackActor(
                    actor,
                    () => this._reapplyToActor(actor)
                ),
            };
        } else if (currentStyle === state.appliedStyle &&
            padding === state.appliedPadding &&
            vertical === state.appliedVertical &&
            spKey === state.appliedShapeKey) {
            return;
        } else if (currentStyle !== state.appliedStyle) {
            state.originalStyle = currentStyle;
        }
        state.appliedPadding = padding;
        state.appliedVertical = vertical;
        state.appliedShapeKey = spKey;

        state.appliedStyle = appendStyle(
            state.originalStyle,
            this._paddingStyle(actor, padding, vertical)
        );
        this._styledActors.set(actor, state);
        actor.set_style(state.appliedStyle);
        actor.queue_relayout();
    }

    _restoreSubtree(actor) {
        this._forgetShapeActor(actor);
        this._restoreActor(actor);
        for (const child of actor.get_children())
            this._restoreSubtree(child);
    }

    _restoreActor(actor) {
        const state = this._styledActors.get(actor);
        if (!state)
            return;

        actor.disconnect(state.styleNotifyId);
        actor.disconnect(state.destroyId);
        if ((actor.get_style() ?? '') === state.appliedStyle) {
            actor.set_style(state.originalStyle === ''
                ? null
                : state.originalStyle);
            actor.queue_relayout();
        }
        this._styledActors.delete(actor);
    }

    _restoreAll() {
        for (const actor of [...this._styledActors.keys()])
            this._restoreActor(actor);
        this._shapeChildren.clear();
        this._appliedVertical = null;
    }
}
