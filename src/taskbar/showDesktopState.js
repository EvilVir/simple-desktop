// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export class ShowDesktopState {
    constructor() {
        this._checked = false;
        this._buttons = new Set();
    }

    addButton(button) {
        this._buttons.add(button);
        button.checked = this._checked;
    }

    removeButton(button) {
        this._buttons.delete(button);
    }

    replaceButton(oldButton, newButton) {
        this.removeButton(oldButton);
        this.addButton(newButton);
    }

    setChecked(checked) {
        this._checked = checked;
        for (const button of this._buttons)
            button.checked = checked;
    }

    destroy() {
        this._buttons.clear();
        this._buttons = null;
    }
}
