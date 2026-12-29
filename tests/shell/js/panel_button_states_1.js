// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Sets up global.testButtonStates with every kind of other button. Each state
// of Buttons (and of the Show desktop button) gets its own colour, corner
// radius, padding and icon size. check(paddings, where) puts the pointer on
// each button, holds it and lets go, and names each button whose look,
// radius, padding and icon size do not show the same state, that shows the
// wrong one, or that moves from under the pointer. where is the part of the
// button the pointer is on.
async () => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const [PanelMenu, PopupMenu] = await Promise.all(["panelMenu", "popupMenu"]
        .map(name => import(`resource:///org/gnome/shell/ui/${name}.js`)));
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const until = async condition => {
        for (let step = 0; step < 100 && !condition(); step++)
            await sleep(50);
        return Boolean(condition());
    };
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ext = extension.stateObj;
    const settings = ext._settings;
    const pointerStart = global.get_pointer().slice(0, 2);
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    desktop.set_boolean("enable-hot-corners", false);
    const flags = {"tray-overflow-enabled": true, "folder-menu-enabled": true, "show-desktop-button-visible": true,
        "panel-autohide-enabled": false};
    for (const [key, value] of Object.entries(flags))
        settings.set_boolean(key, value);
    // Hidden while Shell starts, the Overview leaves a cover over the bar.
    await until(() => !Main.layoutManager._startingUp);
    if (Main.overview.visible)
        Main.overview.hide();
    await until(() => !Main.overview.visible && !Main.overview.animationInProgress);

    const icon = () => new St.Icon({icon_name: "face-smile-symbolic", style_class: "system-status-icon"});
    const menu = new PanelMenu.Button(0.5, "Menu");
    menu.add_child(icon());
    menu.menu.addMenuItem(new PopupMenu.PopupMenuItem("One"));
    Main.panel.addToStatusArea("states-menu", menu, 0, "left");
    // An indicator, so that the tray button shows.
    const indicator = global.testStatusIcon(PanelMenu.Button, "Tray");
    indicator.add_child(icon());
    Main.panel.addToStatusArea("appindicator-states", indicator, 0, "right");
    const plain = new St.Button({style_class: "panel-button", child: icon()});
    Main.panel._leftBox.insert_child_at_index(plain, 0);
    await sleep(600);

    const find = (actor, styleClass) => actor.has_style_class_name?.(styleClass) ? actor
        : actor.get_children().map(child => find(child, styleClass)).find(Boolean) ?? null;
    const root = Main.layoutManager.uiGroup;
    const {activities, dateMenu, quickSettings} = Main.panel.statusArea;
    const buttons = {activities, clock: dateMenu, system: quickSettings, tray: find(root, "simple-taskbar-tray-overflow"),
        folderMenu: find(root, "simple-taskbar-folder-menu-button"), menu, plain,
        showDesktop: find(root, "simple-taskbar-show-desktop")};
    const layer = find(root, "simple-taskbar-panel-button-glass").get_parent();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const press = state => pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    const over = button => {
        const [px, py] = global.get_pointer();
        const [x, y] = button.get_transformed_position();
        const [width, height] = button.get_transformed_size();
        return px >= x && px < x + width && py >= y && py < y + height;
    };

    const STATES = ["normal", "hover", "pressed", "active"];
    const COLORS = STATES.map((_state, index) => `${(index + 1) * 10},0,0`);
    const SIZES = [16, 20, 24, 28];
    const RADII = [2, 4, 6, 8];
    const isIcon = actor => actor instanceof St.Icon && actor.has_style_class_name("system-status-icon");
    const findIcon = actor => isIcon(actor) ? actor : actor.get_children().map(findIcon).find(Boolean) ?? null;
    const allStyles = actor => [actor.get_style?.() ?? "", ...actor.get_children().map(allStyles)].join("|");
    // The state each part of the button shows, without those it has not.
    const shown = (name, button, normal, paddings) => {
        const own = name === "showDesktop";
        const css = own ? allStyles(button) : layer._entries.get(button).elementLayer.get_style() ?? "";
        const flat = css.replaceAll(" ", "");
        const result = {look: STATES[COLORS.findIndex(color => flat.includes(`(${color}`))]};
        if (!own)
            result.radius = STATES[RADII.findIndex(radius => css.includes(`border-radius: ${radius}px`))];
        const grown = Math.round(button.width) - normal;
        result.padding = STATES[paddings.findIndex(padding => Math.abs(grown - 2 * (padding - paddings[0])) <= 1)] ??
            `${grown} px`;
        const status = ["menu", "plain", "folderMenu"].includes(name) ? findIcon(button) : null;
        if (status)
            result.icon = STATES[SIZES.findIndex(size => Math.abs(size / SIZES[0] - status.scale_x) < 0.02)];
        return result;
    };

    const check = async (paddings, where) => {
        const raw = {};
        STATES.forEach((state, index) => {
            const padding = paddings[index];
            const look = {background: {source: "custom", color: `rgb(${COLORS[index]})`, transparency: 0},
                padding: {top: 0, right: padding, bottom: 0, left: padding}};
            raw[`otherButtons-buttons-${state}`] = {...look, radius: RADII[index], iconSize: SIZES[index]};
            raw[`otherButtons-showDesktop-${state}`] = look;
        });
        const set = styles.normalizeSet({name: "States", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {states: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:states", set)));
        await sleep(600);
        const problems = [];
        const grows = paddings.every((padding, index) => index === 0 || padding >= paddings[index - 1]);
        for (const [name, button] of Object.entries(buttons)) {
            if (!button?.mapped) {
                problems.push(`${name}: not shown`);
                continue;
            }
            move(640, 300);
            await until(() => !button.has_style_pseudo_class("hover"));
            await sleep(200);
            const normal = Math.round(button.width);
            const expect = (step, state) => {
                const parts = shown(name, button, normal, paddings);
                // A padding that shrinks may be held back for the pointer.
                if (!grows)
                    delete parts.padding;
                const wrong = Object.entries(parts).filter(([, value]) => value !== state);
                if (wrong.length)
                    problems.push(`${name} ${step}: ${wrong.map(([part, value]) => `${part} ${value}`)}, not ${state}`);
                if (step !== "at rest" && !over(button))
                    problems.push(`${name} ${step}: not under the pointer`);
            };
            expect("at rest", "normal");
            const [x, y] = button.get_transformed_position();
            const [width, height] = button.get_transformed_size();
            move(x + width * where - 1, y + height / 2);
            move(x + width * where, y + height / 2);
            await sleep(250);
            expect("hovered", "hover");
            press(Clutter.ButtonState.PRESSED);
            await sleep(300);
            const opens = !["activities", "plain", "showDesktop"].includes(name);
            // The tray takes the icons of other extensions, which can be
            // dragged into it, so their menus open with the release.
            const opensOnRelease = name === "menu";
            expect("held", opens && !opensOnRelease ? "active" : "pressed");
            press(Clutter.ButtonState.RELEASED);
            await sleep(opensOnRelease ? 300 : 100);
            if (opensOnRelease)
                expect("released", "active");
            const opened = name === "tray" ? ext._trayOverflowController._menu : button.menu;
            if (opens)
                opened.close();
            if (name === "showDesktop")
                button.checked = false;
            Main.overview.hide();
            await until(() => !Main.overview.visible && !Main.overview.animationInProgress);
            await sleep(150);
        }
        return problems.length ? problems.join("; ") : true;
    };

    global.testButtonStates = {
        check,
        // In the Overview the Activities button draws its Normal look, so it
        // keeps the Normal padding too.
        async overview() {
            move(640, 300);
            await sleep(200);
            const width = activities.width;
            Main.overview.show();
            await until(() => Main.overview.visible && !Main.overview.animationInProgress);
            const open = activities.width;
            Main.overview.hide();
            await until(() => !Main.overview.visible && !Main.overview.animationInProgress);
            return open === width || `Activities ${width} px, ${open} px in the Overview`;
        },
        // Leaves the pointer where the unit found it: a later unit can open
        // something under it. A session starts with it in the hot corner,
        // which opens the Overview if it is on again before the pointer is
        // back.
        async finish() {
            move(640, 300);
            await sleep(100);
            move(...pointerStart);
            await sleep(100);
            const left = global.get_pointer().slice(0, 2);
            for (const actor of [menu, indicator, plain])
                actor.destroy();
            for (const key of [...Object.keys(flags), "style-library", "style-assignments"])
                settings.reset(key);
            desktop.reset("enable-hot-corners");
            await sleep(300);
            pointer.run_dispose();
            delete global.testButtonStates;
            return left.join() === pointerStart.join() || `pointer left at ${left} instead of ${pointerStart}`;
        },
    };
    return true;
};
