// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import Cairo from 'cairo';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {accentColor, styleFieldValue} from '../shared/stylePlaces.js';
import {STYLE_ASSIGNMENTS_KEY, STYLE_LIBRARY_KEY, librarySet, setStyles} from '../shared/styles.js';
import {DEFAULT_PANEL_BACKGROUND} from '../shared/styleUtils.js';
import {BAR_PREVIEW_BACKDROP} from './barAppearancePreview.js';
import {WHITE, fillRoundedRectangle, parseColor, roundedRectangle, setColor} from './choiceCards.js';
import {
    PREVIEW_OVERLAY, PREVIEW_SELECTED, PREVIEW_WINDOW, createAppIconPainter, createPreviewArea,
    drawPreviewFolder, drawPreviewPointer, drawPreviewScreen, drawPreviewText,
} from './featurePreview.js';
import {PREVIEW_APP_ICONS, createStartImagePainter, sampleIconColor} from './previewIcons.js';
import {readLibrary} from './styleSelectorRow.js';

const WIDTH = 560;
const HEIGHT = 240;
const ICON_SIZE = 22;
const CLEAR = [WHITE, 0];
const FOLDER_COLOR = [0.52, 0.7, 0.92];
const ATTENTION = [1, 0.62, 0.21];

function mixColors(first, second, amount) {
    return first.map((channel, i) => channel * (1 - amount) + second[i] * amount);
}

function setGradient(cr, [x, y, width, height], [first, firstAlpha], [second, secondAlpha], angle, midpoint) {
    const radians = angle * Math.PI / 180;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    // Project the whole rectangle onto the CSS gradient axis to find both ends.
    const halfLength = (width * Math.abs(dx) + height * Math.abs(dy)) / 2;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const gradient = new Cairo.LinearGradient(cx - dx * halfLength, cy - dy * halfLength,
        cx + dx * halfLength, cy + dy * halfLength);
    gradient.addColorStopRGBA(0, ...first, firstAlpha);
    gradient.addColorStopRGBA(midpoint / 100, ...mixColors(first, second, 0.5), (firstAlpha + secondAlpha) / 2);
    gradient.addColorStopRGBA(1, ...second, secondAlpha);
    cr.setSource(gradient);
}

function sourcedColor(value, source, dominant, fallback) {
    const [color, alpha] = value ? parseColor(value, fallback) : fallback;
    return [source === 'dominant' ? dominant : color, alpha];
}

function paintSurface(cr, rect, field, fallback, dominant, borderSource) {
    const [x, y, width, height, radius] = rect;
    const opacity = 1 - field('transparency', 0) / 100;
    const blur = field('blurEnabled', false);
    const surfaceColor = (value, source) => {
        const [color, alpha] = sourcedColor(value, source, dominant, fallback);
        const surfaceAlpha = alpha * opacity;
        return blur ? [mixColors(color, WHITE, 0.24), Math.max(surfaceAlpha * 0.8, 0.18)] : [color, surfaceAlpha];
    };
    const start = surfaceColor(field('bg', null), field('bgSource', 'theme'));
    roundedRectangle(cr, ...rect);
    if (field('hasGradient', false)) {
        setGradient(cr, rect, start, surfaceColor(field('gradient', null), field('gradientSource', 'custom')),
            field('angle', 180), field('midpoint', 50));
    } else {
        setColor(cr, ...start);
    }
    cr.fill();
    if (field('hasBorder', false)) {
        const line = field('borderWidth', 1);
        const [color, alpha] = sourcedColor(field('border', null), borderSource, dominant, CLEAR);
        roundedRectangle(cr, x + line / 2, y + line / 2, width - line, height - line,
            Math.max(0, radius - line / 2));
        setColor(cr, color, alpha * (1 - field('borderTransparency', 0) / 100));
        cr.setLineWidth(line);
        cr.stroke();
    }
}

