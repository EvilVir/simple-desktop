# SPDX-License-Identifier: GPL-2.0-or-later
folder_popup_animations() {
    # A member of a folder popup takes the popup's own hover animation, and a
    # click plays the click animation before the popup closes. The window the
    # click focuses used to close the popup at once.
    test "Check folder popup hover and click animations"
    toggle EnableExtension 1
    check_async "$(js folder_popup_animations_1)"
    # The click launched the Calculator; its window goes with the unit. Only
    # windows that can close: the pointer rests on the Calculator, whose
    # tooltip is a popup window, and MetaWindow.delete() on a popup crashes
    # Mutter 51 (it calls the popup's missing close). A popup goes with its
    # window.
    check 'const app = imports.gi.Shell.AppSystem.get_default().lookup_app("org.gnome.Calculator.desktop");
        app.get_windows().filter(window => window.can_close())
            .forEach(window => window.delete(global.get_current_time()));
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_item_attention() {
    test "Check the folder item Attention options and the focused folder item alignment and blur"
    toggle EnableExtension 1
    check_async "$(js folder_item_attention_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_item_halo() {
    # A member that asks for attention with a shadow or glow is drawn above
    # the popup box from the moment the popup is built. Its copy was placed
    # before the popup had a layout and stayed at the popup corner (fix
    # list F47).
    test "Check that a folder item asking for attention with a shadow or glow is drawn on its place"
    toggle EnableExtension 1
    check_async "$(js folder_item_halo_1)" 60
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_item_attention_orders() {
    # A folder item asking for attention shows it whether its window asks
    # before the popup opens, while it is open or still does when the popup
    # opens again; in its cell and where Magnify pushes it, which is beside
    # its cell and can be outside the popup (acceptance item A9).
    test "Check that a folder item in attention is drawn in every order, in its cell and pushed by Magnify"
    local calculator editor look where step points
    # The windows open first: one that asks within 5 s of being created is
    # activated instead of marked, unless it is older than the extension.
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_until 'return global.display.get_tab_list(0, null).length === 2;' 20
    toggle EnableExtension 1
    check_async "$(js folder_item_attention_orders_1)" 20
    for look in own theme; do
        check_async "return await global.testAttentionOrders.use(\"$look\");" 20
        for where in cell magnify; do
            for step in off open reopened before; do
                check_async "return await global.testAttentionOrders.step(\"$step\", \"$where\");" 20
                points=$(shell_eval 'global.testAttentionOrders.points.join(" ")')
                [[ $points =~ ^\(true,\ \'\"([0-9\ ]+)\"\'\)$ ]] || { echo "No points: $points" >&2; exit 1; }
                points=${BASH_REMATCH[1]}
                screenshot "attention-order-$look-$where-$step" >/dev/null
                [[ $step == off ]] && continue
                # shellcheck disable=SC2086
                python3 -I tests/shell/screenshots.py attention-order "$look" "$where" "$step" \
                    "$OUT_DIR/attention-order-$look-$where" $points || exit 1
            done
        done
    done
    check_async 'return await global.testAttentionOrders.finish();' 20
    kill "$calculator" "$editor"
    wait "$calculator" "$editor" || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_item_fonts() {
    # A larger Pressed font made the popup grow and move the item from under
    # the pointer. That dropped the press, the popup shrank back and the press
    # returned, over and over, with the popup off its place (N33).
    test "Check that a folder item with a larger font in one state keeps its press and the popup its place"
    local calculator editor position layout
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_until 'return global.display.get_tab_list(0, null).length === 2;' 20
    toggle EnableExtension 1
    check_async "$(js folder_item_fonts_1)" 20
    for position in bottom left; do
        for layout in grid list; do
            check_async "return await global.testItemFonts(\"$position\", \"$layout\");" 40
        done
    done
    check_async 'return await global.testItemFonts.finish();' 20
    kill "$calculator" "$editor"
    wait "$calculator" "$editor" || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_member_neighbour() {
    # With a large hover zoom the enlarged member holds the hover, and the pointer
    # hands it straight to the neighbour it reaches. The leave of the old member
    # came after the enter of a member earlier in the grid and cancelled the
    # preview waiting to open there.
    test "Check that a folder member reached from its neighbour schedules its preview"
    toggle EnableExtension 1
    check_async "$(js folder_member_neighbour_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_popup_magnify() {
    # The popup of a folder opened while the bar's Magnify still fades after the
    # pointer left it used to hold the zoom for as long as the pointer rested on
    # the popup, and stood at the magnified folder.
    test "Check that opening a folder popup after the pointer left the bar ends the bar's Magnify"
    toggle EnableExtension 1
    check_async "$(js folder_popup_magnify_1)" 30
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

grid_folder_spin() {
    test "Check that a grid folder spins on hover and offers every icon arrangement"
    toggle EnableExtension 1
    check_async "$(js grid_folder_spin_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_popup_names() {
    # A folder can show or hide the names in its popup on its own, chosen in
    # the Popup layout submenu of its menu; other folders keep the style.
    test "Check that the folder menu shows and hides the names of one folder popup"
    toggle EnableExtension 1
    check_async "$(js folder_popup_names_1)" 30
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_icon_position() {
    # Single icon and Single icon with counter show the member their icon
    # position picks (1 the first, -1 the last), from the style or the
    # folder's own field, among the members Hide leaves shown, on the
    # taskbar and the Dock.
    test "Check which app a single-icon folder shows for each icon position"
    toggle EnableExtension 1
    check_async "$(js folder_icon_position_1)" 120
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_icon_color() {
    # A single-icon folder takes its icon and the colors read from it
    # (running indicator, highlights, attention spark) from the member it
    # shows, and its item is synced again when that member changes.
    test "Check that a single-icon folder takes its icon colors from the app it shows"
    toggle EnableExtension 1
    check_async "$(js folder_icon_color_1)" 60
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_popup_look() {
    # Audit items N12 to N15: the Padding rows of the popup and its title
    # started from values neither draws; the Normal look of an item was drawn
    # by two layers, so half see-through showed as a quarter; a pressed item
    # showed no surface effect, since the enlarged copy that stands in for it
    # took only the effect it began with.
    test "Check the padding, the transparency of Normal, the pressed surface effect and the Open state of the folder popup"
    toggle EnableExtension 1
    check_async "$(js folder_popup_look_1)" 30
    check_async 'return await global.testFolderLook.paddings();' 60
    local field transparency points
    for field in background border; do
        for transparency in 0 50 100; do
            check_async "return await global.testFolderLook.seeThrough(\"$field\", $transparency);" 20
            points=$(shell_eval 'global.testFolderLook.points.join(" ")')
            [[ $points =~ ^\(true,\ \'\"([0-9\ ]+)\"\'\)$ ]] || { echo "No points: $points" >&2; exit 1; }
            points=${BASH_REMATCH[1]}
            sleep 0.3  # frames
            screenshot "folder-look-$field-$transparency" >/dev/null
            # shellcheck disable=SC2086
            python3 -I tests/shell/screenshots.py see-through "$field" "$transparency" \
                "$OUT_DIR/folder-look-$field-$transparency.png" $points || exit 1
        done
    done
    check_async 'return await global.testFolderLook.pressed();' 60
    check_async 'return await global.testFolderLook.openState();' 90
    check_async 'return await global.testFolderLook.outerShadows();' 30
    # A press on the enlarged icon started its application wherever the
    # pointer was let go.
    check_async 'return await global.testFolderLook.release();' 30
    check_async 'return await global.testFolderLook.attention();' 60
    check_async 'return await global.testFolderLook.finish();' 20
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
