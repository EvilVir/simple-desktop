// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MINIMUM_HOVER_INSET, panelButtonHoverInset, taskbarHeightFollowsIcons} from '../shared/panelSizing.js';
import {appendStyle} from '../shared/styleUtils.js';
import {panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {barPadding, barSides} from '../shared/barShape.js';
import {BAR_PADDING_KEY, OTHER_BUTTON_PADDING_KEY, paddingKeysOf, placePadding} from '../shared/stylePadding.js';
import {BAR_MARGIN_KEY} from '../shared/styleMargin.js';
import {floatingPanelEndGaps} from './panelGeometry.js';
import {clampPaddingPair} from '../shared/appButtonShape.js';
import {setBarCrossPadding} from './panelLayout.js';
import {PanelButtonCornerRadiusController} from './panelButtonCornerRadiusController.js';
import {PanelButtonHighlightLayer} from './panelButtonHighlightLayer.js';
import {connectElementStyles} from '../shared/elementStyle.js';
import {
    MENU_BUTTON_ELEMENT_PLACES,
    PLAIN_BUTTON_ELEMENT_PLACES,
} from './panelButtonStateStyle.js';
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
const OTHER_BUTTON_ICON_SIZE_KEY = 'other-button-icon-size';
let paddingStylesheetId = 0;

function shapePaddingKey(sp) {
    return sp ? `${sp.top},${sp.right},${sp.bottom},${sp.left}` : '';
}

function iconSizeStylesheetPath() {
    const uuid = Gio.File.new_for_uri(import.meta.url)
        .get_parent().get_parent().get_parent().get_basename();
    return GLib.build_filenamev([GLib.get_user_runtime_dir(), uuid, 'panel-button-icon-size.css']);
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
        this._highlightLayer = new PanelButtonHighlightLayer(settings, panelBoxes, getPanelHeight, getIconSize);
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
        this._iconSizeFile = null;
        this._iconSizeTheme = null;
        this._iconSizeCss = '';
    }

    enable() {
        for (const key of paddingKeysOf(BAR_PADDING_KEY))
            this._settings.connectObject(`changed::${key}`, () => this._onBarPaddingChanged(), this);
        for (const key of paddingKeysOf(OTHER_BUTTON_PADDING_KEY))
            this._settings.connectObject(`changed::${key}`, () => this.sync(), this);
        this._settings.connectObject(
            `changed::${OTHER_BUTTON_ICON_SIZE_KEY}`, () => this._syncIconSizeStylesheet(),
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
        this._syncIconSizeStylesheet();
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
        this._unloadIconSizeStylesheet();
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
                if (target === null || (padding === null && !sp))
                    this._restoreButton(actor);
                else
                    this._applyToActor(target, padding ?? 0, vertical);
            } else if (this._padsClockLabel(vertical) && this._isClockLabel(actor)) {
                // Apply even when global padding is null if shape padding is set.
                const sp = this._currentShapePaddingOf(actor);
                if (padding !== null || sp)
                    this._applyToActor(actor, padding ?? 0, vertical);
            } else if (padding !== null && actor.has_style_class_name(STATUS_ICON_CLASS) &&
                !this._isPaddingTarget(actor, vertical)) {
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

    _syncIconSizeStylesheet() {
        const size = this._settings.get_int(OTHER_BUTTON_ICON_SIZE_KEY);
        const css = size > 0
            ? `#panel .panel-button .${STATUS_ICON_CLASS} { icon-size: ${size}px !important; }\n`
            : '';
        if (css === this._iconSizeCss)
            return;

        this._unloadIconSizeStylesheet();
        if (!css) {
            this._iconSizeCss = '';
            return;
        }

        const file = Gio.File.new_for_path(iconSizeStylesheetPath());
        try {
            file.get_parent().make_directory_with_parents(null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                throw error;
        }
        file.replace_contents(new TextEncoder().encode(css), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        theme.load_stylesheet(file);
        this._iconSizeTheme = theme;
        this._iconSizeFile = file;
        this._iconSizeCss = css;
    }

    _unloadIconSizeStylesheet() {
        if (this._iconSizeFile) {
            this._iconSizeTheme?.unload_stylesheet(this._iconSizeFile);
            try {
                this._iconSizeFile.delete(null);
            } catch {
                // The file may already be gone.
            }
        }
        this._iconSizeFile = null;
        this._iconSizeTheme = null;
        this._iconSizeCss = '';
    }

    _trackShapeActor(actor) {
        if (!this._shapes.size)
            return;

        if (!this._shapeActors.has(actor)) {
            this._shapeActors.set(actor, null);
            actor.connectObject(
                'notify::pseudo-class', () => this._syncShapeActor(actor),
                'destroy', () => this._shapeActors.delete(actor), this);
            if (actor instanceof St.Button)
                actor.connectObject('notify::pressed', () => this._syncShapeActor(actor), this);
        }
        this._syncShapeActor(actor);
    }

    _syncShapeActor(actor) {
        const open = actor.has_style_pseudo_class('checked') || actor.has_style_pseudo_class('active');
        const hovered = actor.has_style_pseudo_class('hover') || actor.has_style_pseudo_class('focus');
        const pressed = actor instanceof St.Button && actor.pressed;
        const state = pressed ? 'pressed' : open ? 'active' : hovered ? 'hover' : 'normal';
        const styleClass = this._shapes.get(state) ?? null;
        const previous = this._shapeActors.get(actor);
        if (styleClass === previous)
            return;

        if (previous)
            actor.remove_style_class_name(previous);
        if (styleClass)
            actor.add_style_class_name(styleClass);
        this._shapeActors.set(actor, styleClass);
        // Re-apply inline padding to include the new state's shape padding. The
        // CSS class change alone doesn't trigger notify::style, so we drive it here.
        const padding = this.effectivePadding();
        if (padding !== null || this._shapes.size) {
            const vertical = panelIsVertical(this._settings);
            this._applyToSubtree(actor, padding, vertical);
        }
    }

    _forgetShapeActor(actor) {
        if (!this._shapeActors.has(actor))
            return;

        const styleClass = this._shapeActors.get(actor);
        actor.disconnectObject(this);
        if (styleClass)
            actor.remove_style_class_name(styleClass);
        this._shapeActors.delete(actor);
    }

    _paddingTarget(actor, vertical) {
        if (vertical && actor.has_style_class_name(SELF_SIZED_BUTTON_CLASS))
            return null;
        if (!vertical)
            return actor;

        const child = actor.get_first_child();
        if (!child)
            return actor;

        return child === this._getQuickSettingsIndicators()
            ? null
            : child;
    }

    // Returns the per-state shape padding for a button (from the style), or for a
    // clock label its parent button's shape padding. Returns null when no shape
    // padding is set for the current state.
    _currentShapePaddingOf(actor) {
        if (this._isClockLabel(actor)) {
            const button = actor.get_parent()?.get_parent();
            return button ? this._currentShapePaddingOf(button) : null;
        }
        const shapeClass = this._shapeActors.get(actor);
        if (!shapeClass) return null;
        for (const [state, cls] of this._shapes) {
            if (cls === shapeClass)
                return placePadding(this._settings, OTHER_BUTTON_PLACES[state]);
        }
        return null;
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
            const top = sp?.top ?? padding;
            const bottom = sp?.bottom ?? padding;
            return `padding-top: ${top}px; padding-bottom: ${bottom}px;`;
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
        if (child)
            this._restoreActor(child);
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
        this._appliedVertical = null;
    }
}
