# SPDX-License-Identifier: GPL-2.0-or-later
# "Normalize icon sizes" (src/taskbar/iconNormalizer.js): where the content
# of the test icons (tests/shell/js/normalize_icons_1.js, magenta on
# transparency) is drawn on the taskbar, in the folder popup and in the tray
# menu, with each switch off and on.

# shell_value '<js expression>': the string the expression gives.
shell_value() {
    shell_eval "$1" | sed -E "s/^\(true, '\"?(.*[^\"])\"?'\)$/\1/"
}

# normalize_shot <name> <icons expression>: waits until those icons are
# drawn from images loaded at their current size, then takes a screenshot.
normalize_shot() {
    wait_until "return global.normalizeIcons.loaded($2);"
    sleep 0.3  # frames
    screenshot "$1" >/dev/null
}

taskbar_icons='global.normalizeIcons.items().map(item => item._taskbarIcon)'

# icon_content <shot> <on|off> <order> <box>...: the content of the icons in
# the boxes ("x y width height" of their icon containers) of a shot, where
# <order> names the test image of each box (p padded, f full, w wide, o
# off-centre, c window-close-symbolic: the middle half). Off, it is where the
# image has it; on, its longer side fills the box, centred.
icon_content() {
    local shot=$1 mode=$2 order=$3 args=() at x y s
    shift 3
    for ((at = 0; at < ${#order}; at++)); do
        x=$1 y=$2 s=$3
        shift 4
        args+=($((x - 4)) $((y - 4)) $((s + 8)) $((s + 8)))
        case $mode${order:at:1} in
        offp) args+=($((x + s / 8)) $((y + s / 8)) $((s * 3 / 4)) $((s * 3 / 4))) ;;
        offw) args+=($((x + s / 8)) $((y + s * 3 / 8)) $((s * 3 / 4)) $((s / 4))) ;;
        offo) args+=("$x" "$y" $((s * 5 / 8)) $((s * 5 / 8))) ;;
        offc) args+=($((x + s / 4)) $((y + s / 4)) $((s / 2)) $((s / 2))) ;;
        onw) args+=("$x" $((y + s / 3)) "$s" $((s / 3))) ;;
        *) args+=("$x" "$y" "$s" "$s") ;;
        esac
    done
    python3 -I tests/shell/screenshots.py icon-content "$OUT_DIR/$shot.png" "${args[@]}" || exit 1
}

# The test applications leave the app system before the next unit, which may
# take the first installed application (tests/shell/js/tooltip_and_start_menu_styles_1.js).
normalize_apps_gone() {
    wait_until 'return !imports.gi.Shell.AppSystem.get_default().get_installed()
        .some(app => app.get_id()?.startsWith("simple-taskbar-normalize-"));'
}

