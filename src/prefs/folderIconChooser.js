// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export function addFolderIconChooser(row, {browseLabel, write}) {
    const preview = new Gtk.Image({pixel_size: 32, valign: Gtk.Align.CENTER});
    row.add_prefix(preview);
    const browse = new Gtk.Button({label: browseLabel, valign: Gtk.Align.CENTER});
    browse.connect('clicked', () => {
        const filter = new Gtk.FileFilter({name: _('Images')});
        filter.add_pixbuf_formats();
        const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
        filters.append(filter);
        const dialog = new Gtk.FileDialog({title: _('Choose an image'), filters, default_filter: filter});
        dialog.open(row.get_root(), null, (source, result) => {
            let path;
            try {
                path = source.open_finish(result)?.get_path();
            } catch {
                // Cancelled.
            }
            if (path && row.get_root()) {
                write(path);
                show(path);
            }
        });
    });
    const clear = new Gtk.Button({
        icon_name: 'edit-clear-symbolic',
        tooltip_text: _('Remove the custom icon'),
        valign: Gtk.Align.CENTER,
    });
    clear.add_css_class('flat');
    clear.connect('clicked', () => {
        write('');
        show('');
    });
    row.add_suffix(browse);
    row.add_suffix(clear);

    function show(icon) {
        if (!icon)
            preview.clear();
        else if (icon.startsWith('/'))
            preview.gicon = new Gio.FileIcon({file: Gio.File.new_for_path(icon)});
        else
            preview.icon_name = icon;
        preview.visible = Boolean(icon);
        clear.visible = Boolean(icon);
    }
    return show;
}
