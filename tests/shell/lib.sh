# SPDX-License-Identifier: GPL-2.0-or-later
# Helpers of the Shell tests. tests/shell.sh sources this file, then the area
# files. shell_eval, screenshot and extension_call come from the headless
# session helper.

# Waiting: wait_until polls for the state a step needs and check_async waits
# for a promise. A fixed sleep stays only where time itself has to pass, with
# a tag that says why:
#   # settle  the idles, relayouts, hover delays and fades a change starts,
#             before a check that also acts (so it cannot be polled), that
#             must see nothing more happen, or that later checks rely on
#             having seen everything happen;
#   # frames  painted frames, before a screenshot or a frame count;
#   # timers  the time under test (timeouts, held buttons, a clock that runs).
# The intervals of polling loops carry no tag.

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

# The values of the extension's four schemas and the Shell favourites (which
# the tests also change), as gsettings sees them once Shell has written its
# pending changes.
settings_schemas=(org.gnome.shell.extensions.simple-taskbar org.gnome.shell.extensions.simple-taskbar.legacy
    org.gnome.shell.extensions.simple-taskbar.default-panel org.gnome.shell.extensions.simple-taskbar.dock)
settings_gsettings() {
    gsettings --schemadir "$HOME/.local/share/gnome-shell/extensions/$UUID/schemas" "$@"
}
settings_dump() {
    local schema
    shell_eval 'imports.gi.Gio.Settings.sync(); true' >/dev/null
    for schema in "${settings_schemas[@]}"; do
        settings_gsettings list-recursively "$schema"
    done
    echo "org.gnome.shell favorite-apps $(gsettings get org.gnome.shell favorite-apps)"
}

# settings_changes <before> <after> <title>: the settings that differ.
settings_changes() {
    echo "$3"
    grep -Fxv -f <(echo "$2") <<<"$1" | sed 's/^/  was: /' || :
    grep -Fxv -f <(echo "$1") <<<"$2" | sed 's/^/  now: /' || :
}

# The windows a unit opened and has not closed, as "class: title (pid)".
windows_left='const start = new Set(global.testUnitWindows);
    return global.get_window_actors().map(actor => actor.meta_window).filter(window => !start.has(window.get_id()))
        .map(window => `${window.get_wm_class()}: ${window.get_title()} (pid ${window.get_pid()})`);'

# Whether FILTER (unset: all) matches a test title in the given functions.
selected() {
    [[ -z ${FILTER:-} ]] ||
        declare -f "$@" | sed -n 's/^ *test "\(.*\)";*$/\1/p' | grep -Eq -- "$FILTER"
}

