// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import {
    gettext as _,
} from 'resource:///org/gnome/shell/extensions/extension.js';

import {popupSurfaceStyle} from '../panel/menuPopupStyler.js';
import {PopupBlurSurface} from '../panel/popupBlurSurface.js';
import {HighlightBlur} from '../panel/highlightBlur.js';
import {popupEffects, popupPadding} from '../panel/popupSurfaceStyle.js';
import {ALT_TAB_GRID_SPACING, gridSpacing, spacingStyle} from '../shared/popupSpacing.js';
import {
    ALT_TAB_CARD_RADIUS_KEY,
    ALT_TAB_MINIATURE_RADIUS_KEY,
    ALT_TAB_TITLE_RADIUS_KEY,
    placeRadiusCss,
    radiusKeysOf,
} from '../shared/cornerRadius.js';
import {
    ALT_TAB_CARD_MARGIN_KEY, ALT_TAB_CARD_PADDING_KEY, ALT_TAB_ICON_PADDING_KEY, ALT_TAB_MINIATURE_PADDING_KEY,
    ALT_TAB_POPUP_MARGIN_KEY, ALT_TAB_TITLE_PADDING_KEY, paddingKeysOf, placePadding, placePaddingCss, readMargin,
    styleMarginCss,
} from '../shared/stylePadding.js';
import {
    ALT_TAB_CLOSE_BUTTON_KEYS,
    ALT_TAB_ENHANCED_KEY,
    ALT_TAB_ICON_POSITION_KEY,
    ALT_TAB_ICON_SIZE_KEY,
    ALT_TAB_ICON_VISIBLE_KEY,
    ALT_TAB_ICON_X_ALIGN_KEY,
    ALT_TAB_ICON_Y_ALIGN_KEY,
    ALT_TAB_MAX_WIDTH_KEY,
} from '../shared/styleOptionPages/windowPopups.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {cardHoverKeys, connectElementStyles, elementEffects, elementText} from '../shared/elementStyle.js';
import {GRID_ALT_TAB_THEME_BORDER_KEY} from '../shared/stylePlaces.js';
import {closeButtonPlaces, windowPartPlaces} from '../shared/styleGroupData.js';
import {GLOBAL_POPUP_STYLE_KEYS, POPUP_STYLE_SCOPES, popupStyleOverrideKeys} from '../shared/popupStyleSettings.js';
import {
    cssRgba,
    needsGradientPaint,
    SURFACE_KEYS,
    surfaceCss,
    surfaceTextCss,
} from '../shared/surfaceStyle.js';
import {IconDominantColorCache} from '../taskbar/iconDominantColor.js';
import {cardHoverSurface} from '../shared/highlightSettings.js';
import {CardShadowRoom} from './cardShadowRoom.js';
import {
    alignCloseButton,
    closeButtonCorner,
    popupTitleText,
    stateFadeCss,
    syncMiniatureStyle,
    syncTitleStyle,
    thumbnailEffects,
    thumbnailPlace,
    thumbnailShapePlace,
    thumbnailState,
    thumbnailSurface,
    thumbnailSurfaceCss,
    syncTitleRoom,
    titleAlignedVertically,
    watchCloseButtonStyle,
    watchThumbnailPress,
} from './windowThumbnailStyle.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {connectHighlightMaterial, syncHighlightMaterial} from '../shared/highlightMaterial.js';
import {readStyleEffects, STYLE_EFFECT_KEYS} from '../shared/styleEffects.js';
import {ATTENTION_PLACE_KEYS} from '../shared/windowAttentionSettings.js';
import {AttentionActorAnimation} from '../taskbar/attentionAnimation.js';

const CARD_MIN_WIDTH = 150;
const CARD_SPACING = 12;
const CARD_HEADER_HEIGHT = 30;
const CARD_PADDING = 24;
const MIN_PREVIEW_HEIGHT = 120;
const MIN_WINDOW_ASPECT = 0.5;
const MAX_WINDOW_ASPECT = 2.2;
const POPUP_WIDTH_RATIO = 0.86;
const POPUP_HEIGHT_RATIO = 0.74;
const SCROLLBAR_RESERVE = 14;
const CARD_REMOVE_DURATION = 150;
const ALT_TAB_ITEM_PLACES = {
    rest: 'altTabItemRest',
    pressed: 'altTabItemPressed',
    attention: 'altTabItemAttention',
};
// The place of the hover state of a card, drawn by the highlight.
const HOVER_PLACE = 'gridAltTabHighlight';
// Every state of a card.
const ALT_TAB_CARD_PLACES = [...Object.values(ALT_TAB_ITEM_PLACES), HOVER_PLACE];
// The title of each state of its card.
const ALT_TAB_TITLE_PLACES = windowPartPlaces('altTabTitle');
const ALT_TAB_ICON_PLACE = 'altTabIcon';
const ALT_TAB_MINIATURE_PLACES = windowPartPlaces('altTabMiniature');
const ALT_TAB_CLOSE_BUTTON_PLACES = closeButtonPlaces('altTab');
const HOVER_EFFECT_KEYS = STYLE_EFFECT_KEYS.gridAltTabHighlight;
const HOVER_BLUR_KEYS = {
    enabled: 'grid-alt-tab-highlight-blur-enabled',
    radius: 'grid-alt-tab-highlight-blur-radius',
    opacity: 'grid-alt-tab-highlight-blur-opacity',
    mode: 'grid-alt-tab-highlight-blur-mode',
};
const HOVER_SURFACE_KEYS = {
    ...SURFACE_KEYS.gridAltTabHighlight,
    blurEnabled: HOVER_BLUR_KEYS.enabled,
    blurRadius: HOVER_BLUR_KEYS.radius,
    blurOpacity: HOVER_BLUR_KEYS.opacity,
    blurMode: HOVER_BLUR_KEYS.mode,
};
const HOVER_COLOR_SOURCE_KEY = 'grid-alt-tab-highlight-color-source';
const NO_CARD_BLUR = {enabled: false};
// The padding the stylesheet gives a card on each side, inside its border.
const CARD_STYLE_PADDING = 10;
// The icon size CARD_HEADER_HEIGHT has room for beside the title.
const HEADER_ICON_SIZE = 20;
const ICON_ALIGN = {
    start: Clutter.ActorAlign.START,
    center: Clutter.ActorAlign.CENTER,
    end: Clutter.ActorAlign.END,
};
// The border width the stylesheet gives the switcher.
const LIST_BORDER_WIDTH = 1;
// The padding of the list in the stylesheet.
const LIST_PADDING = 10;
const ENHANCED_PADDING = 16;
const ENHANCED_MINIATURE_RADIUS = 12;

