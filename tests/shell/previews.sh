# SPDX-License-Identifier: GPL-2.0-or-later
window_preview_styles() {
    test "Check that a window hover preview draws its miniature style"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async "$(js window_preview_styles_1)"

    test "Check that Alt-Tab cards and titles take corners apart from the hover previews"
    check_async "$(js window_preview_styles_2)"

    # Alt-Tab previews take a height below the old 120 px floor and a width
    # limit from the miniature style.
    test "Check the Alt-Tab preview height and width limits"
    check_async "$(js window_preview_styles_3)"
    # A style's text alignment moves the text within the room its element gives
    # it: app labels (fixed width, in the button's height), a tooltip, Start menu
    # items, window preview and Alt-Tab titles; button widths stay.
    test "Check text alignment of app labels, a tooltip, Start menu items and titles"
    # Each step is an eval of its own, under the D-Bus timeout.
    align_wait() {
        for ((attempt=0; attempt<150; attempt++)); do
            [[ $(shell_eval "Boolean(globalThis.$1)") == "(true, 'true')" ]] && return
            sleep 0.1
        done
    }
    check "$(js window_preview_styles_4)"
    sleep 0.6  # settle
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignBefore = value;
        }, error => {
            globalThis.alignBefore = String(error);
        });
        return true;'
    align_wait alignBefore
    check "$(js window_preview_styles_5)"
    sleep 0.6  # settle
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignAfter = value;
        }, error => {
            globalThis.alignAfter = String(error);
        });
        return true;'
    align_wait alignAfter
    check 'ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        return true;'
    sleep 0.6  # settle
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignRestored = value;
        }, error => {
            globalThis.alignRestored = String(error);
        });
        return true;'
    align_wait alignRestored
    check "$(js window_preview_styles_6)"

    # The highlight places of a focused button keep their alignment in an element
    # field; an Active style alone must still align the label of that button.
    test "Check that an Active style alone aligns the label of the focused button"
    check_async "$(js window_preview_styles_7)"

    test "Check all Alt-Tab title alignments against the title box"
    check_async "$(js window_preview_styles_8)"

    # As in Alt-Tab, a vertically aligned preview title moves in its row and
    # the gap below it, which it takes from the card, so the miniature stays
    # where it is (fix list F34, F41; before, the title took the height of a
    # hidden icon and the row grew). Without an alignment the title keeps
    # its height. The alignment of a card reaches its title too.
    test "Check all window preview title vertical alignments"
    check_async "$(js window_preview_styles_9)"

    # The hovered card draws the text of its Hover style, inherited from
    # Normal unless it holds its own (user report 2026-12-23).
    test "Check that a hovered window preview card draws the text of its style"
    check_async "$(js preview_card_hover_text_1)"

    # Alt-Tab parts: the icon over the bottom centre of the miniature, the
    # padding of every part in the allocations (the grid sizes the card with
    # its largest state), and the title of each card state.
    test "Check the Alt-Tab icon, paddings and title states"
    check "$(js window_preview_styles_10)"
    sleep 1  # settle
    # The pointer stays where the units before this one left it, which in
    # a shard can be the middle of the screen, where the first card opens:
    # the card then starts hovered. It goes above the list, so the card
    # starts Normal.
    check_async 'const {Clutter, GLib} = imports.gi;
        const list = globalThis.altTabParts.popup._switcherList;
        const [x, y] = list.get_transformed_position();
        const monitor = Main.layoutManager.primaryMonitor;
        const target = [Math.round(x + list.width / 2),
            Math.round(y - 40 >= monitor.y + 80 ? y - 40 : y + list.height + 40)];
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        // The first motions of a new virtual pointer reach no actor.
        for (let i = 0; i < 2; i++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...target);
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
        }
        const [px, py] = global.get_pointer();
        const hover = list.cards[0].hover;
        return (px === target[0] && py === target[1] && !hover) || JSON.stringify({target, pointer: [px, py], hover});'
    check 'globalThis.altTabParts.popup._switcherList.highlight(0);
        return true;'
    sleep 0.3  # settle
    check 'const list = globalThis.altTabParts.popup._switcherList;
        const card = list.cards[0];
        const surface = card._blur._surfaces.get(card);
        list.highlight(-1);
        return surface?.actor.get_parent() === card.get_parent();'
    sleep 0.3  # settle
    check "$(js window_preview_styles_11)"
    # Hidden, the icon is not made at all.
    check_async "$(js window_preview_styles_12)"
}

