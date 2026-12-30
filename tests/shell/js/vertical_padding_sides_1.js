// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that on a taskbar at the left Top and Bottom of a padding of the
// other buttons move their own side of the content in place of the bar
// padding of 3 (Activities and the System menu), and that Left and Right,
// whose rows are hidden there, draw nothing; and that the bar padding of a
// built-in set (4 0 4 16 on a bar at the bottom) turns with a bar at the left
// or right, whose System menu opens beside it
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // Moving the bar makes a new settings object and disposes the old one.
    const settings = () => ext._settings;
    const position = settings().get_string("panel-position");
    const autohide = settings().get_boolean("panel-autohide-enabled");
    const failures = [];
    // Top, right, bottom and left gaps from a button to the content of its child.
    const gaps = button => {
        const child = button.get_first_child();
        const box = child.get_allocation_box();
        const content = child.get_theme_node().get_content_box(box);
        return [box.y1 + content.y1, button.width - (box.x1 + content.x2),
            button.height - (box.y1 + content.y2), box.x1 + content.x1].map(Math.round);
    };
    const apply = async padding => {
        settings().set_string("style-library", JSON.stringify({version: 2, sets: {p: {name: "P", styles: {
            "otherButtons-buttons-normal": {padding},
        }}}}));
        settings().set_value("style-assignments", new GLib.Variant("a{ss}",
            {menuButtonRest: "user:p/otherButtons-buttons-normal", plainButtonRest: "user:p/otherButtons-buttons-normal"}));
        await sleep(1200);
    };
    const reset = async () => {
        settings().reset("style-library");
        settings().reset("style-assignments");
        await sleep(800);
    };
    try {
        Main.overview.hide();
        settings().set_boolean("panel-autohide-enabled", false);
        settings().set_string("panel-position", "left");
        await sleep(2500);
        await reset();
        const activities = Main.panel.statusArea.activities;
        const system = Main.panel.statusArea.quickSettings;
        const start = gaps(activities);
        const systemStart = gaps(system);
        await apply({top: 3, right: 0, bottom: 3, left: 0});
        if (gaps(activities).join() !== start.join())
            failures.push(`Activities at the start padding ${gaps(activities)} instead of ${start}`);
        await apply({top: 10, right: 6, bottom: 2, left: 4});
        const grown = gaps(activities).map((gap, side) => gap - start[side]);
        if (grown.join() !== "7,0,-1,0")
            failures.push(`Activities gaps ${gaps(activities)} from ${start}, grown ${grown} instead of 7,0,-1,0`);
        const system10 = gaps(system);
        const systemGrown = system10.map((gap, side) => gap - systemStart[side]);
        if (system10[0] !== 10 || system10[2] !== 2 || systemGrown[1] !== 0 || systemGrown[3] !== 0)
            failures.push(`System menu gaps ${system10} from ${systemStart} instead of top 10, bottom 2, sides as before`);
        for (const edge of ["left", "right"]) {
            settings().set_string("panel-position", edge);
            await sleep(2000);
            settings().set_value("style-assignments", new GLib.Variant("a{ss}",
                {taskbar: "builtin:darkAcrylic/taskbar-bar-normal"}));
            await sleep(1000);
            const {crossPadding, _panelBoxes: boxes} = ext._primaryPanelController._buttonPaddingController;
            const ends = [boxes[0].get_style(), boxes.at(-1).get_style()].join(" ");
            const menu = Main.panel.statusArea.quickSettings.menu;
            menu.open(false);
            await sleep(300);
            const span = actor => {
                const [x] = actor.get_transformed_position();
                return [x, x + actor.get_transformed_size()[0]];
            };
            const [bar, box] = [span(Main.panel), span(menu.box)];
            const overlap = Math.min(bar[1], box[1]) - Math.max(bar[0], box[0]);
            menu.close(false);
            if (crossPadding.join() !== "4,4" || ends !== "padding-top: 16px; padding-bottom: 0px;" || overlap > 0)
                failures.push(`Dark Acrylic at the ${edge}: across ${crossPadding}, ends ${ends}, System menu overlap ${overlap}`);
            await reset();
        }
    } finally {
        await reset();
        settings().set_string("panel-position", position);
        settings().set_boolean("panel-autohide-enabled", autohide);
        await sleep(2500);
    }
    return failures.length ? failures.join("; ") : true;
}