# run_unit <function>...: runs the groups of tests in order. A unit is what
# runs from one enable of the extension to its disable, so its parts share
# that state (and a test window). With FILTER (an extended regex) set, only the
# units with a matching test title run, each as a whole.
# Every unit starts from the settings of a fresh install and with the windows
# the unit before it found: a unit sets what it relies on and opens the
# windows it needs, and closes every window it opened. Once it has disabled
# the extension, its settings go back to their defaults, the extension's own
# records of them (profiles, migrations) included, and the favourites to what
# they were. A unit that leaves a window open or the extension on, or
# anything that writes the settings after the reset, fails here. So a
# filtered run starts each unit as the full run does. LEAKS=report lists what
# each unit changed, and the windows it left open (leaving them, as a run
# without the check would) instead of failing.
run_unit() {
    selected "$@" || return 0
    local part schema before after favorites left
    before=$(settings_dump)
    favorites=$(gsettings get org.gnome.shell favorite-apps)
    shell_eval 'global.testUnitWindows = global.get_window_actors().map(actor => actor.meta_window.get_id()); true' >/dev/null
    for part; do
        "$part"
    done
    # A window closes over a few frames after its client quits.
    if ! poll "(() => { $windows_left })().length === 0" 5; then
        left=$(shell_eval "JSON.stringify((() => { $windows_left })())")
        if [[ ${LEAKS:-} != report ]]; then
            echo "Windows left open by $*: $left" >&2
            exit 1
        fi
        echo "Windows left open by $*: $left"
    fi
    shell_eval 'delete global.testUnitWindows; true' >/dev/null
    if [[ ${LEAKS:-} == report ]]; then
        after=$(settings_dump)
        [[ $after == "$before" ]] || settings_changes "$before" "$after" "Settings changed by $*:"
    fi
    for schema in "${settings_schemas[@]}"; do
        settings_gsettings reset-recursively "$schema"
    done
    gsettings set org.gnome.shell favorite-apps "$favorites"
    after=$(settings_dump)
    if [[ $after != "$before" ]]; then
        settings_changes "$before" "$after" "Settings not back to the start of $* after its reset:" >&2
        exit 1
    fi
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

# Inlines the check fixture tests/shell/js/<name>.js, a function of the
# extension, as a check body.
js() {
    local source
    source=$(< "tests/shell/js/$1.js")
    printf 'return (%s)(ext);' "${source%;}"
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

# The process of this session's gnome-shell: tests/run.sh runs several
# sessions side by side in one container, each with its own runtime directory.
session_shell_pid() {
    local process
    for process in /proc/[0-9]*; do
        [[ $(cat "$process/comm" 2>/dev/null) == gnome-shell ]] || continue
        if tr '\0' '\n' <"$process/environ" 2>/dev/null | grep -Fqx "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR"; then
            echo "${process#/proc/}"
            return
        fi
    done
    return 1
}

shell_stats() {
    local pid
    pid=$(session_shell_pid) || return 0
    awk '/^(VmRSS|Threads):/' "/proc/$pid/status"
    local descriptors=("/proc/$pid"/fd/*)
    echo "File descriptors: ${#descriptors[@]}"
}

# A Shell that stops answering. GJS 1.90 / GLib 2.90 can deadlock Shell for
# good when the garbage collector finalizes a Gio.Settings never disposed
# (.agents/knowledge/shell.md); Shell's own app grid drops such settings,
# with or without the extension. So when an Eval gets no answer, and two
# more Evals of `true` get none either while the Shell process lives,
# shell_eval writes each thread of Shell (name, state, CPU ticks one second
# apart, wait channel, system call) to the log and to $HANG_REPORT for
# tests/run.sh, names the hang, and ends the session at once
# instead of waiting for its timeout.
#
# hang_kind <threads> <threads a second later> <pid>: "known GJS/dconf
# deadlock" when the dconf worker burns CPU (a quarter of the second or
# more, spinning on the GJS toggle queue lock) while the main thread waits
# in a futex (the settings backend lock) without CPU; anything else is
# "unknown hang". A thread line: <tid> <state> <ticks> <wchan> <syscall>
# <name> (CPU ticks of 1/100 s; the name last, it holds spaces).
hang_kind() {
    awk -v pid="$3" '
        FNR == NR { ticks[$1] = $3; next }
        {
            name = $0
            sub(/^([^ ]+ ){5}/, "", name)
            used = $3 - ticks[$1]
            if (name == "dconf worker" && used >= 25)
                spinning = 1
            if ($1 == pid && $2 ~ /^[SD]$/ && used == 0 && ($4 ~ /futex/ || $5 == "202"))
                waiting = 1
        }
        END { print (spinning && waiting ? "known GJS/dconf deadlock" : "unknown hang") }' "$1" "$2"
}

# The threads of a process, one line each, for hang_kind.
shell_threads() {
    local task
    for task in /proc/"$1"/task/*; do
        awk -v wchan="$(cat "$task/wchan" 2>/dev/null)" -v call="$(cut -d' ' -f1 "$task/syscall" 2>/dev/null)" \
            -v name="$(cat "$task/comm" 2>/dev/null)" -v tid="${task##*/}" '
            { sub(/^.*\) /, ""); print tid, $1, $12 + $13, (wchan == "" ? "-" : wchan), (call == "" ? "-" : call), name }' \
            "$task/stat" 2>/dev/null
    done
}

shell_hang() {
    local pid first second kind
    pid=$(session_shell_pid) || return 0
    first=$(mktemp) second=$(mktemp)
    shell_threads "$pid" >"$first"
    sleep 1
    shell_threads "$pid" >"$second"
    kind=$(hang_kind "$first" "$second" "$pid")
    {
        echo "Shell (pid $pid) does not answer: $kind, in \"$CURRENT_TEST\""
        echo "Its threads (tid state ticks wchan syscall name), then one second later:"
        cat "$first"
        echo "--"
        cat "$second"
    } | tee "${HANG_REPORT:-/dev/null}" >&2
    rm -f "$first" "$second"
    # A deadlocked Shell ignores SIGTERM: the session would wait for its timeout.
    kill -KILL "$pid" 2>/dev/null || :
    kill -TERM $$
}

eval "session_$(declare -f shell_eval)"
shell_eval() {
    local result status=0 attempt
    result=$(session_shell_eval "$@") || status=$?
    [[ -z $result ]] || printf '%s\n' "$result"
    # An answer, or no Shell to answer.
    [[ $status != 0 && -z $result ]] && session_shell_pid >/dev/null || return $status
    for attempt in 1 2; do
        [[ -n $(session_shell_eval 'true' 2>/dev/null) ]] && return $status
    done
    shell_hang
    return $status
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
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const [styles, legacy] = await Promise.all(["src/shared/styles.js", "src/shared/legacyHighlightEffect.js"]
            .map(path => import(extension.dir.get_child(path).get_uri())));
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
        return true;'
}

last_poll=
# poll '<js expression>' <whole seconds>: true once the expression is true in Shell
# (polled every 50 ms; an expression that throws counts as false), false at
# the timeout. `last_poll` keeps the last answer.
poll() {
    local end=$(( ${EPOCHREALTIME/./} + $2 * 1000000 ))
    while :; do
        last_poll=$(shell_eval "$1") || :
        [[ $last_poll == "(true, 'true')" ]] && return 0
        (( ${EPOCHREALTIME/./} < end )) || return 1
        sleep 0.05
    done
}

# clock_still <whole seconds>: waits until the panel clock keeps its minute for
# the given time. The clock changes, and repaints the stage, at each new
# minute, so a count of the frames a test causes would count that one too.
clock_still() {
    local into=$(( ${EPOCHREALTIME/./} / 1000 % 60000 )) pause
    (( into + $1 * 1000 < 60000 )) && return
    pause=$(( 60300 - into ))
    printf -v pause '%d.%03d' $(( pause / 1000 )) $(( pause % 1000 ))
    sleep "$pause"  # timers
}

# wait_until '<js body>' [whole seconds]: waits until the body (as for check) returns
# true and prints the result as check does. A converted fixed sleep so waits
# for its condition instead of a guess at how long it takes. Fails with the
# last result after the timeout, 10 s by default.
wait_until() {
    if ! poll "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        $1
    })()" "${2:-10}"; then
        echo "$last_poll" >&2
        echo "Timed out in \"$CURRENT_TEST\": $1" >&2
        exit 1
    fi
    echo "$last_poll"
}

