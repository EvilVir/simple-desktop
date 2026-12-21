// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the spark of the attention border can take the dominant color of the icon
async () => {
    const {GdkPixbuf, GLib, St} = imports.gi;
    const Cairo = imports.cairo;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string("window-attention-action", "mark");
    // The border of the style is red; the spark takes the source it names.
    const useSource = async (source, color) => {
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
            "appButtons-buttons-attention": {
                border: {source: "custom", color: "rgb(200,10,10)", width: 2},
                options: {"window-attention-spark-enabled": true, "window-attention-spark-glow": 0,
                    "window-attention-spark-size": 8, "window-attention-spark-trail": 100,
                    "window-attention-spark-color": color, "window-attention-spark-color-source": source},
            },
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            attention: "user:att/appButtons-buttons-attention",
        }));
        await sleep(400);
        control.syncItem(item);
        await sleep(100);
    };
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[1]);
    control._attentionModel = {
        hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = () => [{marked: true}];
    const border = item._taskbarAttentionBorder;
    // The color the lap paints at its middle, read from the pixels the border
    // draws: the mean of the opaque ones, as [red, green, blue].
    const painted = () => {
        border.stop();
        border._lapDuration = 1000;
        border._elapsed = 500;
        const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, 160, 160);
        const cr = new Cairo.Context(surface);
        border._paintLap(cr, 160, 160, 10, border._color.map(value => value / 255));
        cr.$dispose();
        const [fd, path] = GLib.file_open_tmp("spark-XXXXXX.png");
        GLib.close(fd);
        surface.writeToPNG(path);
        surface.finish();
        const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
        GLib.unlink(path);
        const data = pixbuf.get_pixels();
        const sum = [0, 0, 0];
        let count = 0;
        for (let row = 0; row < pixbuf.get_height(); row++) {
            for (let column = 0; column < pixbuf.get_width(); column++) {
                const at = row * pixbuf.get_rowstride() + column * pixbuf.get_n_channels();
                if (data[at + 3] < 230)
                    continue;
                count++;
                for (let channel = 0; channel < 3; channel++)
                    sum[channel] += data[at + channel];
            }
        }
        return count ? sum.map(value => Math.round(value / count)) : null;
    };
    const near = (a, b) => a && b && a.every((value, index) => Math.abs(value - b[index]) <= 8);
    const iconColors = taskbar._appearanceController._iconColors;

    await useSource("dominant", "");
    const hex = iconColors.getColor(item._taskbarApp);
    const dominant = hex && [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
    const red = [200, 10, 10];
    const dominantOk = Boolean(dominant) && !near(dominant, red) &&
        JSON.stringify(border._sparkColor) === JSON.stringify([...dominant, 1]);
    const dominantPixels = painted();

    // Another icon theme changes the colour, and the spark follows it.
    const extract = iconColors._extractColor;
    iconColors._extractColor = () => "#2060ff";
    St.TextureCache.get_default().emit("icon-theme-changed");
    await sleep(200);
    const followed = JSON.stringify(border._sparkColor) === "[32,96,255,1]" && near(painted(), [32, 96, 255]);
    iconColors._extractColor = extract;
    iconColors._colors.clear();

    // Custom keeps the colour of the style, or the border while it is empty.
    await useSource("custom", "#ff2040");
    const customPixels = painted();
    await useSource("custom", "");
    const emptyPixels = painted();

    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    await sleep(300);
    for (const key of ["style-assignments", "style-library", "window-attention-action"])
        settings.reset(key);
    global.settings.set_strv("favorite-apps", favorites);
    const ok = dominantOk && near(dominantPixels, dominant) && followed &&
        near(customPixels, [255, 32, 64]) && near(emptyPixels, red);
    return ok || JSON.stringify({dominant, dominantOk, dominantPixels, followed, customPixels, emptyPixels});
};