normalize_icons() {
    test "Check that Normalize icon sizes fills the icon size on the taskbar and moves nothing"
    toggle EnableExtension 1
    check_async "$(js normalize_icons_1)" 30
    local boxes layout clone
    normalize_shot normalize-off "$taskbar_icons"
    read -ra boxes <<<"$(shell_value 'global.normalizeIcons.boxes()')"
    icon_content normalize-off off pfwo "${boxes[@]}"
    layout=$(shell_value 'global.normalizeIcons.layout()')
    check 'ext._settings.set_boolean("normalize-icon-sizes", true); return true;'
    # The full icon is left as it is.
    wait_until "return global.normalizeIcons.transformed($taskbar_icons) === '1011';"
    # The same when the size becomes known while a layout is queued that
    # leaves the icons in their boxes: the icons stayed small then.
    check 'ext._settings.set_boolean("normalize-icon-sizes", false); return true;'
    wait_until "return $taskbar_icons.every(icon => !icon.child_transform_set && icon.has_allocation());"
    check "$taskbar_icons.forEach(icon => icon.queue_relayout());
        ext._settings.set_boolean('normalize-icon-sizes', true);
        return true;"
    wait_until "return global.normalizeIcons.transformed($taskbar_icons) === '1011';"
    normalize_shot normalize-on "$taskbar_icons"
    icon_content normalize-on on pfwo "${boxes[@]}"
    [[ $(shell_value 'global.normalizeIcons.layout()') == "$layout" ]] || { echo "The items moved: $layout" >&2; exit 1; }
    python3 -I tests/shell/screenshots.py same-look "$OUT_DIR/normalize-off.png" "$OUT_DIR/normalize-on.png" \
        "${boxes[@]:4:4}" || exit 1

    test "Check that the icon shadow follows the normalized icon"
    # A sharp green shadow 4 px down shows as a 4 px band under the content;
    # St draws it at size 0, the shader of styleEffectPaint.js above.
    local size x y s
    for size in 0 2; do
        check 'const {GLib} = imports.gi;
            const settings = ext._settings;
            const iconShadow = {color: "rgb(0,255,0)", transparency: 0, size: '"$size"', spread: 1, offset: 4, angle: 180};
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {shadow: {name: "Shadow",
                styles: {"appButtons-buttons-normal": {iconShadow}}}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                iconRestIdle: "user:shadow/appButtons-buttons-normal",
                iconRestRunning: "user:shadow/appButtons-buttons-normal",
            }));
            return true;'
        sleep 1  # restyle
        normalize_shot "normalize-shadow-$size" "$taskbar_icons"
        x=${boxes[0]} y=${boxes[1]} s=${boxes[2]}
        # Padded: under the full box. Wide: under its middle third. The
        # blurred shadow also shows beside the content, so only the rows
        # under the padded icon are checked there: 4 px down and 2 px blur.
        if ((size == 0)); then
            python3 -I tests/shell/screenshots.py icon-shadow "$OUT_DIR/normalize-shadow-$size.png" \
                $((x - 4)) $((y - 4)) $((s + 8)) $((s + 12)) "$x" $((y + s)) "$s" 4 \
                $((boxes[8] - 4)) $((y - 4)) $((s + 8)) $((s + 12)) "${boxes[8]}" $((y + s * 2 / 3)) "$s" 4 || exit 1
        else
            python3 -I tests/shell/screenshots.py icon-shadow "$OUT_DIR/normalize-shadow-$size.png" \
                $((x - 1)) $((y + s)) $((s + 2)) 6 $((x - 1)) $((y + s)) $((s + 2)) 6 || exit 1
        fi
    done
    check 'ext._settings.reset("style-library");
        ext._settings.reset("style-assignments");
        return true;'

    test "Check that a normalized icon follows a new image, the icon size and the icon theme"
    # Images an icon shows within three seconds share one size, so the full
    # image of before keeps the new one at full size until then.
    check 'const state = global.normalizeIcons;
        state.setGicon(state.items()[1], "offset");
        state.setGicon(state.items()[3], "full");
        return true;'
    wait_until "return global.normalizeIcons.transformed($taskbar_icons) === '1110';" 8
    normalize_shot normalize-changed "$taskbar_icons"
    icon_content normalize-changed on pfwf "${boxes[@]}"
    check 'ext._settings.set_int("icon-size", 48); return true;'
    wait_until 'return global.normalizeIcons.boxes().split(" ")[2] === "48";'
    normalize_shot normalize-48 "$taskbar_icons"
    read -ra boxes <<<"$(shell_value 'global.normalizeIcons.boxes()')"
    icon_content normalize-48 on pfwf "${boxes[@]}"
    check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/taskbar/iconNormalizer.js").get_uri()).then(module => {
            global.normalizeIcons.module = module;
        });
        const desktop = new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.normalizeIcons.theme = desktop.get_string("icon-theme");
        desktop.set_string("icon-theme", "hicolor");
        return true;'
    wait_until 'return global.normalizeIcons.module?.measuredIconCount() > 0;'
    # On a screen at scale 2 St looks an icon up by its logical size and that
    # scale; a theme can hold another image for 64 px at scale 1.
    check 'const {Gio, St} = imports.gi;
        const {NormalizedIcon} = global.normalizeIcons.module;
        const lookups = [];
        const {get_for_stage: context} = St.ThemeContext;
        const {lookup_by_gicon_for_scale: lookup} = St.IconTheme.prototype;
        St.ThemeContext.get_for_stage = () => ({scale_factor: 2});
        St.IconTheme.prototype.lookup_by_gicon_for_scale = (_icon, size, scale) => {
            lookups.push(`${size}@${scale}`);
            return null;
        };
        const icon = new St.Icon({gicon: new Gio.ThemedIcon({name: "simple-taskbar-scale-test"}), icon_size: 32});
        try {
            new NormalizedIcon(icon, () => {}).setEnabled(true);
        } finally {
            St.ThemeContext.get_for_stage = context;
            St.IconTheme.prototype.lookup_by_gicon_for_scale = lookup;
            icon.destroy();
        }
        return lookups.join() === "32@2" || `looked up ${lookups}`;'
    normalize_shot normalize-theme "$taskbar_icons"
    icon_content normalize-theme on pfwf "${boxes[@]}"
    check 'new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
        .set_string("icon-theme", global.normalizeIcons.theme);
        ext._settings.reset("icon-size");
        return true;'
    wait_until 'return global.normalizeIcons.boxes().split(" ")[2] === "32";'
    read -ra boxes <<<"$(shell_value 'global.normalizeIcons.boxes()')"

    test "Check that the Magnify clone draws the normalized icon"
    check 'const {Clutter, Gio, GLib} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const state = global.normalizeIcons;
        state.hotCorners = desktop.get_boolean("enable-hot-corners");
        desktop.set_boolean("enable-hot-corners", false);
        [state.pointerX, state.pointerY] = global.get_pointer();
        state.pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        ext._settings.set_string("animate-appicon-hover-animation-type", "magnify");
        const [x, y] = state.items()[0]._taskbarIconContainer.get_transformed_position();
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + 16, y + 16);
        return true;'
    wait_until 'const state = global.normalizeIcons;
        const box = state.cloneIconBox(state.items()[0]);
        const settled = box && box === state.lastClone && Number(box.split(" ")[2]) > 40;
        state.lastClone = box;
        return settled;'
    normalize_shot normalize-magnify "$taskbar_icons"
    read -ra clone <<<"$(shell_value 'global.normalizeIcons.cloneIconBox(global.normalizeIcons.items()[0])')"
    icon_content normalize-magnify on p "${clone[@]}"
    check 'const {Gio, GLib} = imports.gi;
        const state = global.normalizeIcons;
        // Back where it was: the middle of the screen would hover the
        // Alt-Tab popup of a later unit.
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), state.pointerX, state.pointerY);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        ext._settings.reset("animate-appicon-hover-animation-type");
        return true;'
    wait_until 'const state = global.normalizeIcons; return !state.cloneIconBox(state.items()[0]);'

    test "Check that Normalize icon sizes of the folder popup fills its members and leaves the bar alone"
    check_async 'const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const state = global.normalizeIcons;
        const taskbar = ext._core.taskbarController;
        ext._settings.set_boolean("normalize-icon-sizes", false);
        state.setGicon(state.items()[1], "full");
        state.setGicon(state.items()[3], "offset");
        state.folder = taskbar.getAppFolderModel().createFolder(state.ids[0], state.ids[2]);
        await sleep(800);
        const find = (actor, matches) => matches(actor) ? actor :
            actor.get_children().map(child => find(child, matches)).find(Boolean);
        const folder = find(global.stage, actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
        taskbar.toggleAppFolderPopup(folder, folder);
        await sleep(500);
        state.members = () => state.ids.filter((_id, index) => index % 2 === 0).map(id =>
            taskbar._appFolderPopupController._surface?.members.find(entry => entry.item._taskbarApp.get_id() === id)?.item);
        state.memberBoxes = () => state.members().map(item => state.box(item._taskbarIconContainer)).join(" ");
        return state.members().every(Boolean) || "no members";'
    local members folder_icons
    # The bar keeps the full and the off-centre application.
    folder_icons='[...global.normalizeIcons.members(), ...global.normalizeIcons.items().filter(Boolean)]
        .map(item => item._taskbarIcon)'
    wait_until "return global.normalizeIcons.transformed($folder_icons) === '0000';"
    normalize_shot normalize-folder-off "$folder_icons"
    read -ra members <<<"$(shell_value 'global.normalizeIcons.memberBoxes()')"
    read -ra boxes <<<"$(shell_value 'global.normalizeIcons.boxes()')"
    icon_content normalize-folder-off off pw "${members[@]}"
    layout=$(shell_value 'global.normalizeIcons.memberBoxes()')
    check 'ext._settings.set_boolean("app-folder-popup-normalize-icon-sizes", true); return true;'
    wait_until "return global.normalizeIcons.transformed($folder_icons) === '1100';"
    normalize_shot normalize-folder-on "$folder_icons"
    icon_content normalize-folder-on on pw "${members[@]}"
    [[ $(shell_value 'global.normalizeIcons.memberBoxes()') == "$layout" ]] || { echo "The members moved: $layout" >&2; exit 1; }
    # The bar keeps its own switch: its off-centre icon is drawn as before.
    icon_content normalize-folder-on off o "${boxes[@]:4:4}"
    check 'const state = global.normalizeIcons;
        ext._core.taskbarController._appFolderPopupController.close(false);
        return true;'
    # The closed popup goes away in an idle, before its folder may.
    sleep 0.3  # settle
    check 'const state = global.normalizeIcons;
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.folder);
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    check 'return global.normalizeIcons.module.measuredIconCount() === 0;'
    check 'global.normalizeIcons.cleanup(); delete global.normalizeIcons; return true;'
    normalize_apps_gone
}