window_card_look() {
    # The titles and cards of Alt-Tab and the window previews draw what their
    # pages set: the Text of the popup (fix list F30, F38), Icon Dominant of a
    # hovered card (F33, F43), a title alignment and a miniature border that
    # move nothing else (F34, F35), Emboss on the Alt-Tab popup (F32), and
    # the borders of titles and cards (F31, F40, F42), read from a screenshot,
    # the gradient of a close button without its style (audit item N21), and
    # the padding of an icon beside its title (N22), and the room a title
    # keeps for the close button (Q1).
    # Two editor windows give Alt-Tab a second card for the choice to move to.
    test "Check that window titles and cards draw what their pages set"
    toggle EnableExtension 1
    local editor boxes popup title card
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    gnome-text-editor --new-window >/dev/null 2>&1
    poll 'global.display.get_tab_list(0, null).filter(window => !window.is_hidden() &&
        window.get_compositor_private()?.get_size().every(size => size > 0)).length === 2' 20 ||
        { echo "No second editor window: $last_poll" >&2; exit 1; }
    check_async "$(js window_card_look_1)"
    check_async 'return await globalThis.cardLook.measure();' 150
    check_async 'return await globalThis.cardLook.closeButtons();' 40
    check_async 'return await globalThis.cardLook.iconLine();' 40
    check_async 'return await globalThis.cardLook.titleEnds();' 100
    for popup in altTab preview; do
        check_async "return await globalThis.cardLook.borders(\"$popup\");" 15
        boxes=$(shell_eval 'globalThis.cardLook.boxes')
        [[ $boxes =~ title:([0-9,]+)\ card:([0-9,]+) ]] || { echo "No boxes: $boxes" >&2; exit 1; }
        # screenshot matches a pattern of its own, which resets BASH_REMATCH.
        title=${BASH_REMATCH[1]} card=${BASH_REMATCH[2]}
        screenshot "card-look-$popup" >/dev/null
        python3 -I tests/shell/screenshots.py edge-colors "$OUT_DIR/card-look-$popup.png" \
            "title:$title:255,0,0" "card:$card:0,0,255" || exit 1
    done
    check_async 'return await globalThis.cardLook.finish();' 10
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    poll 'global.display.get_tab_list(0, null).length === 0' 10 || { echo "Editor windows left: $last_poll" >&2; exit 1; }
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

