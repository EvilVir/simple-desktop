// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Acrylic sets draw Acrylic and no blur on every bar and popup
async ext => {
    const {GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    // A new bar position builds the extension again, with new settings.
    const settings = () => ext._settings;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const [styles, paint, thumbnails, windowPopups] = await Promise.all([load("src/shared/styles.js"),
        load("src/shared/highlightEffectPaint.js"), load("src/windowSwitching/windowThumbnailStyle.js"),
        load("src/shared/styleOptionPages/windowPopups.js")]);
    // The surfaces of tests/shell/js/background_off_surfaces_1.js open and
    // close each bar and popup and keep the actor that draws it.
    const surfaces = global.testBgOff;
    const state = global.testAcrylicSurfaces = {rects: []};
    const library = () => styles.parseLibrary(settings().get_string("style-library"));
    state.apply = id => {
        const ref = styles.builtinSetRef(id);
        styles.applySet(settings(), ref, styles.librarySet(library(), ref));
        return true;
    };
    // The bar of a set as its glass alone: the colour, transparency and
    // Acrylic. The set draws the rest on top of it: the border and the glow
    // cover the outermost pixels, the gradient gives each row a colour of its
    // own, and the blur also takes in the shadow beside the bar. The set
    // stays changed until restore.
    const storeLibrary = next => settings().set_string("style-library", styles.serializeLibrary(next));
    state.applyGlass = id => {
        const ref = styles.builtinSetRef(id);
        const set = styles.librarySet(library(), ref);
        const own = set.styles["taskbar-bar-normal"];
        const bar = {...own, border: {source: "theme"}, glow: null, shadow: null,
            background: {...own.background, gradient: {...own.background.gradient, enabled: false}}};
        storeLibrary(styles.putSet(library(), ref,
            {...set, styles: {...set.styles, "taskbar-bar-normal": bar}}));
        return state.apply(id);
    };
    state.restore = id => {
        storeLibrary(styles.restoreSet(library(), styles.builtinSetRef(id)));
        return true;
    };
    // The native blurs that show (nativeBlurSurface.js), anywhere.
    const blurs = () => {
        const found = [];
        const walk = actor => {
            if (!actor.mapped)
                return;
            if (actor.get_effects().some(effect => effect instanceof Shell.BlurEffect && effect.enabled))
                found.push(`${actor.constructor.name}@${actor.get_transformed_position().map(Math.round)}`);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return found;
    };
    // The close buttons of a window preview popup that sit on the wrong side
    // of its box for the corner of their style. The first preview of a
    // session once kept its button where the layer of the buttons starts:
    // the icon, loaded after the first layout, laid the button out again in
    // the same place, which does not sync it.
    const misplacedCloseButtons = box => {
        const corner = thumbnails.closeButtonCorner(settings(), windowPopups.WINDOW_CLOSE_BUTTON_KEYS);
        const [boxX, boxY] = box.get_transformed_position();
        const [boxWidth, boxHeight] = box.get_transformed_size();
        const found = [];
        const walk = actor => {
            if (actor.has_style_class_name?.("simple-taskbar-preview-close-enhanced") && actor.mapped) {
                const [x, y] = actor.get_transformed_position();
                const [width, height] = actor.get_transformed_size();
                const left = x + width / 2 < boxX + boxWidth / 2;
                const top = y + height / 2 < boxY + boxHeight / 2;
                found.push(left === corner.left && top === !corner.bottom ? "placed" : [x, y].map(Math.round).join(","));
            }
            actor.get_children().forEach(walk);
        };
        walk(box);
        return found;
    };
    // The surface shows Acrylic without grain on the actor that draws it,
    // painted in its next frame, and no blur shows.
    state.check = async name => {
        // A set just applied can still be restyling a popup that opens
        // (the overflow once was not shown yet): it gets a second try.
        try {
            await surfaces.surfaces[name].show();
        } catch {
            surfaces.surfaces[name].hide();
            await sleep(1000);
            await surfaces.surfaces[name].show();
        }
        const actor = surfaces.actors[name];
        let effect = null;
        for (let wait = 0; wait < 20; wait++) {
            effect = paint.highlightEffectOn(actor);
            if (effect?.strength === 1)
                break;
            await sleep(50);
        }
        const before = effect?.paints ?? 0;
        actor.queue_redraw();
        for (let wait = 0; wait < 20 && effect && effect.paints === before; wait++)
            await sleep(50);
        const result = {
            effect: effect?.definition.id, strength: effect?.strength, grain: effect?.options.grain,
            painted: (effect?.paints ?? 0) > before, blurs: blurs(),
        };
        if (name === "preview")
            result.close = misplacedCloseButtons(actor);
        surfaces.surfaces[name].hide();
        await sleep(300);
        return (result.effect === "acrylic" && result.strength === 1 && result.grain === 0 && result.painted &&
            !result.blurs.length && (!result.close || (result.close.length &&
                result.close.every(place => place === "placed")))) || `${name}: ${JSON.stringify(result)}`;
    };

    const rect = (box, color) => {
        const [x, y, width, height] = box;
        const actor = new St.Widget({x: x - 40, y: y - 40, width: width + 80, height: height + 80,
            style: `background-color: ${color};`});
        // Over the striped backdrop of the surfaces, under the tooltip.
        Main.layoutManager.uiGroup.insert_child_above(actor, surfaces.backdrop);
        state.rects.push(actor);
    };
    // A tooltip over black, then moved the way it follows a magnified icon
    // (a translation, taskbarTooltipController.js:_moveTooltip) over white
    // beside it:
    // its one material copies what is behind it where it is now.
    // Leftwards: the headless session shows a notification banner at the
    // right, which would cover the white.
    state.tooltipShift = -200;
    state.showTooltip = async () => {
        state.bannerBlocked = Main.messageTray.bannerBlocked;
        Main.messageTray.bannerBlocked = true;
        await surfaces.surfaces.tooltip.show();
        const label = surfaces.actors.tooltip;
        const [x, y] = label.get_transformed_position();
        const [width, height] = label.get_transformed_size();
        state.tooltipBox = [x, y, width, height].map(Math.round);
        rect(state.tooltipBox, "#000000");
        rect([state.tooltipBox[0] + state.tooltipShift, ...state.tooltipBox.slice(1)], "#ffffff");
        state.tooltipEffect = paint.highlightEffectOn(label);
        await sleep(400);
        return state.tooltipEffect?.definition.id === "acrylic" || "The tooltip draws no Acrylic";
    };
    state.moveTooltip = async () => {
        const tooltips = ext._core.windowPreviews._tooltipController;
        const label = surfaces.actors.tooltip;
        const [x, y] = [label.x, label.y];
        for (let step = 1; step <= 4; step++) {
            tooltips._moveTooltip(x + state.tooltipShift * step / 4, y, false);
            await sleep(60);
        }
        await sleep(300);
        const effect = paint.highlightEffectOn(label);
        return (effect === state.tooltipEffect && label.translation_x === state.tooltipShift) ||
            `The tooltip moved by ${label.translation_x} with ${effect === state.tooltipEffect ? "its" : "another"} material`;
    };
    state.hideTooltip = () => {
        Main.messageTray.bannerBlocked = state.bannerBlocked;
        surfaces.surfaces.tooltip.hide();
        state.rects.forEach(actor => actor.destroy());
        state.rects = [];
        return true;
    };
    // The bar at a screen edge over a backdrop that covers the screen under
    // the chrome: even white, or a fine grid of black lines 2 px wide every
    // 6 px (sharp detail, as text and the edges of buttons are). Gives the
    // box of the bar.
    state.barOver = async (kind, position) => {
        state.dropScreenBackdrop();
        if (settings().get_string("panel-position") !== position) {
            settings().set_string("panel-position", position);
            await sleep(1500);
        }
        // Over every monitor: what is beside the bar on a monitor next to
        // its own is as even as the rest.
        const [stageWidth, stageHeight] = [global.stage.width, global.stage.height];
        const backdrop = new St.Widget({x: 0, y: 0, width: stageWidth, height: stageHeight,
            style: "background-color: #ffffff;"});
        if (kind === "grid") {
            for (let x = 0; x < stageWidth; x += 6) {
                backdrop.add_child(new St.Widget({x, y: 0, width: 2, height: stageHeight,
                    style: "background-color: #000000;"}));
            }
            for (let y = 0; y < stageHeight; y += 6) {
                backdrop.add_child(new St.Widget({x: 0, y, width: stageWidth, height: 2,
                    style: "background-color: #000000;"}));
            }
        }
        // Over the windows, under the bars. A new position builds the bars
        // again, so this runs once the surfaces have gone.
        Main.layoutManager.uiGroup.insert_child_above(backdrop, global.window_group);
        state.screenBackdrop = backdrop;
        const bar = Main.panel;
        await sleep(600);
        const [x, y] = bar.get_transformed_position();
        const [width, height] = bar.get_transformed_size();
        return [x, y, width, height].map(Math.round).join(",");
    };
    state.dropScreenBackdrop = () => {
        state.screenBackdrop?.destroy();
        state.screenBackdrop = null;
        return true;
    };
    state.cleanUp = () => {
        state.dropScreenBackdrop();
        settings().reset("panel-position");
        state.rects.forEach(actor => actor.destroy());
        delete global.testAcrylicSurfaces;
        return true;
    };
    return true;
};
