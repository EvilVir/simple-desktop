# SPDX-License-Identifier: GPL-2.0-or-later
# Helpers of the Shell tests. tests/shell.sh sources this file, then the area
# files. shell_eval, screenshot and extension_call come from the headless
# session helper.

CURRENT_TEST=
# Name the running test on any failure: a check, an assertion that stops the
# script under set -e, or an exit from a helper. Command substitutions run in
# subshells, where a failing command is a result, not a failure.
trap '((BASH_SUBSHELL)) || echo "Failed at ${BASH_SOURCE[0]}:$LINENO in \"$CURRENT_TEST\"" >&2' ERR
trap 'status=$?; ((status == 0)) || echo "FAILED (exit $status): \"${CURRENT_TEST:-before the first test}\"" >&2' EXIT

# test "Title": every check after it until the next one belongs to this test.
test() {
    CURRENT_TEST=$1
    echo "$1"
}

# run_unit <function>...: runs the groups of tests in order. A unit is what
# runs from one enable of the extension to its disable, so its parts share
# that state (and a test window). With FILTER (an extended regex) set, only the
# units with a matching test title run, each as a whole. A unit still finds the
# settings the units before it left, so a filtered run can differ from a full
# one.
run_unit() {
    if [[ -n ${FILTER:-} ]]; then
        declare -f "$@" | sed -n 's/^ *test "\(.*\)";*$/\1/p' | grep -Eq -- "$FILTER" || return 0
    fi
    local part
    for part; do
        "$part"
    done
}

# check '<js body>': runs the body in Shell with `ext` bound to the extension
# state; it passes when the body returns true.
check() {
    local result
    result=$(shell_eval "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        $1
    })()") || { echo "$result" >&2; echo "Failed in \"$CURRENT_TEST\": $1" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed in \"$CURRENT_TEST\": $1" >&2; exit 1; }
}

toggle() {
    local result
    result=$(extension_call "$UUID" "$1")
    [[ $result == '(true,)' ]] || { echo "$result" >&2; exit 1; }
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(extension_call "$UUID" GetExtensionInfo) == *"'state': <$2.0>"* ]]; then
            return
        fi
        sleep 0.1
    done
    extension_call "$UUID" GetExtensionErrors >&2
    exit 1
}

shell_stats() {
    local file
    for file in /proc/[0-9]*/comm; do
        if [[ $(cat "$file") == gnome-shell ]]; then
            awk '/^(VmRSS|Threads):/' "${file%/*}/status"
            local descriptors=("${file%/*}"/fd/*)
            echo "File descriptors: ${#descriptors[@]}"
            return
        fi
    done
}

# The Alt-Tab grid and the hover preview need a window. A Wayland window joins
# the tab list before its first frame, and a preview skips a window whose
# actor has no size yet, so wait until it has drawn.
wait_for_drawn_window() {
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).filter(window => !window.is_hidden() &&
            window.get_compositor_private()?.get_size().every(size => size > 0)).length') == "(true, '1')" ]] &&
            return
        sleep 0.1
    done
    echo "The test window did not draw within 20 s" >&2
    exit 1
}

# A JS statement list that collects the Glass materials on the stage.
glass_materials='const materials = [];
    const walk = actor => {
        const effect = actor.get_effect?.("simple-taskbar-glass-material");
        if (effect)
            materials.push(effect);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);'

load_helpers() {
    test "Load the style test helpers"
    # The surface effect is a field of the styles (surfaceEffectPlaces.js).
    # global.effectSet(settings, {styleId: effect}) uses a set whose styles draw
    # only those effects (null for None), over the theme look;
    # global.surfaceEffect(settings, id, styleIds, options) gives the same
    # effect to each style (by default the states that drew the Hover and Focus
    # Effect of before).
    check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const state = global.testEffectHelper = {};
        Promise.all(["src/shared/styles.js", "src/shared/legacyHighlightEffect.js"].map(path =>
            import(extension.dir.get_child(path).get_uri()))).then(([styles, legacy]) => {
            global.effectSet = (settings, effects) => {
                const raw = Object.fromEntries(Object.entries(effects).filter(([, effect]) => effect)
                    .map(([id, effect]) => [id, {highlightEffect: effect}]));
                const set = styles.normalizeSet({name: "FX", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
                settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: set}}));
                settings.set_value("style-assignments",
                    new imports.gi.GLib.Variant("a{ss}", styles.setAssignments("user:fx", set)));
            };
            global.surfaceEffect = (settings, id, ids = legacy.LEGACY_EFFECT_STATES, options = {}) =>
                global.effectSet(settings, Object.fromEntries(ids.map(styleId => [styleId, id && {id, options}])));
            state.done = true;
        }).catch(error => {
            state.error = String(error);
        });
        return true;'
    sleep 0.3
    check 'const state = global.testEffectHelper;
        delete global.testEffectHelper;
        return state.done === true || String(state.error);'
}
