// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Test icons for "Normalize icon sizes": 64 px images with a magenta
// rectangle (the content) on transparency, padded (8..56), full, wide
// (8..56 by 24..40), off-centre (0..40) and empty, written as PNG files with
// an application each, pinned in that order. global.normalizeIcons holds
// the file icons, the pinned ids and helpers: boxes() gives the screen box
// of each pinned item's icon container on the bar ("x y width height"), layout() the
// boxes that must not move, setGicon(item, name) shows another image,
// loaded(icons) and transformed(icons) tell whether the icons are drawn
// from their current raster and enlarged, cloneIconBox(item) where the
// hover clone of item draws its icon, cleanup() removes the files.
async () => {
    const {GdkPixbuf, Gio, GLib, Shell} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const dir = GLib.build_filenamev([GLib.get_home_dir(), ".local", "share", "simple-taskbar-normalize"]);
    const apps = GLib.build_filenamev([GLib.get_home_dir(), ".local", "share", "applications"]);
    GLib.mkdir_with_parents(dir, 0o755);
    const shapes = {
        padded: [8, 8, 56, 56],
        full: [0, 0, 64, 64],
        wide: [8, 24, 56, 40],
        offset: [0, 0, 40, 40],
        empty: null,
    };
    const icons = {};
    for (const [name, shape] of Object.entries(shapes)) {
        const pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, 64, 64);
        pixbuf.fill(0xff00ff00);
        if (shape) {
            const [left, top, right, bottom] = shape;
            pixbuf.new_subpixbuf(left, top, right - left, bottom - top).fill(0xff00ffff);
        }
        const path = GLib.build_filenamev([dir, `${name}.png`]);
        pixbuf.savev(path, "png", [], []);
        icons[name] = new Gio.FileIcon({file: Gio.File.new_for_path(path)});
    }
    const ids = ["padded", "full", "wide", "offset"].map(name => {
        const id = `simple-taskbar-normalize-${name}.desktop`;
        GLib.file_set_contents(GLib.build_filenamev([apps, id]),
            `[Desktop Entry]\nType=Application\nName=Normalize ${name}\nExec=true\nIcon=${dir}/${name}.png\n`);
        return id;
    });
    const appSystem = Shell.AppSystem.get_default();
    for (let attempt = 0; attempt < 100 && ids.some(id => !appSystem.lookup_app(id)); attempt++)
        await sleep(100);
    if (ids.some(id => !appSystem.lookup_app(id)))
        return "The test applications did not appear";
    global.settings.set_strv("favorite-apps", ids);
    await sleep(800);
    const taskbar = ext._core.taskbarController;
    const items = () => ids.map(id => taskbar.getOrderedApplicationItems()
        .find(item => item._taskbarApp?.get_id() === id));
    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x, y, width, height].map(value => Math.round(value)).join(" ");
    };
    global.normalizeIcons = {
        dir, icons, ids, items, box,
        boxes: () => items().filter(Boolean).map(item => box(item._taskbarIconContainer)).join(" "),
        layout: () => JSON.stringify(items().map(item => [item, item._taskbarIconContainer, item._taskbarIcon,
            item._taskbarProgressBarTrack, item._taskbarNotificationBadge ?? null]
            .map(actor => actor ? box(actor) : null))),
        setGicon: (item, name) => {
            item._taskbarIcon.gicon = icons[name];
        },
        // Every icon is drawn from an image loaded at its current size.
        loaded: icons => icons.every(icon => {
            const content = icon.get_first_child()?.content;
            return content?.get_preferred_size()[1] === icon.icon_size;
        }),
        transformed: icons => icons.map(icon => icon.child_transform_set ? 1 : 0).join(""),
        // The icon of item as a clone draws it: "x y width height".
        cloneIconBox: item => {
            const {Graphene} = imports.gi;
            const entry = ext._core.taskbarController._iconHoverAnimationController._cloneController.get(item);
            if (!entry)
                return null;
            const icon = item._taskbarIconContainer;
            const corner = (px, py) => entry.clone.apply_transform_to_point(icon.apply_relative_transform_to_point(
                entry.source, new Graphene.Point3D({x: px, y: py, z: 0})));
            const start = corner(0, 0);
            const end = corner(icon.width, icon.height);
            return [start.x, start.y, end.x - start.x, end.y - start.y].map(Math.round).join(" ");
        },
        // Removes the test applications and their images.
        cleanup: () => {
            for (const id of ids)
                Gio.File.new_for_path(GLib.build_filenamev([apps, id])).delete(null);
            for (const name of Object.keys(shapes))
                Gio.File.new_for_path(GLib.build_filenamev([dir, `${name}.png`])).delete(null);
            Gio.File.new_for_path(dir).delete(null);
        },
    };
    return items().every(Boolean) || `items ${items().map(Boolean)}`;
};
