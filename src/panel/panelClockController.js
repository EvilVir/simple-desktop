// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {connectElementStyles, elementStyleAssigned, elementText} from '../shared/elementStyle.js';
import {fontDescriptionStyle, namedFont} from '../shared/fontStyle.js';
import {PANEL_TOUCHED_CLASS, touchedKey} from '../shared/panelTouchedKeys.js';
import {clockPatternHasSeconds} from '../shared/clockFormat.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {sharedSettings} from '../shared/settingsRegistry.js';
import {MENU_BUTTON_ELEMENT_PLACES} from './panelButtonStateStyle.js';
import {
    clockLayoutCandidates,
    customClockEnabled,
    customClockLines,
    windowsClockEnabled,
} from '../shared/panelModeSettings.js';

const DIGITS = '0123456789';
const CLOCK_LAYOUT_CLASS = 'simple-taskbar-clock-layout';
const CLOCK_ALIGNMENT_CLASSES = {
    left: 'simple-taskbar-clock-align-left',
    right: 'simple-taskbar-clock-align-right',
};
const CLOCK_TEXT_X_ALIGNS = {
    left: Clutter.ActorAlign.START,
    center: Clutter.ActorAlign.CENTER,
    right: Clutter.ActorAlign.END,
};
const MIRRORED_ALIGNMENTS = {
    left: 'right',
    center: 'center',
    right: 'left',
};
const WINDOWS_STACKED_FONT = {size: '9.75pt', weight: '500'};
const WINDOWS_SINGLE_LINE_FONT = {size: '10.5pt', weight: '600'};
const TABULAR_FONT = 'font_features="tnum"';

// The markup of a Windows clock font. Markup wins over the stylesheet and
// the font of the label, so the size and the weight the text style of the
// bar (panel-text.css) or a style of the clock's button sets
// (panelButtonHighlightLayer.js:_applyLabelStyle) replace those of the
// Windows clock: a font field a style sets.
function windowsFontMarkup({size, weight}, styledFields) {
    return [
        styledFields & Pango.FontMask.SIZE ? '' : `size="${size}"`,
        styledFields & Pango.FontMask.WEIGHT ? '' : `weight="${weight}"`,
        TABULAR_FONT,
    ].filter(Boolean).join(' ');
}
const TIME_PART_SEPARATOR_ATTRIBUTES = 'size="small" line_height="0.5"';
const TIME_PART_SEPARATOR_TEXT = '‥';

function isMarkupLine(line) {
    return line.includes('<');
}

function clockLayoutMarkup({lines, font}) {
    const text = lines.join('\n');
    return font ? `<span ${font}>${text}</span>` : text;
}

function verticalFrame(widget) {
    const themeNode = widget.get_theme_node();
    return themeNode.get_vertical_padding() +
        themeNode.get_border_width(St.Side.TOP) +
        themeNode.get_border_width(St.Side.BOTTOM);
}

function horizontalFrame(widget) {
    const themeNode = widget.get_theme_node();
    return themeNode.get_horizontal_padding() +
        themeNode.get_border_width(St.Side.LEFT) +
        themeNode.get_border_width(St.Side.RIGHT);
}

export class PanelClockController {
    constructor(settings, dateMenu, getPanelThickness) {
        this._settings = settings;
        this._dateMenu = dateMenu;
        this._getPanelThickness = getPanelThickness;
        this._desktopSettings = sharedSettings('org.gnome.desktop.interface');
        this._originalUseMarkup = null;
        this._originalLabelXExpand = null;
        this._originalTextXAlign = null;
        this._originalClipToAllocation = null;
        this._originalStyle = null;
        this._appliedFontStyle = '';
        this._originalForceSeconds = null;
        this._formatted = false;
        this._laidOut = false;
        this._vertical = null;
        this._clockAfterUpdateId = 0;
    }

