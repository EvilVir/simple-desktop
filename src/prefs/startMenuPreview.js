// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {COMMON_FOLDERS, commonFolderKey} from '../shared/commonFolders.js';
import {START_BUTTON_LOCATION_KEY} from '../shared/panelModeSettings.js';
import {startButtonInDock, startMenuAvailable, usesWindowsXpStartMenu} from '../shared/startButtonLocation.js';
import {WINDOWS_XP_COLOR_SCHEME_KEY} from '../shared/windowsXpTheme.js';
import {BAR_PREVIEW_BACKDROP, usesLightAppearance} from './barAppearancePreview.js';
import {fillRoundedRectangle, roundedRectangle, setColor} from './choiceCards.js';
import {PREVIEW_SELECTED, addFeaturePreview, createAppIconPainter, createPreviewArea, drawPreviewFolder, drawPreviewText, previewTextWidth} from './featurePreview.js';
import {newSettings} from '../shared/settingsRegistry.js';
import {wrappingGrid} from './wrappingGrid.js';
import {windowsXpPreviewColors} from './windowsXpColorSchemes.js';

const DARK = {menu: [0.16, 0.16, 0.18], surface: [0.24, 0.24, 0.27], line: [0.36, 0.36, 0.39], text: [1, 1, 1]};
const LIGHT = {menu: [0.95, 0.95, 0.97], surface: [0.86, 0.86, 0.89], line: [0.7, 0.7, 0.73], text: [0, 0, 0]};
const PINNED_COLUMNS = 6;
const PINNED_ROWS = 3;
const FOOTER_HEIGHT = 28;

function drawLine(cr, x, y, width, colors, height = 4) {
    fillRoundedRectangle(cr, x, y - height / 2, width, height, height / 2, colors.line);
}

function drawSearch(cr, x, y, width, height, colors) {
    fillRoundedRectangle(cr, x, y, width, height, height / 2, colors.surface);
    cr.setLineWidth(1.5);
    cr.arc(x + height / 2 + 1, y + height / 2 - 1, height * 0.2, 0, 2 * Math.PI);
    setColor(cr, colors.text, 0.6);
    cr.stroke();
}

function drawPinned(cr, area, colors, settings, icons) {
    const showTitles = !settings.get_boolean('start-menu-hide-pinned-app-titles');
    const indicators = settings.get_boolean('start-menu-running-indicators');
    const recommended = settings.get_boolean('start-menu-recommended-apps');
    drawPreviewText(cr, _('Pinned'), area.x, area.y + 6, {color: colors.text, bold: true, size: 7});
    // The All apps button as wide as its name.
    const allApps = Math.max(42, previewTextWidth(cr, _('All apps'), {size: 6}) + 8);
    fillRoundedRectangle(cr, area.x + area.width - allApps, area.y, allApps, 12, 6, colors.surface);
    drawPreviewText(cr, _('All apps'), area.x + area.width - allApps + 4, area.y + 6, {color: colors.text, size: 6});
    const cell = area.width / PINNED_COLUMNS;
    const rowHeight = showTitles ? 30 : 24;
    const icon = 13;
    const top = area.y + 18;
    for (let row = 0; row < PINNED_ROWS; row++) {
        for (let column = 0; column < PINNED_COLUMNS; column++) {
            const index = row * PINNED_COLUMNS + column;
            const x = area.x + column * cell + (cell - icon) / 2;
            const y = top + row * rowHeight;
            icons(cr, index, x, y, icon);
            if (showTitles)
                drawLine(cr, x - 2, y + icon + 7, icon + 4, colors, 3);
            if (indicators && (index === 0 || index === 3 || index === 7)) {
                fillRoundedRectangle(cr, x + icon / 2 - 3, y + icon + 2, 6, 2, 1, colors.text, 0.8);
            }
        }
    }
    if (!recommended)
        return;
    const sectionTop = top + PINNED_ROWS * rowHeight + 4;
    drawPreviewText(cr, _('Recommended'), area.x, sectionTop + 6, {color: colors.text, bold: true, size: 7});
    for (let index = 0; index < 4; index++) {
        const x = area.x + (index % 2) * area.width / 2;
        const y = sectionTop + 16 + Math.floor(index / 2) * 18;
        icons(cr, PINNED_COLUMNS * PINNED_ROWS + index, x, y, 12);
        drawLine(cr, x + 17, y + 4, area.width * 0.24, colors);
        drawLine(cr, x + 17, y + 10, area.width * 0.14, colors, 3);
    }
}

