# SPDX-License-Identifier: GPL-2.0-or-later
attention_animations() {
    # The Attention style of an icon is its mark and picks its animation: every
    # click animation and the old motions play on application buttons, the spark
    # runs around the mark in the border color of the style, and a folder popup
    # member plays the animation of the folder items' Attention style. Window
    # cards and Start menu apps play through the same player.
    test "Check the Attention animations, spark and mark on app buttons and folder items"
    toggle EnableExtension 1
    check_async "$(js attention_animations_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_timing() {
    # With no interval the next play starts as the previous one ends, one at a
    # time, and Animation None, whose play takes no time, ends the plays
    # instead of restarting at once. Focus takes the mark and stops them.
    test "Check that the Attention animation repeats back to back with no interval and stops on focus"
    toggle EnableExtension 1
    check_async "$(js attention_timing_1)" 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_box_move() {
    # A layout change moves the taskbar to another box of the panel: the apps
    # to the left or the center, as a built-in set can do. It leaves the stage
    # for that, with whatever draws its items elsewhere: Shell crashed while
    # an app wanted attention.
    test "Check that the taskbar moves to another panel box while an app wants attention"
    local calculator editor name
    # The windows open first, as in folder_item_attention_orders.
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_until 'return global.display.get_tab_list(0, null).length === 2;' 20
    toggle EnableExtension 1
    check_async "$(js attention_box_move_1)" 20
    for name in ${BOX_MOVES:-jump jumpMagnify spark simple magnify neighbour preview appear leave folder}; do
        check_async "return await global.testBoxMove.move(\"$name\");" 30
    done
    # Disabled while the animation runs, and enabled again for the clean-up.
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    sleep 0.3  # settle
    toggle EnableExtension 1
    check_async 'return await global.testBoxMove.finish();' 20
    kill "$calculator" "$editor"
    wait "$calculator" "$editor" || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_style() {
    # While its mark shows, an app button takes the text colour and the padding
    # of the Attention style, and gives them back when the mark goes.
    test "Check that the Attention style colours the label and pads the button"
    toggle EnableExtension 1
    check_async "$(js attention_style_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_look() {
    # While its mark shows, an item at rest draws the look of the Attention
    # style in place of the look of its state: an own fill, border and round
    # corners, and nothing of the state for an own Background or Border off
    # (also with the surface effect of Dark Acrylic turned off). A folder item
    # keeps that border while the spark is on. Application
    # buttons, folder icons on the bar and folder popup items alike.
    test "Check that a marked app button, folder icon and folder item draw the Attention look in place of their state"
    toggle EnableExtension 1
    check_async "$(js attention_look_1)"
    local name points
    for name in button-own button-off folder-off member-own member-spark-own member-off acrylic-off; do
        check_async "return await global.testAttentionLook.show(\"$name\");" 15
        points=$(shell_eval 'global.testAttentionLook.points.fill.concat(global.testAttentionLook.points.edge,
            global.testAttentionLook.points.corner).join(" ")')
        [[ $points =~ ^\(true,\ \'\"([0-9\ ]+)\"\'\)$ ]] || { echo "No points: $points" >&2; exit 1; }
        points=${BASH_REMATCH[1]}
        sleep 0.3  # frames
        screenshot "attention-look-$name" >/dev/null
        [[ $name == acrylic-off ]] ||
            python3 -I tests/shell/screenshots.py state-look "$name" "$OUT_DIR/attention-look-$name.png" \
                $points || exit 1
        # The state layer below the mark, and the surface effect on it, draw
        # nothing.
        check 'const layer = global.testAttentionLook.layer();
            return layer.paint === 0 || JSON.stringify(layer);'
    done
    check_async 'return await global.testAttentionLook.finish();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

app_button_states() {
    # Each state of the application buttons draws its own style, and a state
    # without one the theme look, never the look of another state (audit
    # 2026-12-24, F3 to F20): Focused app and Focused hover drew the highlight
    # settings scaled by the stock focus levels and lost their border and
    # icon colours, an unstyled Attention mark took the Hover background and
    # the Focused app border, a Border off of Hover or Attention drew that
    # of Running, the open Start button drew the border of Hover, a Normal
    # style with every switch off took the focus highlight away, the switch
    # of the hover highlight left a styled Hover, and a style of the focused
    # indicator coloured every running one.
    test "Check that each state of the application buttons draws its own style and the theme look of the others"
    toggle EnableExtension 1
    gnome-calculator >/dev/null 2>&1 &
    local calculator=$! editor name
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    # Both windows, each known as its application: the focus of the
    # calculator waits for its window, which maps late on a loaded machine.
    wait_until 'const tracker = imports.gi.Shell.WindowTracker.get_default();
        const ids = global.get_window_actors().map(actor => tracker.get_window_app(actor.meta_window)?.get_id());
        return ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"].every(id => ids.includes(id)) ||
            JSON.stringify(ids);' 60
    check_async "$(js app_button_states_1)"
    check_async 'return await global.testAppStates.ready();' 60
    for name in "focused transparency" "focused border from the icon" "focused hover background from the icon" \
        "focused hover border" "open border" "hover border off" "attention border off" "unstyled attention" \
        "parked colour" "hover switch off" "focused indicator only" "focused indicator without highlight"; do
        echo "$name"
        check_async "return await global.testAppStates.check(\"$name\");" 60
    done
    check_async 'return await global.testAppStates.finish();'
    kill "$calculator" "$editor"
    wait "$calculator" "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

state_off_look() {
    # A state whose own Background and Border are off draws neither: the
    # Normal look below it does not show through, as if the state inherited
    # it. Hover and Running of application buttons and folder popup items
    # (whose Normal look is also the cell below each item) and Hover of the
    # other buttons. Each case first reads the green fill and yellow border
    # of Normal at the same points.
    test "Check that a state whose own Background and Border are off draws neither over the Normal look"
    toggle EnableExtension 1
    check_async "$(js state_off_look_1)"
    local name entered points shot
    for name in app-hover app-running other-hover member-hover member-running; do
        for entered in false true; do
            check_async "return await global.testStateOff.show(\"$name\", $entered);" 15
            points=$(shell_eval 'global.testStateOff.points.fill.concat(global.testStateOff.points.edge, [0, 0]).join(" ")')
            [[ $points =~ ^\(true,\ \'\"([0-9\ ]+)\"\'\)$ ]] || { echo "No points: $points" >&2; exit 1; }
            points=${BASH_REMATCH[1]}
            shot="$name-$([[ $entered == true ]] && echo off || echo normal)"
            sleep 0.3  # frames
            screenshot "state-look-$shot" >/dev/null
            python3 -I tests/shell/screenshots.py state-look "$shot" "$OUT_DIR/state-look-$shot.png" $points || exit 1
        done
    done
    check_async 'return await global.testStateOff.finish();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

unstyled_parent_look() {
    # A field a state inherits from states without any style keeps the theme
    # look of the state it is in, as if the state had no style for it: a
    # Hover that sets only its corners used to draw no Background and lose
    # the theme border. One element of each part, then the Alt-Tab hover
    # border, the close button icon of a window preview, the size of a tray
    # item, the folder item Attention blur and surface effect, and the Start
    # menu of the report (Original Light with corners of its own on Hover),
    # applied and previewed, with a real pointer.
    test "Check that a state inheriting from states without a style keeps the theme look"
    toggle EnableExtension 1
    gnome-text-editor --new-window >/dev/null 2>&1 &
    local editor=$! name preview edited prefix hovered shot
    local -A look
    wait_for_drawn_window
    check_async "$(js unstyled_parent_look_1)"
    for name in "bar touched" "application button hovered" "application button pressed" \
        "focused application button" "application button in attention" "clock hovered" "Show desktop hovered" \
        "folder item hovered" "tray item hovered" "Start menu button hovered" "Start menu application hovered" \
        "Start menu search box focused" "window preview pressed" "window preview close button hovered" \
        "Alt-Tab window pressed" "Alt-Tab window hovered" "Alt-Tab close button hovered"; do
        check_async "return await global.testUnstyled.compare(\"$name\");" 20
    done
    check_async 'return await global.testUnstyled.altTabBorder();' 15
    check_async 'return await global.testUnstyled.closeIcon();' 15
    check_async 'return await global.testUnstyled.traySize();' 15
    check_async 'return await global.testUnstyled.folderAttention();' 15
    # Start menu buttons have no style in Original Light: their Hover with
    # corners of its own keeps the hover look of the theme. Its applications
    # have a styled Normal and Running (a clear fill), which their Hover then
    # inherits: hovered, they draw as at rest.
    for preview in false true; do
        for prefix in startMenuNav startMenuPinned; do
            for edited in false true; do
                hovered=true
                [[ $prefix == startMenuPinned && $edited == false ]] && hovered=false
                check_async "return await global.testUnstyled.userShow($edited, $preview, \"$prefix\", $hovered);" 15
                shot="$prefix-$([[ $preview == true ]] && echo preview || echo apply)-$([[ $edited == true ]] && echo edited || echo original)-$([[ $hovered == true ]] && echo hover || echo rest)"
                sleep 0.3  # frames
                screenshot "unstyled-$shot" >/dev/null
                look[$edited]=$(shell_eval "global.testUnstyled.userRead(\"$prefix\")")
                check_async "return await global.testUnstyled.userHide($preview);"
            done
            echo "$prefix, preview $preview: ${look[true]}"
            [[ ${look[true]} == "${look[false]}" ]] ||
                { echo "Failed in \"$CURRENT_TEST\": $prefix, preview $preview: ${look[false]} became ${look[true]}" >&2; exit 1; }
        done
    done
    check_async 'return await global.testUnstyled.finish();' 15
    kill "$editor"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_spark_dominant() {
    # The spark takes the dominant color of the icon (and follows the icon theme),
    # the color the style sets, or else the color of the border.
    test "Check that the spark of the attention border can take the dominant color of the icon"
    toggle EnableExtension 1
    check_async "$(js attention_spark_dominant_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

hover_animation_menu() {
    test "Check that a hovered taskbar icon keeps its hover animation while its menu is open"
    toggle EnableExtension 1
    check_async "$(js hover_animation_menu_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

preferences_icon_overlays() {
    test "Check live progress, badge and attention on the preferences icon"
    toggle EnableExtension 1
    gnome-extensions prefs "$UUID"
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(shell_eval "Main.extensionManager.lookup('$UUID').stateObj._core.taskbarController.getOrderedApplicationItems()
            .some(item => item._taskbarApp?.get_id() === 'org.gnome.Shell.Extensions.desktop')") == "(true, 'true')" ]]; then
            break
        fi
        sleep 0.1
    done
    sample_check() {
        check "const prefs = ext._findPrefsWindow();
            const app = prefs && ext._tracker.get_window_app(prefs);
            const item = ext._core.taskbarController.getOrderedApplicationItems()
                .find(item => app && item._taskbarApp === app);
            if (!item)
                return 'Preferences taskbar icon not found';
            $1"
    }
    check 'const settings = ext._settings;
        settings.set_boolean("show-progress-bars", true);
        settings.set_boolean("show-notification-badges", true);
        settings.set_boolean("window-attention-spark-enabled", true);
        settings.set_string("style-app-button-sample", "progress");
        return true;'
    sample_check 'return item._taskbarProgressBar.visible && item._taskbarProgress === 0.6;'
    check 'return ext._settings.set_string("style-app-button-sample", "badges");'
    sample_check 'return !item._taskbarProgressBar.visible && item._taskbarNotificationBadge.visible &&
        item._taskbarNotificationBadgeLabel.text === "3";'
    check 'return ext._settings.set_string("style-app-button-sample", "attention");'
    sample_check 'return !item._taskbarNotificationBadge.visible && item._taskbarAttentionMark.visible;'
    check 'return ext._settings.set_string("window-attention-spark-color", "#ff2040");'
    sample_check 'const border = item._taskbarAttentionBorder;
        return JSON.stringify(border._sparkColor) === "[255,32,64,1]" &&
            JSON.stringify(border._color) !== "[255,32,64]";'
    check 'return ext._settings.set_string("style-app-button-sample", "");'
    sleep 0.3  # settle
    sample_check 'return !item._taskbarProgressBar.visible && !item._taskbarNotificationBadge.visible &&
        !item._taskbarAttentionMark.visible;'
    check 'const {GLib} = imports.gi;
        ext._overlayModel._handleLauncherUpdate("sample-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.Shell.Extensions.desktop",
            {
                "progress": new GLib.Variant("d", 0.25),
                "progress-visible": new GLib.Variant("b", true),
                "count": new GLib.Variant("x", 8),
                "count-visible": new GLib.Variant("b", true),
            },
        ]));
        return ext._settings.set_string("style-app-button-sample", "progress");'
    sample_check 'return item._taskbarProgress === 0.6 && item._taskbarNotificationBadgeLabel.text === "8";'
    check 'return ext._settings.set_string("style-app-button-sample", "badges");'
    sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "3";'
    check 'return ext._settings.set_string("style-app-button-sample", "");'
    sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "8";'
    test "Check live badge offsets and overlay borders"
    check "$(js preferences_icon_overlays_1)"
    sample_check 'global.badgeOrigin = [item._taskbarNotificationBadgeBin.translation_x,
        item._taskbarNotificationBadgeBin.translation_y];
        const badge = item._taskbarNotificationBadge;
        const track = item._taskbarProgressBarTrack;
        const fill = item._taskbarProgressBarFill;
        return badge.style.includes("0.500)") && track.style.includes("0.750)") && fill.style.includes("0.250)") &&
            badge.style.includes(`border: ${3 / item._taskbarNotificationBadgeBin.scale_x}px`) &&
            track.style.includes(`border-width: ${2 / track.scale_x}px`) &&
            fill.style.includes(`border: ${3 / track.scale_x}px`) ||
            JSON.stringify([badge.style, track.style, fill.style]);'
    for x in 20 -20; do
        check "const lib = JSON.parse(ext._settings.get_string('style-library'));
            lib.sets.overlays.styles['appButtons-badges-normal'].options = {
                'notification-badge-offset-x': $x, 'notification-badge-offset-y': $((-x)),
            };
            return ext._settings.set_string('style-library', JSON.stringify(lib));"
        sleep 0.3  # settle
        sample_check "const bin = item._taskbarNotificationBadgeBin;
            const clone = ext._core.taskbarController._overlayController._raisedBadges.get(item);
            return bin.translation_x === global.badgeOrigin[0] + $x &&
                bin.translation_y === global.badgeOrigin[1] - $x && clone?.mapped && bin.opacity === 0;"
    done
    check 'const {GLib} = imports.gi;
        for (const key of ["style-app-button-sample", "style-library"])
            ext._settings.reset(key);
        delete global.badgeOrigin;
        return ext._settings.set_value("style-assignments", new GLib.Variant("a{ss}", {}));'
    check 'ext._overlayModel._removeLauncherSender("sample-test");
        ext._settings.set_string("style-app-button-sample", "progress");
        ext._findPrefsWindow().delete(global.get_current_time());
        return true;'
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(shell_eval 'Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._settings.get_string("style-app-button-sample") === ""') == "(true, 'true')" ]]; then
            break
        fi
        sleep 0.1
    done
    check 'return ext._settings.get_string("style-app-button-sample") === "";'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

item_state() {
    # A raised notification badge on a taskbar button stays visible above its open
    # window preview (and top icon copy) while the pointer is inside the preview,
    # and returns to the clone host when the preview closes.
    test "Check that a taskbar badge stays visible above an open window preview"
    toggle EnableExtension 1
    # Every app menu this unit opens is recorded, to check that disabling
    # destroys each one (see the end of the unit).
    check 'const controller = ext._core.taskbarController._itemInteractionController;
        const menus = global.testAppMenus = [];
        const install = controller._installMenu;
        controller._installMenu = function (button, menu, item) {
            const entry = {app: item?._taskbarApp?.get_id?.() ?? null, destroyed: false};
            menu.connect("destroy", () => (entry.destroyed = true));
            menus.push(entry);
            return install.call(this, button, menu, item);
        };
        return true;'
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '1')" ]] && break
        sleep 0.1
    done
    check_async "$(js item_state_1)"

    # A magnified folder popup member already renders through its raised clone;
    # opening its window preview must not create a second visible top-source copy.
    test "Check that a magnified folder member icon is not duplicated while its preview is open"
    check_async "$(js item_state_2)"

    # Folder popup Magnify follows the pointer from the frame clock like the
    # taskbar's. Restarting a 163 ms ease on every motion froze a member while the
    # pointer swept across it (each new ease starts with a frame that does not
    # move), and raising the hovered member re-registered its highlight clone,
    # which rebuilt its highlight blur on every crossing. Steps stay under the
    # 8 s limit of Shell Eval.
    FOLDER_SMOOTH_PRELUDE='const {Clutter, Gio, GLib, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const taskbar = ext._core.taskbarController;
        const popup = taskbar._appFolderPopupController;
        const state = globalThis.testFolderSmooth ??= {};
        state.pointer ??= global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const centre = actor => {
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            return [x + width / 2, y + height / 2];
        };
        const move = async (x, y) => {
            for (let attempt = 0; attempt < 8; attempt++) {
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                await sleep(40);
                const [px, py] = global.get_pointer();
                if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                    break;
            }
        };'
    folder_smooth_step() {
        local result
        result=$(shell_eval "(async () => { $FOLDER_SMOOTH_PRELUDE
            $1
        })()") || { echo "$result" >&2; exit 1; }
        echo "$result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: folder magnify smoothness" >&2; exit 1; }
    }
    # A row of members (or bar items), swept left to right at one pitch per
    # 300 ms with a motion every 7 ms, as a mouse sends them, recording each
    # frame the scale of every member in the row and its current target.
    # A frame is read when its update begins, right after its Magnify step,
    # at the time that step moved by. The targets are those the popup's step
    # went to while its frames run, else those of the pointer now. Read after
    # the paint, a loaded session gave a later time and targets of a pointer
    # and a layout newer than the step's, so a member the step had brought to
    # its target read as stuck short of it.
    folder_smooth_sweep() {
        folder_smooth_step "const kind = \"$1\";
            let row;
            if (kind === \"folder\") {
                const folder = taskbar.getOrderedApplicationItems()
                    .find(item => item._taskbarApp?._simpleTaskbarAppFolder);
                if (!popup._surface)
                    taskbar.toggleAppFolderPopup(folder, folder);
                await sleep(500);
                const surface = popup._surface;
                if (!surface)
                    return \"folder popup did not open\";
                const members = surface.members.map(({item}) => ({item, at: centre(item._taskbarSlot)}));
                const top = Math.min(...members.map(member => member.at[1]));
                row = members.filter(member => Math.abs(member.at[1] - top) < 2);
                state.look = item => {
                    const entry = popup._surface?.raised.get(item);
                    return entry ? entry.clone.scale_x : 1;
                };
                state.target = item => state.targets?.get(item)?.scale ?? 1;
            } else {
                popup.close(false);
                await sleep(300);
                row = taskbar.getOrderedApplicationItems()
                    .filter(item => item.mapped && !item._taskbarApp?._simpleTaskbarAppFolder)
                    .map(item => ({item, at: centre(item._taskbarSlot ?? item)}));
                const clones = taskbar._iconHoverAnimationController._cloneController;
                state.look = item => clones.get(item)?.clone?.scale_x ?? 1;
                state.target = () => null;
            }
            row.sort((a, b) => a.at[0] - b.at[0]);
            if (row.length < 3)
                return \"too few items in the row: \" + row.length;
            const pitch = row[1].at[0] - row[0].at[0];
            const from = row[0].at[0] - pitch / 2;
            const to = row.at(-1).at[0] + pitch / 2;
            const y = Math.round(row[0].at[1]);
            await move(Math.round(from), y);
            await sleep(400);
            const duration = (to - from) / pitch * 300;
            const frames = [];
            const start = GLib.get_monotonic_time();
            let sweeping = true;
            state.reregistered = 0;
            const updateId = global.stage.connect(\"before-update\", () => {
                const surface = kind === \"folder\" ? popup._surface : null;
                state.targets = surface && (surface.hoverFrames?.is_playing() && surface.hoverTargets
                    ? surface.hoverTargets : popup._hoverTargets(surface));
                frames.push({
                    time: (GLib.get_monotonic_time() - start) / 1000,
                    x: global.get_pointer()[0],
                    sweeping,
                    looks: row.map(({item}) => state.look(item)),
                    targets: row.map(({item}) => state.target(item)),
                });
            });
            GLib.timeout_add(GLib.PRIORITY_HIGH, 7, () => {
                const progress = Math.min((GLib.get_monotonic_time() - start) / 1000 / duration, 1);
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), from + (to - from) * progress, y);
                sweeping = progress < 1;
                return sweeping ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
            });
            await sleep(duration + 500);
            global.stage.disconnect(updateId);
            const maxGap = Math.max(...frames.slice(1).map((frame, index) => frame.time - frames[index].time));
            (state.sweeps[kind] ??= []).push({frames, reregistered: state.reregistered, maxGap});
            return true;"
    }

    # Taskbar items are TaskbarItemContainer, which declares every _taskbar
    # field the modules keep on an item (src/taskbar/taskbarItemContainer.js).
    test "Check that the folder popup builds its surface in its own module"
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const [surface, popup] = await Promise.all(["taskbarAppFolderPopupSurface", "taskbarAppFolderPopupController"]
            .map(name => import(extension.dir.get_child(`src/taskbar/${name}.js`).get_uri())));
        const exported = ["buildSurface", "arrangeGrid", "syncStyle", "destroyBlur"]
            .filter(name => typeof surface[name] === "function");
        const methods = ["_buildSurface", "_createCell", "_arrangeGrid", "_syncStyle", "_destroyBlur"]
            .filter(name => name in popup.TaskbarAppFolderPopupController.prototype);
        return exported.length === 4 && methods.length === 0 || JSON.stringify({exported, methods});'

    test "Check that taskbar items carry only the fields their class declares"
    check_async "$(js item_state_3)"

    test "Check that open previews, icon copies, app menus and overflow stand-ins keep their state off the actors"
    check "$(js item_state_4)"
    sleep 1  # settle
    check 'const state = global.testOwnedMenus;
        const preview = ext._core.windowPreviews.previewMenu(state.item._taskbarButton);
        state.preview = {open: Boolean(preview?.isOpen), box: Boolean(preview?.previewBox),
            top: Boolean(preview?.previewTop), stray: state.stray()};
        ext._core.windowPreviews.hide();
        ext._settings.set_boolean("window-preview-offset-enabled", state.offset);
        ext._core.taskbarController.popupItemMenu(state.item);
        return true;'
    sleep 1  # settle
    check 'const state = global.testOwnedMenus;
        const menu = ext._core.taskbarController.appMenu(state.item._taskbarButton);
        state.menu = {open: Boolean(menu?.isOpen), stray: state.stray()};
        menu?.close();
        // The application overflow stands in for items with buttons of its own,
        // in both of its styles; hovering one runs the item code on it.
        state.sources = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped);
        state.popup = ext._core.overflowController._popupController;
        state.popup._applyOverflowItems(state.sources, "taskbar", "test-taskbar");
        state.standIn = () => ext._core.overflowController._itemController.records[0];
        const {auxiliaryItem, styleItem} = state.standIn();
        ext._core.taskbarController.handleItemHover(auxiliaryItem, true, styleItem, false);
        return true;'
    sleep 1  # settle
    check 'const state = global.testOwnedMenus;
        let record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, false, record.styleItem, false);
        state.taskbar = {standIns: ext._core.overflowController._itemController.records.length, stray: state.stray()};
        state.popup._applyOverflowItems(state.sources, "list", "test-list");
        record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, true, record.styleItem, false);
        return true;'
    sleep 1  # settle
    check 'const state = global.testOwnedMenus;
        delete global.testOwnedMenus;
        const record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, false, record.styleItem, false);
        const list = {standIns: ext._core.overflowController._itemController.records.length, stray: state.stray()};
        state.popup.clear();
        const sources = state.sources.length;
        const result = {preview: state.preview, menu: state.menu, taskbar: state.taskbar, list};
        const expected = {preview: {open: true, box: true, top: true, stray: []}, menu: {open: true, stray: []},
            taskbar: {standIns: sources, stray: []}, list: {standIns: sources, stray: []}};
        return sources >= 2 && JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);'
    sleep 0.5  # settle

    test "Check that folder popup Magnify moves smoothly every frame like the taskbar's"
    folder_smooth_step 'const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        state.hotCorners = desktop.get_boolean("enable-hot-corners");
        desktop.set_boolean("enable-hot-corners", false);
        state.favorites = global.settings.get_strv("favorite-apps");
        state.start = global.get_pointer().slice(0, 2);
        state.inhibited = !St.Settings.get().enable_animations;
        if (state.inhibited)
            St.Settings.get().uninhibit_animations();
        state.sweeps = {};
        Main.overview.hide();
        // The settings of the report: Magnify in the popup and on the taskbar.
        const setType = (key, value) => {
            const values = settings.get_value(key).deepUnpack();
            values.magnify = value;
            settings.set_value(key, new GLib.Variant(settings.get_value(key).get_type_string(), values));
        };
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
        settings.set_string("animate-appicon-hover-animation-type", "magnify");
        setType("app-folder-popup-appicon-hover-animation-zoom", 2.25);
        setType("app-folder-popup-appicon-hover-animation-travel", 0.4);
        setType("app-folder-popup-appicon-hover-animation-extent", 4);
        setType("app-folder-popup-appicon-hover-animation-duration", 163);
        setType("animate-appicon-hover-animation-zoom", 2.25);
        setType("animate-appicon-hover-animation-travel", 0.4);
        const apps = [];
        for (let index = 1; index <= 16; index++)
            apps.push("simple-taskbar-test-" + String(index).padStart(2, "0") + ".desktop");
        global.settings.set_strv("favorite-apps", apps);
        await sleep(400);
        const model = taskbar.getAppFolderModel();
        state.folderId = model.createFolder(apps[0], apps[1]);
        for (const app of apps.slice(2, 12))
            model.addApp(state.folderId, app);
        // A member raised again on hover must keep its highlight clone (and
        // with it the highlight blur), not register it again.
        const path = Main.extensionManager.lookup("simple-taskbar@sultech").path;
        state.registry = await import("file://" + path + "/src/panel/highlightCloneRegistry.js");
        const removed = new Set();
        state.registry.connectHighlightCloneChanged(state, (source, gone) => {
            if (gone)
                removed.add(source);
            else if (removed.delete(source))
                state.reregistered++;
        });
        global.stage.connectObject("after-paint", () => removed.clear(), state);
        await sleep(500);
        return true;'
    # A frame-clock follower moves unevenly when its frames come unevenly,
    # the folder's and the bar's alike, so a sweep with a frame gap over
    # 50 ms (three frames) measures the load of the session more than
    # Magnify: it is left out of the roughness, by its gap only, and the
    # stuck check still reads it. Folder and bar sweeps take turns, so a
    # burst of load hits both alike, until three of each came at an even
    # pace, sixteen of each at most.
    local round
    for ((round = 0; round < 16; round++)); do
        folder_smooth_sweep folder
        folder_smooth_sweep bar
        [[ $(shell_eval 'Object.values(globalThis.testFolderSmooth.sweeps)
            .every(sweeps => sweeps.filter(sweep => sweep.maxGap <= 50).length >= 3)') == "(true, 'true')" ]] && break
    done
    folder_smooth_step '// The velocity of the scale per frame: how much it changes from frame to
        // frame, against how far it goes (0 for an even motion).
        const roughness = frames => {
            const values = [];
            for (let index = 0; index < frames[0].looks.length; index++) {
                const speeds = [];
                for (let frame = 1; frame < frames.length; frame++) {
                    speeds.push((frames[frame].looks[index] - frames[frame - 1].looks[index]) /
                        Math.max(frames[frame].time - frames[frame - 1].time, 1));
                }
                const travel = speeds.reduce((sum, speed) => sum + Math.abs(speed), 0);
                let change = 0;
                for (let frame = 1; frame < speeds.length; frame++)
                    change += Math.abs(speeds[frame] - speeds[frame - 1]);
                if (travel > 0)
                    values.push(change / travel);
            }
            return values.sort((a, b) => a - b)[values.length >> 1];
        };
        const median = values => [...values].sort((a, b) => a - b)[values.length >> 1];
        // A frame in which the pointer moved and a member is short of its
        // target, but it did not move at all.
        const stuck = frames => {
            let count = 0;
            for (let frame = 1; frame < frames.length; frame++) {
                const [before, now] = [frames[frame - 1], frames[frame]];
                if (!now.sweeping || now.x === before.x)
                    continue;
                now.looks.forEach((look, index) => {
                    if (Math.abs(now.targets[index] - look) > 0.02 && look === before.looks[index])
                        count++;
                });
            }
            return count;
        };
        const folder = state.sweeps.folder;
        const bar = state.sweeps.bar;
        // The first three sweeps of each kind that came at an even pace.
        const even = sweeps => sweeps.filter(sweep => sweep.maxGap <= 50).slice(0, 3);
        const [evenFolder, evenBar] = [even(folder), even(bar)];
        const result = {
            folderRoughness: evenFolder.length === 3 ? median(evenFolder.map(sweep => roughness(sweep.frames))) : null,
            barRoughness: evenBar.length === 3 ? median(evenBar.map(sweep => roughness(sweep.frames))) : null,
            leftOut: {folder: folder.filter(sweep => sweep.maxGap > 50).length,
                bar: bar.filter(sweep => sweep.maxGap > 50).length},
            stuck: folder.map(sweep => stuck(sweep.frames)),
            reregistered: folder.map(sweep => sweep.reregistered),
            folderMaxGap: folder.map(sweep => Math.round(sweep.maxGap)),
            barMaxGap: bar.map(sweep => Math.round(sweep.maxGap)),
        };
        state.result = result;
        // The bar varies by about a third between runs in the container.
        const ok = result.stuck.every(count => count === 0) &&
            result.reregistered.every(count => count === 0) &&
            result.folderRoughness !== null && result.barRoughness !== null &&
            result.folderRoughness <= result.barRoughness * 1.5;
        return ok || JSON.stringify(result);'
    shell_eval 'JSON.stringify(globalThis.testFolderSmooth.result)'
    test "Check that folder popup Magnify comes to rest on its targets"
    folder_smooth_step 'const folder = taskbar.getOrderedApplicationItems()
            .find(item => item._taskbarApp?._simpleTaskbarAppFolder);
        taskbar.toggleAppFolderPopup(folder, folder);
        await sleep(500);
        const surface = popup._surface;
        if (!surface)
            return "folder popup did not open";
        // Between two members of the first row, a little below their centres.
        const [a, b] = surface.members.slice(0, 2).map(({item}) => centre(item._taskbarSlot));
        await move(Math.round((a[0] * 2 + b[0]) / 3), Math.round(a[1] + 5));
        await sleep(1200);
        const targets = popup._hoverTargets(surface);
        const off = [];
        for (const {item} of surface.members) {
            const target = targets.get(item);
            const entry = surface.raised.get(item);
            const look = entry
                ? [entry.clone.scale_x, entry.clone.translation_x, entry.clone.translation_y]
                : [1, 0, 0];
            const want = [target.scale, target.translationX, target.translationY];
            const label = item._taskbarFolderLabel;
            if (label) {
                look.push(label.translation_x, label.translation_y);
                want.push(target.pushX, target.pushY);
            }
            if (look.some((value, index) => Math.abs(value - want[index]) > 1e-3))
                off.push({look, want});
        }
        return off.length === 0 && surface.raised.size > 0 || JSON.stringify({raised: surface.raised.size, off});'
    folder_smooth_step 'popup.close(false);
        await sleep(300);
        state.registry.disconnectHighlightCloneChanged(state);
        global.stage.disconnectObject(state);
        taskbar.getAppFolderModel().removeFolder(state.folderId);
        global.settings.set_strv("favorite-apps", state.favorites);
        for (const key of ["app-folder-popup-appicon-hover-animation-type",
            "animate-appicon-hover-animation-type",
            "app-folder-popup-appicon-hover-animation-zoom",
            "app-folder-popup-appicon-hover-animation-travel",
            "app-folder-popup-appicon-hover-animation-extent",
            "app-folder-popup-appicon-hover-animation-duration",
            "animate-appicon-hover-animation-zoom",
            "animate-appicon-hover-animation-travel"])
            settings.reset(key);
        if (state.inhibited)
            St.Settings.get().inhibit_animations();
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", state.hotCorners);
        await move(...state.start);
        delete globalThis.testFolderSmooth;
        return true;'

    # A focused button draws the highlight of the settings, and the blur of its
    # state style (Active, or Pressed while focused) goes on the layer that draws
    # that state, mode included.
    # The hover, pressed and focus highlight strengths are retired: a value
    # still stored under their keys no longer scales the highlight, which draws
    # at 100 % (layer opacity 255, no inline stock colours of a strength above
    # 100).
    test "Check that a stored hover or focus highlight strength no longer scales the highlight"
    check_async "$(js item_state_5)"

    test "Check that a focused button takes the blur of its state style"
    check_async "$(js item_state_6)"

    # At shutdown the Shell destroys the actors of the bar from C while the
    # extension stays enabled; the focus changes of the closing windows must not
    # sync a destroyed app button (its label is disposed).
    test "Check that a focus change skips an app button destroyed outside the taskbar"
    check_async "$(js item_state_7)"
    kill "$editor"
    wait "$editor" || true
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
    # An app menu that outlives its controller answers later changes of its
    # app with "this._getInterestingWindows is not a function".
    test "Check that disabling destroys every app menu, of buttons destroyed outside the taskbar too"
    check 'const menus = global.testAppMenus;
        delete global.testAppMenus;
        const left = menus.filter(entry => !entry.destroyed).map(entry => entry.app);
        return (menus.length > 0 && left.length === 0) || JSON.stringify({opened: menus.length, left});'
}

running_indicator_off_stage() {
    # Off the stage (a mode switch rebuilds the taskbar) the colour source
    # has no style: get_theme_node() logged an St-CRITICAL there
    # (runningIndicator.js:_resolveColors).
    test "Check that a running indicator off the stage reads no theme"
    toggle EnableExtension 1
    check_async "$(js running_indicator_off_stage_1)" 10
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

badge_font_weight() {
    # A badge style with only a Font Family or only Italic keeps the bold of
    # the theme badge: Pango reads a font text without a weight as Normal
    # (fontStyle.js:namedFont); a weight of the style still draws.
    test "Check that a badge font family or italic keeps the bold of the badge"
    toggle EnableExtension 1
    check_async "$(js badge_font_weight_1)" 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

badge_and_icon_shadows() {
    # The notification badge border keeps its configured on-screen width while
    # icons scale during taskbar hover (Magnify, Simple), folder popup hover,
    # attention and click animations, while the badge itself still scales.
    test "Check that the notification badge border does not scale during animations"
    toggle EnableExtension 1
    check "$(js badge_and_icon_shadows_1)"
    sleep 0.5  # settle
    check_async "$(js badge_and_icon_shadows_2)"

    check_async "$(js badge_and_icon_shadows_3)"

    check "$(js badge_and_icon_shadows_4)"
    sleep 0.5  # settle

    # The Weight shadow of an icon (styleEffectPaint.js:IconShadowEffect) samples
    # the icon's own texture, which the hover render scale makes twice the icon's
    # size, and lets the icon paint itself. An offscreen copy at the icon's rest
    # size was blown up by Magnify, so the zoomed icon came out soft and jagged
    # (35 px copy of a 64 px texture shown at about 72 px). Inside the icon the
    # zoomed picture is the same with and without the shadow, at Weight 1 (the
    # user's values) and at Weight 0 (St's own icon-shadow).
    test "Check that a shadowed icon stays as sharp as a plain one under Magnify"
    check 'const {Clutter, Gio} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testSharp = {hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]);
        ext._settings.set_string("animate-appicon-hover-animation-type", "magnify");
        return true;'
    sleep 0.8  # frames
    sharp_shot() {
        local box
        check 'const {GLib} = imports.gi;
            const settings = ext._settings;
            global.testSharp.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
            // The plain icon has the same style with an invisible St shadow.
            const fx = {color: "rgb(0,0,0)", transparency: '"$3"', size: '"$2"', spread: 16, offset: 0, angle: 180};
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {sharp: {name: "Sharp",
                partsRevision: 8, styles: {"appButtons-buttons-normal": {iconShadow: fx}}}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                iconRestIdle: "user:sharp/appButtons-buttons-normal",
                iconRestRunning: "user:sharp/appButtons-buttons-normal"}));
            return true;'
        sleep 0.8  # settle
        box=$(shell_eval "(async () => {
            const {GLib, Graphene} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup('$UUID').stateObj;
            const taskbar = ext._core.taskbarController;
            const item = taskbar.getItems().find(entry => entry.mapped &&
                entry._taskbarApp?.get_id?.() === 'org.gnome.Calculator.desktop');
            const [x, y] = item._taskbarButton.get_transformed_position();
            const [width, height] = item._taskbarButton.get_transformed_size();
            const clones = taskbar._iconHoverAnimationController._cloneController;
            let last = '';
            for (let step = 0; step < 40; step++) {
                global.testSharp.pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                    Math.round(x + width / 2), Math.round(y + height / 2) + step % 2);
                await sleep(60);
                const entry = clones.get(item);
                if (!entry)
                    continue;
                const icon = item._taskbarIcon;
                const corner = (px, py) => entry.clone.apply_transform_to_point(icon.apply_relative_transform_to_point(
                    entry.source, new Graphene.Point3D({x: px, y: py, z: 0})));
                const start = corner(0, 0);
                const end = corner(icon.width, icon.height);
                const box = [start.x, start.y, end.x, end.y].map(Math.round).join(' ');
                if (box === last && step > 8)
                    return box;
                last = box;
            }
            return 'unsettled ' + last;
        })()")
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "No magnified icon: $box" >&2; exit 1; }
        sharp_box=${BASH_REMATCH[1]}
        screenshot "sharp-$1" >/dev/null
    }
    sharp_shot plain 0 100
    plain_box=$sharp_box
    sharp_shot weight1 1 75
    [[ $sharp_box == "$plain_box" ]] || { echo "Magnify moved: $plain_box, $sharp_box" >&2; exit 1; }
    sharp_shot weight0 0 75
    [[ $sharp_box == "$plain_box" ]] || { echo "Magnify moved: $plain_box, $sharp_box" >&2; exit 1; }
    python3 -I tests/shell/screenshots.py sharp-shadow "$OUT_DIR" $plain_box || exit 1
    check 'const {Gio} = imports.gi;
        const state = global.testSharp;
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 300);
        for (const key of ["animate-appicon-hover-animation-type", "style-library", "style-assignments"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testSharp;
        return true;'
    sleep 0.5  # settle

    # A folder icon shows the icon shadow of its state like an app icon, in
    # every arrangement. With overlapping icons outlined (Dark Acrylic: Fan),
    # the folder hides its icons and draws them as one picture on a drawing
    # area, which no icon-shadow rule reaches; the layer takes the shadow
    # around the whole picture (taskbarAppFolderIcon.js:setIconShadow).
    test "Check that a folder icon shows the icon shadow in every arrangement"
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        global.testFolderShadow = {favorites: global.settings.get_strv("favorite-apps")};
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop",
            "simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop", "simple-taskbar-test-03.desktop"]);
        settings.set_boolean("app-folder-icon-cutout", true);
        const fx = {color: "rgb(255,0,0)", transparency: 0, size: 2, spread: 3, offset: 0, angle: 180};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {folder: {name: "Folder",
            partsRevision: 8, styles: {"appButtons-buttons-normal": {iconShadow: fx}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            iconRestIdle: "user:folder/appButtons-buttons-normal",
            iconRestRunning: "user:folder/appButtons-buttons-normal"}));
        return true;'
    sleep 0.6  # settle
    check 'global.testFolderShadow.id = ext._core.taskbarController.getAppFolderModel().createFolder(
            "org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop");
        return Boolean(global.testFolderShadow.id);'
    sleep 0.4  # settle
    check 'const model = ext._core.taskbarController.getAppFolderModel();
        for (const app of ["simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop", "simple-taskbar-test-03.desktop"])
            model.addApp(global.testFolderShadow.id, app);
        return true;'
    folder_styles=$(sed -n '/<key name="app-folder-icon-style"/,/<\/choices>/s/.*<choice value="\([a-z-]*\)".*/\1/p' \
        schemas/org.gnome.shell.extensions.simple-taskbar.gschema.xml)
    folder_boxes=()
    for style in $folder_styles; do
        # Each arrangement rebuilds the folder icon; the outline layer draws
        # once its picture is rendered in an idle.
        box=$(shell_eval "(async () => {
            const {GLib} = imports.gi;
            const ext = Main.extensionManager.lookup('$UUID').stateObj;
            ext._settings.set_string('app-folder-icon-style', '$style');
            for (let wait = 0; wait < 40; wait++) {
                await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                    resolve();
                    return GLib.SOURCE_REMOVE;
                }));
                const item = ext._core.taskbarController.getItems().find(entry => entry.mapped &&
                    entry._taskbarApp?._simpleTaskbarAppFolder);
                const icon = item?._taskbarIcon;
                if (wait < 3 || !icon || icon._cutoutIdleId || (icon._cutoutLayer && !icon._cutoutSurface))
                    continue;
                const [x, y] = icon.get_transformed_position();
                const [width, height] = icon.get_transformed_size();
                return [x, y, x + width, y + height].map(Math.round).join(' ');
            }
            return 'unsettled';
        })()")
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "No folder icon ($style): $box" >&2; exit 1; }
        folder_boxes+=("$style ${BASH_REMATCH[1]}")
        screenshot "folder-shadow-$style" >/dev/null
    done
    python3 -I tests/shell/screenshots.py folder-shadow "$OUT_DIR" "${folder_boxes[@]}" || exit 1
    check 'const state = global.testFolderShadow;
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.id);
        for (const key of ["app-folder-icon-cutout", "app-folder-icon-style", "style-library", "style-assignments"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        delete global.testFolderShadow;
        return true;'
    sleep 0.5  # settle
}

# progress_shot <name> '<settings statements>': applies the statements (with
# `settings`), takes a shot and puts the icon and track boxes of the launcher
# (0-7) and the folder member (8-15) in `boxes`.
progress_shot() {
    check "const settings = ext._settings; $2 return true;"
    sleep 0.3  # frames
    screenshot "$1" >/dev/null
    read -ra boxes < <(shell_eval 'global.progressBoxes()' | sed -E "s/^\(true, '\"(.*)\"'\)$/\1/")
}

# progress_box <shot> <item> <x> <y> <width> <height>: the bar of the item
# (0 launcher, 8 member) in the shot changed exactly that box against the
# shot without bars.
progress_box() {
    local icon=("${boxes[@]:$2:4}")
    python3 -I tests/shell/screenshots.py progress-bar "$OUT_DIR/progress-none.png" "$OUT_DIR/$1.png" \
        $((icon[0] - 4)) $((icon[1] - 12)) $((icon[2] + 8)) $((icon[3] + 24)) "${@:3}" || exit 1
}

# progress_fill <shot> <start> <middle> <end>: the fills in `fills` (launcher,
# then folder member) have those colors in the shot.
progress_fill() {
    local index
    for index in 0 1; do
        python3 -I tests/shell/screenshots.py progress-fill "$OUT_DIR/$1.png" "${fills[@]:index*4:4}" \
            "${@:2}" || exit 1
    done
}

progress_geometry() {
    # Length and Vertical position move the track of a progress bar, on the
    # taskbar and in the folder popup: the pixels a bar changes against a
    # shot without the bars.
    test "Check the progress bar length and vertical position on the taskbar and in the folder popup"
    toggle EnableExtension 1
    check_async "$(js progress_geometry_1)" 15
    progress_shot progress-none ''
    progress_shot progress-default 'settings.set_boolean("show-progress-bars", true);'
    local default=("${boxes[@]}") item track
    for item in 0 8; do
        progress_box progress-default "$item" "${default[@]:item+4:4}"
    done
    # A length of 100 % spans the icon; the height and the place stay.
    progress_shot progress-length 'settings.set_int("progress-bar-length", 100);'
    for item in 0 8; do
        track=("${default[@]:item+4:4}")
        progress_box progress-length "$item" "${default[item]}" "${track[1]}" "${default[item+2]}" "${track[3]}"
    done
    # The fill of half the length starts at the start of the reading direction.
    check "$(js progress_fill_start)"
    progress_shot progress-offset 'settings.reset("progress-bar-length"); settings.set_int("progress-bar-offset-y", -6);'
    for item in 0 8; do
        track=("${default[@]:item+4:4}")
        progress_box progress-offset "$item" "${track[0]}" $((track[1] - 6)) "${track[2]}" "${track[3]}"
    done
    # At either end of Vertical position the bar stops at the edges of its
    # button, on the taskbar and in the folder popup; the stored value
    # stays (taskbarOverlayController.js:_progressBarRange, A11).
    local offset
    for offset in 32 -32; do
        check "global.progressOffsetY = $offset; ext._settings.set_int('progress-bar-offset-y', $offset); return true;"
        sleep 0.3  # frames
        check 'const box = actor => {
                const [x, y] = actor.get_transformed_position();
                const [width, height] = actor.get_transformed_size();
                return [x, y, x + width, y + height];
            };
            const outside = global.progressItems.map(item => {
                const button = box(item), track = box(item._taskbarProgressBarTrack);
                return track[1] >= button[1] - 0.5 && track[3] <= button[3] + 0.5 ? null
                    : "track " + track.map(Math.round).join(",") + " outside the button " + button.map(Math.round).join(",");
            }).filter(Boolean);
            const stored = ext._settings.get_int("progress-bar-offset-y");
            return outside.length ? "offset " + global.progressOffsetY + ": " + outside.join("; ")
                : stored === global.progressOffsetY || "stored " + stored;'
    done
    test "Check the progress bar fill color, Icon Dominant and gradient on the taskbar and in the folder popup"
    # A long, high bar: its fill is half of it.
    progress_shot progress-dominant 'settings.reset("progress-bar-offset-y"); settings.set_int("progress-bar-length", 100);
        settings.set_boolean("progress-bar-automatic-thickness", false); settings.set_int("progress-bar-thickness", 6);'
    local fills dominant
    read -ra fills < <(shell_eval 'global.progressFills()' | sed -E "s/^\(true, '\"(.*)\"'\)$/\1/")
    read -ra dominant < <(shell_eval 'global.progressDominant()' | sed -E "s/^\(true, '\"(.*)\"'\)$/\1/")
    for item in 0 1; do
        python3 -I tests/shell/screenshots.py progress-fill "$OUT_DIR/progress-dominant.png" "${fills[@]:item*4:4}" \
            "${dominant[item]}" "${dominant[item]}" "${dominant[item]}" || exit 1
    done
    progress_shot progress-custom 'settings.set_boolean("progress-bar-follow-indicator-colors", false);
        settings.set_string("progress-bar-color", "#ff0000");'
    progress_fill progress-custom 255,0,0 255,0,0 255,0,0
    # The gradient runs from the fill color at the start to the second color
    # at the end, half way at the mid point.
    progress_shot progress-gradient 'settings.set_boolean("progress-bar-gradient-enabled", true);
        settings.set_string("progress-bar-gradient-color", "#0000ff");'
    progress_fill progress-gradient 255,0,0 128,0,128 0,0,255
    # With the mid point at a quarter the middle is two thirds of the way;
    # the start is already a fifth of it there.
    progress_shot progress-midpoint 'settings.set_int("progress-bar-gradient-midpoint", 25);'
    progress_fill progress-midpoint - 85,0,170 0,0,255
    check 'ext._core.taskbarController._appFolderPopupController.close(false); return true;'
    # The closed popup goes away in an idle, before its folder may.
    sleep 0.3  # settle
    # On a vertical bar as well; the bar is built again for it.
    check 'global.progressItems = null; ext._settings.set_string("panel-position", "left"); return true;'
    wait_until 'const item = ext._core?.taskbarController?.getOrderedApplicationItems()
            .find(entry => entry._taskbarApp?.get_id() === "org.gnome.Calculator.desktop");
        if (item && !item._taskbarProgressBar.visible) {
            const {GLib} = imports.gi;
            ext._overlayModel._handleLauncherUpdate("progress-test", new GLib.Variant("(sa{sv})", [
                "application://org.gnome.Calculator.desktop",
                {progress: new GLib.Variant("d", 0.5), "progress-visible": new GLib.Variant("b", true)},
            ]));
        }
        if (!item?.mapped || !item._taskbarProgressBar.mapped || item._taskbarProgressBarTrack.width <= 0)
            return false;
        global.progressItems = [item];
        return true;'
    sleep 0.3  # settle
    check "$(js progress_fill_start)"
    check 'ext._core.taskbarController.getAppFolderModel().removeFolder(global.progressFolder);
        ext._overlayModel._removeLauncherSender("progress-test");
        for (const name of ["progressFolder", "progressItems", "progressBoxes", "progressFills", "progressDominant", "progressOffsetY"])
            delete global[name];
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tooltip_follow() {
    # The app tooltip stands against its icon as the hover animation draws it,
    # in the same frame: it followed only the bar's Magnify, and Simple, Ripple
    # and the folder popup left it at the end of the animation.
    test "Check that the app tooltip follows its icon in every frame of each hover animation"
    toggle EnableExtension 1
    check_async "$(js tooltip_follow_1)" 20
    local spec type place position layout look
    for spec in 'magnify bar bottom' 'magnify bar top' 'magnify bar left' 'magnify bar right' \
        'magnify dock bottom' 'magnify folder bottom grid' 'magnify folder bottom list' \
        'simple bar bottom' 'simple dock bottom' 'simple folder bottom grid' 'simple folder bottom list' \
        'ripple bar bottom' 'ripple bar top' 'ripple folder bottom grid' 'ripple folder bottom list' \
        'magnify bar bottom grid darkAcrylic'; do
        read -r type place position layout look <<<"$spec"
        spec="{type: \"$type\", place: \"$place\", position: \"$position\", layout: \"${layout:-grid}\"${look:+, look: \"$look\"}}"
        check_async "return await global.testTooltipFollow.prepare($spec);" 15
        check_async "await global.testTooltipFollow.run($spec); return true;" 30
    done
    # Without a hover animation, and with animations off in GNOME, it stands
    # where it did before it followed.
    for spec in '{type: "none", place: "bar", animations: true}' '{type: "simple", place: "bar", animations: false}'; do
        check_async "return await global.testTooltipFollow.prepare($spec);" 15
        check_async "await global.testTooltipFollow.run({...$spec, anchor: \"rest\"}); return true;" 30
    done
    shell_eval 'JSON.stringify(global.testTooltipFollow.reports)'
    check 'const state = global.testTooltipFollow;
        const failed = state.reports.filter(report => !state.followed(report));
        return failed.length === 0 || JSON.stringify(failed);'
    test "Check that the app tooltip stops following when the hover animation stops"
    check_async 'const state = global.testTooltipFollow;
        const prepared = await state.prepare({type: "simple", place: "bar"});
        return prepared === true ? await state.stopsWithAnimation() : prepared;' 20
    # While a tooltip shows, the next icon showed its own at once, so one the
    # pointer only passed flashed its name (user video 2026-12-28).
    test "Check that an icon the pointer only passes shows no tooltip"
    local passed
    for passed in bar folder; do
        check_async 'const state = global.testTooltipFollow;
            const prepared = await state.prepare({type: "magnify", place: "'"$passed"'"});
            return prepared === true ? await state.passes("'"$passed"'") : prepared;' 30
    done
    check 'global.testTooltipFollow.cleanUp();
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

painted_gradient_shadow() {
    # Fix list F16 (2026-12-24): a gradient St cannot draw itself (an angle
    # off the axes, a mid point off 50) is painted under the element
    # (gradientPaint.js), and St then drew the element's box-shadow over its
    # whole shape: the badge showed its gradient at 55 % and the tray popup
    # at about 80 %. Every surface with a shadow and a painted fill keeps the
    # colour of its fill.
    test "Check that a painted gradient keeps its colour under the shadow of its element"
    toggle EnableExtension 1
    check_async "$(js painted_gradient_shadow_1)"
    local surface box
    for surface in badge tray startMenu folder; do
        check_async "return await global.testPaintedShadow.show(\"$surface\");"
        box=$(shell_eval 'global.testPaintedShadow.box')
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "$surface: $box" >&2; exit 1; }
        box=${BASH_REMATCH[1]}
        screenshot "painted-shadow-$surface" >/dev/null
        check_async "return await global.testPaintedShadow.hide(\"$surface\");"
        python3 -I tests/shell/screenshots.py painted-fill "$surface" "$OUT_DIR/painted-shadow-$surface.png" \
            $box 0,200,0 || exit 1
    done
    test "Check that a badge border wider than its slot keeps the badge round and its digit whole"
    check_async 'return await global.testPaintedShadow.badgeBorder();' 20
    check 'return global.testPaintedShadow.finish();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

text_align_labels() {
    # Fix list F1 (2026-12-24): Right drew the window titles at the left,
    # and Center did too after another alignment. Clutter paints a text that
    # fits from its unconstrained layout, which has no line alignment, and a
    # new line alignment keeps its cached layouts; the text actor now takes
    # the alignment itself (labelTextAlign.js:alignLabel).
    test "Check that each Horizontal alignment draws the window titles where it says, in any order"
    toggle EnableExtension 1
    gnome-calculator >/dev/null 2>&1 &
    local calculator=$! align box index=0
    wait_until 'return global.get_window_actors().length >= 1;' 20
    check_async "$(js text_align_labels_1)"
    for align in right left right center right none; do
        index=$((index + 1))
        check_async "return await global.testTextAlign.show(\"$align\");" 20
        box=$(shell_eval 'global.testTextAlign.box')
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "$align: $box" >&2; exit 1; }
        box=${BASH_REMATCH[1]}
        screenshot "text-align-$index-$align" >/dev/null
        python3 -I tests/shell/screenshots.py text-align "$align" "$OUT_DIR/text-align-$index-$align.png" $box || exit 1
    done
    check 'return global.testTextAlign.finish();'
    kill "$calculator"
    wait "$calculator" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

indicator_sources() {
    # Audit item N42: match-icon-color is one setting for both states of the
    # indicators, so Icon Dominant on Focused app also coloured the running
    # ones. Each state draws the source of its own style, or of the state it
    # inherits from; the progress fill and the attention spark follow.
    test "Check that the focused and the running indicators each draw their own colour source"
    toggle EnableExtension 1
    gnome-text-editor --new-window >/dev/null 2>&1 &
    local editor=$! calculator
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    check_async "$(js indicator_sources_1)" 60
    kill "$editor" "$calculator"
    wait "$editor" "$calculator" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

icon_dominant_sources() {
    # Fix list F2, F9 and F11 (2026-12-24): Icon Dominant drew the Custom
    # colour parked below it on the text of the app buttons, the Start
    # button and the tray items, and the progress fill took the colour of
    # the running indicators. Each takes the colour of its own icon.
    test "Check that Icon Dominant draws the colour of the own icon of each element"
    toggle EnableExtension 1
    check_async "$(js icon_dominant_sources_1)"
    local name
    for name in "app label text" "progress fill" "start button" "tray item" "icon lookups"; do
        check_async "return await global.testIconDominant.run(\"$name\");" 20
    done
    check 'return global.testIconDominant.finish();'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