// The highlight of the selected window from its own style. Null keeps the
// stylesheet look. A border of the style is drawn inside the card, so the
// card keeps its size. dominant gives the colour of the card's window icon.
function selectedCardLook(settings, light, dominant) {
    const surface = cardHoverSurface(settings, HOVER_PLACE, HOVER_SURFACE_KEYS, 'grid-alt-tab-highlight-', light,
        dominant);
    if (!surface)
        return null;

    const painted = needsGradientPaint(surface);
    // Border off draws none; a Border from states without a style keeps the
    // accent border of the stylesheet.
    const themeBorder = !surface.border && settings.get_boolean(GRID_ALT_TAB_THEME_BORDER_KEY);
    const border = surface.border && surface.borderWidth > 0 && !painted
        ? `border-color: transparent; box-shadow: inset 0 0 0 ${surface.borderWidth}px ${cssRgba(surface.border)}; `
        : themeBorder ? '' : 'border-color: transparent; ';
    // A Background from states without a style keeps the stylesheet's fill.
    const themeFill = settings.get_string(HOVER_COLOR_SOURCE_KEY) === 'theme';
    return {
        // The titles of the Titles part have the text (styles.js:moveAltTabText).
        style: (themeFill ? '' : surfaceCss({...surface, border: null, text: null}, {painted})) + border,
        surface: {...surface, insetBorder: surface.border},
        blur: surface.blur,
    };
}

// The icon of a card, from the options of the Icons part.
function cardIcon(settings) {
    return {
        visible: settings.get_boolean(ALT_TAB_ICON_VISIBLE_KEY),
        size: settings.get_int(ALT_TAB_ICON_SIZE_KEY),
        overPreview: settings.get_string(ALT_TAB_ICON_POSITION_KEY) === 'preview',
        xAlign: ICON_ALIGN[settings.get_string(ALT_TAB_ICON_X_ALIGN_KEY)] ?? Clutter.ActorAlign.CENTER,
        yAlign: ICON_ALIGN[settings.get_string(ALT_TAB_ICON_Y_ALIGN_KEY)] ?? Clutter.ActorAlign.END,
    };
}

// The largest horizontal and vertical padding of the places; a place
// without a padding of its own has `unstyled` on each side. styled says that
// a state is not as tall as without one.
function largestPadding(settings, places, unstyled = 0) {
    let [width, height, styled] = [0, 0, false];
    for (const place of places) {
        const padding = placePadding(settings, place);
        styled ||= Boolean(padding) && padding.top + padding.bottom !== 2 * unstyled;
        width = Math.max(width, padding ? padding.left + padding.right : 2 * unstyled);
        height = Math.max(height, padding ? padding.top + padding.bottom : 2 * unstyled);
    }
    return {width, height, styled};
}

function marginSize(settings, key) {
    const sides = readMargin(settings, key);
    return {width: sides ? sides.left + sides.right : 0, height: sides ? sides.top + sides.bottom : 0};
}

// The room a card takes around its preview: its border and padding, its
// header and the padding of the miniature. A padding counts at its largest
// state, so no state of a card outgrows the grid; while the padding of a card
// or title state makes it taller or lower than without a style, every card
// takes that height (fixed).
function cardChrome(settings) {
    const enhanced = settings.get_boolean(ALT_TAB_ENHANCED_KEY);
    const card = largestPadding(settings, ALT_TAB_CARD_PLACES, enhanced ? ENHANCED_PADDING : CARD_STYLE_PADDING);
    const title = largestPadding(settings, Object.values(ALT_TAB_TITLE_PLACES));
    const miniature = largestPadding(settings, Object.values(ALT_TAB_MINIATURE_PLACES));
    const cardMargin = marginSize(settings, ALT_TAB_CARD_MARGIN_KEY);
    const icon = cardIcon(settings);
    const besideTitle = icon.visible && !icon.overPreview
        ? icon.size + largestPadding(settings, [ALT_TAB_ICON_PLACE]).height : 0;
    const header = CARD_HEADER_HEIGHT + Math.max(title.height, besideTitle - HEADER_ICON_SIZE);
    const border = CARD_PADDING - 2 * CARD_STYLE_PADDING;
    return {
        width: border + card.width + miniature.width + cardMargin.width,
        height: border + card.height + miniature.height + header + cardMargin.height,
        cardMargin,
        // The width of the preview inside the miniature padding.
        miniatureWidth: miniature.width,
        fixed: card.styled || title.styled,
    };
}

// The part of a window actor that shows the window. Client-side decorations
// draw their shadow in a margin around the frame, which the preview leaves
// out, so its shape and shadow follow the window.
function windowContent(window) {
    const source = window.get_compositor_private();
    if (!source)
        return null;

    const [width, height] = source.get_size();
    if (width <= 0 || height <= 0)
        return null;

    const content = {source, actorWidth: width, actorHeight: height, x: 0, y: 0, width, height};
    const frame = window.get_frame_rect();
    const buffer = window.get_buffer_rect();
    const x = frame.x - buffer.x;
    const y = frame.y - buffer.y;
    if (frame.width > 0 && frame.height > 0 && x >= 0 && y >= 0 &&
        x + frame.width <= width && y + frame.height <= height)
        Object.assign(content, {x, y, width: frame.width, height: frame.height});
    return content;
}

