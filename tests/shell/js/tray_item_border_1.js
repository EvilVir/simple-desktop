// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a tray item state with Background off and a Border draws its
// border over a Normal without one (fix list F64). global.trayBorder: the
// cell, hover(), drawn(), quit() (destroys the indicator) and cleanUp().
async ext => {
    const {Clutter, GLib, St} = imports.gi;
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {b: {name: "B", styles: {
        "trayPopups-trayItems-hover": {border: {source: "custom", color: "rgb(255,230,0)", width: 4, transparency: 0}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        trayItemHover: "user:b/trayPopups-trayItems-hover",
    }));
    const role = "appindicator-tray-border";
    const indicator = global.testStatusIcon(tray._button.constructor, role, true);
    indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea(role, indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    global.trayBorder = {
        cell: () => tray._stashed.get(role)?.cell,
        hover: () => {
            const cell = global.trayBorder.cell();
            const [x, y] = cell.get_transformed_position();
            const [width, height] = cell.get_transformed_size();
            move(Math.floor(x + width / 2), Math.floor(y + height / 2));
            return true;
        },
        leave: () => {
            move(5, Math.floor(global.stage.height / 2));
            return true;
        },
        // St draws an inset line only over a border width, a gradient or a
        // fill it can see (st-theme-node-drawing.c).
        drawn: () => {
            const cell = global.trayBorder.cell();
            const node = cell.get_theme_node();
            const [gradient] = node.get_background_gradient();
            const shadow = node.get_box_shadow();
            const seen = gradient !== St.GradientType.NONE || node.get_background_color().alpha > 0 ||
                node.get_border_width(St.Side.TOP) > 0;
            return Boolean(shadow?.inset) && seen ||
                JSON.stringify({style: cell.get_style(), shadow: Boolean(shadow), seen});
        },
        quit: () => indicator.destroy(),
        cleanUp: () => {
            settings.set_boolean("tray-overflow-enabled", false);
            settings.reset("style-library");
            settings.reset("style-assignments");
            delete global.trayBorder;
            return true;
        },
    };
    return true;
};
