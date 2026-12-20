# SPDX-License-Identifier: GPL-2.0-or-later
alt_tab_shortcuts() {
    test "Check system and custom Grid Alt-Tab shortcuts"
    toggle EnableExtension 1
    check "$(js alt_tab_shortcuts_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

alt_tab_close() {
    test "Check that the Alt-Tab close button removes one window and leaves the switcher open"
    gnome-text-editor --new-window >/dev/null 2>&1 &
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '2')" ]] && break
        sleep 0.1
    done
    check_async "$(js alt_tab_close_1)"
    kill "$editor"
    wait "$editor" || true
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
