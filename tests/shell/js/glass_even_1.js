// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Glass draws the same rim on every element over an even backdrop
async ext => {
    const {GLib} = imports.gi;
    const settings = ext._settings;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const [styles, groups, paint] = await Promise.all([load("src/shared/styles.js"),
        load("src/shared/styleGroupData.js"), load("src/shared/highlightEffectPaint.js")]);
    // The surfaces of tests/shell/js/background_off_surfaces_1.js, over one
    // colour. Every style draws the same Glass and the same half transparent
    // black, as a gradient that is painted (its midpoint is not 50). The
    // items of the folder popup have a shadow, which its list makes room for.
    const off = global.testBgOff;
    off.backdrop.destroy_all_children();
    off.backdrop.set_style("background-color: #5a5a5a;");
    const black = {source: "custom", color: "rgb(0,0,0)"};
    const apply = (effect, color) => {
        const raw = Object.fromEntries(groups.GROUP_STYLES.map(({id}) => [id, {
            highlightEffect: {id: effect},
            border: {...black, transparency: 100, width: 1},
            background: {source: "custom", color,
                gradient: {source: "custom", color, enabled: true, angle: 180, midpoint: 20}},
        }]));
        raw["appPopups-items-normal"].shadow = {...black, transparency: 75, size: 0, spread: 4, offset: 0, angle: 180};
        const set = styles.normalizeSet({name: "Even", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {even: set}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:even", set)));
        return true;
    };
    apply("liquid-glass", "rgba(0,0,0,0.5)");
    const box = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()].map(Math.round).join(":");
    // The surface that shows and, with the bar, a button of each kind on it.
    global.testGlassEven = name => {
        if (name === "full")
            return `full:full:${box(Main.panel)}`;
        const boxes = [`${name}:${name}:${box(off.actors[name])}`];
        if (name === "bar") {
            const item = ext._core.taskbarController.getOrderedApplicationItems().find(actor => actor.mapped);
            boxes.push(`bar:appButton:${box(item._taskbarHighlight)}`);
            boxes.push(`bar:startButton:${box(ext._core.startButtonController._elementLayer)}`);
        }
        return boxes.join(" ");
    };
    // Whether a redraw of only the ring between the edge of a surface and its
    // content reaches the rim, which is drawn with the content.
    global.testGlassEven.redrawn = name => {
        const layer = off.actors[name];
        const owner = paint.highlightEffectOn(layer).rimOwner;
        const volume = owner.get_paint_volume();
        return volume.get_width() >= layer.width && volume.get_height() >= layer.height ||
            `${name}: ${[volume.get_width(), volume.get_height()]} of ${[layer.width, layer.height]}`;
    };
    // Acrylic takes the saturation out of a color it lies over, not of one
    // that lies over it.
    global.testGlassEven.acrylic = () => apply("acrylic", "rgba(200,60,20,0.5)");
    return true;
};
