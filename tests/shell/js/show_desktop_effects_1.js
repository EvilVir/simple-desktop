// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up globalThis.desktopEffects: shoot(folder) draws the Show desktop
// button with a Background alone, with a Glow and with a Shadow, on the
// dynamic taskbar (round ends, the button narrower than their curve) and on
// the taskbar, and saves a picture of each. Its jobs name the pictures with
// the area to read and the side of the button that ends the bar
// (tests/shell/screenshots.py:show_desktop_effects).
async ext => {
    const {Gio, GLib, Shell} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const until = async done => {
        for (let i = 0; i < 100 && !done(); i++)
            await sleep(50);
    };
    await until(() => !Main.layoutManager._startingUp);
    // A notification of the session would cover the bar.
    const blocked = Main.messageTray.bannerBlocked;
    Main.messageTray.bannerBlocked = true;
    Main.overview.hide();
    await until(() => !Main.overview.visible);
    // A change of the bar may start the extension again, with settings of its own.
    const settings = () => ext._settings;
    const button = () => ext._showDesktopButtonController.actor;
    const autohide = settings().get_boolean("panel-autohide-enabled");
    const background = {source: "custom", color: "rgb(230,0,230)", transparency: 0};
    const yellow = {color: "rgb(255,220,0)", transparency: 0, spread: 0};
    const LOOKS = {fill: {background}, glow: {background, glow: {...yellow, size: 4}},
        shadow: {background, shadow: {...yellow, size: 6}}};
    // The state has the look; Normal, which the others inherit, is green.
    const use = async (state, look) => {
        const raw = {"otherButtons-showDesktop-normal": {background: {...background, color: "rgb(0,160,0)"}}};
        raw[`otherButtons-showDesktop-${state}`] = look;
        const set = styles.normalizeSet({name: "Effects", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings().set_string("style-library", JSON.stringify({version: 2, sets: {effects: set}}));
        settings().set_value("style-assignments",
            new GLib.Variant("a{ss}", styles.setAssignments("user:effects", set)));
        button().checked = state === "active";
        button().set_hover(state === "hover");
        await sleep(400);
    };
    const shot = async path => {
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
        await new Promise(resolve => new Shell.Screenshot().screenshot(false, stream, (source, result) => {
            source.screenshot_finish(result);
            stream.close(null);
            resolve();
        }));
    };
    globalThis.desktopEffects = {
        jobs: "",
        async shoot(folder) {
            const jobs = [];
            // Dynamic taskbar, edge of the screen, end of the bar, states.
            for (const [dynamic, position, side, end, states] of [
                [true, "bottom", "right", "right", ["normal", "hover", "active"]],
                [true, "bottom", "left", "left", ["normal"]],
                [true, "left", "right", "bottom", ["normal"]],
                [false, "bottom", "right", "right", ["normal"]],
            ]) {
                // First: a bar at the side has shape settings of its own.
                settings().set_string("panel-position", position);
                await sleep(500);
                settings().set_boolean("panel-autohide-enabled", false);
                settings().set_boolean("show-desktop-button-visible", true);
                settings().set_boolean("taskbar-dynamic", dynamic);
                settings().set_string("show-desktop-button-position", side);
                // First of all items on the left, last on the right.
                const order = settings().get_strv("panel-item-order").filter(id => id !== "show-desktop");
                settings().set_strv("panel-item-order", side === "left" ? ["show-desktop", ...order]
                    : [...order, "show-desktop"]);
                await sleep(1000);
                for (const state of states) {
                    const job = `${dynamic ? "dynamic" : "taskbar"}-${position}-${side}-${state}`;
                    for (const [name, look] of Object.entries(LOOKS)) {
                        await use(state, look);
                        await shot(`${folder}/desktop-effects-${job}-${name}.png`);
                    }
                    const [x, y] = button().get_transformed_position().map(Math.round);
                    const [width, height] = button().get_transformed_size().map(Math.round);
                    jobs.push(`${job}:${[x - 30, y - 30, width + 60, height + 60]}:${end}`);
                }
            }
            this.jobs = jobs.join(" ");
            return true;
        },
        async finish() {
            button().checked = false;
            button().set_hover(false);
            for (const key of ["panel-position", "show-desktop-button-position", "panel-item-order", "taskbar-dynamic",
                "show-desktop-button-visible", "style-library", "style-assignments"])
                settings().reset(key);
            settings().set_boolean("panel-autohide-enabled", autohide);
            Main.messageTray.bannerBlocked = blocked;
            await sleep(500);
            delete globalThis.desktopEffects;
            return true;
        },
    };
    return true;
};
