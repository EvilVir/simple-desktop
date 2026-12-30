# SPDX-License-Identifier: GPL-2.0-or-later
bar_padding() {
    test "Check taskbar bar padding around every button"
    check 'const settings = ext._settings;
        global.barPaddingSaved = global.settings.get_strv("favorite-apps");
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
        settings.set_boolean("panel-height-follow-icon-size", false);
        settings.set_int("icon-edge-padding", 3);
        settings.set_int("icon-size", 42);
        settings.set_int("panel-height", 48);
        settings.set_boolean("show-desktop-button-visible", true);
        return true;'
    sleep 1  # settle
    if [[ -n ${BAR_PADDING_SCREENSHOTS:-} ]]; then
        screenshot unstyled-rest
        for target in app clock system start; do
            shell_eval "(async () => {
                const {Clutter, GLib} = imports.gi;
                const {startButtonController, taskbarController} =
                    Main.extensionManager.lookup('$UUID').stateObj._core;
                const actors = {app: taskbarController.getItems()[0], clock: Main.panel.statusArea.dateMenu,
                    system: Main.panel.statusArea.quickSettings, start: startButtonController.actor};
                const actor = actors['$target'];
                const [x, y] = actor.get_transformed_position();
                const [w, h] = actor.get_transformed_size();
                global.barPaddingPointer ??= global.stage.context.get_backend().get_default_seat()
                    .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
                for (let i = 0; i < 4; i++) {
                    global.barPaddingPointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2 + i, y + h / 2);
                    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
                        resolve(); return GLib.SOURCE_REMOVE;
                    }));
                }
                return true;
            })()"
            sleep 0.4  # frames
            screenshot "unstyled-$target"
        done
        shell_eval '(global.barPaddingPointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 600, 300),
            delete global.barPaddingPointer, true)'
    fi
    check "$(js bar_padding_1)"
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-zero
    check 'global.zeroBarPadding = global.measureBarPadding(); return true;'
    check 'global.setBarPadding(6); return true;'
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-fixed
    check 'global.fixedBarPadding = global.measureBarPadding();
        ext._settings.set_boolean("panel-height-follow-icon-size", true);
        global.setBarPadding(0);
        return true;'
    sleep 0.5  # settle
    check 'global.followZeroBarPadding = global.measureBarPadding();
        global.setBarPadding(6);
        return true;'
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-follow
    check 'global.followBarPadding = global.measureBarPadding();
        ext._primaryPanelController._buttonPaddingController.setTouched(true);
        return true;'
    sleep 0.5  # settle
    check 'global.touchedBarPadding = global.measureBarPadding();
        ext._primaryPanelController._buttonPaddingController.setTouched(false);
        ext._settings.set_boolean("panel-height-follow-icon-size", false);
        ext._settings.set_int("panel-height", global.followZeroBarPadding.height);
        return true;'
    sleep 0.5  # settle
    check 'global.equalHeightBarPadding = global.measureBarPadding();
        ext._settings.set_boolean("panel-height-follow-icon-size", true);
        return true;'
    sleep 0.5  # settle
    check "$(js bar_padding_2)"
    sleep 0.5  # settle
}

clock_alignment() {
    # A panel position change rebuilds the extension from an idle, and the new
    # clock controller lays the clock out again after the next stage update.
    # Under load both can come after any fixed wait, so wait until neither is
    # pending and a frame has been painted since.
    test "Check clock alignment in horizontal and vertical panels"
    wait_clock_settled() {
        local result
        result=$(shell_eval '(async () => {
            const {GLib} = imports.gi;
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const painted = () => new Promise(resolve => {
                let timeoutId = 0;
                const paintId = global.stage.connect("after-paint", () => {
                    global.stage.disconnect(paintId);
                    GLib.source_remove(timeoutId);
                    resolve();
                });
                timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                    global.stage.disconnect(paintId);
                    resolve();
                    return GLib.SOURCE_REMOVE;
                });
                global.stage.queue_redraw();
            });
            const deadline = GLib.get_monotonic_time() + 5000000;
            while (GLib.get_monotonic_time() < deadline) {
                await painted();
                const clock = ext._primaryPanelController?._clockController;
                if (!ext._rebuildId && clock && !clock._clockAfterUpdateId) {
                    await painted();
                    return true;
                }
            }
            return false;
        })()')
        [[ $result == "(true, 'true')" ]] || { echo "The clock did not settle: $result" >&2; exit 1; }
    }
    toggle EnableExtension 1
    check 'ext._settings.set_int("panel-height", 100);
        ext._settings.set_string("clock-style", "windows");
        return true;'
    for position in bottom left; do
        check "ext._settings.set_string('panel-position', '$position'); return true;"
        wait_clock_settled
        for alignment in left center right; do
            check "ext._settings.set_string('clock-custom-alignment', '$alignment'); return true;"
            sleep 0.2  # settle
            check "const {Clutter, Pango} = imports.gi;
                const clock = Main.panel.statusArea.dateMenu._clockDisplay.clutter_text;
                const alignment = '$alignment';
                const expected = Pango.Alignment[alignment.toUpperCase()];
                const actorAlignment = {left: Clutter.ActorAlign.START, center: Clutter.ActorAlign.CENTER,
                    right: Clutter.ActorAlign.END}[alignment];
                return clock.text.includes(String.fromCharCode(10)) && clock.get_layout().get_alignment() === expected &&
                    ('$position' !== 'left' || clock.x_align === actorAlignment) ||
                    [clock.text, clock.get_layout().get_alignment(), clock.x_align];"
        done
    done
    check 'ext._settings.set_string("panel-position", "bottom");
        ext._settings.set_string("clock-style", "gnome");
        ext._settings.set_string("clock-custom-alignment", "right");
        return true;'
    wait_clock_settled
    check 'const dateMenu = Main.panel.statusArea.dateMenu;
        const clock = dateMenu._clockDisplay.clutter_text;
        const {Clutter, Pango} = imports.gi;
        return clock.text === dateMenu._clock.clock && clock.x_align === Clutter.ActorAlign.END &&
            clock.get_layout().get_alignment() === Pango.Alignment.RIGHT ||
            [clock.text, dateMenu._clock.clock, clock.x_align, clock.get_layout().get_alignment()];'
    check 'for (const key of ["panel-position", "panel-height", "clock-style", "clock-custom-alignment"])
            ext._settings.reset(key);
        return true;'
    toggle DisableExtension 2
}

