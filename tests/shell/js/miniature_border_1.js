// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up globalThis.miniatureBorder: shoot(popup, folder) opens a window
// preview or Alt-Tab with one window, shows its miniature in every state
// with a border of 1, 3 and 20 px, with and without corners, and saves a
// picture of the miniature and 4 px around it in the folder for each.
// It also checks the box of each frame.
// Its jobs name each picture with the width and corners it must show
// (audit item N20: the frame of a preview started in the middle of it).
async ext => {
    const {Clutter, Gio, GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async condition => {
        for (let step = 0; step < 100 && !condition(); step++)
            await sleep(30);
        return Boolean(condition());
    };
    const painted = () => new Promise(resolve => {
        const id = global.stage.connect("after-paint", () => {
            global.stage.disconnect(id);
            resolve();
        });
        global.stage.queue_redraw();
    });
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const styles = await load("src/shared/styles.js");
    const {GridAltTabPopup} = await load("src/windowSwitching/gridAltTabPopup.js");
    const settings = ext._settings;
    const theme = St.ThemeContext.get_for_stage(global.stage);
    // Pixels of a picture per pixel of a style.
    const scale = theme.scale_factor * global.display.get_monitor_scale(0);
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    Main.overview.hide();
    await until(() => !Main.overview.visible && !Main.overview.animationInProgress);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    const button = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const find = (actor, matches) => (matches(actor) ? actor
        : actor.get_children().map(child => find(child, matches)).find(Boolean));

    const window = global.display.get_tab_list(0, null)[0];
    const attention = on => {
        if (on)
            Object.defineProperty(window, "demands_attention", {value: true, configurable: true});
        else
            delete window.demands_attention;
        window.notify("demands-attention");
    };
    const POPUPS = {
        windowPopups: {
            async open() {
                const item = ext._core.taskbarController.getOrderedApplicationItems()
                    .find(actor => actor.mapped && actor._taskbarApp?.get_windows?.().includes(window));
                const menu = () => ext._core.windowPreviews.previewMenu(item._taskbarButton);
                for (let attempt = 0; attempt < 10 && !menu()?.isOpen; attempt++) {
                    ext._core.windowPreviews.show(item);
                    await sleep(300);
                }
                this.menu = menu();
                this.card = find(this.menu.box, actor => actor.has_style_class_name?.("simple-taskbar-preview-item"));
                this.framed = find(this.card, actor => actor.has_style_class_name?.("simple-taskbar-preview-thumbnail"));
            },
            async state(name) {
                attention(name === "attention");
                if (name === "pressed") {
                    const [x, y] = this.framed.get_transformed_position();
                    const [width, height] = this.framed.get_transformed_size();
                    move(x + width / 2, y + height / 2);
                    await until(() => this.card.hover);
                    button(Clutter.ButtonState.PRESSED);
                } else {
                    this.card.set_hover(name === "hover");
                }
            },
            // Let go away from the card, so its window is not activated.
            async rest() {
                move(5, 5);
                await until(() => !this.card.hover);
                button(Clutter.ButtonState.RELEASED);
                await sleep(50);
            },
            async close() {
                this.menu.close(false);
                await sleep(300);
            },
        },
        altTab: {
            async open() {
                const grid = ext._gridAltTabController;
                const monitor = Main.layoutManager.primaryMonitor;
                this.popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                    {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
                if (!this.popup.get_parent())
                    Main.uiGroup.add_child(this.popup);
                if (!this.popup._switcherList.get_parent())
                    this.popup.add_child(this.popup._switcherList);
                this.popup.visible = true;
                this.card = this.popup._switcherList.cards[0];
                await until(() => this.card.mapped && this.card._window?.width > 1);
                this.framed = this.card._window;
            },
            async state(name) {
                attention(name === "attention");
                const list = this.popup._switcherList;
                list.highlight(name === "hover" ? 0 : -1);
                if (name !== "hover")
                    this.card.remove_style_pseudo_class("selected");
                this.card.pointerPressed = name === "pressed";
                list._syncCardStyle(this.card);
            },
            async rest() {
                this.card.pointerPressed = false;
            },
            async close() {
                this.popup.destroy();
            },
        },
    };
    const save = (path, [x, y, width, height]) => new Promise((resolve, reject) => {
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
        new Shell.Screenshot().screenshot_area(x, y, width, height, stream, (shot, result) => {
            try {
                shot.screenshot_area_finish(result);
                stream.close(null);
                resolve();
            } catch (error) {
                reject(error);
            }
        });
    });

    globalThis.miniatureBorder = {
        jobs: "",
        async shoot(name, folder) {
            const popup = POPUPS[name];
            const jobs = [];
            const wrong = [];
            move(5, 5);
            for (const radius of [0, 16]) {
                for (const width of [1, 3, 20]) {
                    const look = {radius, border: {source: "custom", color: "rgb(255,0,255)", transparency: 0, width}};
                    const states = ["normal", "hover", "pressed", "attention"];
                    const set = styles.normalizeSet({name: "Frame", partsRevision: styles.SET_PARTS_REVISION,
                        styles: Object.fromEntries(states.map(state => [`${name}-miniatures-${state}`, look]))});
                    settings.set_string("style-library", JSON.stringify({version: 2, sets: {frame: set}}));
                    settings.set_value("style-assignments",
                        new GLib.Variant("a{ss}", styles.setAssignments("user:frame", set)));
                    await sleep(200);
                    await popup.open();
                    for (const state of states) {
                        await popup.state(state);
                        await sleep(120);
                        await painted();
                        const [x, y] = popup.framed.get_transformed_position().map(Math.round);
                        const [w, h] = popup.framed.get_transformed_size().map(Math.round);
                        // The frame covers the miniature, also where the card cuts it off.
                        const {x1, y1, x2, y2} = popup.framed._miniatureBorder.get_allocation_box();
                        if ([x1, y1, x2, y2].join() !== [0, 0, w, h].join())
                            wrong.push(`${name} ${state} ${width} px: ${[x1, y1, x2, y2]} in ${w} x ${h}`);
                        const file = `frame-${name}-${scale}-${radius}-${width}-${state}.png`;
                        await save(`${folder}/${file}`, [x - 4, y - 4, w + 8, h + 8]);
                        jobs.push(`${file}:${width * scale}:${radius}:${4 * global.display.get_monitor_scale(0)}`);
                        if (state === "pressed")
                            await popup.rest();
                    }
                    attention(false);
                    await popup.close();
                }
            }
            this.jobs = jobs.join(" ");
            return wrong.length ? wrong.join("; ") : true;
        },
        async finish() {
            attention(false);
            settings.reset("style-library");
            settings.reset("style-assignments");
            interfaceSettings.set_boolean("enable-hot-corners", hotCorners);
            delete globalThis.miniatureBorder;
            await sleep(200);
            return true;
        },
    };
    return Boolean(window) || "no window";
};