function drawAllApps(cr, area, colors, settings, icons) {
    drawPreviewText(cr, _('All apps'), area.x, area.y + 6, {color: colors.text, bold: true, size: 7});
    const top = area.y + 20;
    let listX = area.x;
    if (settings.get_boolean('start-menu-app-categories')) {
        const sidebarWidth = area.width * 0.3;
        for (let index = 0; index < 6; index++) {
            const y = top + index * 18;
            if (index === 0) {
                fillRoundedRectangle(cr, area.x, y, sidebarWidth - 6, 14, 4, PREVIEW_SELECTED, 0.35);
            }
            drawLine(cr, area.x + 6, y + 7, (sidebarWidth - 18) * (index % 2 ? 0.6 : 0.85), colors);
        }
        listX += sidebarWidth;
    }
    const indicators = settings.get_boolean('start-menu-running-indicators');
    let y = top;
    for (const [letter, count] of [['A', 2], ['B', 3], ['C', 2]]) {
        drawPreviewText(cr, letter, listX, y + 6, {color: colors.text, bold: true, size: 6});
        y += 14;
        for (let index = 0; index < count; index++) {
            icons(cr, index + letter.charCodeAt(0), listX, y, 12);
            drawLine(cr, listX + 18, y + 6, (area.x + area.width - listX) * (index % 2 ? 0.35 : 0.5), colors);
            if (indicators && index === 0) {
                fillRoundedRectangle(cr, listX - 4, y + 3, 2, 6, 1, colors.text, 0.8);
            }
            y += 17;
        }
    }
}

function drawPowerIcon(cr, x, y, colors) {
    cr.setLineWidth(1.5);
    setColor(cr, colors.text, 0.7);
    cr.arc(x, y, 5, -Math.PI / 2 + 0.6, 3 * Math.PI / 2 - 0.6);
    cr.stroke();
    cr.moveTo(x, y - 6);
    cr.lineTo(x, y);
    cr.stroke();
}

function drawFooter(cr, menu, colors, settings) {
    const height = FOOTER_HEIGHT;
    const top = menu.y + menu.height - height;
    cr.save();
    roundedRectangle(cr, menu.x, menu.y, menu.width, menu.height, 10);
    cr.clip();
    cr.rectangle(menu.x, top, menu.width, height);
    setColor(cr, colors.surface, 0.6);
    cr.fill();
    cr.restore();
    const centerY = top + height / 2;
    cr.arc(menu.x + 20, centerY, 7, 0, 2 * Math.PI);
    if (settings.get_boolean('start-menu-show-profile-picture'))
        setColor(cr, [0.85, 0.55, 0.25]);
    else
        setColor(cr, colors.line);
    cr.fill();
    drawLine(cr, menu.x + 32, centerY, 40, colors);
    let x = menu.x + menu.width - 14;
    if (settings.get_boolean('start-menu-power-options-enabled')) {
        drawPowerIcon(cr, x - 5, centerY + 1, colors);
        x -= 20;
    }
    cr.setLineWidth(1.5);
    setColor(cr, colors.text, 0.7);
    cr.arc(x - 5, centerY, 4.5, 0, 2 * Math.PI);
    cr.stroke();
    x -= 20;
    if (!settings.get_boolean('start-menu-show-locations'))
        return;
    const folders = COMMON_FOLDERS.filter(folder => settings.get_boolean(commonFolderKey(folder, 'start-menu')));
    for (let index = 0; index < folders.length; index++) {
        drawPreviewFolder(cr, x - 11, centerY - 5, 11, colors.text, 0.7);
        x -= 18;
    }
}

