# SPDX-License-Identifier: GPL-2.0-or-later
start_menu_footer() {
    test "Check Start menu footer style"
    toggle EnableExtension 1
    check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
        return true;'
    sleep 0.5  # settle
    check "$(js start_menu_footer_1)"
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const style = footer.actor.get_style() ?? "";
        const text = footer._userDetails.nameLabel.get_style() ?? "";
        return style.includes("24, 80, 100") && style.includes("255, 190, 80") &&
            style.includes("border-radius: 16px") && style.includes("padding: 14px 24px 14px 24px") &&
            text.includes("255, 230, 110") && Boolean(footer.actor.get_effect("simple-taskbar-style-effects"));'
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        menu.close();
        return true;'
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        return !footer.actor.get_style() && !footer._userDetails.nameLabel.get_style() &&
            !footer.actor.get_effect("simple-taskbar-style-effects");'
    test "Check Start menu footer text shadow without a surface"
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        menu.open();
        const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {fshadow: {name: "FooterShadow", styles: {
            "startMenu-footer-normal": {
                textShadow: {color: "rgb(246,30,173)", transparency: 12, size: 4, spread: 8, offset: 5, angle: 35},
            },
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            startMenuFooterBar: "user:fshadow/startMenu-footer-normal",
        }));
        return menu.isOpen;'
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const style = footer._userDetails.nameLabel.get_style() ?? "";
        return style.includes("-simple-taskbar-text-shadow:") && style.includes("246, 30, 173") &&
            Boolean(footer._userDetails.nameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline"));'
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {fshadow: {name: "FooterShadow", styles: {
            "startMenu-footer-normal": {
                textShadow: {color: "rgb(246,30,173)", transparency: 12, size: 4, spread: 8, offset: 5, angle: 35},
            },
            "startMenu-buttons-normal": {
                textShadow: {color: "rgb(10,242,65)", transparency: 0, size: 0, spread: 4, offset: 2, angle: 180},
            },
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            startMenuFooterBar: "user:fshadow/startMenu-footer-normal",
            startMenuFooterRest: "user:fshadow/startMenu-buttons-normal",
        }));
        return true;'
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const style = footer._userDetails.nameLabel.get_style() ?? "";
        return style.includes("text-shadow:") && style.includes("10, 242, 65") &&
            !style.includes("-simple-taskbar-text-shadow:") &&
            !footer._userDetails.nameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline");'
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        menu.close();
        return true;'
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        return !footer._userDetails.nameLabel.get_style() &&
            !footer._userDetails.nameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline");'
    test "Check Start menu footer horizontal text alignment"
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        menu.open();
        return menu.isOpen;'
    sleep 0.5  # settle
    check 'const Clutter = imports.gi.Clutter;
        const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const button = footer.actor.get_first_child();
        global.testFooterHalign = {baseX: footer._userDetails.nameLabel.get_transformed_position()[0]};
        const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
            "startMenu-footer-normal": {textHalign: "right"},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            startMenuFooterBar: "user:fhalign/startMenu-footer-normal",
        }));
        return button.x_align === Clutter.ActorAlign.START;'
    sleep 0.5  # settle
    check 'const Clutter = imports.gi.Clutter;
        const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const button = footer.actor.get_first_child();
        const rightX = footer._userDetails.nameLabel.get_transformed_position()[0];
        global.testFooterHalign.rightX = rightX;
        return button.x_align === Clutter.ActorAlign.END && rightX > global.testFooterHalign.baseX + 100;'
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
            "startMenu-footer-normal": {textHalign: "center"},
        }}}}));
        return true;'
    wait_until 'const Clutter = imports.gi.Clutter;
        const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const button = footer.actor.get_first_child();
        const centerX = footer._userDetails.nameLabel.get_transformed_position()[0];
        return button.x_align === Clutter.ActorAlign.CENTER &&
            centerX > global.testFooterHalign.baseX + 50 &&
            centerX < global.testFooterHalign.rightX - 50;'
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
            "startMenu-footer-normal": {textHalign: "right"},
            "startMenu-buttons-normal": {textHalign: "left"},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            startMenuFooterBar: "user:fhalign/startMenu-footer-normal",
            startMenuFooterRest: "user:fhalign/startMenu-buttons-normal",
        }));
        return true;'
    wait_until 'const Clutter = imports.gi.Clutter;
        const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const button = footer.actor.get_first_child();
        const x = footer._userDetails.nameLabel.get_transformed_position()[0];
        return button.x_align === Clutter.ActorAlign.START && Math.abs(x - global.testFooterHalign.baseX) <= 2;'
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        menu.close();
        delete global.testFooterHalign;
        return true;'
    sleep 0.5  # settle
    check 'const Clutter = imports.gi.Clutter;
        const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        return footer.actor.get_first_child().x_align === Clutter.ActorAlign.START;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

