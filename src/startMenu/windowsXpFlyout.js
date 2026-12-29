// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {clickCameFromKeyboard} from '../inputUtils.js';
import {setStylePseudoClass} from '../shared/styleUtils.js';
import {APP_CATEGORIES, findNewAppIds, getAllApps, groupAppsByCategory} from './startMenuAppModel.js';
import {connectWindowsXpKey, createWindowsXpMenuRow, createWindowsXpScrollView, revealWindowsXpRowOnFocus} from './windowsXpWidgets.js';

const HOVER_DELAY = 250;
const ICON_SIZE = 16;
const ROW_CLASS = 'simple-taskbar-xp-start-flyout-row';
const NEW_ROW_CLASS = 'simple-taskbar-xp-start-flyout-row-new';

export class WindowsXpFlyout {
    constructor({host, settings, createIcon, getArea, launchApp, openDocument, addAppContextMenu, makeAppDraggable}) {
        this._host = host;
        this._settings = settings;
        this._roots = new Map();
        this._createIcon = createIcon;
        this._getArea = getArea;
        this._launchApp = launchApp;
        this._openDocument = openDocument;
        this._addAppContextMenu = addAppContextMenu;
        this._makeAppDraggable = makeAppDraggable;
        this._levels = [];
        this._hoverId = 0;
        this._closeQueued = false;
    }

    destroy() {
        this.close();
        this._host = null;
        this._settings = null;
        this._roots = null;
        this._createIcon = null;
        this._getArea = null;
        this._launchApp = null;
        this._openDocument = null;
        this._addAppContextMenu = null;
        this._makeAppDraggable = null;
    }

    addPrograms(anchor) {
        this._roots.set(anchor, {createRows: () => this._createProgramRows(), growsUp: true});
    }

    addDocuments(anchor, getDocuments) {
        this._roots.set(anchor, {createRows: () => this._createDocumentRows(getDocuments()), growsUp: false});
    }

    open(anchor) {
        this.cancelHover();
        if (this._levels[0]?.anchor === anchor) {
            this._closeFrom(1);
            return;
        }

        this._closeFrom(0);
        const {createRows, growsUp} = this._roots.get(anchor);
        this._openLevel(anchor, createRows(), growsUp);
    }

    _createProgramRows() {
        const apps = getAllApps(Shell.AppSystem.get_default());
        const newAppIds = findNewAppIds(this._settings, apps);
        const groups = groupAppsByCategory(apps);
        const rows = APP_CATEGORIES
            .filter(category => groups.get(category.id).length > 0)
            .map(category => this._createCategoryRow(category.label(), groups.get(category.id), newAppIds));
        rows.push(...groups.get('other').map(app => this._createAppRow(app, newAppIds, () => this._closeFrom(1))));
        return rows;
    }

    _createDocumentRows(documents) {
        if (documents.length === 0)
            return [new St.Label({text: _('(Empty)'), style_class: ROW_CLASS})];

        return documents.map(({uri, title, gicon}) => {
            const row = createWindowsXpMenuRow({
                icon: new St.Icon({gicon, icon_size: ICON_SIZE}),
                title,
                styleClass: ROW_CLASS,
                onHover: () => this.cancelHover(),
                onActivate: () => this._openDocument(uri),
            });
            row.add_style_class_name('simple-taskbar-xp-start-document');
            return row;
        });
    }

    openWithFocus(anchor) {
        this.open(anchor);
        this._focusLevel(0);
    }

    queueOpen(anchor) {
        this._queueHover(() => this.open(anchor));
    }

    queueClose() {
        this._queueHover(() => this.close());
        this._closeQueued = true;
    }

    close() {
        this.cancelHover();
        this._closeFrom(0);
    }

    closeForPress(target) {
        if (!this._contains(target))
            this.close();
    }

    trackPointer(target) {
        if (this._contains(target)) {
            if (this._closeQueued)
                this.cancelHover();
        } else if (!this._closeQueued && (this._hoverId || this._levels.length > 0)) {
            this.queueClose();
        }
    }

    _contains(target) {
        return [...this._roots.keys()].some(anchor => anchor.contains(target)) || this._levels.some(({panel}) => panel.contains(target));
    }

