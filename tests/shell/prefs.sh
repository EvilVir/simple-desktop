# SPDX-License-Identifier: GPL-2.0-or-later
preferences() {
    test "Check typing, saving and leaving the Set Name entry"
    shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/setName.js

    test "Check that editing the set in use reaches the desktop"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/styleGroups.js

    test "Check that a field a state switches off stays its own and off in every style group"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/stateOffPrefs.js

    test "Check that restoring a row keeps what the other rows of the state draw"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/revertInheritPrefs.js

    test "Check the animation folds of the folder popup and the taskbar"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/animationPrefs.js

    test "Check the per-folder name and icon position rows and the Icon position option"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/folderPrefs.js

    test "Check the Window Attention repeat and interval sliders"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/attentionPrefs.js

    test "Check the rows of the progress bar style"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/progressPrefs.js

    test "Check that the Transparency rows show the alpha of their colours as drawn"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/drawnTransparencyPrefs.js

    test "Check the Spark color source of the Attention styles"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/sparkColorPrefs.js

    test "Check the Normalize icon sizes switches of the taskbar, folder popup and tray menu"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/normalizePrefs.js

    test "Check that every mode card and Position stores what it applies, in changes GSettings allows"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/modeCards.js

    test "Check that Apply gives a built-in set as it ships, with no restore button"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/builtinApply.js

    test "Check that Apply keeps a change just made in the set in use"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/applyStoresChanges.js

    test "Check that the set made the one in use stays in use after the preferences close and open again"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/applyKeepsSet.js

    test "Check that closed style pages are freed"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/stylePagesFreed.js

    test "Check that sliders redraw on a state change and run no code when freed at exit"
    local exit_log
    exit_log=$(LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/sliderExit.js 2>&1) || { printf '%s\n' "$exit_log"; exit 1; }
    printf '%s\n' "$exit_log" | grep -v -E 'Gdk-WARNING|Adwaita-WARNING|^$' || :
    if grep -q 'during garbage collection' <<<"$exit_log"; then
        echo "$(grep -c 'during garbage collection' <<<"$exit_log") JS callbacks during garbage collection at the exit of the preferences"
        exit 1
    fi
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
            dark: styles.builtinSetRef("darkAcrylic"),
            apply: (settings, ref) => styles.applySet(settings, ref, styles.librarySet(library(settings), ref)),
            shown: (settings, expected) => {
                const wrong = Object.entries(expected).filter(([key, size]) => settings.get_int(key) !== size)
                    .map(([key, size]) => `${key} ${settings.get_int(key)} (expected ${size})`);
                return wrong.length === 0 || wrong.join(", ");
            }};
        global.setSizes.apply(ext._settings, global.setSizes.dark);
        return true;'
    styles_settled
    # Saved in the edited Dark Acrylic. A size stored long ago (30 px, as
    # a user had) stays hidden while the set holds its own.
    check_later 'const {edit, dark, sizeChanges, saved, shown} = global.setSizes;
        ext._settings.set_int("icon-size", 30);
        edit(ext._settings, dark, sizeChanges);
        return shown(ext._settings, {...saved, "other-button-style-icon-size": 24});'
    styles_settled
    # Restore Original gives the sizes the original holds (taskbar, minimum
    # and tray popup icons) and keeps the others as shown.
    check_later 'const {state, dark, saved, shown} = global.setSizes;
        state.restoreOriginalSet(ext._settings, dark);
        return shown(ext._settings, {...saved, "icon-size": 32, "dock-min-icon-size": 30,
            "tray-overflow-menu-icon-size": 20});'
    styles_settled
    # Apply: a set that records the sizes gives them back, one that leaves
    # them out keeps them as shown, and its preview shows what Apply gives.
    # Plain holds no sizes, only a bar that follows the icon size: under the
    # default bar (51 px, not following) the Shell shrinks the icons to fit.
    check_later 'const {styles, state, edit, apply, dark, sizeChanges, saved, shown, library} = global.setSizes;
        const created = styles.addSet(library(ext._settings), {name: "Big"});
        const plain = styles.addSet(created.library, {name: "Plain"});
        ext._settings.set_string("style-library", styles.serializeLibrary(plain.library));
        global.setSizes.big = created.ref;
        edit(ext._settings, created.ref, {...sizeChanges, "taskbar-bar-normal": {options: {"panel-height": 64,
            "panel-height-follow-icon-size": false}}});
        edit(ext._settings, plain.ref, {"taskbar-bar-normal": {options: {"panel-height-follow-icon-size": true}}});
        apply(ext._settings, dark);
        ext._settings.set_int("icon-size", 30);
        apply(ext._settings, created.ref);
        const big = {...saved, "other-button-style-icon-size": 24};
        const results = [shown(ext._settings, big)];
        ext._settings.set_int("icon-size", 30);
        state.startPreview(ext._settings, plain.ref, styles.librarySet(library(ext._settings), plain.ref));
        results.push(shown(ext._settings, {"icon-size": 48, "window-preview-icon-size": 36}));
        state.endPreview(ext._settings);
        results.push(shown(ext._settings, big));
        ext._settings.set_int("icon-size", 30);
        apply(ext._settings, plain.ref);
        results.push(shown(ext._settings, {"icon-size": 48, "window-preview-icon-size": 36}));
        apply(ext._settings, created.ref);
        results.push(shown(ext._settings, big));
        return results.every(result => result === true) || JSON.stringify(results);'
    styles_settled
    # The size corrections of the Shell store nothing a style sets: the
    # stored value would show later, under a set without that size. Here a
    # changed stored icon size meets the fixed bar of the set, then the bar
    # turns thinner than the icons of the set.
    check_later 'const {edit, big} = global.setSizes;
        ext._settings.reset("icon-size");
        ext._settings.reset("panel-height");
        edit(ext._settings, big, {"taskbar-bar-normal": {options: {"panel-height": 40,
            "panel-height-follow-icon-size": false}}});
        return true;'
    styles_settled
    check 'const stored = ["icon-size", "panel-height"].map(key => ext._settings.get_user_value(key)?.print(true));
        return stored.every(value => value === undefined) || JSON.stringify(stored);'
    check 'delete global.setSizes; return true;'
    toggle DisableExtension 2
}

