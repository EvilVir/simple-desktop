// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up globalThis.barBorder: shoot(folder) gives the taskbar at each edge
// and the default GNOME panel a border on the edge towards the desktop, in
// two colours, solid and faint, at rest and while a window touches the bar,
// and saves a picture of each. Its jobs name the pictures with the point of
// the border to read (tests/shell/screenshots.py:bar_border): the theme node
// tells the right colour whatever St paints.
async ext => {
    const {Gio, GLib, Meta, Shell} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const styles = await load("src/shared/styles.js");
    const {setPanelMode} = await load("src/shared/panelModeProfiles.js");
    const window = global.display.get_tab_list(0, null)[0];
    Main.overview.hide();
    // A mode change starts the extension again, with settings of its own.
    const settings = () => ext._settings;
    const edited = (id, fields) => {
        const style = styles.newEditedStyle(id);
        return {[id]: {...style, ...fields, inherit: (style.inherit ?? []).filter(field => !(field in fields))}};
    };
    const border = (id, color, transparency) => edited(id, {border: {source: "custom", color, width: 3, transparency}});
    const LOOKS = {"yellow": ["rgb(255,220,0)", 0], "blue": ["rgb(0,0,255)", 0],
        "faint-yellow": ["rgb(255,220,0)", 80], "faint-blue": ["rgb(0,0,255)", 80]};
    const use = async raw => {
        const set = styles.normalizeSet({name: "Border", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings().set_string("style-library", JSON.stringify({version: 2, sets: {border: set}}));
        settings().set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:border", set)));
        await sleep(300);
    };
    const shot = async path => {
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
        await new Promise(resolve => new Shell.Screenshot().screenshot(false, stream, (source, result) => {
            source.screenshot_finish(result);
            stream.close(null);
            resolve();
        }));
    };
    // The middle of the 3 px line of the edge towards the desktop, away
    // from the items in the middle of the bar.
    const point = position => {
        const [x, y] = Main.panel.get_transformed_position().map(Math.round);
        const [width, height] = Main.panel.get_transformed_size().map(Math.round);
        return {
            top: [x + Math.round(width * 0.7), y + height - 2],
            bottom: [x + Math.round(width * 0.7), y + 1],
            left: [x + width - 2, y + Math.round(height * 0.7)],
            right: [x + 1, y + Math.round(height * 0.7)],
        }[position].join();
    };
    globalThis.barBorder = {
        jobs: "",
        async shoot(folder) {
            const jobs = [];
            for (const [name, mode, position] of [["gnome", "default-panel", "top"], ["top", "taskbar", "top"],
                ["bottom", "taskbar", "bottom"], ["left", "taskbar", "left"], ["right", "taskbar", "right"]]) {
                setPanelMode(settings(), mode);
                await sleep(500);
                if (mode === "taskbar")
                    settings().set_string("panel-position", position);
                await sleep(1000);
                for (const touched of [false, true]) {
                    if (touched)
                        window.maximize(Meta.MaximizeFlags.BOTH);
                    else
                        window.unmaximize(Meta.MaximizeFlags.BOTH);
                    await sleep(400);
                    const job = `${name}-${touched ? "touched" : "normal"}`;
                    for (const [look, [color, transparency]] of Object.entries(LOOKS)) {
                        // Normal in another colour, so the line is that of
                        // the state.
                        await use(touched ? {...border("taskbar-bar-normal", "rgb(0,255,0)", 0),
                            ...border("taskbar-bar-touched", color, transparency)}
                            : border("taskbar-bar-normal", color, transparency));
                        await shot(`${folder}/bar-border-${job}-${look}.png`);
                    }
                    jobs.push(`${job}:${point(position)}`);
                }
            }
            this.jobs = jobs.join(" ");
            return true;
        },
        async finish() {
            window.unmaximize(Meta.MaximizeFlags.BOTH);
            setPanelMode(settings(), "taskbar");
            await sleep(500);
            for (const key of ["panel-position", "style-library", "style-assignments"])
                settings().reset(key);
            await sleep(500);
            delete globalThis.barBorder;
            return true;
        },
    };
    return true;
};