    _createCategoryRow(title, apps, newAppIds) {
        const open = row => {
            this.cancelHover();
            if (this._levels[1]?.anchor === row)
                return;
            this._closeFrom(1);
            this._openLevel(row, apps.map(app => this._createAppRow(app, newAppIds, () => this.cancelHover())), false);
        };
        const row = createWindowsXpMenuRow({
            icon: this._createIcon('folder_programs.png', ICON_SIZE),
            title,
            styleClass: ROW_CLASS,
            arrow: this._createIcon('submenu-arrow-symbolic.svg', ICON_SIZE),
            onHover: () => this._queueHover(() => open(row)),
            onActivate: () => {
                open(row);
                if (clickCameFromKeyboard())
                    this._focusLevel(1);
            },
        });
        connectWindowsXpKey(row, Clutter.KEY_Right, () => {
            open(row);
            this._focusLevel(1);
        });
        if (apps.some(app => newAppIds.has(app.get_id())))
            row.add_style_class_name(NEW_ROW_CLASS);
        return row;
    }

    _createAppRow(app, newAppIds, onHover) {
        const icon = app.create_icon_texture(ICON_SIZE);
        const row = createWindowsXpMenuRow({
            icon,
            title: app.get_name(),
            styleClass: ROW_CLASS,
            onHover: () => this._queueHover(onHover),
            onActivate: () => this._launchApp(app),
        });
        if (newAppIds.has(app.get_id()))
            row.add_style_class_name(NEW_ROW_CLASS);
        this._addAppContextMenu(row, app);
        this._makeAppDraggable(row, icon, app);
        return row;
    }

    _openLevel(anchor, rows, growsUp) {
        const level = this._levels.length;
        const {scrollView, list} = createWindowsXpScrollView({y_expand: true});
        for (const row of rows) {
            revealWindowsXpRowOnFocus(scrollView, row);
            list.add_child(row);
        }
        const panel = new St.Bin({
            style_class: 'simple-taskbar-xp-start-flyout',
            reactive: true,
            child: scrollView,
        });
        connectWindowsXpKey(panel, Clutter.KEY_Left, () => {
            anchor.grab_key_focus();
            this._closeFrom(level);
        });
        this._host.add_child(panel);
        global.focus_manager.add_group(panel);
        this._placePanel(panel, anchor, growsUp);
        setStylePseudoClass(anchor, 'checked', true);
        this._levels.push({panel, anchor, list});
    }

    _placePanel(panel, anchor, growsUp) {
        const area = this._getArea();
        const [, , naturalWidth, naturalHeight] = panel.get_preferred_size();
        const width = Math.ceil(naturalWidth);
        const height = Math.min(Math.ceil(naturalHeight), area.height);
        const [anchorX, anchorY] = anchor.get_transformed_position();
        const [anchorWidth, anchorHeight] = anchor.get_transformed_size();
        const [hostX, hostY] = this._host.get_transformed_position();
        const right = anchorX + anchorWidth;
        const x = right + width > area.x + area.width ? anchorX - width : right;
        const y = growsUp ? anchorY + anchorHeight - height : anchorY;
        panel.set_size(width, height);
        panel.set_position(
            Math.round(x - hostX),
            Math.round(Math.clamp(y, area.y, area.y + area.height - height) - hostY)
        );
    }

    _focusLevel(level) {
        this._levels[level].list.get_first_child().grab_key_focus();
    }

    _closeFrom(level) {
        for (const {panel, anchor} of this._levels.splice(level).reverse()) {
            setStylePseudoClass(anchor, 'checked', false);
            global.focus_manager.remove_group(panel);
            panel.destroy();
        }
    }

    _queueHover(action) {
        this.cancelHover();
        this._hoverId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HOVER_DELAY, () => {
            this._hoverId = 0;
            this._closeQueued = false;
            action();
            return GLib.SOURCE_REMOVE;
        });
    }

    cancelHover() {
        if (!this._hoverId)
            return;

        GLib.Source.remove(this._hoverId);
        this._hoverId = 0;
        this._closeQueued = false;
    }
}