function paintLabel(cr, text, [x, y, width, height], {color, alpha, font}, size) {
    if (!font && width >= text.length * size) {
        drawPreviewText(cr, text, x, y + height / 2, {color, alpha, size});
        return;
    }
    const description = Pango.FontDescription.from_string(`Sans ${size}`);
    if (font)
        description.merge(Pango.FontDescription.from_string(font), true);
    const layout = PangoCairo.create_layout(cr);
    layout.set_font_description(description);
    layout.set_width(width * Pango.SCALE);
    layout.set_ellipsize(Pango.EllipsizeMode.END);
    layout.set_text(text, -1);
    cr.save();
    cr.rectangle(x, y, width, height);
    cr.clip();
    cr.moveTo(x, y + (height - layout.get_pixel_size()[1]) / 2);
    setColor(cr, color, alpha);
    PangoCairo.show_layout(cr, layout);
    cr.restore();
}

function paintDesktop(cr, styles, accent, light, icons, start, iconColor) {
    const paint = (place, rect, fallback, dominant = WHITE, foreground = WHITE) => {
        const style = styles.get(place);
        const field = (name, value) => styleFieldValue(style, name, value, {accent});
        paintSurface(cr, rect, field, fallback, dominant, style?.border.source);
        const value = field('hasText', false) ? field('text', null) : null;
        const [color, alpha] = sourcedColor(value, style?.text.source, dominant, [foreground, 0.95]);
        return {color, alpha, font: field('font', null)};
    };
    const panel = DEFAULT_PANEL_BACKGROUND[light ? 'light' : 'dark'].map(channel => channel / 255);
    const foreground = light ? PREVIEW_OVERLAY : WHITE;
    const app = PREVIEW_APP_ICONS;
    const paintApp = (place, sample, label, x, fallback, running = false) => {
        const text = paint(place, [x, 182, 73, 40, 6], fallback, iconColor(cr, sample), foreground);
        icons(cr, sample, x + 5, 190, ICON_SIZE);
        paintLabel(cr, label, [x + 31, 187, 39, 30], text, 7);
        if (running) {
            const indicatorWidth = place === 'highlight' ? 14 : 8;
            fillRoundedRectangle(cr, x + 16 - indicatorWidth / 2, 216, indicatorWidth, 2, 1, text.color, text.alpha);
        }
    };

    fillRoundedRectangle(cr, 0, 0, WIDTH, HEIGHT, 12, BAR_PREVIEW_BACKDROP);
    drawPreviewScreen(cr, {x: 10, y: 10, width: 540, height: 220});
    paint('taskbar', [10, 176, 540, 54, 6], [panel, 1]);
    paint('startButtonRest', [17, 181, 54, 42, 7], CLEAR);
    paint('startButtonHighlight', [23, 186, 42, 32, 5], [foreground, 0.12]);
    start(cr, 'builtin:gnome', {x: 34, y: 192, size: 20});
    paintApp('iconRestIdle', app.browser, _('Web'), 77, CLEAR);
    paintApp('iconRestRunning', app.files, _('Files'), 155, CLEAR, true);
    paintApp('highlight', app.editor, _('Editor'), 233, [PREVIEW_SELECTED, 0.6], true);
    paintApp('iconHoverRunning', app.settings, _('Settings'), 311, [foreground, 0.16], true);
    paintApp('attention', app.mail, _('Mail'), 389, [ATTENTION, 0.45], true);
    paint('folderIcon', [467, 182, 56, 40, 6], [foreground, 0.12], FOLDER_COLOR);
    drawPreviewFolder(cr, 484, 192, 22, FOLDER_COLOR);

    const tooltip = paint('tooltipPopup', [300, 137, 95, 29, 6], [PREVIEW_OVERLAY, 0.96], iconColor(cr, app.settings));
    paintLabel(cr, _('Settings'), [311, 141, 73, 21], tooltip, 9);
    drawPreviewPointer(cr, 348, 208);

    paint('folderPopupPopup', [402, 84, 136, 82, 8], [PREVIEW_OVERLAY, 0.92], FOLDER_COLOR);
    for (const [place, sample, x, name, fallback] of [
        ['folderItemRestRunning', app.calculator, 411, _('Calculator'), CLEAR],
        ['folderPopupHighlight', app.software, 471, _('Software'), [PREVIEW_SELECTED, 0.65]],
    ]) {
        const text = paint(place, [x, 95, 58, 60, 6], fallback, iconColor(cr, sample));
        icons(cr, sample, x + 18, 103, ICON_SIZE);
        paintLabel(cr, name, [x + 5, 126, 48, 23], text, 7);
    }

    paint('previewPopup', [46, 60, 198, 106, 8], [PREVIEW_OVERLAY, 0.92], iconColor(cr, app.files));
    for (const [place, x, name, fallback] of [
        ['previewItemRest', 56, _('Home'), [PREVIEW_WINDOW, 0.5]],
        ['previewHighlight', 148, _('Documents'), [PREVIEW_SELECTED, 0.65]],
    ]) {
        const text = paint(place, [x, 70, 86, 86, 6], fallback, iconColor(cr, app.files));
        drawPreviewScreen(cr, {x: x + 8, y: 79, width: 70, height: 46});
        icons(cr, app.files, x + 32, 94, ICON_SIZE);
        paintLabel(cr, name, [x + 8, 128, 70, 22], text, 8);
    }
    drawPreviewPointer(cr, 212, 140);
}

