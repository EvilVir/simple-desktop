// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the hover animation of the icons in the tray menu
// Three tray icons in a row, the first with a menu of its own, each with a
// transform its extension gave it. global.trayHover: the pointer, layout()
// (the allocations of the menu, its cells and icons), enlarged(index) and
// atRest().
async ext => {
    const {Clutter, GLib, St} = imports.gi;
    const PopupMenu = await import("resource:///org/gnome/shell/ui/popupMenu.js");
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    Main.overview.hide();
    St.Settings.get().uninhibit_animations();
    const roles = [0, 1, 2].map(index => `appindicator-tray-hover-${index}`);
    let clicks = 0;
    const indicators = roles.map((role, index) => {
        const indicator = global.testStatusIcon(tray._button.constructor, role, index > 0);
        indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        if (index === 0)
            indicator.menu.addMenuItem(new PopupMenu.PopupMenuItem("Item"));
        Main.panel.addToStatusArea(role, indicator);
        indicator.container.set_pivot_point(0.25, 0.75);
        return indicator;
    });
    indicators[1].connect("button-press-event", () => {
        clicks++;
        return Clutter.EVENT_STOP;
    });
    settings.set_boolean("tray-overflow-enabled", true);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const time = () => GLib.get_monotonic_time();
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(time(), x, y);
    };
    const box = actor => {
        const [x, y] = actor.get_transformed_position();
        return [x, y, ...actor.get_transformed_size()];
    };
    const cell = index => tray._stashed.get(roles[index])?.cell;
    global.trayHover = {
        indicators,
        cell,
        ready: () => tray._button.mapped && indicators.every((_indicator, index) => cell(index)),
        laidOut: () => indicators.every((_indicator, index) => cell(index).mapped && cell(index).width > 0),
        layout: () => [box(tray._menu.box), ...indicators.flatMap((indicator, index) => [box(cell(index)),
            ...[indicator.container, indicator, indicator.first_child].map(actor => {
                const {x1, y1, x2, y2} = actor.allocation;
                return [x1, y1, x2, y2];
            })])].join(),
        hover: index => {
            const [x, y, width, height] = box(cell(index));
            move(Math.floor(x + width / 2), Math.floor(y + height / 2));
        },
        // Moves onto the part of an enlarged icon above its cell.
        toOverhang: index => {
            const [x, y, width] = box(indicators[index].container);
            const [, cellY] = box(cell(index));
            if (y > cellY - 2)
                return `The icon at ${y} does not reach past its cell at ${cellY}`;
            move(Math.floor(x + width / 2), Math.floor(cellY - 1));
            return true;
        },
        click: () => {
            pointer.notify_button(time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            pointer.notify_button(time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        },
        clicks: () => clicks,
        enlarged: index => indicators[index].container.scale_x > 1.55 &&
            indicators.every((indicator, other) => other === index || indicator.container.scale_x < 1.5),
        // True, or the transforms that are not the ones of the start.
        atRest: () => {
            const looks = indicators.map(({container: {scale_x, scale_y, translation_x, translation_y,
                rotation_angle_z, opacity}}, index) => [scale_x, scale_y, translation_x, translation_y, rotation_angle_z,
                opacity, ...indicators[index].container.get_pivot_point()].join());
            return looks.every(look => look === "1,1,0,0,0,255,0.25,0.75") || looks.join(" ");
        },
        cleanUp: () => {
            St.Settings.get().inhibit_animations();
            indicators.forEach(indicator => indicator.destroy());
            delete global.trayHover;
            return true;
        },
    };
    return true;
};