function drawWindowsXpPrograms(cr, area, colors, settings, icons) {
    const defaultApps = settings.get_boolean('start-menu-xp-default-apps');
    const rows = (settings.get_boolean('start-menu-recommended-apps') ? 4 : 2) + (defaultApps ? 2 : 0);
    for (let index = 0; index < rows; index++) {
        const y = area.y + 6 + index * 21 + (defaultApps && index > 1 ? 6 : 0);
        icons(cr, index, area.x + 6, y, 15);
        drawLine(cr, area.x + 26, y + 7, area.width * (index % 2 ? 0.4 : 0.52), colors);
    }
    if (defaultApps)
        drawLine(cr, area.x + 6, area.y + 48, area.width - 12, colors, 1);
    const bottom = area.y + area.height - 10;
    drawLine(cr, area.x + 6, bottom - 11, area.width - 12, colors, 1);
    drawLine(cr, area.x + area.width * 0.2, bottom, area.width * 0.45, colors);
    fillRoundedRectangle(cr, area.x + area.width * 0.72, bottom - 4, 8, 8, 2, colors.arrow);
}

function drawWindowsXpPlaces(cr, area, colors) {
    for (let index = 0; index < 8; index++) {
        const y = area.y + 6 + index * 18 + (index > 3 ? 6 : 0);
        drawPreviewFolder(cr, area.x + 6, y + 1, 11, colors.folder);
        drawLine(cr, area.x + 22, y + 6, area.width * (index % 2 ? 0.42 : 0.56), {line: colors.placeLine});
    }
    drawLine(cr, area.x + 6, area.y + 80, area.width - 12, {line: colors.placeLine}, 1);
}

function drawWindowsXpStartMenu(cr, box, settings, icons) {
    const colors = windowsXpPreviewColors(settings.get_string(WINDOWS_XP_COLOR_SCHEME_KEY));
    const width = Math.min(box.width, box.height * 0.8);
    const menu = {...box, x: box.x + (box.width - width) / 2, width};
    fillRoundedRectangle(cr, menu.x, menu.y, menu.width, menu.height, 5, colors.frame);
    fillRoundedRectangle(cr, menu.x + 7, menu.y + 6, 18, 18, 2, [0.85, 0.55, 0.25]);
    drawLine(cr, menu.x + 32, menu.y + 15, menu.width * 0.36, {line: colors.text}, 5);
    const column = {y: menu.y + 32, width: (menu.width - 2) / 2, height: menu.height - 32 - 22};
    const programs = {...column, x: menu.x + 1};
    const places = {...column, x: programs.x + column.width};
    fillRoundedRectangle(cr, programs.x, programs.y, programs.width, programs.height, 0, colors.programs);
    fillRoundedRectangle(cr, places.x, places.y, places.width, places.height, 0, colors.places);
    fillRoundedRectangle(cr, programs.x, column.y - 2, menu.width - 2, 2, 0, colors.accent);
    drawWindowsXpPrograms(cr, programs, colors, settings, icons);
    drawWindowsXpPlaces(cr, places, colors);
    if (!settings.get_boolean('start-menu-power-options-enabled'))
        return;
    const footerY = menu.y + menu.height - 17;
    for (const [offset, color] of [[116, colors.logOff], [66, colors.shutDown]]) {
        const x = menu.x + menu.width - offset;
        fillRoundedRectangle(cr, x, footerY, 12, 12, 2, color);
        drawLine(cr, x + 16, footerY + 6, offset === 66 ? 42 : 24, {line: colors.text}, 3);
    }
}

function drawStartMenu(cr, menu, colors, settings, icons) {
    if (usesWindowsXpStartMenu(settings)) {
        drawWindowsXpStartMenu(cr, menu, settings, icons);
        return;
    }

    fillRoundedRectangle(cr, menu.x, menu.y, menu.width, menu.height, 10, colors.menu);
    const padding = 14;
    drawSearch(cr, menu.x + padding, menu.y + 12, menu.width - padding * 2, 16, colors);
    const area = {x: menu.x + padding + 4, y: menu.y + 38, width: menu.width - padding * 2 - 8};
    cr.save();
    cr.rectangle(menu.x, area.y - 4, menu.width, menu.y + menu.height - FOOTER_HEIGHT - 6 - (area.y - 4));
    cr.clip();
    if (settings.get_boolean('start-menu-open-all-apps'))
        drawAllApps(cr, area, colors, settings, icons);
    else
        drawPinned(cr, area, colors, settings, icons);
    cr.restore();
    drawFooter(cr, menu, colors, settings);
}

