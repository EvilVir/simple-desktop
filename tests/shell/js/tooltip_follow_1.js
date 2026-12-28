// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Installs the tooltip follow runs: each hovers icons with a hover animation
// and records, for every painted frame, the tooltip and the drawn rect of its
// icon (global.testTooltipFollow.run).
async ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const [{taskbarItemHighlightTest}, styles] = await Promise.all([
        load("src/shared/highlightSettings.js"), load("src/shared/styles.js")]);
    // A new bar position rebuilds the extension's settings too.
    const settings = () => ext._settings;
    const GAP = 8;
    const state = global.testTooltipFollow = {reports: []};
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = desktop.get_boolean("enable-hot-corners");
    desktop.set_boolean("enable-hot-corners", false);
    state.inhibited = !St.Settings.get().enable_animations;
    if (state.inhibited)
        St.Settings.get().uninhibit_animations();
    state.favorites = global.settings.get_strv("favorite-apps");
    Main.overview.hide();
    global.display.get_tab_list(0, null).forEach(window => window.minimize());
    settings().set_boolean("panel-autohide-enabled", false);
    settings().set_string("application-hover-action", "show-tooltip");
    const apps = Array.from({length: 12}, (_, index) =>
        `simple-taskbar-test-${String(index + 1).padStart(2, "0")}.desktop`);
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const model = () => ext._core.taskbarController.getAppFolderModel();
    state.folderId = model().createFolder(apps[6], apps[7]);
    apps.slice(8).forEach(app => model().addApp(state.folderId, app));
    await sleep(500);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);

    const setProfile = (prefix, type, values) => {
        for (const [name, value] of Object.entries(values)) {
            const key = `${prefix}-${name}`;
            const variant = settings().get_value(key);
            const unpacked = variant.deepUnpack();
            unpacked[type] = value;
            settings().set_value(key, new GLib.Variant(variant.get_type_string(), unpacked));
        }
    };
    // The user's Magnify (zoom 2.25, travel 0.4); Simple and Ripple slowed
    // down so the tooltip, shown 300 ms after the hover, meets them moving.
    const PROFILES = {
        magnify: {zoom: 2.25, travel: 0.4},
        simple: {zoom: 1.4, travel: 0.3, duration: 500},
        ripple: {zoom: 1.4, travel: 0.4, duration: 500},
        none: {},
    };
    const configure = type => {
        if (type !== "none") {
            setProfile("animate-appicon-hover-animation", type, PROFILES[type]);
            setProfile("app-folder-popup-appicon-hover-animation", type, PROFILES[type]);
        }
        settings().set_string("animate-appicon-hover-animation-type", type);
        settings().set_string("app-folder-popup-appicon-hover-animation-type", type);
    };

    const rectOf = actor => {
        const box = actor.get_transformed_extents();
        return {x1: box.get_x(), y1: box.get_y(), x2: box.get_x() + box.get_width(),
            y2: box.get_y() + box.get_height()};
    };
    const coreOf = place => place === "dock" ? ext._dockPanelManager._panels[0]?._core : ext._core;
    const popupOf = core => core.taskbarController._appFolderPopupController;
    // The rect the tooltip of an item stands against, as drawn: a folder
    // member's slot as its raised copy shows it; a bar item's slot along the
    // bar as its hover copy moves it, and outward the item or its enlarged
    // icon (with the highlight where the label includes it), whichever
    // reaches further.
    const drawnRect = (core, item, vertical) => {
        if (item._taskbarAppFolderTooltipRect) {
            const entry = popupOf(core)._surface?.raised.get(item);
            return rectOf(entry ? entry.clone : item._taskbarSlot ?? item);
        }
        const clones = core.taskbarController._iconHoverAnimationController._cloneController;
        const own = rectOf(item);
        const entry = clones.get(item);
        if (!entry)
            return own;
        const icon = clones.getIconRect(item, taskbarItemHighlightTest(core.windowPreviews._tooltipController._settings)(item));
        const copy = rectOf(entry.clone);
        if (vertical) {
            const shift = (copy.y1 + copy.y2 - own.y1 - own.y2) / 2;
            return {x1: Math.min(own.x1, icon.x1), y1: own.y1 + shift,
                x2: Math.max(own.x2, icon.x2), y2: own.y2 + shift};
        }
        const shift = (copy.x1 + copy.x2 - own.x1 - own.x2) / 2;
        return {x1: own.x1 + shift, y1: Math.min(own.y1, icon.y1),
            x2: own.x2 + shift, y2: Math.max(own.y2, icon.y2)};
    };
    // The anchor the tooltip took before it followed: the item, moved outward
    // by the room the hover animation takes.
    const restRect = (core, item, position) => {
        const rect = rectOf(item);
        const outward = core.taskbarController.getHoverAnimationOutwardReserve();
        if (position === "top")
            rect.y2 += outward;
        else if (position === "bottom")
            rect.y1 -= outward;
        else if (position === "left")
            rect.x2 += outward;
        else
            rect.x1 -= outward;
        return rect;
    };
    // Where the tooltip belongs against a rect: centred along the bar, at the
    // gap outward, within the monitor.
    const expected = (anchor, width, height, monitor, position) => {
        if (position === "left" || position === "right") {
            const x = position === "left"
                ? Math.min(monitor.x + monitor.width - width, anchor.x2 + GAP)
                : Math.max(monitor.x, anchor.x1 - width - GAP);
            const y = Math.clamp(Math.floor((anchor.y1 + anchor.y2 - height) / 2),
                monitor.y, monitor.y + monitor.height - height);
            return [x, y];
        }
        const x = Math.clamp(Math.floor((anchor.x1 + anchor.x2 - width) / 2),
            monitor.x, monitor.x + monitor.width - width);
        const y = position === "top"
            ? Math.min(monitor.y + monitor.height - height, anchor.y2 + GAP)
            : Math.max(monitor.y, anchor.y1 - height - GAP);
        return [x, y];
    };
    const centre = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        return [x + width / 2, y + height / 2];
    };
    // Moves the pointer in a straight line, a motion every 7 ms as a mouse
    // sends them.
    const glide = (from, to, ms) => new Promise(resolve => {
        const start = GLib.get_monotonic_time();
        GLib.timeout_add(GLib.PRIORITY_HIGH, 7, () => {
            const progress = Math.min((GLib.get_monotonic_time() - start) / 1000 / ms, 1);
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress);
            if (progress < 1)
                return GLib.SOURCE_CONTINUE;
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
    const button = pressed => state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY,
        pressed ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);

    const waitFor = async (test, ms = 3000) => {
        for (let waited = 0; waited < ms && !test(); waited += 50)
            await sleep(50);
        return test();
    };

    // Puts the bar (or dock) at a position with a hover animation type, and
    // the folder popup's layout; waits until its items are drawn.
    state.prepare = async ({type, place, position = "bottom", layout = "grid", animations = true, look}) => {
        // A built-in set, whose tooltip draws a blur.
        if (look) {
            const library = styles.parseLibrary(settings().get_string("style-library"));
            const ref = styles.builtinSetRef(look);
            styles.applySet(settings(), ref, styles.librarySet(library, ref));
        }
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 360);
        if (animations && state.animationsOff)
            St.Settings.get().uninhibit_animations();
        else if (!animations && !state.animationsOff)
            St.Settings.get().inhibit_animations();
        state.animationsOff = !animations;
        configure(type);
        settings().set_string("app-folder-popup-layout", layout);
        settings().set_boolean("dock-mode", place === "dock");
        settings().set_string(place === "dock" ? "dock-position" : "panel-position", position);
        // A new position rebuilds the bars from an idle.
        await sleep(400);
        const ready = () => coreOf(place)?.taskbarController.getOrderedApplicationItems()
            .filter(item => item.mapped).length >= 6;
        if (!await waitFor(ready, 5000))
            return "the bar did not show its items";
        await sleep(600);
        return true;
    };

    // One run: hover an icon (A), move along it, on to the next one (B),
    // leave the bar, then press a third (C), recording every painted frame.
    state.run = async ({type, place, layout = "grid", anchor: anchorKind = "drawn", look}) => {
        const core = coreOf(place);
        const taskbar = core.taskbarController;
        const tips = core.windowPreviews._tooltipController;
        // A dock leaves the edge of the bar for the opposite one.
        const position = tips._settings.get_string("panel-position");
        const name = [type, place, position, place === "folder" ? layout : "",
            state.animationsOff ? "no-animations" : "", look ?? ""].filter(Boolean).join("/");
        const vertical = position === "left" || position === "right";
        const outward = {bottom: [0, -1], top: [0, 1], left: [1, 0], right: [-1, 0]}[position];
        let row;
        if (place === "folder") {
            const folder = taskbar.getOrderedApplicationItems()
                .find(item => item._taskbarApp?._simpleTaskbarAppFolder);
            taskbar.toggleAppFolderPopup(folder, folder);
            const popup = popupOf(core);
            let previous = "";
            const settled = () => {
                const wrapper = popup._surface?.wrapper;
                if (!wrapper?.mapped || wrapper.opacity !== 255)
                    return false;
                const box = JSON.stringify(rectOf(wrapper));
                const same = box === previous;
                previous = box;
                return same;
            };
            if (!await waitFor(settled))
                return {name, error: "folder popup did not open"};
            row = popup._surface.members.map(({item}) => item).slice(0, 3);
        } else {
            row = taskbar.getOrderedApplicationItems()
                .filter(item => item.mapped && !item._taskbarApp?._simpleTaskbarAppFolder).slice(1, 4);
        }
        const [a, b, c] = row.map(item => centre(item._taskbarSlot ?? item));
        // Off the bar outward, or off the side of the folder popup.
        const box = place === "folder" ? rectOf(popupOf(core)._surface.wrapper) : null;
        const away = point => box
            ? [box.x1 - 60, point[1]]
            : [point[0] + outward[0] * 260, point[1] + outward[1] * 260];
        // The next icon is a pitch along the bar, or the popup's row or column.
        const step = [b[0] - a[0], b[1] - a[1]];
        const along = (point, by) => [point[0] + step[0] * by, point[1] + step[1] * by];
        const monitor = Main.layoutManager.findMonitorForActor(row[0]) ?? Main.layoutManager.primaryMonitor;
        const frames = [];
        let phase = "away";
        let lastItem = null;
        const start = GLib.get_monotonic_time();
        const paintId = global.stage.connect("after-paint", () => {
            const label = tips._appTooltip;
            if (tips.item)
                lastItem = tips.item;
            // A tooltip about to move to the next icon still shows the last one.
            if (!label?.visible || !lastItem?.get_stage() || label.opacity === 0 || tips._tooltipTimeoutId)
                return;
            const [x, y] = label.get_transformed_position();
            const [width, height] = label.get_transformed_size();
            // Where the blur is drawn against the label: a blur that follows a
            // frame late moves against it.
            const blur = tips._tooltipBlur?._surface?.actor;
            const clip = blur?.has_clip ? blur.get_clip() : null;
            const blurOffset = clip && blur.get_transformed_position()
                .map((value, axis) => value + clip[axis] - [x, y][axis]);
            const anchor = anchorKind === "rest" && !lastItem._taskbarAppFolderTooltipRect
                ? restRect(core, lastItem, position) : drawnRect(core, lastItem, vertical);
            frames.push({
                time: Math.round((GLib.get_monotonic_time() - start) / 1000),
                phase,
                item: row.indexOf(lastItem),
                fading: tips.item !== lastItem,
                opacity: label.opacity,
                label: [x, y],
                blurOffset,
                expected: expected(anchor, width, height, monitor, position),
            });
        });
        const startPoint = place === "folder" ? along(a, -1) : away(a);
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...startPoint);
        await sleep(300);
        phase = "grow";
        await glide(startPoint, a, 60);
        await sleep(700);
        phase = "along";
        await glide(a, along(a, -0.35), 120);
        await glide(along(a, -0.35), along(a, 0.35), 500);
        phase = "next";
        await glide(along(a, 0.35), b, 120);
        await sleep(700);
        phase = "leave";
        await glide(b, away(b), 80);
        await sleep(800);
        phase = "press";
        await glide(away(b), c, 80);
        await sleep(700);
        button(true);
        await sleep(400);
        phase = "release";
        await glide(c, away(c), 80);
        button(false);
        await sleep(600);
        global.stage.disconnect(paintId);
        if (place === "folder")
            popupOf(core).close(false);
        await sleep(200);

        // Each frame against where the tooltip belongs, and against where it
        // belonged one frame earlier (a tooltip a frame late matches that).
        const phases = {};
        frames.forEach((frame, index) => {
            const summary = phases[frame.phase] ??= {frames: 0, drift: 0, late: 0, fading: 0, fadeMoved: 0,
                blurMoved: 0};
            const off = Math.max(...frame.label.map((value, axis) => Math.abs(value - frame.expected[axis])));
            const before = frames[index - 1];
            if (frame.fading) {
                summary.fading++;
                if (before?.fading && before.label.some((value, axis) => value !== frame.label[axis]))
                    summary.fadeMoved++;
                return;
            }
            summary.frames++;
            const first = frames.find(other => other.blurOffset)?.blurOffset;
            if (first && frame.blurOffset) {
                summary.blurMoved = Math.max(summary.blurMoved, Math.round(10 * Math.max(...frame.blurOffset
                    .map((value, axis) => Math.abs(value - first[axis])))) / 10);
            }
            summary.drift = Math.max(summary.drift, Math.round(off * 10) / 10);
            if (before && !before.fading && before.item === frame.item) {
                const late = Math.max(...frame.label.map((value, axis) => Math.abs(value - before.expected[axis])));
                summary.late = Math.max(summary.late, Math.round(late * 10) / 10);
            }
        });
        const report = {name, phases};
        state.reports.push(report);
        state.lastFrames = frames;
        return report;
    };

    // The tooltip of an icon that a Simple hover makes grow: it follows the
    // icon while the icon moves, and once the icon stops nothing runs for the
    // tooltip in the frames that follow.
    state.stopsWithAnimation = async () => {
        // A long ease, so it still moves the icon for many frames after the
        // tooltip shows, even on a loaded machine.
        setProfile("animate-appicon-hover-animation", "simple", {duration: 1500});
        await sleep(200);
        const core = ext._core;
        const tips = core.windowPreviews._tooltipController;
        const item = core.taskbarController.getOrderedApplicationItems()
            .filter(actor => actor.mapped && !actor._taskbarApp?._simpleTaskbarAppFolder)[2];
        const target = centre(item);
        const from = [target[0], target[1] - 260];
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...from);
        await sleep(300);
        const positions = new Set();
        const paintId = global.stage.connect("after-paint", () => {
            const label = tips._appTooltip;
            if (label?.visible && label.opacity > 0)
                positions.add(label.get_transformed_position().join());
        });
        await glide(from, target, 30);
        // The tooltip shows at 300 ms, while the ease runs.
        await sleep(2000);
        global.stage.disconnect(paintId);
        const label = tips._appTooltip;
        const settled = label.get_transformed_position().join();
        let updates = 0;
        const updateId = global.stage.connect("before-update", () => updates++);
        for (let frame = 0; frame < 3; frame++) {
            global.stage.queue_redraw();
            await sleep(60);
        }
        global.stage.disconnect(updateId);
        const result = {
            shown: label.visible && tips.item === item,
            moved: positions.size,
            following: Boolean(tips._followId),
            updates,
            still: label.get_transformed_position().join() === settled,
        };
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...from);
        await sleep(400);
        return result.shown && result.moved > 3 && !result.following && result.updates > 0 && result.still ||
            JSON.stringify(result);
    };

    // From an icon whose tooltip shows, the pointer passes the next one and
    // goes: that one shows no tooltip in any frame. Resting on it afterwards
    // shows its own.
    state.passes = async place => {
        const core = ext._core;
        const taskbar = core.taskbarController;
        const tips = core.windowPreviews._tooltipController;
        let row = taskbar.getOrderedApplicationItems()
            .filter(item => item.mapped && !item._taskbarApp?._simpleTaskbarAppFolder).slice(1, 3);
        let popup = null;
        if (place === "folder") {
            const folder = taskbar.getOrderedApplicationItems().find(item => item._taskbarApp?._simpleTaskbarAppFolder);
            taskbar.toggleAppFolderPopup(folder, folder);
            popup = popupOf(core);
            if (!await waitFor(() => popup._surface?.wrapper?.mapped && popup._surface.wrapper.opacity === 255))
                return "folder popup did not open";
            row = popup._surface.members.map(({item}) => item).slice(0, 2);
        }
        const [a, b] = row.map(item => centre(item._taskbarSlot ?? item));
        const names = row.map(item => item._taskbarApp.get_name());
        const label = () => tips._appTooltip;
        const shows = name => label()?.visible && label().opacity === 255 && label().text === name;
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), a[0], a[1] - 5);
        await glide([a[0], a[1] - 5], a, 30);
        if (!await waitFor(() => shows(names[0])))
            return `no tooltip on ${names[0]}`;
        const seen = new Set();
        const paintId = global.stage.connect("after-paint", () => {
            if (label().visible && label().opacity > 0)
                seen.add(label().text);
        });
        // Across the icon without a stop, long enough for a loaded machine to
        // paint a frame meanwhile, then up to where no icon is.
        const [enter, leave, off] = [[b[0] - 18, b[1]], [b[0] + 18, b[1]], [b[0] + 18, b[1] - 230]];
        await glide(a, enter, 60);
        await glide(enter, leave, 120);
        await glide(leave, off, 90);
        const gone = await waitFor(() => !label().visible && !tips.item);
        global.stage.disconnect(paintId);
        await glide(off, b, 60);
        const rested = await waitFor(() => shows(names[1]));
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 100);
        popup?.close(false);
        return (gone && rested && [...seen].join() === names[0]) ||
            JSON.stringify({gone, rested, seen: [...seen], names});
    };

    // Within 1 px of the drawn icon in every frame the tooltip is fully shown.
    state.followed = report => !report.error &&
        Object.values(report.phases).every(phase => phase.drift <= 1 && phase.blurMoved <= 1);

    state.cleanUp = () => {
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 360);
        model().removeFolder(state.folderId);
        global.settings.set_strv("favorite-apps", state.favorites);
        desktop.set_boolean("enable-hot-corners", state.hotCorners);
        if (state.inhibited !== Boolean(state.animationsOff)) {
            if (state.inhibited)
                St.Settings.get().inhibit_animations();
            else
                St.Settings.get().uninhibit_animations();
        }
        delete global.testTooltipFollow;
    };
    return true;
};