export function createStyleSetPreview(settings, setRef) {
    const group = new Adw.PreferencesGroup({title: _('Preview')});
    const area = createPreviewArea(group.title, HEIGHT);
    group.add(area);

    const interfaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const subscriptions = [];
    const subscribe = (object, signal, redraw) => subscriptions.push({object, signal, redraw, id: null});
    const disconnect = () => {
        for (const subscription of subscriptions) {
            if (subscription.id !== null) {
                subscription.object.disconnect(subscription.id);
                subscription.id = null;
            }
        }
    };
    // A popped set page must release the icon theme and settings connections.
    area.connect('map', () => {
        for (const subscription of subscriptions) {
            const {object, signal, redraw} = subscription;
            subscription.id = object.connect(signal, redraw);
            redraw();
        }
    });
    area.connect('unmap', disconnect);
    area.connect('destroy', disconnect);
    const redraw = () => area.queue_draw();
    subscribe(settings, `changed::${STYLE_LIBRARY_KEY}`, redraw);
    subscribe(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, redraw);
    subscribe(interfaceSettings, 'changed::accent-color', redraw);

    const {paint: icons, lookup} = createAppIconPainter(area, subscribe);
    const {symbolic: start} = createStartImagePainter(area);
    const iconColors = new WeakMap();
    const iconColor = (cr, sample) => {
        const image = lookup(sample, Math.abs(cr.userToDeviceDistance(ICON_SIZE, 0)[0]));
        if (!iconColors.has(image)) {
            const sampled = sampleIconColor(image);
            iconColors.set(image, sampled ? parseColor(sampled)[0] : WHITE);
        }
        return iconColors.get(image);
    };

    area.set_draw_func((_area, cr, width, height) => {
        try {
            const set = librarySet(readLibrary(settings), setRef);
            if (!set)
                return;
            const accent = accentColor(interfaceSettings.get_string('accent-color'));
            const byId = new Map(setStyles(setRef, set).map(({id, style}) => [id, style]));
            const styles = new Map(Object.entries(set.elements).map(([place, id]) => [place, byId.get(id)]));
            const scale = Math.min(width / WIDTH, height / HEIGHT);
            cr.translate((width - WIDTH * scale) / 2, (height - HEIGHT * scale) / 2);
            cr.scale(scale, scale);
            paintDesktop(cr, styles, accent, set.settings['panel-theme'] === "'light'", icons, start, iconColor);
        } finally {
            cr.$dispose();
        }
    });
    return group;
}
