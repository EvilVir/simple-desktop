// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {createWindowsXpFadingLine} from './windowsXpWidgets.js';

const FADE_TIME = 1500;
const CONFIRMATION_TIMEOUT_SECONDS = 5;

export class WindowsXpExitDialog {
    constructor({title, options, screenContent, onClosed}) {
        this._onClosed = onClosed;
        this._confirmationTimeoutId = 0;
        this._awaitingConfirmation = false;
        this._frozenScreen = createFrozenScreen(screenContent);
        this._dialog = createDialog(title, options, option => this._activate(option));
        this._dialog.connectObject(
            'opened', () => this._fadeScreen(),
            'destroy', () => {
                this._dialog = null;
                if (!this._awaitingConfirmation)
                    this.destroy();
            },
            this
        );
        this._dialog.open();
    }

    destroy() {
        if (this._confirmationTimeoutId) {
            GLib.Source.remove(this._confirmationTimeoutId);
            this._confirmationTimeoutId = 0;
        }
        Main.endSessionDialog.disconnectObject(this);
        this._dialog?.disconnectObject(this);
        this._dialog?.destroy();
        this._dialog = null;
        this._frozenScreen.destroy();
        this._frozenScreen = null;
        this._onClosed();
        this._onClosed = null;
    }

    _fadeScreen() {
        Main.layoutManager.modalDialogGroup.insert_child_at_index(this._frozenScreen, 0);
        this._frozenScreen.ease_property('@effects.fade.factor', 1, {
            duration: FADE_TIME,
            mode: Clutter.AnimationMode.LINEAR,
        });
    }

    _activate({needsConfirmation, activate}) {
        if (this._dialog.state === ModalDialog.State.CLOSING)
            return;

        if (needsConfirmation)
            this._awaitConfirmation();
        this._dialog.close();
        activate();
    }

    _awaitConfirmation() {
        this._awaitingConfirmation = true;
        Main.endSessionDialog.connectObject(
            'opened', () => {
                GLib.Source.remove(this._confirmationTimeoutId);
                this._confirmationTimeoutId = 0;
            },
            'closed', () => this.destroy(),
            this
        );
        this._confirmationTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, CONFIRMATION_TIMEOUT_SECONDS, () => {
            this._confirmationTimeoutId = 0;
            this.destroy();
            return GLib.SOURCE_REMOVE;
        });
    }
}

function createDialog(title, options, onActivate) {
    const dialog = new ModalDialog.ModalDialog({
        styleClass: 'simple-taskbar-xp-exit',
        shellReactive: true,
    });
    dialog.contentLayout.get_parent().remove_style_class_name('modal-dialog');
    dialog.contentLayout.add_child(createTitle(title));
    dialog.contentLayout.add_child(createWindowsXpFadingLine('simple-taskbar-xp-exit-line'));
    dialog.contentLayout.add_child(createBody(options, onActivate));
    const cancelButton = dialog.addButton({
        label: _('Cancel'),
        action: () => dialog.close(),
        key: Clutter.KEY_Escape,
    });
    cancelButton.x_align = Clutter.ActorAlign.END;
    return dialog;
}

function createTitle(title) {
    const titleBox = new St.BoxLayout();
    titleBox.add_child(new St.Label({
        text: title,
        style_class: 'simple-taskbar-xp-exit-title',
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    }));
    titleBox.add_child(new St.Widget({style_class: 'simple-taskbar-xp-exit-flag'}));
    return titleBox;
}

function createBody(options, onActivate) {
    const body = new St.Widget({
        layout_manager: new Clutter.BinLayout(),
        x_expand: true,
        y_expand: true,
    });
    const background = new St.BoxLayout({x_expand: true, y_expand: true});
    for (const side of ['left', 'right']) {
        background.add_child(new St.Widget({
            style_class: `simple-taskbar-xp-exit-${side}`,
            x_expand: true,
            y_expand: true,
        }));
    }
    const buttons = new St.BoxLayout({
        style_class: 'simple-taskbar-xp-exit-options',
        x_expand: true,
        y_expand: true,
    });
    for (const option of options)
        buttons.add_child(createOption(option, onActivate));
    body.add_child(background);
    body.add_child(buttons);
    return body;
}

function createOption(option, onActivate) {
    const {name, label, available} = option;
    const content = new St.BoxLayout({
        style_class: 'simple-taskbar-xp-exit-option-content',
        orientation: Clutter.Orientation.VERTICAL,
    });
    content.add_child(new St.Widget({
        style_class: `simple-taskbar-xp-exit-icon simple-taskbar-xp-exit-${name}`,
        x_align: Clutter.ActorAlign.CENTER,
    }));
    content.add_child(new St.Label({
        text: label,
        x_align: Clutter.ActorAlign.CENTER,
    }));
    const button = new St.Button({
        style_class: 'simple-taskbar-xp-exit-option',
        accessible_name: label,
        reactive: available,
        can_focus: available,
        x_expand: true,
        y_expand: true,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
        child: content,
    });
    button.connect('clicked', () => onActivate(option));
    return button;
}

function createFrozenScreen(content) {
    const screen = new Clutter.Actor({content});
    screen.add_constraint(new Clutter.BindConstraint({
        source: global.stage,
        coordinate: Clutter.BindCoordinate.ALL,
    }));
    screen.add_effect_with_name('fade', new Clutter.DesaturateEffect({factor: 0}));
    return screen;
}
