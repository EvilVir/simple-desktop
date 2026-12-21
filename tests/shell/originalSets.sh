# SPDX-License-Identifier: GPL-2.0-or-later
# Original Dark and Original Light (src/shared/builtinOriginalSets.js) draw
# the panel like a fresh install under their system theme: at rest and with
# an application button hovered, the screenshots match to the pixel.

# original_look <variant> <set id> <color scheme>: screenshots of the panel
# without a style and with the set, compared inside the panel.
original_look() {
    gsettings set org.gnome.desktop.interface color-scheme "$3"
    sleep 1.5  # settle
    check 'return global.testOriginal.themeIs(ext, "'"$3"'");'
    clock_still 20
    check 'global.testOriginal.rest(); return true;'
    sleep 1.0  # settle
    screenshot "original-$1-fresh-rest" >/dev/null
    check 'return global.testOriginal.hover(ext);'
    sleep 1.2  # settle
    screenshot "original-$1-fresh-hover" >/dev/null
    check 'global.testOriginal.rest(); return global.testOriginal.apply(ext, "'"$2"'");'
    sleep 1.0  # settle
    screenshot "original-$1-set-rest" >/dev/null
    check 'return global.testOriginal.hover(ext);'
    sleep 1.2  # settle
    screenshot "original-$1-set-hover" >/dev/null
    local box
    box=$(shell_eval 'global.testOriginal.panelBox()')
    [[ $box =~ ([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+) ]] || { echo "No panel box: $box" >&2; exit 1; }
    check 'global.testOriginal.rest();
        for (const key of ["style-assignments", "style-library"])
            ext._settings.reset(key);
        return true;'
    sleep 1.0  # settle
    python3 -I tests/shell/screenshots.py same-look \
        "$OUT_DIR/original-$1-fresh-rest.png" "$OUT_DIR/original-$1-set-rest.png" \
        "$OUT_DIR/original-$1-fresh-hover.png" "$OUT_DIR/original-$1-set-hover.png" ${BASH_REMATCH[1]} || exit 1
}

original_sets() {
    test "Check that Original Dark and Original Light draw the panel like a fresh install"
    toggle EnableExtension 1
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
        const {Clutter, GLib} = imports.gi;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        // The first motions of a new virtual pointer can stop short.
        const move = (x, y) => {
            for (let step = 0; step < 3; step++)
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        };
        const panel = () => ext._core.taskbarController.getOrderedApplicationItems()
            .find(item => item.mapped)?.get_parent();
        // The pointer goes back where it was: later tests hover what lies
        // under it (an Alt-Tab card in the middle of the screen).
        const [startX, startY] = global.get_pointer();
        global.testOriginal = {
            restore: () => move(startX, startY),
            themeIs: (state, scheme) => {
                const light = Main.panel.has_style_class_name("simple-taskbar-theme-light");
                return light === (scheme === "prefer-light") || `light panel: ${light}`;
            },
            rest: () => move(Math.round(global.stage.width / 2), Math.round(global.stage.height / 3)),
            hover: state => {
                const item = state._core.taskbarController.getOrderedApplicationItems().find(app => app.mapped);
                if (!item)
                    return "no application button";
                const [x, y] = item.get_transformed_position();
                const [width, height] = item.get_transformed_size();
                move(Math.round(x + width / 2), Math.round(y + height / 2));
                return true;
            },
            apply: (state, id) => {
                const ref = styles.builtinSetRef(id);
                const set = styles.librarySet(styles.parseLibrary(state._settings.get_string("style-library")), ref);
                if (!set)
                    return `no set ${id}`;
                styles.applySet(state._settings, ref, set);
                return true;
            },
            panelBox: () => {
                const [x, y] = Main.panel.get_transformed_position();
                const [width, height] = Main.panel.get_transformed_size();
                return [x, y, width, height].map(Math.round).join(" ");
            },
        };
        return Boolean(panel()) || "no application button";'
    original_look dark originalDark prefer-dark
    original_look light originalLight prefer-light
    gsettings reset org.gnome.desktop.interface color-scheme
    check 'global.testOriginal.restore(); delete global.testOriginal; return true;'
    sleep 0.5  # settle
    toggle DisableExtension 2
}
