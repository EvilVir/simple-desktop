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