    enable() {
        this._originalStyle = this._dateMenu._clockDisplay.get_style();
        this._originalForceSeconds = this._dateMenu._clock.force_seconds;
        this._dateMenu._clock.connectObject(
            'notify::clock', () => this.sync(),
            this
        );
        this._desktopSettings.connectObject(
            'changed::clock-format', () => this.sync(),
            this
        );
        this._settings.connectObject(
            'changed::clock-style', () => this.sync(),
            'changed::default-panel-clock-style', () => this.sync(),
            'changed::default-gnome-panel', () => this.sync(),
            'changed::windows-xp-theme-enabled', () => this.sync(),
            'changed::clock-date-order', () => this.sync(),
            'changed::clock-date-separator', () => this.sync(),
            'changed::clock-custom-format', () => this.sync(),
            'changed::clock-custom-alignment', () => this.sync(),
            'changed::clock-custom-font-enabled', () => this.sync(),
            'changed::clock-custom-font', () => this.sync(),
            'changed::panel-font', () => this.sync(),
            `changed::${touchedKey('panel-font')}`, () => this.sync(),
            this
        );
        connectElementStyles(this._settings, MENU_BUTTON_ELEMENT_PLACES, () => this.sync(), this);
        // The font of the text style follows the state of the bar: a window
        // touching it or not.
        this._touched = this._barTouched();
        Main.panel.connectObject('notify::style-class', () => {
            const touched = this._barTouched();
            if (touched === this._touched)
                return;

            this._touched = touched;
            this.sync();
        }, this);
        this._syncPanelPosition();
    }

    destroy() {
        if (this._clockAfterUpdateId) {
            global.stage.disconnect(this._clockAfterUpdateId);
            this._clockAfterUpdateId = 0;
        }
        this._dateMenu._clock.disconnectObject(this);
        Main.panel.disconnectObject(this);
        this._desktopSettings.disconnectObject(this);
        this._settings.disconnectObject(this);
        if (this._dateMenu._clock.force_seconds !== this._originalForceSeconds)
            this._dateMenu._clock.force_seconds = this._originalForceSeconds;
        if (this._appliedFontStyle)
            this._dateMenu._clockDisplay.set_style(this._originalStyle);
        if (this._formatted)
            this._restoreClockText();
        this._desktopSettings = null;
        this._settings = null;
        this._dateMenu = null;
        this._getPanelThickness = null;
    }

    sync() {
        this._syncForceSeconds();
        this._syncFont();
        const clockLayout = this._chooseClockLayout();
        const alignment = this._settings.get_string('clock-custom-alignment');
        const clockDisplay = this._dateMenu._clockDisplay;
        const clockText = clockDisplay.clutter_text;
        if (!this._formatted) {
            if (!clockLayout && alignment === 'center')
                return;

            this._originalUseMarkup = clockText.get_use_markup();
            this._originalLabelXExpand = clockDisplay.x_expand;
            this._originalTextXAlign = clockText.x_align;
            this._originalClipToAllocation = clockDisplay.clip_to_allocation;
        } else if (!clockLayout && alignment === 'center') {
            this._restoreClockText();
            return;
        }

        this._formatted = true;
        for (const [value, className] of Object.entries(CLOCK_ALIGNMENT_CLASSES)) {
            if (value === alignment)
                clockDisplay.add_style_class_name(className);
            else
                clockDisplay.remove_style_class_name(className);
        }
        const vertical = panelIsVertical(this._settings);
        if (vertical || alignment !== 'center') {
            clockDisplay.x_expand = true;
            clockText.x_align = CLOCK_TEXT_X_ALIGNS[
                clockText.get_text_direction() === Clutter.TextDirection.RTL
                    ? MIRRORED_ALIGNMENTS[alignment]
                    : alignment
            ];
        } else {
            clockDisplay.x_expand = this._originalLabelXExpand;
            clockText.x_align = this._originalTextXAlign;
        }
        // Custom text has no fitted layouts, so keep tall text inside a
        // horizontal panel.
        clockDisplay.clip_to_allocation =
            clockLayout?.custom === true && !vertical ||
            this._originalClipToAllocation;
        clockDisplay.add_style_class_name(CLOCK_LAYOUT_CLASS);
        if (clockLayout) {
            clockText.set_text(clockLayoutMarkup(clockLayout));
            clockText.set_use_markup(true);
        } else if (this._laidOut) {
            this._restoreNativeText();
        }
        this._laidOut = Boolean(clockLayout);
    }

    _syncForceSeconds() {
        const clock = this._dateMenu._clock;
        const forceSeconds = this._originalForceSeconds ||
            customClockEnabled(this._settings) &&
            clockPatternHasSeconds(this._settings.get_string('clock-custom-format'));
        if (clock.force_seconds !== forceSeconds)
            clock.force_seconds = forceSeconds;
    }

    _customFontStyle() {
        if (this._settings.get_boolean('windows-xp-theme-enabled') ||
            !this._settings.get_boolean('clock-custom-font-enabled'))
            return '';

        return fontDescriptionStyle(this._settings.get_string('clock-custom-font'));
    }