function drawSpotlight(cr, box, colors, settings, icons) {
    fillRoundedRectangle(cr, box.x, box.y, box.width, box.height, 10, colors.menu);
    drawSearch(cr, box.x + 10, box.y + 10, box.width - 20, 20, colors);
    cr.rectangle(box.x + 32, box.y + 15, 1.5, 10);
    setColor(cr, colors.text, 0.8);
    cr.fill();
    const indicators = settings.get_boolean('start-menu-running-indicators');
    for (let index = 0; index < 4; index++) {
        const y = box.y + 40 + index * 22;
        if (index === 0) {
            fillRoundedRectangle(cr, box.x + 8, y - 3, box.width - 16, 20, 5, PREVIEW_SELECTED, 0.35);
        }
        icons(cr, index, box.x + 14, y, 14);
        drawLine(cr, box.x + 36, y + 5, box.width * (index % 2 ? 0.3 : 0.45), colors);
        drawLine(cr, box.x + 36, y + 11, box.width * 0.22, colors, 3);
        if (indicators && index === 0) {
            fillRoundedRectangle(cr, box.x + 10, y + 4, 2, 6, 1, colors.text, 0.8);
        }
    }
}

const PREVIEW_KEYS = [
    'windows-start-menu-enabled',
    'start-menu-style',
    WINDOWS_XP_COLOR_SCHEME_KEY,
    'start-menu-xp-default-apps',
    'spotlight-enabled',
    'start-menu-open-all-apps',
    'start-menu-app-categories',
    'start-menu-recommended-apps',
    'start-menu-hide-pinned-app-titles',
    'start-menu-running-indicators',
    'start-menu-show-profile-picture',
    'start-menu-show-locations',
    'start-menu-power-options-enabled',
    'start-menu-follow-panel-theme',
    'start-menu-theme',
    'panel-theme-follow-system',
    'panel-theme',
    'dock-panel-theme-follow-system',
    'dock-panel-theme',
    'dock-mode',
    'default-gnome-panel',
    START_BUTTON_LOCATION_KEY,
    ...COMMON_FOLDERS.map(folder => commonFolderKey(folder, 'start-menu')),
];

function previewColors(settings, desktopSettings) {
    let light;
    if (settings.get_boolean('start-menu-follow-panel-theme')) {
        light = usesLightAppearance(settings, startButtonInDock(settings) ? 'dock-' : '', desktopSettings);
    } else {
        light = settings.get_string('start-menu-theme') === 'light';
    }
    return light ? LIGHT : DARK;
}

export function addStartMenuPreview(page, settings, connectSettings) {
    const desktopSettings = newSettings({schema_id: 'org.gnome.desktop.interface'});
    const preview = addFeaturePreview(page, settings, connectSettings, {
        label: _('Preview of the Start Menu'),
        height: 260,
        keys: PREVIEW_KEYS,
        draw: (cr, _screen, width, height, _pointer, icons) => {
            const colors = previewColors(settings, desktopSettings);
            const startMenu = startMenuAvailable(settings);
            const spotlight = settings.get_boolean('spotlight-enabled');
            const menuWidth = Math.min(280, width * (spotlight ? 0.52 : 0.7));
            const spotlightWidth = Math.min(240, width * (startMenu ? 0.36 : 0.6));
            const gap = startMenu && spotlight ? 16 : 0;
            let x = (width - (startMenu ? menuWidth : 0) - (spotlight ? spotlightWidth : 0) - gap) / 2;
            if (startMenu) {
                drawStartMenu(cr, {x, y: 14, width: menuWidth, height: height - 28}, colors, settings, icons);
                x += menuWidth + gap;
            }
            if (spotlight)
                drawSpotlight(cr, {x, y: 14, width: spotlightWidth, height: 132}, colors, settings, icons);
        },
    });
    connectSettings(desktopSettings, 'changed::color-scheme', () => preview.redraw());
    return preview;
}

const TILE_HEIGHT = 168;
const MENU_SIZE = {width: 280, height: 260};
const SPOTLIGHT_SIZE = {width: 240, height: 132};