# check_later '<js body>' [whole seconds]: as check_async, with the body run
# from the main loop after the Eval has answered. A body that writes many
# settings keeps the Shell busy, on a loaded machine longer than an Eval
# waits for its answer. 60 s by default.
check_later() {
    check_async 'await new Promise(resolve => imports.gi.GLib.idle_add(imports.gi.GLib.PRIORITY_DEFAULT, () => {
            resolve();
            return imports.gi.GLib.SOURCE_REMOVE;
        }));
        '"$1" "${2:-60}"
}

# styles_settled [whole seconds]: waits until the extension has no rebuild of
# the bar and no store into the set in use queued (styleSetState.js:
# StyleSetCapture, 500 ms after the last change and again after each
# rebuild), and the library and the styles stay the same for five more
# polls. A loaded machine takes longer. 60 s by default.
styles_settled() {
    wait_until 'const state = global.testStylesSettled ??= {};
        const busy = ext._rebuildId ? "rebuild queued" : ext._styleSetCapture?._timeoutId ? "store queued" : "";
        const now = ext._settings.get_string("style-library") + ext._settings.get_value("style-assignments").print(true);
        state.quiet = !busy && now === state.stored ? (state.quiet ?? 0) + 1 : 0;
        state.stored = now;
        if (state.quiet < 5)
            return busy || "changed";
        delete global.testStylesSettled;
        return true;' "${1:-60}"
}

# check_async '<js body>' [whole seconds]: runs the body as an async function with
# `ext` bound and passes when its promise resolves to true. Shell Eval answers
# before a promise settles, so the outcome waits in global.shellTestResults
# under a generated key until a poll collects it.
# A busy Shell may answer an Eval later than the 8 s it is waited for, and
# still runs it (shell_eval kills a Shell that stops answering), so the
# outcome is polled for either way and read before it is removed.
async_checks=0
check_async() {
    local key=r$((++async_checks)) result end=$(( ${EPOCHREALTIME/./} + ${2:-10} * 1000000 ))
    shell_eval "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        const results = global.shellTestResults ??= {};
        (async () => {
            $1
        })().then(value => {
            results.$key = {value};
        }, error => {
            results.$key = {value: String(error) + (error?.stack ? ' ' + error.stack : '')};
        });
        return true;
    })()" >/dev/null || :
    if poll "'$key' in (global.shellTestResults ?? {})" "${2:-10}"; then
        until result=$(shell_eval "global.shellTestResults.$key.value"); do
            (( ${EPOCHREALTIME/./} < end )) || break
        done
        shell_eval "delete global.shellTestResults.$key" >/dev/null || :
    else
        result="No result: $last_poll"
    fi
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed in \"$CURRENT_TEST\": $1" >&2; exit 1; }
}