other_buttons() {
    test "Check other button padding, shadow and icon size"
    toggle EnableExtension 1
    check 'const fx = {color: "rgb(255,0,0)", transparency: 0, size: 2, spread: 4, offset: 0, angle: 180};
        const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {t: {name: "T", styles: {
            "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx, shadow: fx,
                padding: {top: 5, right: 25, bottom: 5, left: 25}}
        }, options: {}}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            menuButtonRest: "user:t/otherButtons-buttons-normal",
            plainButtonRest: "user:t/otherButtons-buttons-normal",
        }));
        return true;'
    sleep 1  # settle
    check 'const counts = {effects: 0, shadows: 0};
        const walk = actor => {
            if (actor.get_effect("simple-taskbar-style-effects")) counts.effects++;
            if (/simple-taskbar-content-shadow-/.test(actor.get_style_class_name?.() ?? "")) counts.shadows++;
            actor.get_children().forEach(walk);
        };
        walk(Main.panel);
        return (counts.effects > 0 && counts.shadows > 0) || counts;'
    check 'const qs = Main.panel.statusArea.quickSettings;
        const style = qs.get_style() ?? "";
        return style.includes("natural-hpadding: 25px") || style;'
    # Uneven sides stay uneven: the button pads both sides by the smaller,
    # its child takes the rest (Shell's ButtonBox ignores CSS padding).
    check 'const settings = ext._settings;
        const library = JSON.parse(settings.get_string("style-library"));
        library.sets.t.styles["otherButtons-buttons-normal"].padding = {top: 0, right: 30, bottom: 0, left: 10};
        library.sets.t.styles["otherButtons-buttons-normal"].iconSize = 24;
        settings.set_string("style-library", JSON.stringify(library));
        return true;'
    wait_until 'const qs = Main.panel.statusArea.quickSettings;
        const style = (qs.get_style() ?? "") + (qs.get_first_child().get_style() ?? "");
        return (style.includes("natural-hpadding: 10px") && style.includes("margin: 0px 20px 0px 0px")) || style;'
    # The Normal icon size comes in a stylesheet of its own.
    wait_until 'const icons = [];
        const walk = actor => {
            if (actor.is_mapped() && actor.has_style_class_name?.("system-status-icon"))
                icons.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(Main.panel);
        const sizes = icons.map(icon => icon.get_theme_node().get_length("icon-size"));
        return (sizes.length > 0 && sizes.every(size => size === 24)) || JSON.stringify(sizes);'
    check 'for (const key of ["panel-buttons-follow-app-highlight", "style-library", "style-assignments"])
            ext._settings.reset(key);
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

other_button_icon_sizes() {
    # The icon size of the other buttons is a field of the style of each
    # state (styleIconSize.js): Normal lays the icons out at its size, another
    # state scales them over their button (panelIconSizeController.js).
    test "Check per-state icon sizes of status, AppIndicator and legacy tray icons"
    toggle EnableExtension 1
    check_async "$(js other_button_icon_sizes_1)"
    check "$(js other_button_icon_sizes_2)"
    wait_until "$(js other_button_icon_sizes_3)"
    check 'const {plain, app, legacy} = global.testIconSizes;
        [plain, app, legacy].forEach(button => button.set_hover(true));
        return true;'
    wait_until "$(js other_button_icon_sizes_4)"
    # Pressed has no style of its own: it draws the Hover size. With GNOME
    # animations off a state takes its size at once.
    check 'const {Clutter, GLib} = imports.gi;
        const {plain, plainIcon, app, legacy} = global.testIconSizes;
        [plain, app, legacy].forEach(button => button.set_hover(false));
        const rest = plainIcon.scale_x === 1 && !plainIcon.get_transition("scale-x");
        const pointer = global.testIconSizes.pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [x, y] = plain.get_transformed_position();
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + plain.width / 2, y + plain.height / 2);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return rest;'
    wait_until 'const {plain, plainIcon} = global.testIconSizes;
        return (plain.pressed && plainIcon.scale_x.toFixed(2) === "1.40") || [plain.pressed, plainIcon.scale_x];'
    # Active inherits the icon size from Pressed, which draws Hover.
    check 'const {Clutter, GLib} = imports.gi;
        const {pointer, app, appIcon} = global.testIconSizes;
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.stage.width / 2, global.stage.height / 2);
        app.add_style_pseudo_class("checked");
        return (appIcon.scale_x.toFixed(2) === "1.40" && !appIcon.get_transition("scale-x")) || appIcon.scale_x;'
    # Pressed with a size of its own: Active, which inherits it, follows.
    check 'const {GLib} = imports.gi;
        const {styles} = global.testIconSizes;
        const library = JSON.parse(ext._settings.get_string("style-library"));
        library.sets.icons.styles["otherButtons-buttons-pressed"] = {iconSize: 32,
            inherit: styles.INHERIT_FIELDS.filter(field => field !== "iconSize")};
        const set = styles.normalizeSet(library.sets.icons);
        ext._settings.set_string("style-library", JSON.stringify({version: 2, sets: {icons: set}}));
        ext._settings.set_value("style-assignments",
            new GLib.Variant("a{ss}", styles.setAssignments("user:icons", set)));
        return true;'
    wait_until 'const {plain, plainIcon, appIcon} = global.testIconSizes;
        return (!plain.hover && plainIcon.scale_x === 1 && appIcon.scale_x.toFixed(2) === "1.60") ||
            [plain.hover, plainIcon.scale_x, appIcon.scale_x];'
    check 'const {Clutter, GLib} = imports.gi;
        const {pointer, plain} = global.testIconSizes;
        const [x, y] = plain.get_transformed_position();
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + plain.width / 2, y + plain.height / 2);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return true;'
    wait_until 'const {plain, plainIcon} = global.testIconSizes;
        return (plain.pressed && plainIcon.scale_x.toFixed(2) === "1.60") || [plain.pressed, plainIcon.scale_x];'
    # With animations on, a state change eases over the highlight transition.
    check 'const {Clutter, GLib, St} = imports.gi;
        const state = global.testIconSizes;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.stage.width / 2, global.stage.height / 2);
        state.inhibited = !St.Settings.get().enable_animations;
        if (state.inhibited)
            St.Settings.get().uninhibit_animations();
        state.app.remove_style_pseudo_class("checked");
        const transition = state.appIcon.get_transition("scale-x");
        const duration = transition?.get_duration();
        return (duration === state.fade.HIGHLIGHT_FADE_DURATION && duration > 0 && state.appIcon.scale_x > 1) ||
            [duration, state.appIcon.scale_x];'
    wait_until 'const {appIcon} = global.testIconSizes;
        return (appIcon.scale_x === 1 && !appIcon.get_transition("scale-x")) || appIcon.scale_x;'
    check 'const {St} = imports.gi;
        if (global.testIconSizes.inhibited)
            St.Settings.get().inhibit_animations();
        return true;'
    toggle DisableExtension 2
    check "$(js other_button_icon_sizes_5)"
    check 'const {plain, app, legacy, pointer} = global.testIconSizes;
        [plain, app, legacy].forEach(button => button.destroy());
        pointer.run_dispose?.();
        delete global.testIconSizes;
        return true;'
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_border() {
    # The Show desktop button is a part of the other buttons: its border is the
    # line beside it, and its hover state has a background of its own.
    test "Check the border and hover background of the Show desktop button"
    toggle EnableExtension 1
    check_async "$(js show_desktop_border_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_own_part() {
    # The Show desktop button has a part of its own: a style of the other
    # buttons (background, border, gradient, glow, hover) leaves it to the
    # theme look, and its own Normal style still draws.
    test "Check that a style of the other buttons leaves the Show desktop button alone"
    toggle EnableExtension 1
    check_async "$(js show_desktop_own_part_1)" 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

clock_button_font() {
    # The text of a style of the other buttons reaches the clock: St sets
    # the theme font and attributes in its own style-changed handler, so the
    # style applies after it, also the first time; a size alone keeps the
    # bold of the theme; the Windows clock markup leaves out the size a
    # style of its button sets.
    test "Check that the font and colour of a Buttons style reach the clock"
    toggle EnableExtension 1
    check_async "$(js clock_button_font_1)" 25
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

clock_text_transparency() {
    # A text transparency of 100 % hides the clock text in every state, for
    # a custom and a theme text colour: Pango reads a foreground alpha of 0
    # as unset, so the alpha never goes below 1.
    test "Check that a fully transparent Buttons text hides the clock text"
    toggle EnableExtension 1
    check_async "$(js clock_text_transparency_1)" 25
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

button_style_positions() {
    # The stylesheet zeroes only the borders across the bar of a styled
    # panel button: the theme gaps along the bar (the clock label has 6/3/6/3)
    # stay, so a background or border of a Buttons style moves neither the
    # clock nor the System menu, and nothing stays moved after it.
    test "Check that a Buttons style moves neither the clock nor the System menu"
    toggle EnableExtension 1
    check_async "$(js button_style_positions_1)" 25
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_switch_positions() {
    # Switching the Background or the Border of the Show desktop button on
    # keeps its theme line room and the stylesheet gap, so neither it nor
    # the clock beside it moves, and nothing stays moved after.
    test "Check that a Show desktop Background or Border moves nothing"
    toggle EnableExtension 1
    check_async "$(js show_desktop_switch_positions_1)" 25
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

panel_button_states() {
    # The look of a button knew more presses than its shape, so a held
    # Activities button drew the Pressed background with the Normal padding;
    # and a smaller Pressed padding took the button from under the pointer,
    # which dropped the press and grew it back, over and over (N36).
    test "Check that look, padding, icon size and radius of the other buttons show one state, under the pointer"
    toggle EnableExtension 1
    check_async "$(js panel_button_states_1)" 20
    check_async 'return await global.testButtonStates.check([3, 6, 12, 18], 0.5);' 40
    check_async 'return await global.testButtonStates.overview();' 20
    check_async 'return await global.testButtonStates.check([20, 20, 2, 2], 0.97);' 40
    check_async 'return await global.testButtonStates.check([20, 2, 2, 2], 0.04);' 40
    check_async 'return await global.testButtonStates.finish();' 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

button_padding_sides() {
    # A style padding of the other buttons pads the panel button by the
    # smaller of left and right (Shell's ButtonBox pads both sides by one
    # -natural-hpadding) and its child by the rest, so an even 3 moves
    # nothing and each side moves only its own side, Top and Bottom too; a
    # button without a menu (St.Button) takes its Pressed padding as CSS
    # padding; a Show desktop state with only a padding takes it.
    test "Check that each side of a Buttons padding moves only its side, also Pressed and Show desktop Hover"
    toggle EnableExtension 1
    check_async "$(js button_padding_sides_1)" 25
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

vertical_padding_sides() {
    # On a taskbar at the left the child of a panel button takes Top and
    # Bottom of its state in place of the bar padding (it took only the bar
    # padding), the System menu too; Left and Right, hidden there, draw
    # nothing. The bar padding of a built-in set turns with the bar: at the
    # right the System menu opened 10 px over it.
    test "Check that Top and Bottom of a Buttons padding move their side on a taskbar at the left"
    toggle EnableExtension 1
    check_async "$(js vertical_padding_sides_1)" 30
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

surface_effect_alone() {
    # A surface effect as the only change of a state draws at once in each
    # mode: the other buttons were tracked by the highlight layer only for
    # a look, a shadow or the app highlight, which the Dock and GNOME panel
    # modes do not follow (panelButtonHighlightLayer.js:_readElementAssignments,
    # N31). Each part is shot without a style and with only Iridescent.
    # Show desktop and the tray items have no surface effect place, and the
    # editor shows them no Surface effect row.
    test "Check that a surface effect as the only change of a state draws in every mode"
    toggle EnableExtension 1
    check_async "$(js surface_effect_alone_1)"
    local mode part rect failed=0
    for mode in taskbar macos-dock default-panel; do
        check_async "return await global.testEffectAlone.mode(\"$mode\");" 20
        for part in buttons appButtons bar; do
            check_async 'return await global.testEffectAlone.reset();'
            rect=$(shell_eval "global.testEffectAlone.rect(\"$part\")")
            [[ $rect =~ ^\(true,\ \'\"([0-9\ -]+)\"\'\)$ ]] || { echo "$mode $part: not shown"; continue; }
            rect=${BASH_REMATCH[1]}
            sleep 0.3  # frames
            screenshot "effect-alone-$mode-$part-plain" >/dev/null
            check_async "return await global.testEffectAlone.apply(\"$part\");" 15
            sleep 0.3  # frames
            screenshot "effect-alone-$mode-$part-effect" >/dev/null
            python3 -I tests/shell/screenshots.py effect-drawn "$OUT_DIR/effect-alone-$mode-$part-plain.png" \
                "$OUT_DIR/effect-alone-$mode-$part-effect.png" "$mode $part" $rect || failed=1
        done
    done
    check_async 'return await global.testEffectAlone.finish();' 20
    toggle DisableExtension 2
    ((failed == 0)) || exit 1
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

# The clock text reads on its bar under every built-in set in every mode
# card, reached from a fresh profile and from a profile of that mode
# stored under the set of the opposite theme. A bar a style draws takes
# the theme of that style also in Windows XP and macOS Dock, whose stored
# light or dark theme suits only their own bar look
# (styleKeyBackend.js:_resolveOverrides, N34). A dark set draws a dark
# bar and a light set a light one, and the set reads as unchanged after
# the switches: a mode profile saved under another set brought back that
# set's theme (panelModeProfiles.js:keepSetTheme, N37).
# Each set is a unit of its own, so they can run in different shards.
bar_theme_text_dark_acrylic() {
    test "Check that the bar keeps the theme of the built-in set in use in every mode and its clock reads (Dark Acrylic)"
    local failed=0
    bar_theme_start
    bar_theme_set darkAcrylic
    bar_theme_finish
}

bar_theme_text_light_acrylic() {
    test "Check that the bar keeps the theme of the built-in set in use in every mode and its clock reads (Light Acrylic)"
    local failed=0
    bar_theme_start
    bar_theme_set lightAcrylic
    bar_theme_finish
}

bar_theme_text_original_dark() {
    test "Check that the bar keeps the theme of the built-in set in use in every mode and its clock reads (Original Dark)"
    local failed=0
    bar_theme_start
    bar_theme_set originalDark
    bar_theme_finish
}

bar_theme_text_original_light() {
    test "Check that the bar keeps the theme of the built-in set in use in every mode and its clock reads (Original Light)"
    local failed=0
    bar_theme_start
    bar_theme_set originalLight
    bar_theme_kept
    bar_theme_finish
}

# This and the next set failed of the unit.
bar_theme_set() {
    # Windows XP draws its own bar under every set, white text on its blue
    # (contrast 2.87), which stays as it is to the pixel: there the check
    # only keeps it from getting worse.
    local set=$1 mode path rect least theme
    for mode in taskbar dock default-panel windows-xp windows-10 macos-dock; do
        for path in fresh opposite; do
            check_async "return await global.testBarTheme.prepare(\"$set\", \"$mode\", \"$path\");" 40
            rect=$(shell_eval 'global.testBarTheme.clock()')
            [[ $rect =~ ^\(true,\ \'\"([0-9\ -]+)\"\'\)$ ]] || { echo "$set $mode $path: no clock shown"; failed=1; continue; }
            rect=${BASH_REMATCH[1]}
            sleep 0.3  # frames
            screenshot "bar-theme-$set-$mode-$path" >/dev/null
            least=4.5 theme=dark
            [[ $set == *[lL]ight* ]] && theme=light
            # Windows XP, and macOS Dock without a set drawing its bar,
            # keep their own look.
            [[ $mode == windows-xp ]] && least=2.8 theme=any
            [[ $mode == macos-dock && $set == original* ]] && theme=any
            python3 -I tests/shell/screenshots.py text-contrast "$set $mode $path" \
                "$OUT_DIR/bar-theme-$set-$mode-$path.png" $rect $least $theme || failed=1
            check_async "return await global.testBarTheme.unchanged(\"$set\");" 10 || failed=1
        done
    done
}

# After the modes of a set, in the same session: on a first visit without a
# set the GNOME panel is 51 px thick instead of 32.
bar_theme_kept() {
    # Only the theme comes back: each mode keeps its own panel height and
    # button padding, a theme picked by hand on the bar of the set survives
    # a switch, and with axis profiles on a position change brings back no
    # theme of another set (panelModeProfiles.js:keepSetTheme).
    test "Check that a mode keeps its own sizes, and the bar a theme picked by hand and that of its set"
    local rect
    check_async 'const alone = await global.testBarTheme.heights(null);
        const withSet = await global.testBarTheme.heights("originalDark");
        return alone === withSet && withSet.split(" / ")[1].endsWith(" 12") || `${alone} | ${withSet}`;' 80
    check_async 'return await global.testBarTheme.handTheme();' 40
    rect=$(shell_eval 'global.testBarTheme.clock()')
    if [[ $rect =~ ^\(true,\ \'\"([0-9\ -]+)\"\'\)$ ]]; then
        rect=${BASH_REMATCH[1]}
        sleep 0.3  # frames
        screenshot "bar-theme-hand-picked-light" >/dev/null
        python3 -I tests/shell/screenshots.py text-contrast "theme picked by hand" \
            "$OUT_DIR/bar-theme-hand-picked-light.png" $rect 4.5 light || failed=1
    else
        echo "theme picked by hand: no clock shown"
        failed=1
    fi
    check_async 'const seen = await global.testBarTheme.axis();
        return seen === "dark dark / dark dark" || seen;' 40
}

bar_theme_start() {
    toggle EnableExtension 1
    check_async "$(js bar_theme_text_1)"
}

# Reads failed of the unit.
bar_theme_finish() {
    check_async 'return await global.testBarTheme.finish();' 30
    check 'delete global.testBarTheme; return true;'
    toggle DisableExtension 2
    ((failed == 0)) || exit 1
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

# The bar of the mode as it stays: no rebuild and no store into the set in use
# left, the Overview hidden and the icons drawn at their size.
mode_return_drawn() {
    wait_until "return ext._settings.get_string('active-panel-mode') === '$1';" 30
    check_async 'return await global.testModeReturn.finish();'
    styles_settled
    wait_until "return global.testModeReturn.drawn('$1');" 30
    sleep 0.3  # frames
}

mode_return_look() {
    # The Windows XP, Windows 10 and macOS Dock cards and the way back to
    # Taskbar, chosen as the preferences choose them
    # (tests/fixtures/modeChange.js), leave the bar of the set in use as it
    # was to the pixel, clock aside, and the set and its styles unchanged.
    # Light Acrylic goes first each time: its light theme stayed after macOS
    # Dock (N40). The next settings of the preferences moved the values a
    # mode had stored (the Windows 10 Start logo, highlight sizes) into the
    # set in use, the profiles skipped the keys a set styles (Windows XP
    # left a thinner, see-through bar), and Windows XP and Windows 10 took
    # the style off the taskbar (N38, N39). Windows 10 also takes only the
    # surface effect off a bar, which then drew over the gradient of the bar
    # (surfacePainters.js), so its card also runs with two removed sets
    # that have both (retiredBuiltinSets.js), as sets of the user.
    test "Check that the bar looks the same after the Windows XP, Windows 10 and macOS Dock cards and back"
    toggle EnableExtension 1
    check_async "$(js mode_return_look_1)"
    local shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell} rects before after mode shot failed=0
    local x y width height clock_x clock_y clock_width clock_height set shots
    for mode in windows-xp windows-10 macos-dock windows-10:airDark windows-10:horizonDark; do
        set=darkAcrylic
        [[ $mode != *:* ]] || set=${mode#*:} mode=${mode%:*}
        shots=mode-return-$set-$mode
        check_async 'return await global.testModeReturn.apply("lightAcrylic");' 20
        check_async 'return await global.testModeReturn.apply("'"$set"'");' 20
        mode_return_drawn taskbar
        rects=$(shell_eval 'global.testModeReturn.rects()')
        [[ $rects =~ ^\(true,\ \'\"([0-9\ -]+)\"\'\)$ ]] || { echo "No bar shown: $rects"; exit 1; }
        before=${BASH_REMATCH[1]}
        screenshot "$shots-before" >/dev/null
        for shot in "$mode" taskbar; do
            GI_TYPELIB_PATH="$shell_lib/girepository-1.0" LD_LIBRARY_PATH="$shell_lib" \
                gjs -m tests/fixtures/modeChange.js card "$shot"
            mode_return_drawn "$shot"
            screenshot "$shots-$shot" >/dev/null
        done
        rects=$(shell_eval 'global.testModeReturn.rects()')
        [[ $rects =~ ^\(true,\ \'\"([0-9\ -]+)\"\'\)$ ]] || { echo "$set $mode: no bar shown after the return: $rects"; exit 1; }
        after=${BASH_REMATCH[1]}
        if [[ $after != "$before" ]]; then
            echo "$set $mode: the bar or its clock moved: $before, then $after"
            failed=1
        fi
        # The bar on both sides of the clock button.
        read -r x y width height clock_x clock_y clock_width clock_height <<<"$before"
        python3 -I tests/shell/screenshots.py same-look \
            "$OUT_DIR/$shots-before.png" "$OUT_DIR/$shots-taskbar.png" \
            "$x" "$y" $((clock_x - x)) "$height" || failed=1
        python3 -I tests/shell/screenshots.py same-look \
            "$OUT_DIR/$shots-before.png" "$OUT_DIR/$shots-taskbar.png" \
            $((clock_x + clock_width)) "$y" $((x + width - clock_x - clock_width)) "$height" || failed=1
        # In a subshell: a failed check ends it, and the next card still runs.
        (check_async 'return global.testModeReturn.unchanged();') || failed=1
    done
    check 'delete global.testModeReturn; return true;'
    toggle DisableExtension 2
    ((failed == 0)) || exit 1
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_styled() {
    # A styled Show desktop button draws what its style says: Border off draws
    # no line in the room the line takes, a margin of its style replaces the
    # gap of the stylesheet (none keeps it, so a switch moves nothing beside
    # it), its padding widens it, and Desktop shown without a style of its own
    # inherits Normal, where Background off draws no theme background.
    test "Check that a styled Show desktop button draws no theme line or background and keeps its gap"
    toggle EnableExtension 1
    check_async "$(js show_desktop_styled_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_padding() {
    # The padding of a Hover, Pressed or Desktop shown style widens the button in
    # that state, also in a set that leaves Normal without a style.
    test "Check that the Show desktop button takes the padding of its state without a Normal style"
    toggle EnableExtension 1
    check_async "$(js show_desktop_padding_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_floating() {
    # At the end of a floating bar with padding, the button follows the curve of
    # the bar: its corners on the bar's side take the bar radius less the
    # padding (12 - 4), at the full height of the button.
    test "Check that the Show desktop button follows the corner of a padded floating bar"
    toggle EnableExtension 1
    check_async "$(js show_desktop_floating_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_effects() {
    # Audit item N41: at the round end of a bar the button is narrower than
    # the curve. The Glow and the Shadow follow the part of it the Background
    # fills, in each state, and draw nothing outside the bar. Read from
    # screenshots, with the button at each end, on a bar at the left, and on
    # the taskbar.
    test "Check that the Glow and Shadow of the Show desktop button follow its Background"
    toggle EnableExtension 1
    local jobs
    check_async "$(js show_desktop_effects_1)" 20
    check_async "return await globalThis.desktopEffects.shoot(\"$OUT_DIR\");" 60
    jobs=$(shell_value 'globalThis.desktopEffects.jobs')
    # shellcheck disable=SC2086
    python3 -I tests/shell/screenshots.py show-desktop-effects "$OUT_DIR" $jobs || exit 1
    check_async 'return await globalThis.desktopEffects.finish();' 15
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_corner() {
    # Extend to corner: the pointer hovers and clicks the Show desktop button
    # anywhere between it and the nearest screen corner, while the button keeps
    # its size; in each orientation of the bar, floating too.
    test "Check that the Show desktop button extends to the nearest corner"
    toggle EnableExtension 1
    check 'const {Clutter} = imports.gi;
        const settings = ext._settings;
        global.testCorner = {autohide: settings.get_boolean("panel-autohide-enabled"), from: global.get_pointer(),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        return true;'
    for position in bottom left top right; do
        # Each axis keeps its own settings: floating is switched off again
        # before the bar leaves the axis.
        check 'ext._settings.set_string("panel-position", "'"$position"'");
            ext._settings.set_boolean("taskbar-floating", true);
            return true;'
        sleep 1  # settle
        result=$(shell_eval '(async () => {
            const {Clutter, GLib} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const settings = ext._settings;
            const {pointer} = global.testCorner;
            const move = async (x, y) => {
                // The first motions of a new virtual pointer reach no actor.
                for (let i = 0; i < 2; i++) {
                    pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                    await sleep(60);
                }
            };
            const click = async () => {
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await sleep(50);
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await sleep(200);
            };
            const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") && actor.mapped ? actor
                : actor.get_children().map(find).find(Boolean) ?? null;
            const box = actor => {
                const [x, y] = actor.get_transformed_position().map(Math.round);
                const [w, h] = actor.get_transformed_size().map(Math.round);
                return [x, y, x + w, y + h];
            };
            const areas = () => (ext._showDesktopButtonController._cornerArea?.area.currentReaches() ?? [])
                .map(({x, y, width, height}) => [x, y, x + width, y + height]);
            const button = find(Main.layoutManager.uiGroup);
            // The bar moved to another edge: wait until the button rests.
            let size = box(button);
            for (let wait = 0; wait < 20; wait++) {
                await sleep(100);
                const now = box(button);
                if (JSON.stringify(now) === JSON.stringify(size))
                    break;
                size = now;
            }
            settings.set_boolean("show-desktop-button-extend-to-corner", true);
            const monitor = Main.layoutManager.findMonitorForActor(button);
            const corner = [size[0] + size[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
                size[1] + size[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y];
            // The corner is covered by the area, or by the button itself where it
            // reaches the corner already.
            const covered = rects => [...rects, size].some(([x1, y1, x2, y2]) =>
                corner[0] >= x1 && corner[0] < x2 && corner[1] >= y1 && corner[1] < y2);
            // A bar that moved to another edge may still be settling.
            for (let wait = 0; wait < 20 && !covered(areas()); wait++)
                await sleep(100);
            const [b, rects] = [box(button), areas()];
            const covers = covered(rects);
            const overlaps = rects.some(([x1, y1, x2, y2]) => x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]);
            let clicks = 0;
            const id = button.connect("clicked", () => clicks++);
            await move(monitor.x + monitor.width / 2, monitor.y + monitor.height / 2);
            await move(...corner);
            await sleep(200);
            const hovered = button.hover;
            await click();
            await click();
            await move(monitor.x + monitor.width / 2, monitor.y + monitor.height / 2);
            await sleep(200);
            const left = !button.hover;
            button.disconnect(id);
            settings.set_boolean("show-desktop-button-extend-to-corner", false);
            settings.set_boolean("taskbar-floating", false);
            await sleep(300);
            const result = {same: JSON.stringify(size) === JSON.stringify(b), covers, overlaps, hovered,
                clicks, left, gone: areas().length === 0, tracks: button.track_hover};
            if (!covers)
                result.geometry = {size, b, rects, corner};
            const expected = {same: true, covers: true, overlaps: false, hovered: true, clicks: 2, left: true,
                gone: true, tracks: true};
            return JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);
        })()')
        echo "$position $result"
        [[ $result == "(true, 'true')" ]]
    done
    check 'const settings = ext._settings;
        for (const key of ["panel-position", "taskbar-floating", "show-desktop-button-visible"])
            settings.reset(key);
        settings.set_boolean("panel-autohide-enabled", global.testCorner.autohide);
        // The pointer goes back, away from the popups of later checks.
        const [x, y] = global.testCorner.from;
        global.testCorner.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), x, y);
        delete global.testCorner;
        return true;'
    sleep 0.5  # settle
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

bar_border_color() {
    # Audit item N25: the border of a bar that does not float is one edge,
    # and only at the bottom of the screen that edge took the colour and the
    # transparency of the style. Read from screenshots, Normal and Window
    # touching.
    test "Check that the border of a bar draws its colour and transparency at every edge of the screen"
    toggle EnableExtension 1
    local editor jobs
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async "$(js bar_border_color_1)"
    check_async "return await globalThis.barBorder.shoot(\"$OUT_DIR\");" 90
    jobs=$(shell_value 'globalThis.barBorder.jobs')
    # shellcheck disable=SC2086
    python3 -I tests/shell/screenshots.py bar-border "$OUT_DIR" $jobs || exit 1
    check_async 'return await globalThis.barBorder.finish();' 15
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

touched_surface_effect() {
    # While a window touches a bar (here: a maximized window), the bar draws
    # the surface effect of its Window touching state: its own, or that of
    # Normal while the state inherits it; with no window, Normal's. Without
    # a Window touching style the bar keeps Normal's. The effect is swapped,
    # never added (one material on the bar), and disable takes every one.
    # TOUCHED_EFFECT_SCREENSHOTS=1 takes a shot of each bar in each state.
    test "Check that a bar a window touches draws the surface effect of its Window touching state"
    toggle EnableExtension 1
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    # The window touches the bars on the desktop, not in the Overview Shell
    # starts in; the Overview comes back at the end.
    check 'global.touchedOverview = Main.overview.visible; Main.overview.hide(); return true;'
    wait_until 'return !Main.overview.visible && !Main.overview.animationInProgress;'
    test "Check that nearby snapping includes a full-height window beyond the inner style margin"
    check 'const s = ext._settings;
        s.set_boolean("taskbar-floating", true);
        s.set_boolean("taskbar-dynamic", false);
        s.set_boolean("panel-autohide-enabled", false);
        s.set_boolean("panel-dodge-windows-enabled", false);
        s.set_boolean("taskbar-floating-snap-to-edge", false);
        s.set_string("taskbar-floating-snap-mode", "nearby-windows");
        s.set_string("style-library", JSON.stringify({version: 2, sets: {gap: {name: "Gap", styles: {
            "taskbar-bar-normal": {margin: {top: 30, right: 12, bottom: 3, left: 18}},
        }}}}));
        s.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {taskbar: "user:gap/taskbar-bar-normal"}));
        global.display.get_tab_list(0, null)[0].maximize();
        return true;'
    wait_until 'return global.display.get_tab_list(0, null)[0].maximized_vertically &&
        ext._primaryPanelController.getPanelEdgeGap() === 3;'
    check 'ext._settings.set_boolean("taskbar-floating-snap-to-edge", true); return true;'
    wait_until 'return ext._primaryPanelController.getPanelEdgeGap() === 0;'
    check 'global.display.get_tab_list(0, null)[0].unmaximize();
        for (const key of ["taskbar-floating", "taskbar-dynamic", "panel-autohide-enabled",
            "panel-dodge-windows-enabled", "taskbar-floating-snap-to-edge", "taskbar-floating-snap-mode",
            "style-library", "style-assignments"])
            ext._settings.reset(key);
        return true;'
    wait_until 'return !global.display.get_tab_list(0, null)[0].maximized_vertically;'
    test "Check that a bar a window touches draws the surface effect of its Window touching state"
    check_async "$(js touched_surface_effect_1)"
    local bar touched maximized wanted
    for bar in taskbar dock; do
        [[ $bar == dock ]] && check 'ext._settings.set_boolean("dock-mode", true); return true;'
        for touched in own inherited none; do
            check "return global.touchedEffect.apply('$touched');"
            for maximized in true false; do
                wanted=aurora
                [[ $touched == own && $maximized == true ]] && wanted=iridescent
                check "const window = global.touchedEffect.window();
                    if ($maximized)
                        window.maximize();
                    else
                        window.unmaximize();
                    return true;"
                wait_until "return global.touchedEffect.drawn('$bar') === JSON.stringify(['$wanted', 1]) ||
                    global.touchedEffect.drawn('$bar');"
                if [[ -n ${TOUCHED_EFFECT_SCREENSHOTS:-} && $touched == own ]]; then
                    sleep 0.6  # frames
                    screenshot "touched-effect-$bar-$([[ $maximized == true ]] && echo touching || echo free)"
                fi
            done
        done
    done
    check 'delete global.touchedEffect;
        if (global.touchedOverview)
            Main.overview.show();
        delete global.touchedOverview;
        return true;'
    wait_until 'return !Main.overview.animationInProgress;'
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    check "let left = 0;
        const walk = actor => {
            left += actor.get_effects().filter(effect => /^simple-taskbar-.*-material$/.test(effect.get_name() ?? '')).length;
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return left === 0 || left;"
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
