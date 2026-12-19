// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {highlightCss} from '../shared/gradientPaint.js';
import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_SIZE_SETTING_KEYS,
    TASKBAR_HIGHLIGHT_STYLE,
    BAR_HIGHLIGHT_STYLE_KEYS,
    glassMaterialEnabled,
    glassChromaticAberration,
    glassRefractionWidth,
    HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    HIGHLIGHT_SCOPE_SETTING_KEYS,
    HIGHLIGHT_STATE_SETTING_KEYS,
    classicFocusStrength,
    customClassicHighlight,
    customGlassHighlight,
    customHighlightShown,
    highlightFades,
    highlightLayerOpacity,
    highlightTheme,
    setHighlightLayerStyle,
} from '../shared/classicHighlightSettings.js';
import {syncGlassMaterial} from '../shared/glassMaterialPaint.js';
import {HighlightBlur} from './highlightBlur.js';
import {HIGHLIGHT_FADE_DURATION, setHighlightLayerOpacity} from './highlightLayerFade.js';
import {HighlightScopeSettings} from '../shared/highlightScopeSettings.js';
import {HIGHLIGHT_STYLE_SCOPES} from '../shared/highlightStyleScopes.js';
import {connectElementStyles, elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {EFFECT_FIELDS} from '../shared/styleEffects.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {taskbarGlassCrossRect} from '../shared/panelSizing.js';
import {setStyleClass, setStylePseudoClass} from '../shared/styleUtils.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {PANEL_BUTTON_RADIUS_KEY, placeRadius, radiusKeysOf} from '../shared/cornerRadius.js';
import {APP_BUTTON_PADDING_KEY} from '../shared/stylePadding.js';
import {alignLabel, labelAlign} from '../shared/labelTextAlign.js';
import {
    MENU_BUTTON_ELEMENT_PLACES,
    PanelButtonPointerTracker,
    PLAIN_BUTTON_ELEMENT_PLACES,
    panelButtonFadeStyle,
    panelButtonsFollowAppHighlight,
    pointerState,
    syncButtonStateLayer,
} from './panelButtonStateStyle.js';

const STYLED_BUTTON_CLASS = 'simple-taskbar-styled-panel-button';
const HOVER_PSEUDO_CLASSES = ['hover', 'focus'];
const OPEN_PSEUDO_CLASSES = ['active', 'checked'];
const HIDE_LEGACY_BORDER = 'border-color: transparent;';
const WATCHED_KEYS = [
    'taskbar-highlight-edge-gap',
    'icon-edge-padding',
    APP_BUTTON_PADDING_KEY,
    ...BAR_HIGHLIGHT_STYLE_KEYS,
    'windows-xp-theme-enabled',
    CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled,
    CLASSIC_HIGHLIGHT_SETTINGS.hoverColor,
    CLASSIC_HIGHLIGHT_SETTINGS.pressedColor,
    CLASSIC_HIGHLIGHT_SETTINGS.borderRadius,
    ...radiusKeysOf(PANEL_BUTTON_RADIUS_KEY),
    CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled,
    CLASSIC_HIGHLIGHT_SETTINGS.focusColor,
    CLASSIC_HIGHLIGHT_SETTINGS.focusOpacity,
    CLASSIC_HIGHLIGHT_SETTINGS.glassFocusOpacity,
    CLASSIC_HIGHLIGHT_SETTINGS.pressedOpacity,
    CLASSIC_HIGHLIGHT_SETTINGS.hoverOpacity,
    ...withThemedSiblings(HIGHLIGHT_APPEARANCE_SETTING_KEYS),
    ...HIGHLIGHT_STATE_SETTING_KEYS,
    ...HIGHLIGHT_SCOPE_SETTING_KEYS,
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
];

function findStyledDescendant(actor, styleClass) {
    for (const child of actor.get_children()) {
        if (child instanceof St.Widget && child.has_style_class_name(styleClass))
            return child;
        const descendant = findStyledDescendant(child, styleClass);
        if (descendant)
            return descendant;
    }
    return null;
}

// The scope whose highlight override a panel button uses, or null for the
// application icon highlight.
function buttonHighlightScope(button) {
    const actors = [button, ...button.get_children()];
    const hasClass = styleClass => actors.some(actor => actor.has_style_class_name?.(styleClass));
    const quickSettings = Main.panel.statusArea.quickSettings;
    if (hasClass('clock-display'))
        return HIGHLIGHT_STYLE_SCOPES.clock;
    if (quickSettings && actors.some(actor => actor === quickSettings || actor === quickSettings.container))
        return HIGHLIGHT_STYLE_SCOPES.system;
    if (hasClass('simple-taskbar-tray-overflow'))
        return HIGHLIGHT_STYLE_SCOPES.tray;
    if (hasClass('simple-taskbar-folder-menu-button'))
        return HIGHLIGHT_STYLE_SCOPES.folderMenu;
    return null;
}

function buttonHasMenu(button, scope) {
    // The Activities and focused-app buttons use the same three pointer
    // states even though the focused-app button also has a context menu.
    return Boolean(scope || (button !== Main.panel.statusArea.activities &&
        !button.has_style_class_name('simple-taskbar-focused-app-button') && button.menu?.actor));
}

function* buttonLabels(actor) {
    if (actor instanceof St.Label)
        yield actor;
    for (const child of actor.get_children())
        yield* buttonLabels(child);
}

export function allocatePanelButtonHighlightLayers(panel, box) {
    const layerBox = Clutter.ActorBox.new(0, 0, box.get_width(), box.get_height());
    for (const child of panel.get_children()) {
        if (child instanceof PanelButtonHighlightLayer)
            child.allocate(layerBox);
    }
}

export const PanelButtonHighlightLayer = GObject.registerClass(
class PanelButtonHighlightLayer extends St.Widget {
    constructor(settings, boxes, getPanelHeight, getIconSize) {
        super({reactive: false});
        this._settings = settings;
        this._boxes = boxes;
        this._getPanelHeight = getPanelHeight;
        this._getIconSize = getIconSize;
        this._entries = new Map();
        this._relayoutLaterId = 0;
        this._theme = null;
        this._readElementAssignments();
        this._pointerTracker = new PanelButtonPointerTracker(actor => {
            for (; actor && actor !== this; actor = actor.get_parent()) {
                if (this._entries.has(actor))
                    return actor;
            }
            return null;
        }, button => {
            if (this._hasMenuElementStyles || this._hasPlainElementStyles)
                this._syncState(this._entries.get(button));
        });
        for (const key of WATCHED_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this.sync(), this);
        connectElementStyles(this._settings, [...MENU_BUTTON_ELEMENT_PLACES, ...PLAIN_BUTTON_ELEMENT_PLACES], () => {
            this._readElementAssignments();
            this.sync();
        }, this);
        this.connect('style-changed', () => {
            if (this._settings && this._theme !== highlightTheme(this))
                this.sync();
        });
        // A destroy() override is skipped when the shell destroys the panel
        // from C at shutdown, so clean up from the destroy signal instead.
        this.connect('destroy', () => this._onDestroy());
    }

    _onDestroy() {
        if (this._relayoutLaterId) {
            global.compositor.get_laters().remove(this._relayoutLaterId);
            this._relayoutLaterId = 0;
        }
        this._settings.disconnectObject(this);
        for (const button of [...this._entries.keys()])
            this.untrack(button);
        this._pointerTracker.destroy();
        this._settings = null;
        this._boxes = null;
        this._getPanelHeight = null;
        this._getIconSize = null;
        this._pointerTracker = null;
    }

    track(button) {
        if (this._entries.has(button))
            return;

        const target = button.has_style_class_name('clock-display')
            ? findStyledDescendant(button, 'clock')
            : button;
        const chain = [];
        let actor = target;
        while (!this._boxes.includes(actor)) {
            chain.push(actor);
            actor = actor.get_parent();
        }
        chain.push(actor);
        const [classicHover, classicFocus, glass] = [
            'simple-taskbar-classic-hover',
            'simple-taskbar-classic-focus',
            'simple-taskbar-app-glass',
        ].map(styleClass => new St.Widget({style_class: styleClass, x_expand: true, y_expand: true}));
        const item = new St.Widget({
            style_class: 'simple-taskbar-app-item simple-taskbar-panel-button-glass',
            layout_manager: new Clutter.BinLayout(),
            visible: false,
        });
        const elementLayer = new St.Widget({x_expand: true, y_expand: true, opacity: 0});
        item.add_child(classicHover);
        item.add_child(classicFocus);
        item.add_child(glass);
        item.add_child(elementLayer);
        this.add_child(item);
        const scope = buttonHighlightScope(button);
        const settings = scope ? new HighlightScopeSettings(this._settings, scope) : this._settings;
        const highlightBlur = new HighlightBlur({
            settings,
            targets: [glass, classicHover, classicFocus, elementLayer],
        });
        highlightBlur.enable();
        const entry = {
            button, target, chain, item, glass, classicHover, classicFocus, elementLayer, highlightBlur, settings,
            scope,
            styledLabels: new Map(),
            hideId: 0,
        };
        item.connect('destroy', () => this._clearHide(entry));
        this._entries.set(button, entry);
        for (const source of chain) {
            source.connectObject(
                'notify::translation-x', () => this._syncTranslation(entry),
                'notify::translation-y', () => this._syncTranslation(entry),
                'notify::allocation', () => this._queueRelayoutLater(),
                item
            );
        }
        button.connectObject(
            'notify::pseudo-class', () => this._syncState(entry),
            'notify::hover', () => this._syncState(entry),
            'notify::mapped', () => this._syncState(entry),
            item
        );
        if (button instanceof St.Button)
            button.connectObject('notify::pressed', () => this._syncState(entry), item);
        this._syncState(entry);
        this.queue_relayout();
    }

    _queueRelayoutLater() {
        if (this._relayoutLaterId)
            global.compositor.get_laters().remove(this._relayoutLaterId);
        this._relayoutLaterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._relayoutLaterId = 0;
            this.queue_relayout();
            return GLib.SOURCE_REMOVE;
        });
    }

    setTracked(button, tracked) {
        if (tracked)
            this.track(button);
        else
            this.untrack(button);
    }

    untrack(button) {
        const entry = this._entries.get(button);
        if (!entry)
            return;

        this._entries.delete(button);
        this._pointerTracker.forget(button);
        this._clearHide(entry);
        setStyleClass(button, STYLED_BUTTON_CLASS, false);
        this._syncButtonText(entry, null);
        syncContentShadows(entry.target, NO_EFFECTS);
        for (const source of entry.chain)
            source.disconnectObject(entry.item);
        entry.highlightBlur.destroy();
        entry.item.destroy();
    }

    sync() {
        this._theme = highlightTheme(this);
        for (const entry of this._entries.values())
            this._syncState(entry);
        this.queue_relayout();
    }

    _readElementAssignments() {
        const assigned = place => elementStyleAssigned(this._settings, place);
        this._hasMenuElementStyles = MENU_BUTTON_ELEMENT_PLACES.some(assigned);
        this._hasPlainElementStyles = PLAIN_BUTTON_ELEMENT_PLACES.some(assigned);
        // Track when effects (shadow, glow, iconShadow, textShadow) are set even
        // without a surface assignment (assigned=false). Effects need tracking too.
        const hasAnyEffect = place => {
            const effects = elementEffects(this._settings, place);
            return EFFECT_FIELDS.some(field => effects[field] !== null);
        };
        this._hasMenuElementEffects = this._hasMenuElementStyles ||
            MENU_BUTTON_ELEMENT_PLACES.some(hasAnyEffect);
        this._hasPlainElementEffects = this._hasPlainElementStyles ||
            PLAIN_BUTTON_ELEMENT_PLACES.some(hasAnyEffect);
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const vertical = panelIsVertical(this._settings);
        const [glassStart, glassExtent, visualHeight] = taskbarGlassCrossRect(
            this._settings,
            this._getPanelHeight(),
            this._getIconSize()
        );
        for (const entry of this._entries.values()) {
            let x = 0;
            let y = 0;
            for (const actor of entry.chain) {
                const allocation = actor.get_allocation_box();
                x += allocation.x1;
                y += allocation.y1;
            }
            const [width, height] = entry.target.get_allocation_box().get_size();
            const panelBox = entry.chain.at(-1).get_allocation_box();
            const themeNode = entry.target.get_theme_node();
            const leadingGap = themeNode.get_border_width(vertical ? St.Side.TOP : St.Side.LEFT);
            const trailingGap = themeNode.get_border_width(vertical ? St.Side.BOTTOM : St.Side.RIGHT);
            const mainStart = (vertical ? y : x) + leadingGap;
            const mainEnd = (vertical ? y + height : x + width) - trailingGap;
            const boxThickness = vertical ? panelBox.get_width() : panelBox.get_height();
            const styled = entry.button.has_style_class_name(STYLED_BUTTON_CLASS);
            const crossExtent = styled ? boxThickness : Math.min(boxThickness, glassExtent);
            const crossStart = (vertical ? panelBox.x1 : panelBox.y1) + (styled ? 0
                : Math.min(boxThickness - crossExtent,
                    Math.max(0, Math.floor((boxThickness - visualHeight) / 2)) + glassStart));
            const itemBox = vertical
                ? Clutter.ActorBox.new(crossStart, mainStart, crossStart + crossExtent, mainEnd)
                : Clutter.ActorBox.new(mainStart, crossStart, mainEnd, crossStart + crossExtent);
            entry.item.allocate(itemBox);
            this._syncTranslation(entry);
        }
    }

    _syncTranslation(entry) {
        const property = panelIsVertical(this._settings) ? 'translation_y' : 'translation_x';
        entry.item[property] = entry.chain.reduce((sum, actor) => sum + actor[property], 0);
    }

    _syncState(entry) {
        const {button, item, glass, classicHover, classicFocus, elementLayer, highlightBlur, settings} = entry;
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const hovered = HOVER_PSEUDO_CLASSES.some(pseudoClass => button.has_style_pseudo_class(pseudoClass));
        const pressed = button instanceof St.Button && button.pressed;
        const open = OPEN_PSEUDO_CLASSES.some(pseudoClass => button.has_style_pseudo_class(pseudoClass));
        const classic = settings.get_string('taskbar-highlight-style') === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
        const hoverEnabled = settings.get_boolean(keys.hoverEnabled);
        const hoverShown = hoverEnabled && (hovered || pressed);
        const focusShown = open && settings.get_boolean(keys.focusEnabled);
        const hoverKey = pressed ? keys.pressedOpacity : keys.hoverOpacity;
        const theme = highlightTheme(item);
        const custom = customHighlightShown(settings, null, theme);
        const menu = buttonHasMenu(button, entry.scope);
        // followHighlight: app-icon-style hover highlights on these panel buttons.
        // elementAssigned: a custom element style is set for this button type.
        // elementFade: fade animation between states (requires both).
        const followHighlight = panelButtonsFollowAppHighlight(this._settings);
        const elementAssigned = menu ? this._hasMenuElementStyles : this._hasPlainElementStyles;
        setStyleClass(button, STYLED_BUTTON_CLASS, elementAssigned);
        const elementFade = elementAssigned && followHighlight;
        const fade = elementFade || highlightFades(settings, theme);
        const place = this._elementPlace(button, {pressed, hovered, open, menu, enabled: elementFade});
        const radiusStyle = `border-radius: ${placeRadius(settings, place, settings.get_int(keys.borderRadius))}px;`;
        // Compute surface when any element style is assigned; blur requires it.
        const surface = elementAssigned ? elementSurface(this._settings, place) : null;
        const elementShown = Boolean(surface?.custom || surface?.border);
        const showLegacy = !surface?.custom;
        // The Glass material shows below the hover, pressed and open looks,
        // on the layer that draws them.
        const material = glassMaterialEnabled(settings);
        const materialActive = material && (hovered || pressed || focusShown);
        this._syncButtonText(entry, surface?.text);
        glass.visible = !classic;
        classicHover.visible = classic;
        classicFocus.visible = classic;
        // The shadow and glow take the shape of the layer that draws the
        // state, and show also while it is faded out.
        const effects = elementEffects(this._settings, place);
        const effectShown = Boolean(effects.shadow || effects.glow);
        // Keep both renderers available so an inherited look can fade
        // into a state style and back again.
        this._setItemShown(entry, button.mapped &&
            (hoverShown || focusShown || elementShown || effectShown || materialActive), fade);
        syncButtonStateLayer(elementLayer, highlightBlur, surface, radiusStyle, {fade});
        const refractionWidth = glassRefractionWidth(settings);
        const chromaticAberration = glassChromaticAberration(settings);
        syncGlassMaterial(glass, material && showLegacy, {
            active: materialActive, fade, refractionWidth, chromaticAberration,
        });
        syncGlassMaterial(elementLayer, material && !showLegacy, {
            active: materialActive,
            fade,
            blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
            refractionWidth,
            chromaticAberration,
        });
        const effectLayer = surface?.custom ? elementLayer
            : !classic ? glass : focusShown && !hoverShown ? classicFocus : classicHover;
        syncStyleEffects(item, effects, effectLayer);
        syncContentShadows(entry.target, effects);

        const borderOverride = surface?.border ? HIDE_LEGACY_BORDER : '';
        const fadeStyle = panelButtonFadeStyle(elementFade);
        if (!classic) {
            setStylePseudoClass(item, 'hover', hovered && (hoverEnabled || focusShown));
            setStyleClass(item, 'simple-taskbar-panel-button-open', focusShown || (pressed && hoverEnabled));
            const key = pressed && hoverEnabled ? hoverKey : focusShown ? keys.glassFocusOpacity : hoverKey;
            const highlight = customGlassHighlight(settings, {
                hovered: hovered && (hoverEnabled || focusShown),
                focused: focusShown,
                pressed: pressed && hoverEnabled,
                strength: settings.get_int(key),
                theme,
                panelButton: true,
                // A menu opens on press, so its button shows the pressed
                // style while the menu is open.
                openState: 'pressed',
            });
            setHighlightLayerStyle(glass, radiusStyle + highlightCss(glass, highlight) + borderOverride + fadeStyle, highlight.opaque);
            // Glass hover only shown when followHighlight is on; when tracking for
            // element effects only, suppress the glass to avoid unexpected hover fx.
            const showGlass = followHighlight && showLegacy && (!elementFade || hoverShown || focusShown);
            if (!showGlass && material && showLegacy) {
                // Without the look of its own the layer only carries the
                // material, which fades by itself.
                setHighlightLayerStyle(glass, radiusStyle + highlightCss(glass, null) + fadeStyle +
                    'background-color: transparent; background-image: none; border-color: transparent; box-shadow: none;');
                setHighlightLayerOpacity(glass, 255, false);
                return;
            }
            setHighlightLayerOpacity(glass, showGlass
                ? highlightLayerOpacity(settings, key, custom || highlight.exact) : 0, fade);
            return;
        }

        setStylePseudoClass(classicHover, 'active', pressed);
        const hover = customClassicHighlight(settings, pressed ? 'pressed' : 'hover', null, {
            strength: settings.get_int(hoverKey), theme,
        });
        const focus = customClassicHighlight(settings, 'focus', null, {
            strength: classicFocusStrength(settings), theme, open: true, openState: 'pressed',
        });
        setHighlightLayerStyle(classicHover, radiusStyle + highlightCss(classicHover, hover) + borderOverride + fadeStyle, hover.opaque);
        setHighlightLayerStyle(classicFocus, radiusStyle + highlightCss(classicFocus, focus) + borderOverride + fadeStyle, focus.opaque);
        // Classic hover only shown when followHighlight is on (same as glass).
        setHighlightLayerOpacity(classicHover, followHighlight && showLegacy && hoverShown
            ? highlightLayerOpacity(settings, hoverKey, custom || hover.exact)
            : 0, fade);
        setHighlightLayerOpacity(classicFocus, followHighlight && showLegacy && focusShown
            ? highlightLayerOpacity(settings, keys.focusOpacity, custom || focus.exact)
            : 0, fade);
    }

    _elementPlace(button, {pressed, hovered, open, menu, enabled}) {
        const openHovered = this._pointerTracker.watchOpenHover(button, enabled && menu && open);
        pressed ||= this._pointerTracker.isPressed(button);
        // The menu grab can give the source keyboard focus while the pointer
        // is elsewhere. The two open rows distinguish the actual pointer.
        const state = pointerState(pressed, enabled && menu && open ? openHovered : hovered);
        const prefix = menu ? open ? 'menuButtonOpen' : 'menuButton' : 'plainButton';
        return prefix + state;
    }

    _syncButtonText(entry, text) {
        const labels = entry.styledLabels;
        const styled = Boolean(text?.color || text?.font || text?.themeTransparency || text?.align);
        if (!styled && !labels.size)
            return;

        const activeLabels = styled ? new Set(buttonLabels(entry.target)) : new Set();
        for (const [label, state] of labels) {
            if (activeLabels.has(label))
                continue;

            label.disconnectObject(entry.item);
            labels.delete(label);
            this._applyLabelStyle(label, state, null);
        }
        entry.text = text;
        for (const label of activeLabels) {
            let state = labels.get(label);
            if (!state) {
                state = {};
                labels.set(label, state);
                label.connectObject('style-changed', () => this._applyLabelStyle(label, state, entry.text),
                    'notify::mapped', () => this._applyLabelStyle(label, state, entry.text),
                    'destroy', () => labels.delete(label), entry.item);
            }
            this._applyLabelStyle(label, state, text);
        }
    }

    _applyLabelStyle(label, state, text) {
        // Pango attributes reach the glyphs even when St.Label paints with the
        // theme foreground. Inline CSS would compete with panel button padding.
        const actor = label.clutter_text;
        const current = actor.get_attributes();
        const currentKey = current?.to_string();
        if (currentKey !== state.appliedAttributes)
            state.attributes = current?.copy();

        let attributes = state.attributes ?? null;
        if (text?.color) {
            attributes = attributes?.copy() ?? new Pango.AttrList();
            const [red, green, blue, alpha] = text.color;
            const channels = [red, green, blue].map(channel => Math.min(channel, 255) * 257);
            attributes.change(Pango.attr_foreground_new(...channels));
            attributes.change(Pango.attr_foreground_alpha_new(Math.round(alpha * 65535)));
        }
        if (text?.themeTransparency && label.get_stage()) {
            const {alpha} = label.get_theme_node().get_foreground_color();
            attributes = attributes?.copy() ?? new Pango.AttrList();
            attributes.change(Pango.attr_foreground_alpha_new(Math.round(alpha * 257 *
                (1 - text.themeTransparency / 100))));
        }
        state.appliedAttributes = attributes?.to_string();
        if (currentKey !== state.appliedAttributes)
            actor.set_attributes(attributes);

        if (text?.font) {
            const base = label.get_stage() ? label.get_theme_node().get_font() : actor.get_font_description();
            state.font ??= base.copy();
            const font = base.copy();
            font.merge(Pango.FontDescription.from_string(text.font), true);
            actor.set_font_description(font);
        } else if (state.font) {
            actor.set_font_description(label.get_stage() ? label.get_theme_node().get_font() : state.font);
            state.font = null;
        }
        // The style places the label in its button; the clock keeps its own
        // line alignment (clock-text-align).
        alignLabel(label, state, text?.align ? labelAlign(text.align) : null, {lines: false});
    }

    // A highlight that fades stays shown until it has faded out.
    _setItemShown(entry, shown, fade) {
        this._clearHide(entry);
        if (shown || !fade || !entry.item.visible) {
            entry.item.visible = shown;
            return;
        }

        entry.hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HIGHLIGHT_FADE_DURATION, () => {
            entry.hideId = 0;
            entry.item.visible = false;
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearHide(entry) {
        if (entry.hideId)
            GLib.Source.remove(entry.hideId);
        entry.hideId = 0;
    }
});