    _syncFont() {
        const fontStyle = this._customFontStyle();
        if (fontStyle === this._appliedFontStyle)
            return;

        // PanelButtonPaddingController keeps its padding on top of any
        // style set here, so only set it when the font changes.
        this._appliedFontStyle = fontStyle;
        const clockDisplay = this._dateMenu._clockDisplay;
        clockDisplay.set_style(fontStyle || this._originalStyle);
        // The fit checks measure a copy of the label's layout, so the new
        // font has to reach it before the next measurement.
        if (clockDisplay.get_stage())
            clockDisplay.ensure_style();
    }

    _chooseClockLayout() {
        const customLayout = customClockEnabled(this._settings)
            ? this._customClockLayout() : null;
        if (customLayout)
            return customLayout;

        const vertical = panelIsVertical(this._settings);
        const windows = windowsClockEnabled(this._settings);
        if (!vertical && !windows)
            return null;

        const clockLayouts = this._clockLayouts(windows, vertical);
        return clockLayouts.find(candidate => this._clockLayoutFits(candidate)) ??
            (vertical ? clockLayouts.at(-1) : null);
    }

    _customClockLayout() {
        const now = GLib.DateTime.new_now(this._dateMenu._clock.timezone);
        const lines = customClockLines(this._settings, now)?.map(line => GLib.markup_escape_text(line, -1));
        if (!lines)
            return null;

        return {
            lines: panelIsVertical(this._settings) ? this._wrapLines(lines) : lines,
            font: TABULAR_FONT,
            custom: true,
        };
    }

    // The panel button asks its child for an unconstrained height, so text
    // wrapped by the label itself would not get the room it needs. Break
    // the lines here instead, at the width of a vertical panel.
    _wrapLines(lines) {
        const width = this._getPanelThickness() - this._clockTextInset();
        if (width <= 0)
            return lines;

        const layout = this._measureLayout();
        layout.set_width(width * Pango.SCALE);
        layout.set_wrap(Pango.WrapMode.WORD_CHAR);
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        return lines.flatMap(line => {
            layout.set_attributes(null);
            layout.set_markup(clockLayoutMarkup({lines: [line], font: TABULAR_FONT}), -1);
            const bytes = encoder.encode(layout.get_text());
            return layout.get_lines_readonly().map(layoutLine => GLib.markup_escape_text(
                decoder.decode(bytes.subarray(
                    layoutLine.start_index,
                    layoutLine.start_index + layoutLine.length
                )),
                -1
            ));
        });
    }

    _barTouched() {
        return Main.panel.has_style_class_name(PANEL_TOUCHED_CLASS);
    }

    // The fields of the font of the bar's text style and of the styles of
    // the clock's button in any state (Pango.FontMask).
    _styledFontFields() {
        const fonts = [this._settings.get_string(this._barTouched() ? touchedKey('panel-font') : 'panel-font')];
        for (const place of MENU_BUTTON_ELEMENT_PLACES) {
            if (elementStyleAssigned(this._settings, place))
                fonts.push(elementText(this._settings, place).font);
        }
        return fonts.filter(Boolean).reduce((fields, font) => fields | namedFont(font).get_set_fields(), 0);
    }

    _clockLayouts(windows, vertical) {
        const now = GLib.DateTime.new_now_local();
        // A custom font sets its own size and weight.
        const customFont = this._customFontStyle() !== '';
        const styled = this._styledFontFields();
        const stackedFont = windows
            ? customFont ? TABULAR_FONT : windowsFontMarkup(WINDOWS_STACKED_FONT, styled)
            : '';
        const singleLineFont = windows
            ? customFont ? TABULAR_FONT : windowsFontMarkup(WINDOWS_SINGLE_LINE_FONT, styled)
            : '';
        return clockLayoutCandidates(this._settings, this._desktopSettings, now, {windows, vertical}).map(candidate => {
            const font = candidate.stacked ? stackedFont : singleLineFont;
            if (!candidate.parts)
                return {lines: candidate.lines, font};

            const separator = this._timePartSeparator(stackedFont);
            const lines = candidate.parts.flatMap((part, index) =>
                index === 0 ? [part] : [separator, part]);
            if (candidate.meridiem)
                lines.push(candidate.meridiem);
            return {lines, font};
        });
    }

    _clockLayoutFits({lines, font}) {
        const layout = this._measureLayout();
        if (!panelIsVertical(this._settings)) {
            const [, height] = this._measure(layout, clockLayoutMarkup({lines, font}), true);
            return height <= this._getPanelThickness() - this._clockTextVerticalInset();
        }

        const widestDigit = this._widestDigit(layout);
        const [width] = this._measure(layout, clockLayoutMarkup({
            lines: lines.map(line => isMarkupLine(line) ? line : line.replace(/\d/g, widestDigit)),
            font,
        }), true);
        return width <= this._getPanelThickness() - this._clockTextInset();
    }

