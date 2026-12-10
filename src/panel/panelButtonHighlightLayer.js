// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_SIZE_SETTING_KEYS,
    TASKBAR_HIGHLIGHT_STYLE,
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
import {HighlightBlur} from './highlightBlur.js';
import {HIGHLIGHT_FADE_DURATION, setHighlightLayerOpacity} from './highlightLayerFade.js';
import {HighlightScopeSettings} from '../shared/highlightScopeSettings.js';
import {HIGHLIGHT_STYLE_SCOPES} from '../shared/highlightStyleScopes.js';
import {taskbarGlassCrossRect} from '../shared/panelSizing.js';
import {setStyleClass, setStylePseudoClass} from '../shared/styleUtils.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {withThemedSiblings} from '../shared/themedKeys.js';

const HOVER_PSEUDO_CLASSES = ['hover', 'focus'];
const OPEN_PSEUDO_CLASSES = ['active', 'checked'];
const WATCHED_KEYS = [
    'taskbar-highlight-edge-gap',
    'icon-edge-padding',
    'taskbar-highlight-style',
    CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled,
    CLASSIC_HIGHLIGHT_SETTINGS.hoverColor,
    CLASSIC_HIGHLIGHT_SETTINGS.pressedColor,
    CLASSIC_HIGHLIGHT_SETTINGS.borderRadius,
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
        for (const key of WATCHED_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this.sync(), this);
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
        this._settings = null;
        this._boxes = null;
        this._getPanelHeight = null;
        this._getIconSize = null;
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
        item.add_child(classicHover);
        item.add_child(classicFocus);
        item.add_child(glass);
        this.add_child(item);
        const scope = buttonHighlightScope(button);
        const settings = scope ? new HighlightScopeSettings(this._settings, scope) : this._settings;
        const highlightBlur = new HighlightBlur({
            settings,
            targets: [glass, classicHover, classicFocus],
        });
        highlightBlur.enable();
        const entry = {
            button, target, chain, item, glass, classicHover, classicFocus, highlightBlur, settings,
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
        this._clearHide(entry);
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
            const crossStart = (vertical ? panelBox.x1 : panelBox.y1) +
                Math.max(0, Math.floor((boxThickness - visualHeight) / 2)) + glassStart;
            const itemBox = vertical
                ? Clutter.ActorBox.new(crossStart, mainStart, crossStart + glassExtent, mainEnd)
                : Clutter.ActorBox.new(mainStart, crossStart, mainEnd, crossStart + glassExtent);
            entry.item.allocate(itemBox);
            this._syncTranslation(entry);
        }
    }

    _syncTranslation(entry) {
        const property = panelIsVertical(this._settings) ? 'translation_y' : 'translation_x';
        entry.item[property] = entry.chain.reduce((sum, actor) => sum + actor[property], 0);
    }

    _syncState(entry) {
        const {button, item, glass, classicHover, classicFocus, settings} = entry;
        const keys = CLASSIC_HIGHLIGHT_SETTINGS;
        const hovered = HOVER_PSEUDO_CLASSES.some(pseudoClass => button.has_style_pseudo_class(pseudoClass));
        const pressed = button instanceof St.Button && button.pressed;
        const open = OPEN_PSEUDO_CLASSES.some(pseudoClass => button.has_style_pseudo_class(pseudoClass));
        const classic = settings.get_string('taskbar-highlight-style') === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
        const hoverEnabled = settings.get_boolean(keys.hoverEnabled);
        const hoverShown = hoverEnabled && (hovered || pressed);
        const focusShown = open && settings.get_boolean(keys.focusEnabled);
        const radiusStyle = `border-radius: ${settings.get_int(keys.borderRadius)}px;`;
        const hoverKey = pressed ? keys.pressedOpacity : keys.hoverOpacity;
        const theme = highlightTheme(item);
        const custom = customHighlightShown(settings, null, theme);
        const fade = highlightFades(settings, theme);
        glass.visible = !classic;
        classicHover.visible = classic;
        classicFocus.visible = classic;
        this._setItemShown(entry, button.mapped && (hoverShown || focusShown), fade);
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
            setHighlightLayerStyle(glass, radiusStyle + highlight.style, highlight.opaque);
            setHighlightLayerOpacity(glass,
                highlightLayerOpacity(settings, key, custom || highlight.exact), fade);
            return;
        }

        setStylePseudoClass(classicHover, 'active', pressed);
        const hover = customClassicHighlight(settings, pressed ? 'pressed' : 'hover', null, {
            strength: settings.get_int(hoverKey), theme,
        });
        const focus = customClassicHighlight(settings, 'focus', null, {
            strength: classicFocusStrength(settings), theme, open: true, openState: 'pressed',
        });
        setHighlightLayerStyle(classicHover, radiusStyle + hover.style, hover.opaque);
        setHighlightLayerStyle(classicFocus, radiusStyle + focus.style, focus.opaque);
        setHighlightLayerOpacity(classicHover, hoverShown
            ? highlightLayerOpacity(settings, hoverKey, custom || hover.exact)
            : 0, fade);
        setHighlightLayerOpacity(classicFocus, focusShown
            ? highlightLayerOpacity(settings, keys.focusOpacity, custom || focus.exact)
            : 0, fade);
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
