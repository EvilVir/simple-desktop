// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the notification badge border does not scale during animations
ext => {
    const {Clutter, Gio, GLib, Graphene, St} = imports.gi;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    global.testBadgeBorder = {
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps"),
        pointer: global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE),
        folderId: null,
        measure(item, entry = null) {
            const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const badge = item._taskbarNotificationBadge;
            const label = item._taskbarNotificationBadgeLabel;
            const container = entry?.cloneContainer ?? entry?.container ?? null;
            if (badge.get_opacity_override() === 0) {
                let candidates = [];
                if (container && entry?.clone) {
                    const kids = container.get_children();
                    const idx = kids.indexOf(entry.clone);
                    candidates = idx >= 0 ? kids.slice(idx + 1) : kids;
                } else {
                    const walk = a => {
                        for (const c of a.get_children()) {
                            if (c === item._taskbarIconClickTarget)
                                continue;
                            candidates.push(c);
                            walk(c);
                        }
                    };
                    walk(item._taskbarIconContainer);
                }
                const copy = candidates.find(a =>
                    a instanceof St.Widget && a.mapped && a.visible && a.opacity > 0 &&
                    a.get_theme_node().get_border_width(St.Side.TOP) > 0
                );
                const labelClone = candidates.find(a =>
                    a instanceof Clutter.Clone && a.source === label &&
                    a.mapped && a.visible && a.opacity > 0
                );
                if (!copy)
                    return {error: "badge hidden without visible border copy"};
                const borderCss = copy.get_theme_node().get_border_width(St.Side.TOP) / themeScale;
                const [rawW] = copy.get_size();
                const [stageW] = copy.get_transformed_size();
                return {
                    actor: "copy",
                    borderWidth: borderCss * (stageW / rawW),
                    stageWidth: stageW,
                    hasLabel: Boolean(labelClone),
                };
            }
            const borderCss = badge.get_theme_node().get_border_width(St.Side.TOP) / themeScale;
            const [rawW] = badge.get_size();
            let stageW;
            if (entry?.clone && entry.source?.contains(badge)) {
                const [srcW, srcH] = entry.source.get_size();
                const [cloneW, cloneH] = entry.clone.get_size();
                const sx = srcW > 0 ? cloneW / srcW : 1;
                const sy = srcH > 0 ? cloneH / srcH : 1;
                const map = (x, y) => {
                    const p = badge.apply_relative_transform_to_point(
                        entry.source, new Graphene.Point3D({x, y, z: 0}));
                    return entry.clone.apply_transform_to_point(
                        new Graphene.Point3D({x: p.x * sx, y: p.y * sy, z: 0}));
                };
                const p0 = map(0, 0);
                const p1 = map(rawW, 0);
                stageW = Math.hypot(p1.x - p0.x, p1.y - p0.y);
            } else {
                [stageW] = badge.get_transformed_size();
            }
            return {
                actor: "badge",
                borderWidth: borderCss * (stageW / rawW),
                stageWidth: stageW,
                hasLabel: Boolean(label.mapped && label.visible),
            };
        },
    };
    desktop.set_boolean("enable-hot-corners", false);
    Main.overview.hide();
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]);
    settings.set_string("combine-app-buttons-mode", "always");
    settings.set_string("animate-appicon-hover-animation-type", "magnify");
    settings.set_value("animate-appicon-hover-animation-zoom",
        new GLib.Variant("a{sd}", {simple: 2.0, ripple: 2.0, magnify: 2.0}));
    settings.set_boolean("show-notification-badges", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {badgeborder: {
        name: "Badge border test",
        styles: {
            "appButtons-badges-normal": {
                background: {source: "custom", color: "rgb(224,27,36)", transparency: 0},
                border: {source: "custom", color: "rgb(0,255,0)", width: 2, transparency: 0},
                text: {source: "custom", color: "rgb(255,255,255)"},
            },
        },
    }}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        notificationBadges: "user:badgeborder/appButtons-badges-normal",
    }));
    ext._overlayModel._handleLauncherUpdate("badge-border-test", new GLib.Variant("(sa{sv})", [
        "application://org.gnome.Calculator.desktop",
        {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
    ]));
    return true;
};