function getWindowAspect(window) {
    const content = windowContent(window);
    if (!content)
        return 16 / 9;

    const {width, height} = content;

    return Math.max(
        MIN_WINDOW_ASPECT,
        Math.min(MAX_WINDOW_ASPECT, width / height)
    );
}

// With a maximum width (0 = none) a wider preview is cut to it and the
// window fits inside, and a card may be narrower than its usual minimum.
function getCardWidth(aspect, previewHeight, maxWidth = 0, chrome = CARD_PADDING) {
    const width = Math.round(previewHeight * aspect);
    const minWidth = CARD_MIN_WIDTH + chrome - CARD_PADDING;
    return Math.max(
        maxWidth ? Math.min(minWidth, maxWidth + chrome) : minWidth,
        (maxWidth ? Math.min(width, maxWidth) : width) + chrome
    );
}

function buildRows(itemWidths, rowCount, spacing) {
    const minimumRowSize = Math.floor(
        itemWidths.length / rowCount
    );
    const maximumRowSize = Math.ceil(
        itemWidths.length / rowCount
    );
    const prefixWidths = [0];
    for (const width of itemWidths)
        prefixWidths.push(prefixWidths.at(-1) + width);
    const memo = new Map();

    function partition(start, rowIndex) {
        if (rowIndex === rowCount) {
            return start === itemWidths.length
                ? {maximumWidth: 0, rows: []}
                : null;
        }

        const key = `${start}:${rowIndex}`;
        if (memo.has(key))
            return memo.get(key);

        const remainingRows = rowCount - rowIndex - 1;
        let best = null;
        for (let size = maximumRowSize;
            size >= minimumRowSize;
            size--) {
            const remainingItems =
                itemWidths.length - start - size;
            if (remainingItems <
                    remainingRows * minimumRowSize ||
                remainingItems >
                    remainingRows * maximumRowSize) {
                continue;
            }

            const next = partition(start + size, rowIndex + 1);
            if (!next)
                continue;

            const width =
                prefixWidths[start + size] -
                prefixWidths[start] +
                spacing * Math.max(0, size - 1);
            const maximumWidth = Math.max(
                width,
                next.maximumWidth
            );
            if (best && maximumWidth >= best.maximumWidth)
                continue;

            best = {
                maximumWidth,
                rows: [
                    Array.from(
                        {length: size},
                        (_item, index) => start + index
                    ),
                    ...next.rows,
                ],
            };
        }

        memo.set(key, best);
        return best;
    }

    return partition(0, 0).rows;
}

function getRowWidth(row, aspects, previewHeight, spacing, maxWidth, chrome) {
    return row.reduce(
        (width, index) =>
            width + getCardWidth(aspects[index], previewHeight, maxWidth, chrome),
        spacing * Math.max(0, row.length - 1)
    );
}

function calculateLayout(
    windows,
    availableWidth,
    availableHeight,
    maxPreviewHeight,
    maxPreviewWidth,
    chrome,
    columnSpacing,
    rowSpacing
) {
    // A maximum height below the usual minimum lowers the minimum.
    const minHeight = Math.min(MIN_PREVIEW_HEIGHT, maxPreviewHeight);
    if (windows.length === 0) {
        return {
            rows: [],
            cardWidths: [],
            previewHeight: minHeight,
            contentWidth: getCardWidth(1, minHeight, maxPreviewWidth, chrome.width),
        };
    }

    const aspects = windows.map(window => getWindowAspect(window));
    const layoutWidths = aspects.map(
        aspect => getCardWidth(aspect, minHeight, maxPreviewWidth, chrome.width)
    );
    let selectedRows = [windows.map((_window, index) => index)];
    let selectedHeight = 0;
    for (let rowCount = 1; rowCount <= windows.length; rowCount++) {
        const rows = buildRows(layoutWidths, rowCount, columnSpacing);
        if (rows.some(row =>
            getRowWidth(row, aspects, minHeight, columnSpacing, maxPreviewWidth, chrome.width) >
                availableWidth)) {
            continue;
        }

        const availableCardHeight =
            (availableHeight -
                rowSpacing * Math.max(0, rowCount - 1)) /
            rowCount;
        let upperHeight = Math.min(
            maxPreviewHeight,
            Math.max(
                minHeight,
                availableCardHeight - chrome.height
            )
        );
        let lowerHeight = minHeight;
        let previewHeight = minHeight;

        while (lowerHeight <= upperHeight) {
            const candidateHeight = Math.floor(
                (lowerHeight + upperHeight) / 2
            );
            const fits = rows.every(row =>
                getRowWidth(row, aspects, candidateHeight, columnSpacing, maxPreviewWidth, chrome.width) <=
                    availableWidth);
            if (fits) {
                previewHeight = candidateHeight;
                lowerHeight = candidateHeight + 1;
            } else {
                upperHeight = candidateHeight - 1;
            }
        }

        if (previewHeight > selectedHeight) {
            selectedRows = rows;
            selectedHeight = previewHeight;
        }
    }

    if (selectedHeight === 0) {
        selectedRows = buildRows(layoutWidths, windows.length, columnSpacing);
        selectedHeight = minHeight;
    }
    const cardWidths = aspects.map(
        aspect => getCardWidth(aspect, selectedHeight, maxPreviewWidth, chrome.width)
    );
    const contentWidth = Math.max(
        ...selectedRows.map(row =>
            row.reduce(
                (width, index) => width + cardWidths[index],
                columnSpacing * Math.max(0, row.length - 1)
            )
        )
    );
    return {
        rows: selectedRows,
        cardWidths,
        previewHeight: selectedHeight,
        contentWidth,
    };
}

