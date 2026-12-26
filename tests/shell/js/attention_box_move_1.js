// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up global.testBoxMove with a Calculator whose window really asks for
// attention. move(name) brings the taskbar into the named state and moves it
// between the center and the left box of the panel, at different moments of
// the running attention animation; it resolves to true, or to what is out of
// place afterwards. finish() puts everything back.
async () => {
    const {Clutter, GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async condition => {
        for (let step = 0; step < 100 && !condition(); step++)
            await sleep(50);
        return Boolean(condition());
    };
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Settings.desktop", "org.gnome.Calculator.desktop", "org.gnome.Weather.desktop"];
    const windows = global.display.get_tab_list(0, null);
    const asking = windows.find(window => window.get_wm_class() === "org.gnome.Calculator");
    const other = windows.find(window => window !== asking);
    if (!asking || !other)
        return `windows: ${windows.map(window => window.get_wm_class())}`;

    St.Settings.get().uninhibit_animations();
    global.settings.set_strv("favorite-apps", apps);
    const values = {
        "window-attention-action": "mark", "app-attention-animation": "hop", "window-attention-repeat-count": 0,
        "window-attention-repeat-interval": 0, "animate-appicon-hover-animation-type": "none",
        "app-alignment": "center",
    };
    const set = (key, value) => typeof value === "number" ? settings.set_int(key, value)
        : typeof value === "boolean" ? settings.set_boolean(key, value) : settings.set_string(key, value);
    Object.entries(values).forEach(([key, value]) => set(key, value));
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const hover = (x, y) => {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x - 1, y);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    const away = () => hover(640, 100);
    const over = actor => {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        hover(x + width / 2, y + height / 2);
    };
    away();
    // Mutter lets only a window that another one covers ask for attention.
    const {x: coveredX, y: coveredY} = asking.get_frame_rect();
    asking.activate(global.get_current_time());
    await until(() => global.display.focus_window === asking);
    other.move_frame(true, coveredX, coveredY);
    other.activate(global.get_current_time());
    await until(() => global.display.focus_window === other);
    // A rebuild of the bar makes a new taskbar.
    const taskbar = () => ext._core.taskbarController;
    const item = id => taskbar().getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === id);
    const calculator = () => item(apps[1]);
    const attention = () => taskbar()._attentionController;
    const clones = () => taskbar()._iconHoverAnimationController._cloneController;
    const playing = () => Boolean(attention()._states.get(calculator())?.playing);
    const box = () => {
        const chain = [];
        for (let actor = taskbar().actor; actor; actor = actor.get_parent())
            chain.push(actor);
        return ["_leftBox", "_centerBox", "_rightBox"].find(name => chain.includes(Main.panel[name]));
    };
    await sleep(500);
    // It can ask already, from when it was opened.
    asking.unset_demands_attention();
    asking.set_demands_attention();
    if (!await until(playing))
        return `the attention animation does not play, window asks: ${asking.demands_attention}`;

    // Both ways, four times, each at another moment of the animation.
    const flip = async () => {
        for (let turn = 0; turn < 8; turn++) {
            settings.set_string("app-alignment", turn % 2 ? "center" : "left");
            await sleep(60 + turn * 45);
        }
    };
    // hover is the hover animation of the case: Magnify lays its copies out in
    // a later frame, the others at once, while the taskbar is off the stage.
    const cases = {
        // The icon jumps, drawn by the attention clone.
        jump: {hover: "none"},
        jumpMagnify: {hover: "magnify"},
        // The spark runs on the edge of the icon, in a host inside it.
        spark: {
            hover: "none",
            begin() {
                settings.set_string("window-attention-spark-path", "icon");
                settings.set_boolean("window-attention-spark-enabled", true);
            },
            ready: () => attention()._states.get(calculator())?.lapping && calculator()._taskbarSparkHost,
        },
        // A hover clone stands in for the attention clone, or beside it.
        simple: {
            hover: "simple",
            begin: () => over(calculator()),
            ready: () => clones().get(calculator()),
        },
        magnify: {
            hover: "magnify",
            begin: () => over(calculator()),
            ready: () => clones().get(calculator()),
        },
        neighbour: {
            hover: "ripple",
            begin: () => over(item(apps[0])),
            ready: () => clones().get(item(apps[0])),
        },
        preview: {
            hover: "simple",
            // With a distance the preview stands against the icon itself.
            begin() {
                settings.set_boolean("window-preview-offset-enabled", true);
                ext._core.windowPreviews.show(calculator());
            },
            ready: () => ext._core.windowPreviews.previewMenu(calculator()._taskbarButton)?.isOpen,
            end: () => ext._core.windowPreviews.previewMenu(calculator()._taskbarButton)?.close(false),
        },
        // An item that appears, and one that goes, in the middle of the move.
        appear: {
            hover: "none",
            async begin() {
                global.settings.set_strv("favorite-apps", apps.slice(0, 2));
                await until(() => taskbar().actor.get_children().length < 4);
                global.settings.set_strv("favorite-apps", apps);
            },
            ready: () => item(apps[2])?.get_transition("scale-x"),
        },
        leave: {
            hover: "none",
            begin: () => global.settings.set_strv("favorite-apps", apps.slice(0, 2)),
            ready: () => taskbar().actor.get_children().some(child => child.animatingOut),
            end: () => global.settings.set_strv("favorite-apps", apps),
        },
        // The attention clone of the bar reaches over an open folder popup.
        folder: {
            hover: "simple",
            async begin() {
                this.id = taskbar().getAppFolderModel().createFolder(apps[0], apps[2]);
                this.icon = () => taskbar().getOrderedApplicationItems().find(entry =>
                    entry._taskbarApp?._simpleTaskbarAppFolder && entry.mapped);
                await until(this.icon);
                taskbar().toggleAppFolderPopup(this.icon(), this.icon());
            },
            ready: () => taskbar()._appFolderPopupController._surface,
            async end() {
                if (taskbar()._appFolderPopupController._surface)
                    taskbar().toggleAppFolderPopup(this.icon(), this.icon());
                await until(() => !taskbar()._appFolderPopupController._surface);
                await sleep(300);
                taskbar().getAppFolderModel().removeFolder(this.id);
            },
        },
    };
    // In the box of that side the mark plays on, the copies the clone
    // controller draws of the icon, its mark and its indicators stand where
    // the originals are, and no item is stuck half way in or out.
    const settled = async side => {
        settings.set_string("app-alignment", side);
        await sleep(300);
        if (box() !== `_${side}Box`)
            return `${side}: in ${box()}`;
        if (!await until(playing))
            return `${side}: the attention animation stopped`;
        // Each jump makes a new clone, which has no place until the next layout.
        const laidOut = entry => entry && [entry.cloneContainer, ...entry.mirrors.map(mirror => mirror.host)]
            .every(actor => actor.get_transformed_position().every(Number.isFinite));
        if (!await until(() => !clones().hasClones() && laidOut(clones()._attentionClones.get(calculator()))))
            return `${side}: no attention clone`;
        const place = actor => actor.get_transformed_position().map(Math.round);
        const {cloneContainer, mirrors} = clones()._attentionClones.get(calculator());
        const icon = place(calculator()._taskbarIconContainer).join();
        const wrong = taskbar().actor.get_children()
            .filter(child => child.animatingOut || child.scale_x !== 1)
            .map(child => `${child._taskbarApp?.get_id()} at scale ${child.scale_x}`);
        if (place(cloneContainer).join() !== icon)
            wrong.push(`clone at ${place(cloneContainer)}, icon at ${icon}`);
        if (!mirrors.length)
            wrong.push("no mirrors");
        for (const {host, markClone, holder} of mirrors) {
            const at = place(host).map((value, axis) => value + Math.round([markClone.x, markClone.y][axis]));
            if (at.join() !== place(holder).join())
                wrong.push(`mirror at ${at}, original at ${place(holder)}`);
        }
        return wrong.length ? `${side}: ${wrong.join("; ")}` : null;
    };

    global.testBoxMove = {
        async move(name) {
            const entry = cases[name];
            settings.set_string("animate-appicon-hover-animation-type", entry.hover);
            await entry.begin?.();
            if (entry.ready && !await until(() => entry.ready()))
                return "not ready";
            await flip();
            await entry.end?.();
            away();
            return await settled("left") ?? await settled("center") ?? true;
        },
        async finish() {
            asking.unset_demands_attention();
            asking.activate(global.get_current_time());
            await until(() => global.display.focus_window === asking);
            // The settings of this enable: the extension was disabled since.
            [...Object.keys(values), "window-attention-spark-path", "window-attention-spark-enabled",
                "window-preview-offset-enabled"]
                .forEach(key => ext._settings.reset(key));
            global.settings.set_strv("favorite-apps", favorites);
            pointer.run_dispose();
            St.Settings.get().inhibit_animations();
            delete global.testBoxMove;
            await sleep(300);
            return true;
        },
    };
    return true;
};