padding_rows() {
    # Every part and state with a Padding row: storing what the row shows
    # moves nothing (fix list F27, F39, audit items N12, N18, N22). The parts
    # come from the style groups.
    test "Check that storing the padding each Padding row shows moves nothing"
    toggle EnableExtension 1
    local editor part failed=0
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async "$(js padding_rows_1)" 20
    for part in $(shell_value 'globalThis.paddingRows.rows()'); do
        [[ $part =~ ${PARTS:-.} ]] || continue
        (check_async "return await globalThis.paddingRows.check(\"$part\");" 120) || failed=1
    done
    check_async 'return await globalThis.paddingRows.finish();' 10
    ((!failed)) || exit 1
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

miniature_border() {
    # Audit item N20: the border of a miniature in a window preview started
    # in its middle. Every state, 1, 3 and 20 px, with and without corners,
    # read on all four sides, at the scale of a monitor at 100 % and 200 %.
    # At 200 % the cards of Alt-Tab cut off their miniatures (their sizes do
    # not follow the scale), so there only the box of the frame is checked.
    test "Check that the border of a window miniature is drawn on all four sides"
    toggle EnableExtension 1
    local editor scale popup jobs
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    for scale in 1 2; do
        check "imports.gi.St.ThemeContext.get_for_stage(global.stage).scale_factor = $scale; return true;"
        sleep 0.5  # settle
        check_async "$(js miniature_border_1)" 20
        for popup in windowPopups altTab; do
            check_async "return await globalThis.miniatureBorder.shoot(\"$popup\", \"$OUT_DIR\");" 60
            jobs=$(shell_value 'globalThis.miniatureBorder.jobs')
            [[ $popup$scale != altTab2 ]] || continue
            # shellcheck disable=SC2086
            python3 -I tests/shell/screenshots.py miniature-border "$OUT_DIR" $jobs || exit 1
        done
        check_async 'return await globalThis.miniatureBorder.finish();' 10
    done
    check 'imports.gi.St.ThemeContext.get_for_stage(global.stage).scale_factor = 1; return true;'
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

preview_volume() {
    # The volume bubble of a preview media strip opens from its button, and a press
    # on its slider changes the volume and leaves it open. The bubble lies outside
    # the preview menu, so a folder popup whose member owns the preview took the
    # press for one outside and closed itself, the preview and the bubble.
    test "Check that the preview volume slider takes a press"
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    gjs -m tests/fixtures/mprisPlayer.js &
    player=$!
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '1')" ]] &&
            gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
                --method org.freedesktop.DBus.NameHasOwner org.mpris.MediaPlayer2.SimpleTaskbarTest |
                grep -q true && break
        sleep 0.1
    done
    check 'const {Clutter, Gio} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testVolume = {hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        Main.overview.hide();
        const settings = ext._settings;
        settings.set_boolean("window-preview-media-controls-enabled", true);
        settings.set_int("show-window-previews-timeout", 100);
        settings.set_string("animate-appicon-hover-animation-type", "none");
        return true;'
    sleep 0.6  # settle

    # Opens the editor folder popup by a click, or by hovering its icon.
    volume_folder() {
        check 'const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
            global.settings.set_strv("favorite-apps", apps);
            global.testVolume.folder = ext._core.taskbarController.getAppFolderModel()
                .createFolder(apps[0], apps[1]);
            return true;'
        sleep 0.8  # settle
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const taskbar = ext._core.taskbarController;
            const folder = taskbar.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
            if (!folder)
                return "no folder icon";
            if ('"$1"') {
                const [x, y] = folder.get_transformed_position();
                const [width, height] = folder.get_transformed_size();
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 600, 300);
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            } else {
                taskbar.toggleAppFolderPopup(folder, folder);
            }
            return true;'
        sleep 0.8  # settle
        check 'const surface = ext._core.taskbarController._appFolderPopupController._surface;
            if (!surface || Boolean(surface.hoverOpened) !== '"$1"')
                return "folder popup: " + surface?.hoverOpened;
            global.testVolume.member = surface.members.map(({item}) => item)
                .find(item => item._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            return Boolean(global.testVolume.member) || "no editor member";'
    }

    # Opens the preview of the editor, its volume bubble, and presses on the slider.
    volume_press() {
        check_async "$(js preview_volume_1)"
        [[ ${1:-} == beyond ]] || check_async "$(js preview_media_owner_1)"
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const item = state.member ?? ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            const find = actor => actor.has_style_class_name?.("simple-taskbar-preview-media-volume-button")
                ? actor : actor.get_children().map(find).find(Boolean);
            const button = find(Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton).box);
            if (!button?.mapped)
                return "no volume button";
            const [x, y] = button.get_transformed_position();
            const [width, height] = button.get_transformed_size();
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            return true;'
        sleep 0.3  # settle
        check 'const {Clutter, GLib} = imports.gi;
            const {pointer} = global.testVolume;
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            return true;'
        sleep 0.3  # settle
        # With the popup opened by hovering, the pointer rests on the part of the
        # bubble beyond the preview box, past every leave delay.
        if [[ ${1:-} == beyond ]]; then
            check 'const {GLib} = imports.gi;
                const state = global.testVolume;
                const popover = ext._core.windowPreviews._volumeStrip?.volumePopover;
                const box = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.member._taskbarButton).box.get_transformed_extents();
                const bubble = popover?.get_transformed_extents();
                if (!bubble)
                    return "the volume bubble did not open";
                const x = bubble.get_x() + bubble.get_width() / 2;
                const y = [bubble.get_y() + 2, bubble.get_y() + bubble.get_height() - 2]
                    .find(py => py < box.get_y() || py >= box.get_y() + box.get_height());
                if (y === undefined)
                    return "no part of the bubble lies beyond the preview box";
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                return true;'
            sleep 0.9  # settle
            check 'const state = global.testVolume;
                const previews = ext._core.windowPreviews;
                const result = {popup: Boolean(ext._core.taskbarController._appFolderPopupController._surface),
                    preview: Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.member._taskbarButton)?.isOpen === true,
                    bubble: previews._volumeStrip?.volumePopover.visible === true,
                    lock: previews.isPointerInMemberPreview()};
                return Object.values(result).every(Boolean) || JSON.stringify(result);'
        fi
        # The press lands on the far half of the slider from its value.
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const popover = ext._core.windowPreviews._volumeStrip?.volumePopover;
            if (!popover?.visible)
                return "the volume bubble did not open";
            const box = popover.slider.get_transformed_extents();
            state.popover = popover;
            state.before = popover.slider.value;
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), box.get_x() + box.get_width() / 2,
                box.get_y() + box.get_height() * (state.before > 0.5 ? 0.8 : 0.2));
            return true;'
        # Long enough for a popup that closes after the pointer leaves it.
        sleep 0.8  # settle
        check 'const {Clutter, GLib} = imports.gi;
            const state = global.testVolume;
            if (!state.popover.visible)
                return "the volume bubble closed under the pointer";
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            return true;'
        sleep 0.3  # settle
        check 'const {Clutter, GLib} = imports.gi;
            const state = global.testVolume;
            const open = state.popover.visible;
            const value = state.popover.slider.value;
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            return (open && Math.abs(value - state.before) > 0.2) ||
                JSON.stringify({open, value, before: state.before});'
        sleep 0.3  # settle
        check_async "$(js preview_volume_drag_1)"
    }

    volume_reset() {
        check 'ext._core.taskbarController._appFolderPopupController.close(false);
            return true;'
        # The closed popup goes away in an idle, before its folder may.
        sleep 0.3  # settle
        check 'const state = global.testVolume;
            if (state.folder)
                ext._core.taskbarController.getAppFolderModel().removeFolder(state.folder);
            global.settings.set_strv("favorite-apps", state.favorites);
            ext._overlayModel._removeLauncherSender("volume-test");
            for (const key of ["show-notification-badges",
                "notification-badge-offset-x", "notification-badge-offset-y", "app-folder-hover-action",
                "style-library", "style-assignments"])
                ext._settings.reset(key);
            delete state.folder;
            delete state.member;
            return true;'
        sleep 0.5  # settle
    }

    echo "Bar item"
    volume_press
    volume_reset
    # Glass on the cards and a raised badge stack more actors in Main.uiGroup
    # above the preview; the bottom bar takes presses at the screen edge.
    echo "Member of a folder popup opened by a click, with Glass and a raised badge"
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        global.surfaceEffect(settings, "liquid-glass");
        settings.set_boolean("show-notification-badges", true);
        settings.set_int("notification-badge-offset-x", 6);
        settings.set_int("notification-badge-offset-y", -6);
        ext._overlayModel._handleLauncherUpdate("volume-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.TextEditor.desktop",
            {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
        ]));
        return true;'
    volume_folder false
    volume_press
    volume_reset
    echo "Member of a folder popup opened by hovering"
    # A small miniature makes the card shorter than the bubble, which then
    # reaches beyond the preview box.
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        settings.set_string("app-folder-hover-action", "open-popup");
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {mini: {name: "Mini", styles: {
            "windowPopups-miniatures-normal": {options: {"window-preview-miniature-max-size": 40}}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            previewMiniature: "user:mini/windowPopups-miniatures-normal",
            previewMiniatureHover: "user:mini/windowPopups-miniatures-normal",
        }));
        return true;'
    volume_folder true
    volume_press beyond
    volume_reset
    check 'const {Gio} = imports.gi;
        for (const key of ["window-preview-media-controls-enabled", "show-window-previews-timeout",
            "animate-appicon-hover-animation-type"])
            ext._settings.reset(key);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", global.testVolume.hotCorners);
        delete global.testVolume;
        return true;'
    kill "$player" "$editor"
    wait "$player" "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