function listGeometry(windows, monitor, maxPreviewHeight, settings, light) {
    const spacing = gridSpacing(settings, ALT_TAB_GRID_SPACING);
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const columnSpacing = spacing.horizontal === null ? CARD_SPACING : spacing.horizontal * scale;
    const rowSpacing = spacing.vertical === null ? CARD_SPACING : spacing.vertical * scale;
    // The paddings, the icon beside the title and the header size each card.
    const chrome = cardChrome(settings);
    const availableWidth = Math.floor(
        monitor.width * POPUP_WIDTH_RATIO
    );
    const availableHeight = Math.floor(
        monitor.height * POPUP_HEIGHT_RATIO
    );
    const {
        rows,
        cardWidths,
        previewHeight,
        contentWidth,
    } = calculateLayout(
        windows,
        availableWidth,
        availableHeight,
        maxPreviewHeight,
        settings.get_int(ALT_TAB_MAX_WIDTH_KEY),
        chrome,
        columnSpacing,
        rowSpacing
    );
    const cardHeight = previewHeight + chrome.height;
    const visibleRows = Math.min(
        rows.length,
        Math.max(
            1,
            Math.floor(
                (availableHeight + rowSpacing) /
                (cardHeight + rowSpacing)
            )
        )
    );
    // Reserve room when the popup style uses a wider border.
    const {surface} = popupSurfaceStyle(settings, POPUP_STYLE_SCOPES.gridAltTab, light, null);
    const borderRoom = surface?.border && surface.borderWidth > LIST_BORDER_WIDTH
        ? 2 * (surface.borderWidth - LIST_BORDER_WIDTH)
        : 0;
    // The padding of a style part replaces that of the stylesheet.
    const padding = popupPadding(settings, POPUP_STYLE_SCOPES.gridAltTab);
    const extraRoom = settings.get_boolean(ALT_TAB_ENHANCED_KEY) ? 2 * (ENHANCED_PADDING - LIST_PADDING) : 0;
    const widthRoom = padding ? padding.left + padding.right - 2 * LIST_PADDING : extraRoom;
    const heightRoom = padding ? padding.top + padding.bottom - 2 * LIST_PADDING : extraRoom;
    const width = contentWidth +
        CARD_PADDING +
        borderRoom +
        widthRoom +
        (rows.length > visibleRows ? SCROLLBAR_RESERVE : 0);
    const height = visibleRows * cardHeight +
        Math.max(0, visibleRows - 1) * rowSpacing +
        CARD_PADDING +
        borderRoom +
        heightRoom;
    return {rows, cardWidths, previewHeight, contentWidth, width, height, spacing, columnSpacing, rowSpacing,
        chrome};
}