start_menu_footer_widened() {
    test "Check Start menu footer style at the widened ends of the Look sliders"
    toggle EnableExtension 1
    check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
        return true;'
    sleep 0.5  # settle
    check "$(js start_menu_footer_widened_1)"
    wait_until 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
        const St = imports.gi.St;
        const node = footer.actor.get_theme_node();
        const shadow = footer.actor.get_effect("simple-taskbar-style-effects")?._shadow;
        const drawn = [node.get_border_width(St.Side.RIGHT), node.get_border_radius(0), node.get_padding(St.Side.TOP),
            node.get_padding(St.Side.LEFT), shadow?.size, shadow?.spread, shadow?.offset];
        return JSON.stringify(drawn) === "[15,70,60,62,60,70,30]" || JSON.stringify(drawn);'
    check 'const menu = ext._core.startButtonController._menuController.startMenu;
        ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        menu.close();
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

tooltip_and_start_menu_styles() {
    test "Check tooltip shadow shape, content shadow size, and Start menu style fixes"
    toggle EnableExtension 1
    # Without favourites the bar shows the running apps: the tooltip goes on
    # this one.
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    wait_until 'return ext._core.taskbarController.getOrderedApplicationItems()
        .some(item => item.mapped && item._taskbarApp?.get_n_windows() > 0);' 20
    check_async "$(js tooltip_and_start_menu_styles_1)"
    kill "$calculator"
    wait "$calculator" || true
    toggle DisableExtension 2
    check 'let outlines = 0;
        const walk = actor => {
            if (actor.get_effect("simple-taskbar-content-shadow-outline"))
                outlines++;
            if (actor.clutter_text?.get_effect("simple-taskbar-content-shadow-outline"))
                outlines++;
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return outlines === 0 || outlines;'
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

popup_styler_policies() {
    # The folder popup, the tooltips, the Start menu and the grid Alt+Tab
    # resolve their style through menuPopupStyler.js:popupSurfaceStyle with
    # their own policies: the built-in look without a style, a padding
    # fallback, no background for a style with Background off, and their blur
    # and CSS priority while Blur My Shell blurs the popups.
    test "Check that the shared popup styler applies the policy each popup passes"
    toggle EnableExtension 1
    check_async "$(js popup_styler_policies_1)"
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

start_menu_border_sizes() {
    # Normal has no style; Hover, Pressed and the focused search box draw a
    # 20 px border over the theme background. No row, button, search box or
    # popup changes its allocation in any of those states (fix list F48).
    test "Check that a border of one state moves nothing in the Start menu and Spotlight"
    toggle EnableExtension 1
    check_async "$(js start_menu_border_sizes_1)" 60
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

start_menu_app_rows() {
    # Audit item N17: the padding of the right side moved the left one, since
    # the row shrank around its middle. Fix list F48 on the Running and
    # Attention rows: their border made them taller. N23: the selected search
    # result draws Hover.
    test "Check the padding, the borders and the selected row of the Start menu applications"
    toggle EnableExtension 1
    check_async "$(js start_menu_app_rows_1)" 90
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

start_menu_button_align() {
    # The Start menu buttons are as tall and as wide as their text; the user
    # button of the footer moves along it with Horizontal alignment, as its
    # row says (fix list F60).
    test "Check that Horizontal alignment of the Start menu buttons moves the footer user button"
    toggle EnableExtension 1
    check_async "$(js start_menu_button_align_1)" 30
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

start_menu_windows_xp() {
    # The Windows XP switch in a running session: the Start menu and
    # Spotlight took their look only when they were built.
    test "Check that the Windows XP switch changes the Start menu and Spotlight at once"
    toggle EnableExtension 1
    check_async "$(js start_menu_windows_xp_1)" 30
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
