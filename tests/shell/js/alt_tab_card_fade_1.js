// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Fades the highlight of an Alt-Tab card in and out on a popup that shows
// what is behind it, and compares every frame as painted with a full redraw:
// outside the card nothing may change. A screenshot draws the whole stage
// again and so never shows what a frame drew in part.
async ext => {
    const {Clutter, Cogl, Gio, GLib, Shell, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const settings = ext._settings;
    const later = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const waitFor = async (name, condition) => {
        for (let attempt = 0; attempt < 200; attempt++) {
            if (condition())
                return;
            await later(25);
        }
        throw new Error(`timed out: ${name}`);
    };
    const backend = global.stage.context.get_backend();
    const keyboard = backend.get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const key = (symbol, state) => keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, state);
    const press = symbol => key(symbol, Clutter.KeyState.PRESSED);
    const release = symbol => key(symbol, Clutter.KeyState.RELEASED);

    // The frames as painted, in the area around the card.
    let area = null;
    let frames = [];
    let painted = 0;
    const paintId = global.stage.connect("after-paint", (_stage, view) => {
        painted++;
        if (!area)
            return;
        const texture = Cogl.Texture2D.new_with_size(backend.get_cogl_context(), area.width, area.height);
        const copy = Cogl.Offscreen.new_with_texture(texture);
        copy.allocate();
        view.get_framebuffer().blit(copy, area.x, area.y, 0, 0, area.width, area.height);
        frames.push(texture);
    });
    const still = async () => {
        for (let seen = -1; seen !== painted;) {
            seen = painted;
            await later(150);
        }
    };
    const pixels = async texture => {
        const pixbuf = await new Promise((resolve, reject) => Shell.Screenshot.composite_to_stream(texture, 0, 0,
            area.width, area.height, 1, null, 0, 0, 1, Gio.MemoryOutputStream.new_resizable(), (_source, result) => {
                try {
                    resolve(Shell.Screenshot.composite_to_stream_finish(result));
                } catch (error) {
                    reject(error);
                }
            }));
        return {data: pixbuf.get_pixels(), rowstride: pixbuf.rowstride, channels: pixbuf.n_channels};
    };
    // The largest difference of two frames outside the card.
    const difference = (one, other, card) => {
        let largest = 0;
        for (let y = 0; y < area.height; y++) {
            for (let x = 0; x < area.width; x++) {
                if (x >= card.x1 && x < card.x2 && y >= card.y1 && y < card.y2)
                    continue;
                const at = y * one.rowstride + x * one.channels;
                for (let channel = 0; channel < 3; channel++)
                    largest = Math.max(largest, Math.abs(one.data[at + channel] - other.data[at + channel]));
            }
        }
        return largest;
    };

    const inhibited = !St.Settings.get().enable_animations;
    if (inhibited)
        St.Settings.get().uninhibit_animations();
    const backdrop = new St.Widget({style: "background-color: rgb(0,0,200);", width: global.stage.width,
        height: global.stage.height});
    Main.uiGroup.add_child(backdrop);
    // Half white over blue. The shadow of the card has that colour, so only
    // its reach shows, in the area each frame draws again.
    const white = {source: "custom", color: "rgb(255,255,255)", transparency: 50};
    const card = {background: white, radius: 14,
        shadow: {color: "rgb(128,128,228)", transparency: 90, size: 24, spread: 0, offset: 0, angle: 180}};
    const looks = {
        acrylic: {background: white, highlightEffect: {id: "acrylic", options: {}}},
        blur: {background: white, blur: {enabled: true, radius: 30, mode: "dynamic"}},
    };
    const wrong = [];
    try {
        Main.overview.hide();
        await waitFor("the overview to close", () => !Main.overview.visible);
        for (const [name, popupStyle] of Object.entries(looks)) {
            const set = styles.normalizeSet({name: "Fade", partsRevision: styles.SET_PARTS_REVISION,
                styles: {"altTab-popups-normal": popupStyle, "altTab-cards-hover": card}});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {fade: set}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", styles.setAssignments("user:fade", set)));
            await still();
            press(Clutter.KEY_Alt_L);
            press(Clutter.KEY_Tab);
            release(Clutter.KEY_Tab);
            const controller = ext._gridAltTabController;
            await waitFor("the switcher", () => controller._popup?._switcherList?.mapped &&
                controller._popup.opacity === 255);
            const list = controller._popup._switcherList;
            list.highlight(0);
            await still();
            const [x, y] = list.cards[0].get_transformed_position();
            const [width, height] = list.cards[0].get_transformed_size();
            const [left, top] = list.get_transformed_position();
            const reach = 60;
            area = {x: Math.round(Math.max(left, x - reach)), y: Math.round(Math.max(top, y - reach))};
            area.width = Math.round(Math.min(left + list.width, x + width + reach)) - area.x;
            area.height = Math.round(Math.min(top + list.height, y + height + reach)) - area.y;
            const box = {x1: x - area.x - 1, y1: y - area.y - 1, x2: x + width - area.x + 1, y2: y + height - area.y + 1};
            for (const index of [-1, 0]) {
                frames = [];
                list.highlight(index);
                await still();
                const fade = frames;
                frames = [];
                global.stage.queue_redraw();
                await still();
                const whole = await pixels(frames.at(-1));
                const steps = [];
                for (const frame of fade)
                    steps.push(difference(await pixels(frame), whole, box));
                // The first frames of a fade are enough, however few a loaded machine paints.
                if (fade.length < 2 || steps.some(step => step > 4))
                    wrong.push(`${name} ${index < 0 ? "out" : "in"}: ${steps.join()}`);
            }
            area = null;
            press(Clutter.KEY_Escape);
            release(Clutter.KEY_Escape);
            release(Clutter.KEY_Alt_L);
            await waitFor("the switcher to close", () => !controller._popup);
        }
    } finally {
        release(Clutter.KEY_Alt_L);
        global.stage.disconnect(paintId);
        backdrop.destroy();
        if (inhibited)
            St.Settings.get().inhibit_animations();
        settings.reset("style-library");
        settings.reset("style-assignments");
    }
    return wrong.length ? wrong.join("; ") : true;
}