const GridAltTabCard = GObject.registerClass(
class GridAltTabCard extends St.Button {
    constructor(window, tracker, width, previewHeight, settings, chrome) {
        const title = window.get_title() || _('Untitled Window');
        super({
            style_class: 'item-box simple-taskbar-grid-alt-tab-card',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: title,
            width: width - chrome.cardMargin.width,
        });

        this.window = window;
        this.pointerPressed = false;
        this._blur = new HighlightBlur({settings, targets: [this], keys: HOVER_BLUR_KEYS});
        this._blur.setTargetOverride(this, NO_CARD_BLUR);
        this._blur.enable();
        this._title = new St.Label({
            style_class: 'simple-taskbar-grid-alt-tab-title',
            text: title,
            x_align: Clutter.ActorAlign.START,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            y_expand: true,
        });
        this._title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._title.clutter_text.single_line_mode = true;

        const app = tracker.get_window_app(window);
        const icon = cardIcon(settings);
        const appIcon = !icon.visible ? null : app
            ? app.create_icon_texture(icon.size)
            : new St.Icon({
                icon_name: 'application-x-executable-symbolic',
                icon_size: icon.size,
            });
        this._icon = appIcon;
        const header = new St.BoxLayout({
            style_class: 'simple-taskbar-grid-alt-tab-header',
            y_align: Clutter.ActorAlign.CENTER,
        });
        if (appIcon && !icon.overPreview)
            header.add_child(appIcon);
        this._titleBox = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
        });
        this._titleBox.add_child(this._title);
        header.add_child(this._titleBox);

        this._chrome = chrome;
        const previewWidth = width - chrome.width;
        const preview = new St.Widget({
            style_class: 'simple-taskbar-grid-alt-tab-preview',
            layout_manager: new Clutter.BinLayout(),
            clip_to_allocation: true,
            // A state with less padding leaves the preview its size.
            x_align: Clutter.ActorAlign.CENTER,
            width: previewWidth,
            height: previewHeight,
        });
        const shown = windowContent(window);
        if (shown) {
            // The window part of the clone, cut out of it and centred in the
            // preview; the miniature's corners and shadow take its shape.
            this._window = new St.Widget({
                style_class: 'simple-taskbar-grid-alt-tab-window',
                clip_to_allocation: true,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                y_expand: true,
            });
            this._window.add_child(new Clutter.Clone({source: shown.source}));
            preview.add_child(this._window);
            this._fitWindow(shown, previewWidth, previewHeight);
        }
        if (preview.get_n_children() === 0) {
            const fallbackIcon = app
                ? app.create_icon_texture(64)
                : new St.Icon({
                    icon_name: 'application-x-executable-symbolic',
                    icon_size: 64,
                });
            fallbackIcon.x_align = Clutter.ActorAlign.CENTER;
            fallbackIcon.y_align = Clutter.ActorAlign.CENTER;
            fallbackIcon.x_expand = true;
            fallbackIcon.y_expand = true;
            preview.add_child(fallbackIcon);
        }

        this._preview = preview;
        // The miniature holds the clipped preview inside its padding and
        // draws its shadow; the icon over the preview goes on top of it.
        this._miniature = new St.Widget({
            style_class: 'simple-taskbar-grid-alt-tab-miniature',
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._miniature.add_child(preview);
        if (appIcon && icon.overPreview) {
            appIcon.set({x_align: icon.xAlign, y_align: icon.yAlign, x_expand: true, y_expand: true});
            this._miniature.add_child(appIcon);
        }
        const content = new St.BoxLayout({
            style_class: 'simple-taskbar-grid-alt-tab-card-content',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._content = content;
        content.add_child(header);
        content.add_child(this._miniature);
        this.set_child(content);
        this._setHeight(previewHeight);

        window.connectObject('notify::title', () => {
            const updatedTitle =
                window.get_title() || _('Untitled Window');
            this._title.text = updatedTitle;
            this.accessible_name = updatedTitle;
        }, this);
    }

    // While a state has a padding of its own every card takes the height the
    // grid gives it, so a state change does not move the row.
    _setHeight(previewHeight) {
        if (this._chrome.fixed)
            this.height = previewHeight + this._chrome.height - this._chrome.cardMargin.height;
        else
            this.height = -1;
    }

    setPreviewSize(width, height, chrome) {
        this._chrome = chrome;
        this.width = width - chrome.cardMargin.width;
        this._setHeight(height);
        const previewWidth = width - chrome.width;
        this._preview.set_size(previewWidth, height);
        const content = this._window ? windowContent(this.window) : null;
        if (content)
            this._fitWindow(content, previewWidth, height);
    }

    // Scales the window into the preview and moves the clone so only the
    // window shows through.
    _fitWindow(content, previewWidth, previewHeight) {
        const scale = Math.min(previewWidth / content.width, previewHeight / content.height);
        this._window.set_size(Math.max(1, Math.round(content.width * scale)),
            Math.max(1, Math.round(content.height * scale)));
        this._window.get_first_child().set({
            x: -Math.round(content.x * scale),
            y: -Math.round(content.y * scale),
            width: Math.max(1, Math.round(content.actorWidth * scale)),
            height: Math.max(1, Math.round(content.actorHeight * scale)),
        });
    }

    syncStyle(settings, light, iconColors, popupText) {
        const selected = this.has_style_pseudo_class('selected');
        const state = {pressed: this.pointerPressed, highlighted: selected || this.hover};
        const stateName = thumbnailState(this.window, state);
        const hovered = stateName === 'hover';
        // Every state and part takes the colour of the card's own window
        // icon where a colour of it is Icon Dominant.
        const dominant = () => iconColors.getAppColor(Shell.WindowTracker.get_default().get_window_app(this.window));
        const fallback = hovered ? selectedCardLook(settings, light, dominant) : null;
        const surface = thumbnailSurface(settings, ALT_TAB_ITEM_PLACES, this.window, {
            pressed: this.pointerPressed,
            highlighted: selected || this.hover,
            getDominant: dominant,
        });
        const cardStyle = thumbnailSurfaceCss(this, surface, fallback);
        const shapePlace = thumbnailShapePlace(ALT_TAB_ITEM_PLACES, this.window, state, HOVER_PLACE);
        const enhanced = settings.get_boolean(ALT_TAB_ENHANCED_KEY);
        const padding = placePaddingCss(settings, shapePlace) || (enhanced ? `padding: ${ENHANCED_PADDING}px; ` : '');
        this.set_style(stateFadeCss(settings, Object.values(ALT_TAB_ITEM_PLACES)) + cardStyle +
            placeRadiusCss(settings, shapePlace) + padding || null);
        const effects = hovered
            ? readStyleEffects(settings, HOVER_EFFECT_KEYS)
            : thumbnailEffects(settings, ALT_TAB_ITEM_PLACES, this.window, state);
        this._blur.setTargetOverride(this, surface?.blur ?? fallback?.blur ?? NO_CARD_BLUR);
        syncStyleEffects(this, {...effects, bottom: true});
        syncHighlightMaterial(this, settings, shapePlace, surface);
        this._attentionAnimation ??= new AttentionActorAnimation(settings, this,
            ATTENTION_PLACE_KEYS.altTabItemAttention.animation);
        this._attentionAnimation.sync(thumbnailPlace(ALT_TAB_ITEM_PLACES, this.window,
            {pressed: this.pointerPressed, highlighted: selected || this.hover}) === ALT_TAB_ITEM_PLACES.attention);
        // The shadow of the Icons part, else that of the card, on its icons.
        syncContentShadows(this, {
            iconShadow: elementEffects(settings, ALT_TAB_ICON_PLACE).iconShadow ?? effects.iconShadow,
        });
        this._icon?.set_style(placePaddingCss(settings, ALT_TAB_ICON_PLACE) || null);
        // The title of the card's state; the cards and the switcher give it
        // no text any more.
        const titlePlace = ALT_TAB_TITLE_PLACES[stateName];
        // The hovered card's text is the hover place's, the others' that of
        // their surface.
        const text = hovered
            ? elementText(settings, HOVER_PLACE, dominant)
            : surface?.text;
        syncTitleStyle(settings, this._title, titlePlace, {shapePlace: titlePlace, fallbackEffects: effects,
            fallbackText: text ? surfaceTextCss({text}) : '',
            popupText: popupText.css, popupTextShadow: popupText.textShadow});
        // A vertically aligned title moves in its row and the gap below it.
        // The Cards page has no vertical alignment (styleGroupData.js).
        const header = this._titleBox.get_parent();
        const besideIcon = this._icon?.get_parent() === header ? this._icon : null;
        syncTitleRoom(this, this._content, header, titleAlignedVertically(settings, titlePlace), (room, gap) => {
            this._titleBox.set_style(room ? `min-height: ${room}px;` : null);
            besideIcon?.set_style(placePaddingCss(settings, ALT_TAB_ICON_PLACE) +
                (gap ? `margin-bottom: ${gap}px;` : '') || null);
        });
        this._syncMiniature(settings, ALT_TAB_MINIATURE_PLACES[stateName], dominant);
    }

    // The padding of the miniature, and the corners and shadow of the window
    // in it (of the preview for a window shown by its icon). Without a style
    // it adds nothing to the preview.
    _syncMiniature(settings, place, dominant) {
        syncMiniatureStyle(settings, this._miniature, this._window ?? this._preview, place,
            settings.get_boolean(ALT_TAB_ENHANCED_KEY) ? ENHANCED_MINIATURE_RADIUS : 0, dominant, true);
    }

    destroy() {
        this.window.disconnectObject(this);
        this.window = null;
        this._title = null;
        this._titleBox = null;
        this._content = null;
        this._icon = null;
        this._miniature = null;
        this._preview = null;
        this._window = null;
        super.destroy();
    }
});

const GridAltTabList = GObject.registerClass({
    Signals: {
        'item-activated': {param_types: [GObject.TYPE_INT]},
        'item-entered': {param_types: [GObject.TYPE_INT]},
        'item-removed': {param_types: [GObject.TYPE_INT]},
    },
}, class GridAltTabList extends St.ScrollView {
    constructor(windows, monitor, maxPreviewHeight, settings) {
        const light = Main.panel.has_style_class_name(
            'simple-taskbar-theme-light'
        );
        const geometry = listGeometry(windows, monitor, maxPreviewHeight, settings, light);
        const {width, height} = geometry;
        const themeClass = light
            ? 'simple-taskbar-grid-alt-tab-light'
            : 'simple-taskbar-grid-alt-tab-dark';

        super({
            style_class:
                `switcher-list simple-taskbar-grid-alt-tab-list ${themeClass}`,
            reactive: true,
            enable_mouse_scrolling: true,
            overlay_scrollbars: false,
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            width,
            height,
        });
        this._syncPopupStyle(settings, light);
        this._light = light;
        this._settings = settings;
        this._iconColors = new IconDominantColorCache();

        this.windows = [...windows];
        this.cards = [];
        this._setGeometry(geometry);
        this._highlighted = -1;
        this._content = new St.BoxLayout({
            style_class: 'simple-taskbar-grid-alt-tab-content',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        const viewport = new St.Viewport({
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
            y_expand: true,
        });
        viewport.add_child(this._content);
        this.set_child(viewport);
        this._shadowRoom = new CardShadowRoom({
            scrollView: this,
            popup: this,
            content: this._content,
            getGap: () => ({x: this._columnSpacing, y: this._rowSpacing}),
        });
        this._syncShadowRoom();

        const tracker = Shell.WindowTracker.get_default();
        for (let index = 0; index < this.windows.length; index++) {
            const window = this.windows[index];
            const card = new GridAltTabCard(
                window,
                tracker,
                this._cardWidths[index],
                geometry.previewHeight,
                settings,
                geometry.chrome
            );
            // The blur sits behind the card inside its slot, outside the row layout.
            const slot = new St.Widget({layout_manager: new Clutter.BinLayout()});
            slot.set_style(styleMarginCss(settings, ALT_TAB_CARD_MARGIN_KEY) || null);
            slot.add_child(card);
            this._syncCloseButton(card);
            card.connectObject(
                'clicked',
                () => this.emit(
                    'item-activated',
                    this.cards.indexOf(card)
                ),
                'notify::hover',
                actor => {
                    if (actor.hover) {
                        this.emit(
                            'item-entered',
                            this.cards.indexOf(card)
                        );
                    }
                    this._syncCardStyle(card);
                },
                this
            );
            window.connectObject(
                'unmanaged', () => this._removeWindow(window),
                'notify::demands-attention', () => this._syncCardStyle(card),
                'notify::urgent', () => this._syncCardStyle(card),
                this
            );
            watchThumbnailPress(card, pressed => {
                card.pointerPressed = pressed;
                this._syncCardStyle(card);
            }, this);
            this._syncCardStyle(card);
            this.cards.push(card);
        }
        const syncCardStyles = () => {
            this._syncShadowRoom();
            for (const card of this.cards)
                this._syncCardStyle(card);
        };
        connectElementStyles(settings, [...Object.values(ALT_TAB_ITEM_PLACES), ...Object.values(ALT_TAB_TITLE_PLACES),
            ALT_TAB_ICON_PLACE, ...Object.values(ALT_TAB_MINIATURE_PLACES)], syncCardStyles, this);
        for (const key of [ALT_TAB_CARD_RADIUS_KEY, ALT_TAB_TITLE_RADIUS_KEY, ALT_TAB_MINIATURE_RADIUS_KEY].flatMap(radiusKeysOf)
            .concat(cardHoverKeys(HOVER_PLACE)))
            settings.connectObject(`changed::${key}`, syncCardStyles, this);
        connectHighlightMaterial(settings, 'altTabCards', syncCardStyles, this);
        const styleKeys = withThemedSiblings([
            ...Object.values(SURFACE_KEYS.gridAltTabHighlight),
            ...Object.values(HOVER_EFFECT_KEYS),
            ...Object.values(HOVER_BLUR_KEYS),
            ...GLOBAL_POPUP_STYLE_KEYS,
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.gridAltTab),
            ALT_TAB_POPUP_MARGIN_KEY,
        ]);
        for (const key of [...styleKeys, GRID_ALT_TAB_THEME_BORDER_KEY, HOVER_COLOR_SOURCE_KEY]) {
            settings.connectObject(`changed::${key}`, () => {
                this._syncPopupStyle(settings, light);
                syncCardStyles();
            }, this);
        }
        for (const key of Object.values(ALT_TAB_CLOSE_BUTTON_KEYS)) {
            settings.connectObject(`changed::${key}`, () => {
                for (const card of this.cards)
                    this._syncCloseButton(card);
            }, this);
        }
        // The spacing and the paddings size the grid.
        const layoutKeys = [...Object.values(ALT_TAB_GRID_SPACING),
            ...[ALT_TAB_CARD_PADDING_KEY, ALT_TAB_TITLE_PADDING_KEY, ALT_TAB_MINIATURE_PADDING_KEY].flatMap(paddingKeysOf),
            ALT_TAB_ICON_PADDING_KEY, ALT_TAB_CARD_MARGIN_KEY, ALT_TAB_ENHANCED_KEY];
        for (const key of layoutKeys) {
            settings.connectObject(`changed::${key}`, () => {
                if (key === ALT_TAB_ENHANCED_KEY)
                    this._syncPopupStyle(settings, light);
                const next = listGeometry(this.windows, monitor, maxPreviewHeight, settings, light);
                this._setGeometry(next);
                this.set_size(next.width, next.height);
                this.cards.forEach((card, index) => {
                    card.get_parent().set_style(styleMarginCss(settings, ALT_TAB_CARD_MARGIN_KEY) || null);
                    card.setPreviewSize(this._cardWidths[index], next.previewHeight, next.chrome);
                });
                this._scrollAfterLayout = true;
                this._layoutCards();
                syncCardStyles();
            }, this);
        }
        this._layoutCards();
    }

    vfunc_allocate(box) {
        super.vfunc_allocate(box);
        if (this._scrollAfterLayout) {
            this._scrollAfterLayout = false;
            this._scrollToCard(this._highlighted);
        }
    }

    _syncPopupStyle(settings, light) {
        const {css, blur, surface} = popupSurfaceStyle(settings, POPUP_STYLE_SCOPES.gridAltTab, light, this);
        // The theme colours the cards (item-box), so the popup's text
        // reaches the titles only through their style.
        this._popupText = popupTitleText(surface, popupEffects(settings, POPUP_STYLE_SCOPES.gridAltTab).textShadow);
        const enhanced = settings.get_boolean(ALT_TAB_ENHANCED_KEY) &&
            !popupPadding(settings, POPUP_STYLE_SCOPES.gridAltTab) ? `padding: ${ENHANCED_PADDING}px; ` : '';
        this.set_style(css + enhanced + styleMarginCss(settings, ALT_TAB_POPUP_MARGIN_KEY) || null);
        this.popupBlur = blur;
    }

    _syncShadowRoom() {
        this._shadowRoom.setShadowed(Boolean(readStyleEffects(this._settings, HOVER_EFFECT_KEYS).shadow) ||
            Object.values(ALT_TAB_ITEM_PLACES).some(place => elementEffects(this._settings, place).shadow));
    }

    _syncCardStyle(card) {
        card.syncStyle(this._settings, this._light, this._iconColors, this._popupText);
    }

    // The close button sits over the card in its slot, in the corner of
    // the Close buttons style, and closes only its window: the switcher
    // stays open and drops the card when the window is unmanaged.
    _syncCloseButton(card) {
        const settings = this._settings;
        if (!settings.get_boolean(ALT_TAB_CLOSE_BUTTON_KEYS.visible) || !card.window.can_close()) {
            card._closeButton?.destroy();
            card._closeButton = null;
            return;
        }
        if (!card._closeButton) {
            const close = new St.Button({
                style_class: 'window-close simple-taskbar-grid-alt-tab-close',
                accessible_name: _('Close Window'),
                track_hover: true,
                // BinLayout aligns only a child that expands, and the slot
                // keeps its own expand set so the row lays out as before.
                x_expand: true,
                y_expand: true,
                child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 14}),
            });
            close.connect('clicked', () => card.window.delete(global.get_current_time()));
            watchCloseButtonStyle(settings, close, ALT_TAB_CLOSE_BUTTON_PLACES);
            card._closeButton = close;
            const slot = card.get_parent();
            slot.x_expand = false;
            slot.y_expand = false;
            slot.add_child(close);
        }
        alignCloseButton(card._closeButton, closeButtonCorner(settings, ALT_TAB_CLOSE_BUTTON_KEYS));
    }

    highlight(index) {
        const previous = this.cards[this._highlighted];
        if (previous) {
            previous.remove_style_pseudo_class('selected');
            this._syncCardStyle(previous);
        }
        const card = this.cards[index];
        if (card) {
            card.add_style_pseudo_class('selected');
            this._syncCardStyle(card);
        }

        this._highlighted = index;
        this._scrollToCard(index);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._iconColors.destroy();
        for (const window of this.windows)
            window.disconnectObject(this);
        for (const card of this.cards)
            card.disconnectObject(this);
        this.windows = null;
        this.cards = null;
        this._rowIndices = null;
        this._cardWidths = null;
        this._content = null;
        super.destroy();
    }

    _setGeometry({rows, cardWidths, contentWidth, spacing, columnSpacing, rowSpacing}) {
        // Rows partition the original order, so the current selection keeps
        // its index when the open switcher is reflowed.
        this._rowIndices = rows;
        this._cardWidths = cardWidths;
        this._contentWidth = contentWidth;
        this._spacing = spacing;
        this._columnSpacing = columnSpacing;
        this._rowSpacing = rowSpacing;
    }

    _layoutCards() {
        const slots = this.cards.map(card => card.get_parent());
        for (const slot of slots) {
            const parent = slot.get_parent();
            if (parent)
                parent.remove_child(slot);
        }
        this._content.destroy_all_children();
        this._content.set_style(spacingStyle(this._spacing.vertical));

        for (const indices of this._rowIndices) {
            const row = new St.BoxLayout({
                style_class: 'simple-taskbar-grid-alt-tab-row',
                style: spacingStyle(this._spacing.horizontal),
                x_align: Clutter.ActorAlign.CENTER,
            });
            for (const index of indices)
                row.add_child(slots[index]);
            this._content.add_child(row);
        }
    }

    _scrollToCard(index) {
        if (!this.cards[index])
            return;

        const row = this._rowIndices.findIndex(
            indices => indices.includes(index)
        );
        const card = this.cards[index];
        const cardHeight = card.height + card._chrome.cardMargin.height;
        const top = row * (cardHeight + this._rowSpacing);
        const bottom = top + cardHeight;
        const adjustment = this.vadjustment;
        const value = adjustment.value;
        const pageSize = adjustment.page_size;

        if (top < value)
            adjustment.ease(top, {duration: 100});
        else if (bottom > value + pageSize)
            adjustment.ease(bottom - pageSize, {duration: 100});
    }

    _removeWindow(window) {
        const index = this.windows.indexOf(window);
        if (index < 0)
            return;

        window.disconnectObject(this);
        const [card] = this.cards.splice(index, 1);
        this.windows.splice(index, 1);
        this._cardWidths.splice(index, 1);
        card.disconnectObject(this);
        this._rowIndices = this._rowIndices
            .map(row => row
                .filter(candidate => candidate !== index)
                .map(candidate =>
                    candidate > index ? candidate - 1 : candidate))
            .filter(row => row.length > 0);
        this._contentWidth = this._maximumRowWidth();

        const slot = card.get_parent();
        const row = slot.get_parent();
        if (!St.Settings.get().enable_animations || !card.mapped) {
            slot.destroy();
            if (row && row.get_n_children() === 0)
                row.destroy();
            this.emit('item-removed', index);
            return;
        }

        card.remove_all_transitions();
        card.set_pivot_point(0.5, 0.5);
        card.height = Math.max(1, card.height);
        card.ease({
            width: 0,
            height: 0,
            scale_x: 0.9,
            scale_y: 0.9,
            opacity: 0,
            duration: CARD_REMOVE_DURATION,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onStopped: finished => {
                if (!finished)
                    return;
                slot.destroy();
                if (row && row.get_n_children() === 0)
                    row.destroy();
            },
        });

        this.emit('item-removed', index);
    }

    getVerticalIndex(index, direction) {
        const rowIndex = this._rowIndices.findIndex(
            row => row.includes(index)
        );
        const targetRow = this._rowIndices[rowIndex + direction];
        if (!targetRow)
            return index;

        const currentCenter = this._cardCenter(index);
        return targetRow.reduce((closest, candidate) =>
            Math.abs(this._cardCenter(candidate) - currentCenter) <
            Math.abs(this._cardCenter(closest) - currentCenter)
                ? candidate
                : closest);
    }

    _cardCenter(index) {
        const row = this._rowIndices.find(
            indices => indices.includes(index)
        );
        const rowWidth = this._rowWidth(row);
        let position = (this._contentWidth - rowWidth) / 2;
        for (const candidate of row) {
            const width = this._cardWidths[candidate];
            if (candidate === index)
                return position + width / 2;
            position += width + this._columnSpacing;
        }
        return position;
    }

    _rowWidth(row) {
        return row.reduce(
            (width, index) => width + this._cardWidths[index],
            this._columnSpacing * Math.max(0, row.length - 1)
        );
    }

    _maximumRowWidth() {
        if (this._rowIndices.length === 0)
            return 0;
        return Math.max(
            ...this._rowIndices.map(row => this._rowWidth(row))
        );
    }
});

export const GridAltTabPopup = GObject.registerClass(
class GridAltTabPopup extends SwitcherPopup.SwitcherPopup {
    constructor(
        windows,
        monitor,
        maxPreviewHeight,
        switchActions,
        focusedWindowFirst,
        settings
    ) {
        super();

        this._monitor = monitor;
        this._switchActions = switchActions;
        this._focusedWindowFirst = focusedWindowFirst;
        this._blur = null;
        this._switcherList = new GridAltTabList(
            windows,
            this._monitor,
            maxPreviewHeight,
            settings
        );
        this._items = this._switcherList.cards;
    }

    show(backward, binding, mask) {
        if (!super.show(backward, binding, mask))
            return false;

        // When the modifier was already released, show() has switched and
        // destroyed the popup, which clears the monitor.
        if (!this._monitor)
            return true;

        if (this._switcherList.popupBlur) {
            this._blur = new PopupBlurSurface({
                target: this._switcherList,
                getMonitorIndex: () => this._monitor.index,
            });
            this._blur.enable();
            this._blur.update(this._switcherList.popupBlur);
        }
        return true;
    }

    vfunc_allocate(box) {
        this.set_allocation(box);

        const childBox = new Clutter.ActorBox();
        const themeNode = this.get_theme_node();
        const leftPadding = themeNode.get_padding(St.Side.LEFT);
        const rightPadding = themeNode.get_padding(St.Side.RIGHT);
        const horizontalPadding = leftPadding + rightPadding;
        const [, naturalHeight] =
            this._switcherList.get_preferred_height(
                this._monitor.width - horizontalPadding
            );
        const [, naturalWidth] =
            this._switcherList.get_preferred_width(naturalHeight);

        childBox.x1 = this._monitor.x +
            Math.floor((this._monitor.width - naturalWidth) / 2);
        childBox.x2 = childBox.x1 + naturalWidth;
        childBox.y1 = this._monitor.y +
            Math.floor((this._monitor.height - naturalHeight) / 2);
        childBox.y2 = childBox.y1 + naturalHeight;
        this._switcherList.allocate(childBox);
        this._blur?.actor.allocate_preferred_size(0, 0);
    }

    destroy() {
        this._blur?.destroy();
        this._blur = null;
        this._monitor = null;
        this._switchActions = null;
        this._focusedWindowFirst = false;
        super.destroy();
    }

    _initialSelection(backward) {
        if (backward)
            this._select(this._items.length - 1);
        else if (this._focusedWindowFirst &&
            this._items.length > 1)
            this._select(1);
        else
            this._select(0);
    }

    _keyPressHandler(keysym, action) {
        const rtl = Clutter.get_default_text_direction() ===
            Clutter.TextDirection.RTL;

        if (this._switchActions.forward.has(action)) {
            this._select(this._next());
        } else if (this._switchActions.backward.has(action)) {
            this._select(this._previous());
        } else if (keysym === Clutter.KEY_Left) {
            this._select(rtl ? this._next() : this._previous());
        } else if (keysym === Clutter.KEY_Right) {
            this._select(rtl ? this._previous() : this._next());
        } else if (keysym === Clutter.KEY_Up) {
            this._select(this._verticalIndex(-1));
        } else if (keysym === Clutter.KEY_Down) {
            this._select(this._verticalIndex(1));
        } else if (
            keysym === Clutter.KEY_w ||
            keysym === Clutter.KEY_W ||
            keysym === Clutter.KEY_F4
        ) {
            this._closeSelectedWindow();
        } else {
            return Clutter.EVENT_PROPAGATE;
        }

        return Clutter.EVENT_STOP;
    }

    _finish(timestamp) {
        const card = this._items[this._selectedIndex];
        if (card)
            Main.activateWindow(card.window, timestamp);
        super._finish(timestamp);
    }

    _verticalIndex(direction) {
        return this._switcherList.getVerticalIndex(
            this._selectedIndex,
            direction
        );
    }

    _closeSelectedWindow() {
        const card = this._items[this._selectedIndex];
        if (card.window.can_close())
            card.window.delete(global.get_current_time());
    }
});
