# SPDX-License-Identifier: GPL-2.0-or-later
preferences() {
    test "Check typing, saving and leaving the Set Name entry"
    shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/setName.js

    test "Check that editing the set in use reaches the desktop"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/styleGroups.js

    test "Check the animation folds of the folder popup and the taskbar"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/animationPrefs.js

    test "Check the per-folder name rows of the folder card"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/folderPrefs.js

    test "Check the Window Attention repeat and interval sliders"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/attentionPrefs.js
}

# The icon sizes are options of the styles, and the stored setting draws
# wherever the styles in use leave one out (styles.js:keepSizes).
style_set_sizes() {
    test "Check that a style set keeps the icon sizes it was saved with"
    toggle EnableExtension 1
    # global.setSizes: the saved sizes, the set edits and the sizes shown.
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const [styles, state] = await Promise.all(["src/shared/styles.js", "src/shared/styleSetState.js"]
            .map(path => import(extension.dir.get_child(path).get_uri())));
        const saved = {"icon-size": 48, "dock-min-icon-size": 40, "app-folder-popup-icon-size": 120,
            "tray-overflow-menu-icon-size": 28, "window-preview-icon-size": 36, "grid-alt-tab-icon-size": 36};
        const owners = {"icon-size": "appButtons-buttons-normal", "dock-min-icon-size": "appButtons-buttons-normal",
            "app-folder-popup-icon-size": "appPopups-popups-normal",
            "tray-overflow-menu-icon-size": "trayPopups-popups-normal",
            "window-preview-icon-size": "windowPopups-icons-normal", "grid-alt-tab-icon-size": "altTab-icons-normal"};
        const library = settings => styles.parseLibrary(settings.get_string("style-library"));
        // Gives the set the options and fields, and the desktop its styles.
        const edit = (settings, ref, changes) => {
            const set = styles.librarySet(library(settings), ref);
            const all = {...set.styles};
            for (const [id, change] of Object.entries(changes)) {
                const style = all[id] ?? styles.newStateStyle(id);
                all[id] = {...style, ...change, options: {...style.options, ...change.options}};
            }
            const next = styles.putSet(library(settings), ref, {...set, styles: all});
            settings.set_string("style-library", styles.serializeLibrary(next));
            styles.writeAssignments(settings, styles.setAssignments(ref, styles.librarySet(next, ref)));
        };
        const sizeChanges = {"otherButtons-buttons-normal": {iconSize: 24}};
        for (const [key, size] of Object.entries(saved))
            (sizeChanges[owners[key]] ??= {options: {}}).options[key] = size;
        global.setSizes = {styles, state, saved, library, edit, sizeChanges,
            midnight: styles.builtinSetRef("midnight"), midday: styles.builtinSetRef("midday"),
            apply: (settings, ref) => styles.applySet(settings, ref, styles.librarySet(library(settings), ref)),
            shown: (settings, expected) => {
                const wrong = Object.entries(expected).filter(([key, size]) => settings.get_int(key) !== size)
                    .map(([key, size]) => `${key} ${settings.get_int(key)} (expected ${size})`);
                return wrong.length === 0 || wrong.join(", ");
            }};
        global.setSizes.apply(ext._settings, global.setSizes.midnight);
        return true;'
    sleep 1  # settle
    # Saved in the edited Midnight Glass. A size stored long ago (30 px, as
    # a user had) stays hidden while the set holds its own.
    check 'const {edit, midnight, sizeChanges, saved, shown} = global.setSizes;
        ext._settings.set_int("icon-size", 30);
        edit(ext._settings, midnight, sizeChanges);
        return shown(ext._settings, {...saved, "other-button-style-icon-size": 24});'
    sleep 1  # settle
    # Restore Original gives the sizes the original holds (minimum and tray
    # popup icons) and keeps the others as shown.
    check 'const {state, midnight, saved, shown} = global.setSizes;
        state.restoreOriginalSet(ext._settings, midnight);
        return shown(ext._settings, {...saved, "dock-min-icon-size": 24, "tray-overflow-menu-icon-size": 20});'
    sleep 1  # settle
    # Apply: a set that records the sizes gives them back, one that leaves
    # them out keeps them as shown, and its preview shows what Apply gives.
    check_async 'const {styles, state, edit, apply, midnight, midday, sizeChanges, saved, shown, library} = global.setSizes;
        const created = styles.addSet(library(ext._settings), {name: "Big"});
        ext._settings.set_string("style-library", styles.serializeLibrary(created.library));
        global.setSizes.big = created.ref;
        edit(ext._settings, created.ref, {...sizeChanges, "taskbar-bar-normal": {options: {"panel-height": 64,
            "panel-height-follow-icon-size": false}}});
        apply(ext._settings, midnight);
        ext._settings.set_int("icon-size", 30);
        apply(ext._settings, created.ref);
        const big = {...saved, "other-button-style-icon-size": 24};
        const results = [shown(ext._settings, big)];
        ext._settings.set_int("icon-size", 30);
        state.startPreview(ext._settings, midday, styles.librarySet(library(ext._settings), midday));
        results.push(shown(ext._settings, {"icon-size": 48}));
        state.endPreview(ext._settings);
        results.push(shown(ext._settings, big));
        ext._settings.set_int("icon-size", 30);
        apply(ext._settings, midday);
        results.push(shown(ext._settings, {"icon-size": 48, "window-preview-icon-size": 36}));
        apply(ext._settings, created.ref);
        results.push(shown(ext._settings, big));
        return results.every(result => result === true) || JSON.stringify(results);'
    sleep 1  # settle
    # The size corrections of the Shell store nothing a style sets: the
    # stored value would show later, under a set without that size. Here a
    # changed stored icon size meets the fixed bar of the set, then the bar
    # turns thinner than the icons of the set.
    check 'const {edit, big} = global.setSizes;
        ext._settings.reset("icon-size");
        ext._settings.reset("panel-height");
        edit(ext._settings, big, {"taskbar-bar-normal": {options: {"panel-height": 40,
            "panel-height-follow-icon-size": false}}});
        return true;'
    sleep 1  # settle
    check 'const stored = ["icon-size", "panel-height"].map(key => ext._settings.get_user_value(key)?.print(true));
        return stored.every(value => value === undefined) || JSON.stringify(stored);'
    check 'delete global.setSizes; return true;'
    toggle DisableExtension 2
}