function drawTilePicture(cr, width, height, size, enabled, paint) {
    fillRoundedRectangle(cr, 0, 0, width, height, 10, BAR_PREVIEW_BACKDROP);
    const scale = Math.min((width - 24) / size.width, (height - 20) / size.height);
    cr.pushGroup();
    cr.translate((width - size.width * scale) / 2, (height - size.height * scale) / 2);
    cr.scale(scale, scale);
    paint({x: 0, y: 0, ...size});
    cr.popGroupToSource();
    cr.paintWithAlpha(enabled ? 1 : 0.35);
}

function createFeatureTile(settings, connectSettings, desktopSettings, {key, title, getCaption, isUsed = () => false, label, size, paint}) {
    const featureSwitch = new Gtk.Switch({valign: Gtk.Align.CENTER, can_target: false, can_focus: false});
    settings.bind(key, featureSwitch, 'active', Gio.SettingsBindFlags.DEFAULT);
    const area = createPreviewArea(label, TILE_HEIGHT);
    const {paint: icons} = createAppIconPainter(area, connectSettings);
    area.set_draw_func((_area, cr, width, height) => {
        drawTilePicture(cr, width, height, size, featureSwitch.active || isUsed(), box => paint(cr, box, icons));
        cr.$dispose();
    });
    const text = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, hexpand: true, valign: Gtk.Align.CENTER});
    text.append(new Gtk.Label({label: title, xalign: 0, wrap: true, css_classes: ['heading']}));
    const captionLabel = new Gtk.Label({xalign: 0, wrap: true, css_classes: ['caption', 'dim-label']});
    text.append(captionLabel);
    const footer = new Gtk.Box({spacing: 12});
    footer.append(text);
    footer.append(featureSwitch);
    const content = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12});
    content.append(area);
    content.append(footer);
    const tile = new Gtk.Button({child: content, hexpand: true, css_classes: ['card', 'simple-taskbar-feature-tile']});
    tile._settingsSearchTitle = title;
    tile.connect('clicked', () => {
        featureSwitch.active = !featureSwitch.active;
    });
    const sync = () => {
        captionLabel.label = getCaption();
        area.queue_draw();
    };
    featureSwitch.connect('notify::active', sync);
    for (const changedKey of PREVIEW_KEYS)
        connectSettings(settings, `changed::${changedKey}`, sync);
    sync();
    connectSettings(desktopSettings, 'changed::color-scheme', () => area.queue_draw());
    return {tile, featureSwitch};
}

export function addStartMenuFeatureTiles(page, settings, connectSettings) {
    const desktopSettings = newSettings({schema_id: 'org.gnome.desktop.interface'});
    const startMenu = createFeatureTile(settings, connectSettings, desktopSettings, {
        key: 'windows-start-menu-enabled',
        title: _('Start Menu'),
        getCaption: () => _('Replaces the app grid on the Start button'),
        label: _('Picture of the Start Menu'),
        size: MENU_SIZE,
        paint: (cr, box, icons) => drawStartMenu(cr, box, previewColors(settings, desktopSettings), settings, icons),
    });
    const usedByStartMenu = () => startMenuAvailable(settings) && usesWindowsXpStartMenu(settings);
    const spotlight = createFeatureTile(settings, connectSettings, desktopSettings, {
        key: 'spotlight-enabled',
        title: _('Spotlight Search'),
        getCaption: () => !settings.get_boolean('spotlight-enabled') && usedByStartMenu()
            ? _('The shortcut is off, but the Windows XP Start Menu still searches with Spotlight')
            : _('Search from anywhere with a shortcut'),
        isUsed: usedByStartMenu,
        label: _('Picture of Spotlight Search'),
        size: SPOTLIGHT_SIZE,
        paint: (cr, box, icons) => drawSpotlight(cr, box, previewColors(settings, desktopSettings), settings, icons),
    });
    // One above the other where the window is too narrow for both.
    page.addGroup({}).add(wrappingGrid([startMenu.tile, spotlight.tile], {spacing: 12}));
    return {
        startMenuTile: startMenu.tile,
        startMenuSwitch: startMenu.featureSwitch,
        spotlightSwitch: spotlight.featureSwitch,
    };
}
