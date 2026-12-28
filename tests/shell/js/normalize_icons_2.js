// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Two fake StatusNotifier items in the tray menu, sized like the icons of
// AppIndicator (an _iconSize the tray sets, _invalidateIcon() loading the
// image again): one draws a pixmap (an St.ImageContent of the padded test
// image at its size), one an icon name (window-close-symbolic, the half of
// its image in the middle, recoloured magenta by its style). Needs global.normalizeIcons (normalize_icons_1).
// global.normalizeTray: the indicators, icons, cells() and
// setFrame(name) giving the pixmap icon another test image.
ext => {
    const {Cogl, GdkPixbuf, Gio, GObject, St} = imports.gi;
    const tray = ext._trayOverflowController;
    const images = {};
    const pixmap = (name, size) => {
        images[name] ??= GdkPixbuf.Pixbuf.new_from_file(`${global.normalizeIcons.dir}/${name}.png`);
        const pixbuf = images[name].scale_simple(size, size, GdkPixbuf.InterpType.BILINEAR);
        const content = St.ImageContent.new_with_preferred_size(size, size);
        content.set_bytes(global.stage.context.get_backend().get_cogl_context(), pixbuf.read_pixel_bytes(),
            Cogl.PixelFormat.RGBA_8888, size, size, pixbuf.get_rowstride());
        return content;
    };
    const FakeIcon = GObject.registerClass(class FakeIcon extends St.Icon {
        constructor(image, style) {
            super({style_class: "system-status-icon", style});
            this._image = image;
            this._iconSize = 16;
            this.height = 16;
            this._invalidateIcon();
        }

        _invalidateIcon() {
            this.set_icon_size(this._iconSize);
            this.gicon = typeof this._image === "string"
                ? new Gio.ThemedIcon({name: this._image})
                : pixmap(this._image.name, this._iconSize);
        }
    });
    const add = (role, icon) => {
        const indicator = global.testStatusIcon(tray._button.constructor, role, true);
        indicator.add_child(icon);
        Main.panel.addToStatusArea(role, indicator);
        return indicator;
    };
    const pixmapIcon = new FakeIcon({name: "padded"}, null);
    const namedIcon = new FakeIcon("window-close-symbolic", "color: #ff00ff;");
    const indicators = [add("appindicator-normalize-pixmap", pixmapIcon),
        add("appindicator-normalize-named", namedIcon)];
    global.normalizeTray = {
        indicators,
        icons: [pixmapIcon, namedIcon],
        // The original sizes the tray gives back: icon size, width, height.
        sizes: () => [pixmapIcon, namedIcon].map(icon => [icon._iconSize, icon.icon_size,
            icon.natural_width_set ? icon.natural_width : -1, icon.natural_height_set ? icon.natural_height : -1])
            .join(" "),
        cells: () => indicators.map(indicator => tray._stashed.get(`appindicator-normalize-${
            indicator === indicators[0] ? "pixmap" : "named"}`)?.cell),
        scale: icon => [...tray._stashed.values()].map(entry => entry.iconSizer._icons.get(icon))
            .find(Boolean)?.normalized.scale ?? 0,
        setFrame: name => {
            pixmapIcon._image = {name};
            pixmapIcon._invalidateIcon();
        },
    };
    return true;
};
