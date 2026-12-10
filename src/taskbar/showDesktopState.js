// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export class ShowDesktopState {
    constructor() {
        this._checked = false;
        this._buttons = new Set();
        this._hoveredSources = new Set();
        this._peek = null;
    }

    setPeek(peek) {
        this._peek = peek;
    }

    // Every Show Desktop button drives the one Peek, which stays on while
    // any of them is hovered.
    setHovered(source, hovered) {
        if (hovered)
            this._hoveredSources.add(source);
        else
            this._hoveredSources.delete(source);
        this._peek?.setHovered(this._hoveredSources.size > 0);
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
        this._hoveredSources.clear();
        this._hoveredSources = null;
        this._peek = null;
    }
}