# Every setting a set carries and every field of every style of the set
# come back at once: on Apply of a user set after all of them changed, and
# on Restore Original of an edited built-in set. The values are those of
# tests/shell/js/style_set_values.js. The Shell has to show them too: the
# icon size, the bar thickness and the border colour of the bar.
style_set_round_trip() {
    test "Check that a style set gives back every setting and style it saved"
    toggle EnableExtension 1
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const load = path => import(extension.dir.get_child(path).get_uri());
        const [styles, state, options, groups, effectPlaces, effects] = await Promise.all(["src/shared/styles.js",
            "src/shared/styleSetState.js", "src/shared/styleOptions.js", "src/shared/styleGroups.js",
            "src/shared/surfaceEffectPlaces.js", "src/shared/highlightEffects/index.js"].map(load));
        const values = await import("file://'"$PWD"'/tests/shell/js/style_set_values.js");
        const context = values.prepare(ext._settings, {styles, state, options, groups, effectPlaces, effects});
        // The look the Shell draws, read live. The bar style draws its
        // border on the panel (its fill is under the blur surface).
        const live = () => ({iconSize: ext._core.iconSizer.maximumIconSize, panelHeight: Main.panel.height,
            bar: Main.panel.get_theme_node().get_border_color(imports.gi.St.Side.TOP).to_string()});
        global.roundTrip = {values, context, live, problems: []};
        global.roundTrip.saved = values.addFullSet(context, ext._settings, "Saved", 1);
        const set = values.setOf(context, ext._settings, global.roundTrip.saved);
        styles.applySet(ext._settings, global.roundTrip.saved, set);
        return true;' 120
    styles_settled 120
    check_later 'const {values, context} = global.roundTrip;
        values.writeKeys(context, ext._settings, 1);
        return true;' 120
    styles_settled 120
    check 'const {values, context, live, saved} = global.roundTrip;
        const set = values.setOf(context, ext._settings, saved);
        global.roundTrip.problems.push(...values.unsaved(context, ext._settings, set), ...values.unsavedStyles(context, set, 1));
        global.roundTrip.changed = values.changedByShell(context, ext._settings, 1);
        global.roundTrip.wanted = values.expected(context, ext._settings, set);
        global.roundTrip.savedLook = live();
        return true;'
    # The keys the Shell changed after they were written: the autohide and
    # window dodging switches exclude each other, and each enable moves the
    # retired colour, badge and highlight keys into the styles
    # (stylePartMigration.js, styleOptionMigration.js). The set saves what
    # is stored.
    shell_eval 'global.roundTrip.changed.join(" ")' | sed 's/^/Changed by the Shell after writing: /'
    # All of them change: another set with the other styles, then the
    # other value of every key.
    check_later 'const {values, context} = global.roundTrip;
        global.roundTrip.other = values.addFullSet(context, ext._settings, "Other", 2);
        context.modules.styles.applySet(ext._settings, global.roundTrip.other,
            values.setOf(context, ext._settings, global.roundTrip.other));
        return true;' 120
    styles_settled 120
    check_later 'const {values, context} = global.roundTrip;
        values.writeKeys(context, ext._settings, 2);
        return true;' 120
    styles_settled 120
    check_later 'const {values, context, live, saved, savedLook} = global.roundTrip;
        const other = live();
        // The live readings tell the two looks apart, so the checks after
        // Apply mean something.
        if (["iconSize", "bar"].some(name => other[name] === savedLook[name]))
            return `The other values left the look as saved: ${JSON.stringify([savedLook, other])}`;
        context.modules.state.dropPreview(ext._settings);
        context.modules.styles.applySet(ext._settings, saved, values.setOf(context, ext._settings, saved));
        return true;' 120
    styles_settled 120
    check 'const {values, context, live, saved, savedLook, wanted, problems} = global.roundTrip;
        problems.push(...values.differences(context, ext._settings, saved, wanted).map(text => `Apply: ${text}`));
        // Every place draws the surface effect of its state, the bars a
        // window touches included.
        problems.push(...values.unsavedEffects(context, ext._settings, values.setOf(context, ext._settings, saved))
            .map(text => `Apply: ${text}`));
        const look = live();
        for (const name of ["iconSize", "panelHeight", "bar"]) {
            if (look[name] !== savedLook[name])
                problems.push(`Apply: the Shell shows ${name} ${look[name]} (saved ${savedLook[name]})`);
        }
        return true;'
    # An edited built-in set (Dark Acrylic): every style and key changed
    # while it is in use, then Restore Original. The sizes the original
    # leaves out stay as shown (styles.js:keepSizes); its own icon size
    # comes back.
    check_later 'const {values, context, live} = global.roundTrip;
        const dark = context.modules.styles.builtinSetRef("darkAcrylic");
        global.roundTrip.dark = dark;
        context.modules.styles.applySet(ext._settings, dark, values.setOf(context, ext._settings, dark));
        return true;' 120
    styles_settled 120
    check_later 'const {values, context, live, dark} = global.roundTrip;
        global.roundTrip.originalLook = live();
        values.giveStyles(context, ext._settings, dark, 2);
        values.writeKeys(context, ext._settings, 2);
        return true;' 120
    styles_settled 120
    check_later 'const {values, context, dark} = global.roundTrip;
        const {styles, state} = context.modules;
        global.roundTrip.kept = styles.shownSizes(ext._settings);
        state.restoreOriginalSet(ext._settings, dark);
        return true;' 120
    styles_settled 120
    check 'const {values, context, live, dark, kept, originalLook, problems} = global.roundTrip;
        const {styles} = context.modules;
        const original = styles.librarySet(styles.parseLibrary(""), dark);
        const wanted = values.expected(context, ext._settings, original, kept);
        problems.push(...values.differences(context, ext._settings, dark, wanted).map(text => `Restore: ${text}`));
        const look = live();
        if (look.bar !== originalLook.bar)
            problems.push(`Restore: the Shell shows bar ${look.bar} (original ${originalLook.bar})`);
        if (look.iconSize !== wanted.options["icon-size"])
            problems.push(`Restore: the Shell shows iconSize ${look.iconSize} (expected ${wanted.options["icon-size"]})`);
        return true;'
    check 'const {problems} = global.roundTrip;
        delete global.roundTrip;
        return problems.length === 0 || `${problems.length} differences: ${problems.join(" | ")}`;'
    toggle DisableExtension 2
}