normalize_tray_icons() {
    test "Check that Normalize icon sizes of the tray menu fills pixmap and named icons"
    toggle EnableExtension 1
    check_async "$(js normalize_icons_1)" 30
    check "$(js normalize_icons_2)"
    local sizes cells icons tray_icons
    sizes=$(shell_value 'global.normalizeTray.sizes()')
    tray_icons='global.normalizeTray.icons'
    check 'const settings = ext._settings;
        settings.set_int("tray-overflow-menu-icon-size", 24);
        settings.set_boolean("tray-overflow-enabled", true);
        return true;'
    wait_until 'return global.normalizeTray.cells().every(cell => cell);'
    check 'const tray = ext._trayOverflowController;
        tray._toggleMenuFrom(tray._button);
        return tray._menu.isOpen;'
    wait_until 'return global.normalizeTray.cells().every(cell => cell.mapped && cell.width > 0) &&
        global.normalizeTray.icons.every(icon => icon.mapped && icon.width === 24);'
    normalize_shot normalize-tray-off "$tray_icons"
    read -ra icons <<<"$(shell_value 'global.normalizeTray.icons.map(icon => global.normalizeIcons.box(icon)).join(" ")')"
    cells=$(shell_value 'global.normalizeTray.cells().map(cell => global.normalizeIcons.box(cell)).join(" ")')
    # The named icon keeps its magenta recolouring.
    icon_content normalize-tray-off off pc "${icons[@]}"
    check 'ext._settings.set_boolean("tray-overflow-menu-normalize-icon-sizes", true); return true;'
    wait_until 'return global.normalizeTray.icons.every(icon => global.normalizeTray.scale(icon) > 1);'
    normalize_shot normalize-tray-on "$tray_icons"
    icon_content normalize-tray-on on pc "${icons[@]}"
    [[ $(shell_value 'global.normalizeTray.cells().map(cell => global.normalizeIcons.box(cell)).join(" ")') == "$cells" ]] ||
        { echo "The tray cells moved: $cells" >&2; exit 1; }

    test "Check that an animated tray icon keeps one size between its frames"
    check_async 'const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const tray = global.normalizeTray;
        const scales = [];
        for (let frame = 0; frame < 12; frame++) {
            tray.setFrame(frame % 2 ? "offset" : "padded");
            await sleep(150);
            scales.push(tray.scale(tray.icons[0]));
        }
        // The first frames teach it both images; from then on one size.
        return new Set(scales.slice(2)).size === 1 || scales.join(" ");' 15
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    check 'return global.normalizeTray.icons.every(icon => !icon.child_transform_set) &&
        global.normalizeTray.sizes() === "'"$sizes"'" || global.normalizeTray.sizes();'
    check 'const tray = global.normalizeTray;
        tray.indicators.forEach(indicator => indicator.destroy());
        global.normalizeIcons.cleanup();
        delete global.normalizeTray;
        delete global.normalizeIcons;
        return true;'
    normalize_apps_gone
}