    _timePartSeparator(font) {
        const separator = `<span ${TIME_PART_SEPARATOR_ATTRIBUTES}>${TIME_PART_SEPARATOR_TEXT}</span>`;
        const layout = this._measureLayout();
        layout.set_attributes(null);
        layout.set_markup(clockLayoutMarkup({lines: ['0', separator, '0'], font}), -1);
        const lineInk = [];
        const iter = layout.get_iter();
        do
            lineInk.push(iter.get_line_extents()[0]);
        while (iter.next_line());
        const gapAbove = lineInk[1].y - (lineInk[0].y + lineInk[0].height);
        const gapBelow = lineInk[2].y - (lineInk[1].y + lineInk[1].height);
        return `<span ${TIME_PART_SEPARATOR_ATTRIBUTES} rise="${gapAbove - gapBelow}">${TIME_PART_SEPARATOR_TEXT}</span>`;
    }

    _measureLayout() {
        const layout = this._dateMenu._clockDisplay.clutter_text.get_layout().copy();
        layout.set_width(-1);
        layout.set_ellipsize(Pango.EllipsizeMode.NONE);
        return layout;
    }

    _measure(layout, text, useMarkup) {
        layout.set_attributes(null);
        if (useMarkup)
            layout.set_markup(text, -1);
        else
            layout.set_text(text, -1);
        return layout.get_pixel_size();
    }

    _widestDigit(layout) {
        let widestDigit = DIGITS[0];
        let widestWidth = -1;
        for (const digit of DIGITS) {
            const [width] = this._measure(layout, digit, false);
            if (width > widestWidth) {
                widestDigit = digit;
                widestWidth = width;
            }
        }
        return widestDigit;
    }

    _clockTextVerticalInset() {
        let inset = verticalFrame(this._dateMenu);
        for (let actor = this._dateMenu._clockDisplay;
            actor !== this._dateMenu;
            actor = actor.get_parent())
            inset += verticalFrame(actor) + actor.margin_top + actor.margin_bottom;
        return inset;
    }

    _clockTextInset() {
        let inset = horizontalFrame(this._dateMenu);
        for (let actor = this._dateMenu._clockDisplay;
            actor !== this._dateMenu;
            actor = actor.get_parent()) {
            inset += horizontalFrame(actor) +
                actor.margin_left + actor.margin_right;
            const parent = actor.get_parent();
            if (parent instanceof St.BoxLayout &&
                parent.orientation === Clutter.Orientation.HORIZONTAL)
                inset += this._siblingsWidth(parent, actor);
        }
        return inset;
    }

    _siblingsWidth(box, actor) {
        const visibleChildren = box.get_children().filter(child => child.visible);
        const siblingsWidth = visibleChildren
            .filter(child => child !== actor)
            .reduce((width, child) => width +
                child.get_preferred_width(-1)[1] +
                child.margin_left + child.margin_right, 0);
        return siblingsWidth +
            box.layout_manager.spacing * (visibleChildren.length - 1);
    }

    _syncPanelPosition() {
        const vertical = panelIsVertical(this._settings);
        if (vertical === this._vertical)
            return;

        this._vertical = vertical;
        if (this._clockAfterUpdateId) {
            global.stage.disconnect(this._clockAfterUpdateId);
            this._clockAfterUpdateId = 0;
        }
        this._clockAfterUpdateId = global.stage.connect(
            'after-update', () => {
                global.stage.disconnect(this._clockAfterUpdateId);
                this._clockAfterUpdateId = 0;
                this.sync();
            }
        );
        this._dateMenu._clockDisplay.queue_relayout();
    }

    _restoreClockText() {
        const clockDisplay = this._dateMenu._clockDisplay;
        clockDisplay.remove_style_class_name(CLOCK_LAYOUT_CLASS);
        for (const className of Object.values(CLOCK_ALIGNMENT_CLASSES))
            clockDisplay.remove_style_class_name(className);
        clockDisplay.x_expand = this._originalLabelXExpand;
        clockDisplay.clutter_text.x_align = this._originalTextXAlign;
        clockDisplay.clip_to_allocation = this._originalClipToAllocation;
        if (this._laidOut)
            this._restoreNativeText();
        this._formatted = false;
        this._laidOut = false;
    }

    _restoreNativeText() {
        const clockText = this._dateMenu._clockDisplay.clutter_text;
        clockText.set_use_markup(this._originalUseMarkup);
        clockText.set_text(this._dateMenu._clock.clock);
    }
}
