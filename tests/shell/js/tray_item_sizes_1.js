// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that hovering or pressing a tray item resizes neither the item nor the tray menu
// Tray items whose states draw borders of their own (Normal none, Hover
// 1 px, Pressed 3 px, menu open 2 px) over Normal's padding, and five
// indicators of mixed kinds: AppIndicator icons (an _iconSize the tray sets,
// _invalidateIcon() loading the image again) drawing a pixmap and an icon
// name, plain St.Icons drawing a padded file and an icon name, and one with
// a menu of its own. global.traySizes: cells(), the pointer, layout() (the
// allocations of the menu, its rows, cells and icons) and same(rest).
async ext => {
    const {Clutter, Cogl, GdkPixbuf, Gio, GLib, GObject, St} = imports.gi;
    const PopupMenu = await import("resource:///org/gnome/shell/ui/popupMenu.js");
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    const custom = (color, width) => ({
        background: {source: "custom", color: "rgb(40,90,200)", transparency: 40},
        border: {source: "custom", color, width},
    });
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sizes: {name: "Sizes", styles: {
        "trayPopups-trayItems-normal": {padding: {top: 6, right: 6, bottom: 6, left: 6}},
        "trayPopups-trayItems-hover": custom("rgb(255,190,80)", 1),
        "trayPopups-trayItems-pressed": custom("rgb(255,0,0)", 3),
        "trayPopups-trayItems-active": custom("rgb(0,255,0)", 2),
    }}}}));
    const style = state => `user:sizes/trayPopups-trayItems-${state}`;
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        trayItemRest: style("normal"),
        trayItemHover: style("hover"),
        trayItemPressed: style("pressed"),
        trayItemOpenRest: style("active"),
        trayItemOpenHover: style("active"),
        trayItemOpenPressed: style("active"),
    }));

    const path = GLib.build_filenamev([GLib.get_tmp_dir(), "simple-taskbar-tray-sizes.png"]);
    const image = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, 64, 64);
    image.fill(0xff00ff00);
    image.new_subpixbuf(8, 8, 48, 48).fill(0xff00ffff);
    image.savev(path, "png", [], []);
    const pixmap = size => {
        const pixbuf = image.scale_simple(size, size, GdkPixbuf.InterpType.BILINEAR);
        const content = St.ImageContent.new_with_preferred_size(size, size);
        content.set_bytes(global.stage.context.get_backend().get_cogl_context(), pixbuf.read_pixel_bytes(),
            Cogl.PixelFormat.RGBA_8888, size, size, pixbuf.get_rowstride());
        return content;
    };
    const FakeIcon = GObject.registerClass(class TraySizesIcon extends St.Icon {
        constructor(name) {
            super({style_class: "system-status-icon"});
            this._name = name;
            this._iconSize = 16;
            this.height = 16;
            this._invalidateIcon();
        }

        _invalidateIcon() {
            this.set_icon_size(this._iconSize);
            this.gicon = this._name ? new Gio.ThemedIcon({name: this._name}) : pixmap(this._iconSize);
        }
    });
    const kinds = [
        ["pixmap", () => new FakeIcon(null)],
        ["named", () => new FakeIcon("window-close-symbolic")],
        ["file", () => new St.Icon({gicon: new Gio.FileIcon({file: Gio.File.new_for_path(path)}),
            style_class: "system-status-icon"})],
        ["themed", () => new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"})],
        ["menu", () => new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}), true],
    ];
    const roles = kinds.map(([kind]) => `appindicator-tray-sizes-${kind}`);
    const indicators = kinds.map(([, make, withMenu], index) => {
        const indicator = global.testStatusIcon(tray._button.constructor, roles[index], !withMenu);
        indicator.add_child(make());
        if (withMenu)
            indicator.menu.addMenuItem(new PopupMenu.PopupMenuItem("Item"));
        Main.panel.addToStatusArea(roles[index], indicator);
        return indicator;
    });
    settings.set_boolean("tray-overflow-enabled", true);

    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(value => Math.round(value * 100) / 100).join(",");
    };
    const entries = () => roles.map(role => tray._stashed.get(role));
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    global.traySizes = {
        indicators,
        cells: () => entries().map(entry => entry?.cell),
        // The padded images (pixmap and file) are drawn enlarged.
        normalized: () => [0, 2].every(index => [...entries()[index].iconSizer._icons.values()]
            .every(({normalized}) => normalized.scale > 1)),
        layout: () => {
            const parts = [["menu", tray._menu.box], ["grid", tray._grid],
                ...tray._grid.get_children().map((row, index) => [`row${index}`, row])];
            entries().forEach(({cell, indicator}, index) => {
                parts.push([`cell${index}`, cell], [`indicator${index}`, indicator]);
                const icons = [];
                const walk = actor => actor instanceof St.Icon ? icons.push(actor) : actor.get_children().forEach(walk);
                walk(indicator);
                icons.forEach((icon, iconIndex) => parts.push([`icon${index}.${iconIndex}`, icon]));
            });
            return parts.map(([name, actor]) => `${name}=${box(actor)}`).join(" ");
        },
        // True, or what moved since rest.
        same: rest => {
            const now = global.traySizes.layout().split(" ");
            const moved = rest.split(" ").flatMap((part, index) => part !== now[index] ? [`${part} -> ${now[index]}`] : []);
            return moved.length ? moved.join(" ") : true;
        },
        hover: index => {
            const [x, y] = global.traySizes.cells()[index].get_transformed_position();
            const [width, height] = global.traySizes.cells()[index].get_transformed_size();
            move(Math.floor(x + width / 2), Math.floor(y + height / 2));
        },
        leave: () => move(5, Math.floor(global.stage.height / 2)),
        press: () => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY,
            Clutter.ButtonState.PRESSED),
        release: () => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY,
            Clutter.ButtonState.RELEASED),
        cleanUp: () => {
            settings.set_boolean("tray-overflow-enabled", false);
            indicators.forEach(indicator => indicator.destroy());
            GLib.unlink(path);
            delete global.traySizes;
            return true;
        },
    };
    return true;
};