# No text of the preferences is cut (tests/textCrop.js): in English,
# German, Polish and a pseudo-locale that makes every message about 40 %
# longer (many messages have no translation yet), and the main pages and
# the style switchers at a text scaling of 1.25.
text_crop() {
    test "Check that no text in the preferences is cut"
    local dir lang locale shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell} failed=0
    dir=$(mktemp -d)
    xgettext --language=JavaScript --from-code=UTF-8 --keyword=N_ -o "$dir/messages.pot" \
        --files-from=po/POTFILES.in 2>/dev/null
    python3 tests/pseudoLocale.py "$dir/messages.pot" "$dir/en_XA.po"
    for lang in de pl en_XA; do
        mkdir -p "$dir/locale/$lang/LC_MESSAGES"
        if [[ $lang == en_XA ]]; then
            msgfmt -o "$dir/locale/$lang/LC_MESSAGES/$UUID.mo" "$dir/en_XA.po"
        else
            msgfmt -o "$dir/locale/$lang/LC_MESSAGES/$UUID.mo" "po/$lang.po"
        fi
    done
    # The test image has only the C locale: a copy of it under the name of
    # each language makes gettext read the catalogue of that language.
    for locale in de_DE pl_PL en_XA; do
        cp -r /usr/lib/locale/C.utf8 "$dir/$locale.UTF-8"
    done
    crop() {
        local name=$1 locale=$2
        shift 2
        LOCPATH=$dir LC_ALL=$locale GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
            LD_LIBRARY_PATH="$shell_lib" CROP_NAME=$name CROP_LOCALE_DIR="$dir/locale" "$@" \
            gjs -m tests/textCrop.js >"$dir/$name.log" 2>&1
    }
    # Each language and width in a process of its own, all at once: about
    # a minute and a half, where one process per language took five.
    local pid pids=() names=() name width spec
    for spec in en:C de:de_DE pl:pl_PL pseudo:en_XA; do
        for width in default narrow; do
            name=${spec%%:*}-$width
            crop "$name" "${spec#*:}.UTF-8" env CROP_WIDTHS=$width & pids+=($!)
            names+=("$name")
        done
    done
    crop scaled C.UTF-8 env CROP_SCOPE=main CROP_TEXT_SCALE=1.25 & pids+=($!)
    names+=(scaled)
    for pid in "${pids[@]}"; do
        wait "$pid" || failed=1
    done
    for name in "${names[@]}"; do
        grep -v -E 'Gdk-WARNING|Adwaita-WARNING|^$' "$dir/$name.log" || :
    done
    rm -r -- "$dir"
    ((failed == 0))
}
