// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that window previews stay open while the pointer heads for them
ext => {
    const {Clutter, Gio, GLib} = imports.gi;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const settings = ext._settings;
    const state = global.testHeading = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps"),
        pointer: global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
    desktop.set_boolean("enable-hot-corners", false);
    global.settings.set_strv("favorite-apps",
        ["org.gnome.Nautilus.desktop", "org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"]);
    settings.set_int("show-window-previews-timeout", 100);
    settings.set_string("animate-appicon-hover-animation-type", "none");
    Main.overview.hide();
    const previews = () => ext._core.windowPreviews;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const move = ([x, y]) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const rect = actor => {
        const box = actor.get_transformed_extents();
        return {x1: box.get_x(), y1: box.get_y(),
            x2: box.get_x() + box.get_width(), y2: box.get_y() + box.get_height()};
    };
    const centre = (r, axis) => (r[axis + "1"] + r[axis + "2"]) / 2;
    const inTriangle = ([px, py], [ax, ay], [bx, by], [cx, cy]) => {
        const side = (x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
        const d = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
        return !(d.some(value => value < 0) && d.some(value => value > 0));
    };
    state.sleep = sleep;
    state.move = move;
    state.rect = rect;
    state.owner = () => previews()._previewItem?._taskbarApp?.get_id() ?? null;
    // "folder" stands for the icon of the folder on the bar.
    state.item = id => {
        if (id !== "folder")
            return ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === id);
        const folders = [];
        const walk = actor => {
            if (actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return folders[0];
    };
    // Opens the preview of the editor from its centre and lets the box settle.
    state.open = async () => {
        previews().hide();
        move([640, 360]);
        await sleep(80);
        const editor = state.item("org.gnome.TextEditor.desktop");
        const r = rect(editor);
        move([Math.round(centre(r, "x")), Math.round(centre(r, "y"))]);
        const shown = () => previews()._previewItem === editor &&
            Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton)?.isOpen &&
            Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton).box.mapped;
        for (let waited = 0; !shown() && waited < 2000; waited += 50)
            await sleep(50);
        // The box stops growing once its open animation ends.
        await sleep(400);
        return shown() ? editor : null;
    };
    // Resolves once the idles of the previews have run: a switch to an icon the
    // pointer rests on shows its preview from a high-priority idle, which the
    // 16 ms timer of the last step can overtake under load.
    state.settled = () => new Promise(resolve => GLib.idle_add(GLib.PRIORITY_LOW, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // Warm-up: hover each windowed icon once, so the first heading walk does not
    // pay for the first build of its preview.
    state.warm = async () => {
        for (const id of ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]) {
            previews().hide();
            move([640, 360]);
            await sleep(80);
            const item = state.item(id);
            const r = rect(item);
            move([Math.round(centre(r, "x")), Math.round(centre(r, "y"))]);
            for (let waited = 0; previews()._previewItem !== item && waited < 2000; waited += 50)
                await sleep(50);
            await sleep(400);
        }
        previews().hide();
        move([640, 360]);
        await sleep(200);
        return true;
    };
    // S lies on the editor next to the neighbour and T inside the box. When
    // heading, the line from S to T crosses the neighbour at C; otherwise C
    // lies on the neighbour level with S. `areas` gives the actors that take
    // the hover of folder popup members, their cells.
    state.path = (editor, neighbour, heading, areas = {}) => {
        const e = rect(areas.editor ?? editor), n = rect(areas.neighbour ?? neighbour);
        const box = rect(Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton).box);
        const vertical = Math.abs(centre(n, "y") - centre(e, "y")) > Math.abs(centre(n, "x") - centre(e, "x"));
        const [a, c] = vertical ? ["y", "x"] : ["x", "y"];
        const u = Math.sign(centre(n, a) - centre(e, a));
        const v = Math.sign(centre(box, c) - centre(e, c));
        const near = u > 0 ? n[a + "1"] : n[a + "2"];
        const edge = v > 0 ? box[c + "1"] : box[c + "2"];
        const at = (along, across) => vertical
            ? [Math.round(across), Math.round(along)] : [Math.round(along), Math.round(across)];
        const sAlong = (u > 0 ? e[a + "2"] : e[a + "1"]) - u * 3;
        const crossAlong = near + u * 5;
        // Far enough along that the line is still on the neighbour at C,
        // a quarter of its width towards the box, within the box.
        const tAcross = edge + v * 12;
        const reach = Math.abs(crossAlong - sAlong) * Math.abs(tAcross - centre(e, c)) /
            ((n[c + "2"] - n[c + "1"]) / 4);
        const tAlong = Math.min(box[a + "2"] - 8, Math.max(box[a + "1"] + 8,
            sAlong + u * Math.max(Math.abs(crossAlong - sAlong) + 10, reach)));
        const s = at(sAlong, centre(e, c));
        const t = at(tAlong, tAcross);
        const cross = at(crossAlong, centre(e, c) + (heading
            ? (tAcross - centre(e, c)) * (crossAlong - sAlong) / (tAlong - sAlong) : 0));
        const corners = vertical ? [[edge, box.y1], [edge, box.y2]] : [[box.x1, edge], [box.x2, edge]];
        const contains = ([x, y], r) => x >= r.x1 && x < r.x2 && y >= r.y1 && y < r.y2;
        return {s, cross, t, box: [box.x1, box.y1, box.x2, box.y2].map(Math.round),
            valid: inTriangle(cross, s, ...corners) && contains(cross, n) && contains(s, e) && contains(t, box)};
    };
    // Moves in steps of at most 8 px, 16 ms apart, and records the owner of
    // the preview after each step.
    // The previews take a heading from motion at most 100 ms old, so a walk
    // during which the Shell stalled (a step took over 60 ms or its motion was
    // not seen yet when the next step came) says nothing: `stalled` marks it.
    state.stalled = false;
    state.walk = async (from, to, owners) => {
        const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 8));
        for (let i = 1; i <= steps; i++) {
            const point = [Math.round(from[0] + (to[0] - from[0]) * i / steps),
                Math.round(from[1] + (to[1] - from[1]) * i / steps)];
            const start = GLib.get_monotonic_time();
            move(point);
            await sleep(16);
            const seen = previews()._pointerTrail?.at(-1)?.point;
            if (GLib.get_monotonic_time() - start > 60000 ||
                !seen || Math.abs(seen[0] - point[0]) > 1 || Math.abs(seen[1] - point[1]) > 1)
                state.stalled = true;
            owners.push(state.owner());
        }
    };
    return true;
};
