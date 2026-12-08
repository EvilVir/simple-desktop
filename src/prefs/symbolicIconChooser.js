// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const ICON_PIXEL_SIZE = 32;

// Lists the symbolic icons of the icon theme with a search entry. Clicking
// an icon chooses it and closes the dialog.
export const SymbolicIconChooserDialog = GObject.registerClass(
class SymbolicIconChooserDialog extends Adw.Window {
    constructor({parent, onChosen, symbolic = true}) {
        super({
            title: _('Choose an Icon'),
            transient_for: parent,
            modal: true,
            default_width: 560,
            default_height: 600,
        });

        const toolbarView = new Adw.ToolbarView();
        this.content = toolbarView;
        const headerBar = new Adw.HeaderBar({
            show_end_title_buttons: false,
            show_start_title_buttons: false,
        });
        const cancelButton = new Gtk.Button({label: _('Cancel'), valign: Gtk.Align.CENTER});
        cancelButton.connect('clicked', () => this.close());
        headerBar.pack_start(cancelButton);
        this.searchEntry = new Gtk.SearchEntry({
            placeholder_text: _('Search icons'),
            hexpand: true,
        });
        headerBar.title_widget = new Adw.Clamp({child: this.searchEntry, maximum_size: 360});
        toolbarView.add_top_bar(headerBar);

        const names = Gtk.IconTheme.get_for_display(parent?.get_display() ?? this.get_display())
            .get_icon_names()
            .filter(name => name.endsWith('-symbolic') === symbolic)
            .sort();
        this._filter = new Gtk.StringFilter({
            expression: Gtk.PropertyExpression.new(Gtk.StringObject.$gtype, null, 'string'),
            ignore_case: true,
            match_mode: Gtk.StringFilterMatchMode.SUBSTRING,
        });
        this.model = new Gtk.FilterListModel({
            model: Gtk.StringList.new(names),
            filter: this._filter,
        });
        const factory = new Gtk.SignalListItemFactory();
        factory.connect('setup', (_factory, listItem) => {
            listItem.child = new Gtk.Image({
                pixel_size: ICON_PIXEL_SIZE,
                margin_top: 12,
                margin_bottom: 12,
                margin_start: 12,
                margin_end: 12,
            });
        });
        factory.connect('bind', (_factory, listItem) => {
            const name = listItem.item.string;
            listItem.child.icon_name = name;
            listItem.child.tooltip_text = name;
        });
        this.gridView = new Gtk.GridView({
            model: new Gtk.NoSelection({model: this.model}),
            factory,
            min_columns: 4,
            max_columns: 12,
            single_click_activate: true,
        });
        this.gridView.connect('activate', (_view, position) => {
            const name = this.model.get_item(position)?.string;
            if (!name)
                return;
            onChosen(name);
            this.close();
        });
        toolbarView.content = new Gtk.ScrolledWindow({
            child: this.gridView,
            hscrollbar_policy: Gtk.PolicyType.NEVER,
            vexpand: true,
        });

        this.searchEntry.connect('search-changed', () => {
            this._filter.search = this.searchEntry.text;
        });
        this.set_focus(this.searchEntry);
    }
});
