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

alt_tab_title_inherit() {
    # Each Alt-Tab title state draws the style of its own place: a state
    # without a style that of Normal, a style its own fields and those it
    # lists in inherit. Only an unstyled title draws the text shadow of its
    # card. Under no look, Dark Acrylic, Light Acrylic and the Windows XP
    # look.
    test "Check that Alt-Tab titles inherit their style state by state"
    toggle EnableExtension 1
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check "$(js alt_tab_title_inherit_1)"
    check_async 'return await globalThis.altTabPointer.away();'
    title_matrix() {
        check_async "const differences = await globalThis.altTabTitleMatrix(\"$1\", ext);
            return differences.length === 0 || differences.join(\"; \");" 60
    }
    title_matrix defaults
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
        const ref = styles.builtinSetRef("darkAcrylic");
        const library = styles.parseLibrary(ext._settings.get_string("style-library"));
        styles.applySet(ext._settings, ref, styles.librarySet(library, ref));
        return true;'
    title_matrix darkAcrylic
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
        const ref = styles.builtinSetRef("lightAcrylic");
        const library = styles.parseLibrary(ext._settings.get_string("style-library"));
        styles.applySet(ext._settings, ref, styles.librarySet(library, ref));
        return true;'
    title_matrix lightAcrylic
    check 'ext._settings.reset("style-library");
        ext._settings.reset("style-assignments");
        ext._settings.set_boolean("windows-xp-theme-enabled", true);
        return true;'
    sleep 2  # settle
    title_matrix xp
    check_async 'return await globalThis.altTabPointer.back();'
    check 'ext._settings.set_boolean("windows-xp-theme-enabled", false);
        delete globalThis.altTabTitleMatrix;
        return true;'
    sleep 1  # settle
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

alt_tab_card_shadow() {
    # The viewport cut a card's shadow off in a straight line at the edge of
    # the outer cards; it clips only the rows scrolled away, and as St does
    # while no card has a shadow.
    test "Check that the shadow of an Alt-Tab card is drawn past the cards"
    toggle EnableExtension 1
    local editor
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check_async "$(js alt_tab_card_shadow_1)" 30
    kill "$editor"
    wait "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

alt_tab_card_fade() {
    # A fading card redraws only its own area of the popup. The Acrylic of the
    # popup then copied the last finished frame around that area as what is
    # behind it, and the native blur read it, so a square edge flickered
    # around the card in every second frame (user video 2026-12-28).
    test "Check that an Alt-Tab card fades without an edge around it on the popup"
    toggle EnableExtension 1
    # Two windows, so the popup is much wider than the card that fades.
    local editor calculator
    gnome-text-editor --new-window >/dev/null 2>&1 &
    editor=$!
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    wait_until 'return global.display.get_tab_list(0, null).filter(window =>
        window.get_compositor_private()?.get_size().every(size => size > 0)).length === 2;'
    check_async "$(js alt_tab_card_fade_1)" 40
    kill "$editor" "$calculator"
    wait "$editor" "$calculator" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