preview_heading() {
    # Moving diagonally from an icon to its open preview crosses the neighbour
    # icon. The switch waits while the pointer heads into the box
    # (src/taskbar/windowPreviewController.js:scheduleSwitch, upstream 767c2c2e);
    # before, the neighbour took over at once or, without windows, closed the
    # preview. Resting on the neighbour or moving along the bar still switches or
    # closes at once.
    test "Check that window previews stay open while the pointer heads for them"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    # The editor may bring back more than one window from earlier tests.
    for ((attempt=0; ; attempt++)); do
        drawn=$(shell_eval 'JSON.stringify(global.display.get_tab_list(0, null).filter(window => !window.is_hidden() &&
            window.get_compositor_private()?.get_size().every(size => size > 0))
            .map(window => imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id()))')
        [[ $drawn == *org.gnome.TextEditor.desktop*org.gnome.Calculator.desktop* ||
            $drawn == *org.gnome.Calculator.desktop*org.gnome.TextEditor.desktop* ]] && break
        ((attempt < 200)) || { echo "The editor and calculator did not draw within 20 s: $drawn" >&2; exit 1; }
        sleep 0.1
    done
    check "$(js preview_heading_1)"
    shell_eval 'global.testHeading.warm()' >/dev/null
    sleep 1  # settle
    # eval_unstalled <title> <script>: runs the script, an async function of
    # the walk, and fails unless it answers true. A walk during which the Shell
    # stalled (global.testHeading.stalled) proves nothing, so a failure after a
    # stall runs it again, up to three more times; a failure after a walk that
    # kept pace fails at once.
    eval_unstalled() {
        local result try
        for ((try=0; try<4; try++)); do
            shell_eval 'global.testHeading.stalled = false; true' >/dev/null
            result=$(shell_eval "$2")
            [[ $result == "(true, 'true')" ]] && break
            [[ $(shell_eval 'global.testHeading.stalled') == "(true, 'true')" ]] || break
            echo "$1: the Shell stalled, trying again: $result"
        done
        echo "$1: $result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: $1" >&2; exit 1; }
    }
    heading_eval() {
        eval_unstalled "$1" '(async () => {
            const state = global.testHeading;
            const editor = await state.open();
            if (!editor)
                return "The editor preview did not open";
            const neighbour = state.item("'"$2"'");
            const areas = {};
            '"$3"'
        })()'
    }
    heading_across='const {s, cross, t, box, valid} = state.path(editor, neighbour, true, areas);
            if (!valid)
                return `The path ${s} ${cross} ${t} does not cross the neighbour towards the box ${box}`;
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.walk(cross, t, owners);
            await state.sleep(400);
            return (owners.every(owner => owner === "org.gnome.TextEditor.desktop") &&
                state.owner() === "org.gnome.TextEditor.desktop") || JSON.stringify(owners);'
    for position in bottom left top right; do
        check 'ext._settings.set_string("panel-position", "'"$position"'"); return true;'
        sleep 1.2  # settle
        heading_eval "Heading for the preview across a windowed icon on a $position bar" \
            org.gnome.Calculator.desktop "$heading_across"
    done
    check 'ext._settings.set_string("panel-position", "bottom"); return true;'
    sleep 1.2  # settle
    heading_eval "Heading for the preview across a window-less icon" org.gnome.Nautilus.desktop "$heading_across"
    # The corridor leads to the box at its custom distance.
    check 'ext._settings.set_boolean("window-preview-offset-enabled", true);
        ext._settings.set_int("window-preview-offset", 40);
        return true;'
    heading_eval "Heading for a preview at a custom distance" org.gnome.Calculator.desktop "$heading_across"
    check 'ext._settings.reset("window-preview-offset-enabled");
        ext._settings.reset("window-preview-offset");
        return true;'
    # The previews of folder popup members follow the same corridor.
    eval_unstalled "Heading for the preview of a folder popup member" '(async () => {
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const state = global.testHeading;
        const taskbar = ext._core.taskbarController;
        const model = taskbar.getAppFolderModel();
        ext._core.windowPreviews.hide();
        if (state.folder) {
            taskbar._appFolderPopupController.close(false);
            model.removeFolder(state.folder);
            await state.sleep(300);
        }
        ext._settings.set_string("app-folder-popup-appicon-hover-animation-type", "none");
        state.folder = model.createFolder("org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop");
        await state.sleep(800);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await state.sleep(500);
        const members = taskbar._appFolderPopupController._surface.members;
        const member = id => members.find(({item}) => item._taskbarApp?.get_id() === id);
        const {item: editor, cell: editorCell} = member("org.gnome.TextEditor.desktop");
        const {item: neighbour, cell: neighbourCell} = member("org.gnome.Calculator.desktop");
        const areas = {editor: editorCell, neighbour: neighbourCell};
        const r = state.rect(editorCell);
        const openMember = async () => {
            ext._core.windowPreviews.hide();
            state.move([640, 360]);
            await state.sleep(80);
            state.move([Math.round((r.x1 + r.x2) / 2), Math.round((r.y1 + r.y2) / 2) + 1]);
            await state.sleep(40);
            state.move([Math.round((r.x1 + r.x2) / 2), Math.round((r.y1 + r.y2) / 2)]);
            await state.sleep(700);
            return state.owner() === "org.gnome.TextEditor.desktop" &&
                ext._core.windowPreviews.previewMenu(editor._taskbarButton)?.box.mapped;
        };
        // A first walk through a popup builds what it needs, which under load
        // stalls the pointer motion longer than a heading lasts, so the
        // measured walk comes second.
        if (!await openMember())
            return `The preview of the editor member did not open: ${state.owner()}`;
        const {s: ds, cross: dc, t: dt} = state.path(editor, neighbour, true, areas);
        await state.walk(ds, dc, []);
        await state.walk(dc, dt, []);
        if (!await openMember())
            return `The preview of the editor member did not open: ${state.owner()}`;
        '"$heading_across"'
    })()'
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        ext._core.taskbarController._appFolderPopupController.close(false);
        return true;'
    sleep 0.3  # settle
    check 'ext._core.taskbarController.getAppFolderModel().removeFolder(global.testHeading.folder);
        ext._settings.reset("app-folder-popup-appicon-hover-animation-type");
        return true;'
    sleep 0.8  # settle
    heading_eval "Resting on the neighbour after heading for the preview" org.gnome.Calculator.desktop \
        'const {s, cross} = state.path(editor, neighbour, true);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.sleep(150);
            return state.owner() === "org.gnome.Calculator.desktop" || JSON.stringify([...owners, state.owner()]);'
    heading_eval "Moving along the bar onto a windowed icon" org.gnome.Calculator.desktop \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.settled();
            owners.push(state.owner());
            return owners.at(-1) === "org.gnome.Calculator.desktop" || JSON.stringify(owners);'
    heading_eval "Moving along the bar onto a window-less icon" org.gnome.Nautilus.desktop \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.settled();
            owners.push(state.owner());
            return owners.at(-1) === null || JSON.stringify(owners);'
    # A folder icon on the bar shows no previews: crossing it on the way into the
    # preview holds the preview like any icon, while resting on it or moving
    # along the bar onto it closes the preview at once
    # (src/taskbar/taskbarItemInteractionController.js:hover).
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        state.barFolder = ext._core.taskbarController.getAppFolderModel()
            .createFolder("org.gnome.Nautilus.desktop", "org.gnome.Calculator.desktop");
        return Boolean(state.barFolder);'
    sleep 0.8  # settle
    heading_eval "Heading for the preview across a folder icon" folder "$heading_across"
    heading_eval "Resting on a folder icon after heading for the preview" folder \
        'const {s, cross} = state.path(editor, neighbour, true);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.sleep(150);
            return state.owner() === null || JSON.stringify([...owners, state.owner()]);'
    heading_eval "Moving along the bar onto a folder icon" folder \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.settled();
            owners.push(state.owner());
            return owners.at(-1) === null || JSON.stringify(owners);'
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.barFolder);
        return true;'
    sleep 0.3  # settle
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 360);
        for (const key of ["show-window-previews-timeout", "animate-appicon-hover-animation-type", "panel-position"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testHeading;
        return true;'
    kill "$editor" "$calculator"
    wait "$editor" "$calculator" 2>/dev/null || :
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '0')" ]] && break
        sleep 0.1
    done
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

undrawn_windows() {
    # A Wayland window joins the tab list before it draws, with a 0×0 actor that
    # gives no preview. Hovering its icon then opened nothing until the pointer
    # entered again; the preview now opens once the window draws
    # (src/taskbar/windowPreviewController.js:_waitForFirstDraw).
    test "Check that hovering the icon of a window that has not drawn opens its preview once it draws"
    toggle EnableExtension 1
    release="$HOME/undrawn-window-release"
    rm -f "$release"
    gjs -m tests/fixtures/undrawnWindow.js "$release" &
    undrawn=$!
    for ((attempt=0; ; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).some(window =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop")') == "(true, 'true')" ]] && break
        ((attempt < 100)) || { echo "The undrawn test window did not appear" >&2; exit 1; }
        sleep 0.1
    done
    result=$(shell_eval '(async () => {
        const {Clutter, Gio, GLib} = imports.gi;
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const state = global.testUndrawn = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        ext._settings.set_int("show-window-previews-timeout", 100);
        ext._settings.set_string("animate-appicon-hover-animation-type", "none");
        Main.overview.hide();
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        move(640, 360);
        await sleep(80);
        move(640, 361);
        await sleep(300);
        const item = state.item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "simple-taskbar-test-01.desktop");
        if (!item)
            return "The icon of the undrawn window is missing";
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        move(Math.round(x + width / 2), Math.round(y + height / 2));
        await sleep(600);
        const window = global.display.get_tab_list(0, null).find(candidate =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(candidate)?.get_id() === "simple-taskbar-test-01.desktop");
        const undrawn = window.get_compositor_private()?.get_size().some(size => size <= 0) ?? true;
        return (item.hover && undrawn && !ext._core.windowPreviews._previewItem) ||
            JSON.stringify({hover: item.hover, undrawn, owner: Boolean(ext._core.windowPreviews._previewItem)});
    })()')
    echo "Hovered before the window drew: $result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: the undrawn window was not hovered as expected" >&2; exit 1; }
    touch "$release"
    for ((attempt=0; ; attempt++)); do
        result=$(shell_eval '(() => {
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const item = global.testUndrawn.item;
            const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
            return ext._core.windowPreviews._previewItem === item && Boolean(menu?.isOpen);
        })()')
        [[ $result == "(true, 'true')" ]] && break
        ((attempt < 40)) || { echo "Failed: no preview opened after the window drew: $result" >&2; exit 1; }
        sleep 0.1
    done
    # A window of the app that has not drawn yet joins the open preview once it
    # draws (src/taskbar/windowPreviewController.js:_watchUndrawn).
    test "Check that an open preview adds a new window of its app once it draws"
    second_release="$HOME/undrawn-window-release-2"
    rm -f "$second_release"
    gjs -m tests/fixtures/undrawnWindow.js "$second_release" &
    second_undrawn=$!
    for ((attempt=0; ; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).filter(window =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop")
            .length') == "(true, '2')" ]] && break
        ((attempt < 100)) || { echo "The second undrawn test window did not appear" >&2; exit 1; }
        sleep 0.1
    done
    # Whether the preview of the test window is open with $1 cards while $2 of
    # its windows have not drawn; the state otherwise.
    preview_cards() {
        shell_eval '(() => {
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const item = global.testUndrawn.item;
            const button = item._taskbarButton;
            const undrawn = global.display.get_tab_list(0, null).filter(window =>
                imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop" &&
                (window.get_compositor_private()?.get_size().some(size => size <= 0) ?? true)).length;
            const state = {open: ext._core.windowPreviews._previewItem === item && Boolean(ext._core.windowPreviews.previewMenu(button)?.isOpen),
                cards: ext._core.windowPreviews.previewMenu(button)?.previewBox.get_n_children() ?? 0, undrawn};
            return (state.open && state.cards === '"$1"' && state.undrawn === '"$2"') || JSON.stringify(state);
        })()'
    }
    sleep 0.6  # settle
    result=$(preview_cards 1 1)
    echo "Open preview before the new window drew: $result"
    [[ $result == "(true, 'true')" ]] ||
        { echo "Failed: the preview was not open with one card beside the undrawn window" >&2; exit 1; }
    touch "$second_release"
    for ((attempt=0; ; attempt++)); do
        result=$(preview_cards 2 0)
        [[ $result == "(true, 'true')" ]] && break
        ((attempt < 40)) || { echo "Failed: the open preview did not add the window once it drew: $result" >&2; exit 1; }
        sleep 0.1
    done
    echo "Open preview after the new window drew: $result"
    test "Check that window previews refresh in opening order"
    check 'const previews = ext._core.windowPreviews;
        const item = global.testUndrawn.item;
        const windows = previews._previewWindows(item).sort((a, b) => b.get_stable_sequence() - a.get_stable_sequence());
        const seen = [];
        const create = previews._createWindowPreview;
        const list = previews._previewWindows;
        try {
            previews._previewWindows = () => windows.slice();
            previews._createWindowPreview = function (window, ...args) {
                seen.push(window);
                return create.call(this, window, ...args);
            };
            previews._refresh(item);
            return seen.length === 2 && seen[0] === windows[1] && seen[1] === windows[0];
        } finally {
            previews._createWindowPreview = create;
            previews._previewWindows = list;
        }'
    # Leaving a card ended its peek at once, and the next one began only after
    # its delay, so the desktop flashed between two (user video 2026-12-28).
    test "Check that a peek hands over between two previews without showing the desktop"
    local calculator
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    wait_until 'return global.display.get_tab_list(0, null).some(window =>
        window.get_wm_class() === "org.gnome.Calculator" &&
        window.get_compositor_private()?.get_size().every(size => size > 0));'
    check_async "$(js peek_hand_over_1)" 30
    check "$(js peek_windows_xp_1)"
    kill "$calculator"
    wait "$calculator" 2>/dev/null || :
    # The box went on easing after its own animation had ended and destroyed it.
    test "Check that a window preview that animates out takes another close"
    check 'const previews = ext._core.windowPreviews;
        const {item} = global.testUndrawn;
        const animations = imports.gi.St.Settings.get();
        const inhibited = !animations.enable_animations;
        if (inhibited)
            animations.uninhibit_animations();
        ext._settings.set_string("window-preview-animation", "fade");
        try {
            previews._refresh(item);
            const menu = previews.previewMenu(item._taskbarButton);
            previews.hide(true);
            const leaving = previews._closingPreviewMenus.has(menu);
            menu.close();
            return (leaving && !previews._closingPreviewMenus.size) || String(leaving);
        } finally {
            ext._settings.reset("window-preview-animation");
            if (inhibited)
                animations.inhibit_animations();
        }'
    check 'const state = global.testUndrawn;
        ext._core.windowPreviews.hide();
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 360);
        for (const key of ["show-window-previews-timeout", "animate-appicon-hover-animation-type"])
            ext._settings.reset(key);
        state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testUndrawn;
        return true;'
    kill "$undrawn" "$second_undrawn"
    wait "$undrawn" "$second_undrawn" 2>/dev/null || :
    rm -f "$release" "$second_release"
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '0')" ]] && break
        sleep 0.1
    done
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
