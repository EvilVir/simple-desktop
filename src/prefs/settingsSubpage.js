// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

// Groups added through a section keep the order of the sections, whatever
// order the builders add them in; within a section they keep their own.
export class SettingsPage {
    constructor(title, sections = []) {
        this.page = new Adw.PreferencesPage({title});
        this._sections = sections;
        this._placed = [];
    }

    add(group) {
        this._insert(Infinity, group);
    }

    addGroup(params) {
        const group = new Adw.PreferencesGroup(params);
        this.add(group);
        return group;
    }

    remove(group) {
        this.page.remove(group);
        this._placed = this._placed.filter(placed => placed.group !== group);
    }

    section(name) {
        const rank = this._sections.indexOf(name);
        if (rank < 0)
            throw new Error(`Unknown section ${name}`);
        return {
            page: this.page,
            add: group => this._insert(rank, group),
            addGroup: params => {
                const group = new Adw.PreferencesGroup(params);
                this._insert(rank, group);
                return group;
            },
        };
    }

    // Adw.PreferencesPage only appends, so the later groups go after it again.
    _insert(rank, group) {
        const index = this._placed.findIndex(placed => placed.rank > rank);
        const later = index < 0 ? [] : this._placed.slice(index);
        for (const placed of later)
            this.page.remove(placed.group);
        this.page.add(group);
        for (const placed of later)
            this.page.add(placed.group);
        this._placed.splice(index < 0 ? this._placed.length : index, 0, {rank, group});
    }
}

export class SettingsSubpage extends SettingsPage {
    constructor(window, section, {title, subtitle = '', iconName}) {
        super(title);
        this._groups = [];
        this.row = window._preferencesLayout.addSubpage(section, {
            title,
            tooltip: subtitle,
            iconName,
            page: this.page,
        });
        window._settingsSearch.addSubpage({
            page: this.page,
            row: this.row,
        });
    }

    add(group) {
        super.add(group);
        this._groups.push(group);
        group.connect('notify::visible', () => this._syncRowVisibility());
        this._syncRowVisibility();
    }

    _syncRowVisibility() {
        this.row.visible = this._groups.some(group => group.visible);
    }
}

export function addSettingsSubpages(window, section, rows) {
    const subpages = {};
    for (const {id, ...row} of rows)
        subpages[id] = new SettingsSubpage(window, section, row);
    return subpages;
}
